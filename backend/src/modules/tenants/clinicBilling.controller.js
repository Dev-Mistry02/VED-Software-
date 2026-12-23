import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Appointment from "../../models/Appointment.js";
import Doctor from "../../models/Doctor.js";
import Invoice from "../../models/Invoice.js";
import Patient from "../../models/Patient.js";

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function findClinicRecord(Model, codeKey, value, context) {
  if (!value) return null;
  const scope = { tenantId: context.tenantId, branchId: context.branchId };
  const match = await Model.findOne({ ...scope, [codeKey]: value }).select("_id").lean();
  if (match) return match;
  return mongoose.isValidObjectId(value) ? Model.findOne({ ...scope, _id: value }).select("_id").lean() : null;
}

function invoiceShape(invoice) {
  return {
    ...invoice,
    id: invoice._id.toString(),
    patientName: invoice.patientId?.name || "",
    patientPhone: invoice.patientId?.phone || "",
    patientCode: invoice.patientId?.patientId || "",
    doctorName: invoice.doctorId?.name || "",
    appointmentCode: invoice.appointmentId?.appointmentId || "",
    balance: Math.max(0, invoice.totalAmount - invoice.paidAmount),
  };
}

export async function listInvoices(request, response, next) {
  try {
    const filter = { tenantId: request.auth.tenantId, branchId: request.auth.branchId };
    if (request.query.status && request.query.status !== "all") filter.status = request.query.status;
    if (request.query.patientId) {
      const patient = await findClinicRecord(Patient, "patientId", request.query.patientId, request.auth);
      if (!patient) return response.status(200).json({ invoices: [] });
      filter.patientId = patient._id;
    }
    if (request.query.from || request.query.to) {
      filter.consultationDate = {};
      if (request.query.from) filter.consultationDate.$gte = new Date(`${request.query.from}T00:00:00.000Z`);
      if (request.query.to) filter.consultationDate.$lte = new Date(`${request.query.to}T23:59:59.999Z`);
    }
    let invoices = await Invoice.find(filter)
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name" })
      .populate({ path: "appointmentId", select: "appointmentId appointmentDate startTime" })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    if (request.query.q) {
      const expression = new RegExp(String(request.query.q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      invoices = invoices.filter((invoice) => expression.test(invoice.invoiceId || "")
        || expression.test(invoice.patientId?.name || "")
        || expression.test(invoice.patientId?.patientId || ""));
    }
    return response.status(200).json({ invoices: invoices.map(invoiceShape) });
  } catch (error) {
    return next(error);
  }
}

export async function createInvoice(request, response, next) {
  try {
    const context = request.auth;
    const {
      patientId, doctorId, appointmentId, consultationFee = 0, treatmentCharges = 0,
      medicineCharges = 0, otherCharges = 0, items = [], additionalServices = [],
      discount = 0, tax = 0, notes,
    } = request.body;
    const patient = await findClinicRecord(Patient, "patientId", patientId, context);
    if (!patient) return response.status(400).json({ message: "Choose an existing patient." });
    const [doctor, appointment] = await Promise.all([
      doctorId ? findClinicRecord(Doctor, "doctorId", doctorId, context) : null,
      appointmentId ? findClinicRecord(Appointment, "appointmentId", appointmentId, context) : null,
    ]);
    if (doctorId && !doctor) return response.status(400).json({ message: "Choose an existing doctor." });
    if (appointmentId && !appointment) return response.status(400).json({ message: "Choose an existing appointment." });

    const charges = [consultationFee, treatmentCharges, medicineCharges, otherCharges, discount, tax].map(Number);
    if (charges.some((amount) => !Number.isFinite(amount) || amount < 0)) fail("Invoice amounts must be valid non-negative numbers.");
    if (!Array.isArray(items) || items.length > 50) fail("Add no more than 50 invoice items.");
    const normalizedItems = items.map((item) => {
      const quantity = Number(item.quantity);
      const unitPrice = Number(item.unitPrice);
      if (!String(item.description || "").trim() || !Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        fail("Each invoice item needs a description, positive quantity, and valid price.");
      }
      return { description: String(item.description).trim(), quantity, unitPrice, amount: quantity * unitPrice };
    });
    const additionalTotal = Array.isArray(additionalServices)
      ? additionalServices.reduce((total, item) => total + Number(item.amount || 0), 0)
      : 0;
    if (!Number.isFinite(additionalTotal) || additionalTotal < 0) fail("Additional service amounts are invalid.");
    const itemTotal = normalizedItems.reduce((total, item) => total + item.amount, 0);
    const totalAmount = Math.max(0, charges[0] + charges[1] + charges[2] + charges[3] + additionalTotal + itemTotal + charges[5] - charges[4]);
    const invoice = await Invoice.create({
      ...context,
      invoiceId: `INV-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      patientId: patient._id,
      ...(doctor ? { doctorId: doctor._id } : {}),
      ...(appointment ? { appointmentId: appointment._id } : {}),
      consultationFee: charges[0],
      treatmentCharges: charges[1],
      medicineCharges: charges[2],
      otherCharges: charges[3],
      items: normalizedItems,
      additionalServices,
      discount: charges[4],
      tax: charges[5],
      totalAmount,
      paidAmount: 0,
      status: "unpaid",
      notes,
    });
    return response.status(201).json({ invoice: invoiceShape(await Invoice.findById(invoice._id)
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name" })
      .populate({ path: "appointmentId", select: "appointmentId appointmentDate startTime" })
      .lean()) });
  } catch (error) {
    return next(error);
  }
}

export async function addInvoicePayment(request, response, next) {
  try {
    const amount = Number(request.body.amount);
    const method = request.body.method;
    if (!Number.isFinite(amount) || amount <= 0) fail("Enter a valid payment amount.");
    if (!["cash", "upi", "card", "bank-transfer", "other"].includes(method)) fail("Choose a supported payment method.");
    const query = {
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      $or: [
        { invoiceId: request.params.invoiceId },
        ...(mongoose.isValidObjectId(request.params.invoiceId) ? [{ _id: request.params.invoiceId }] : []),
      ],
      $expr: { $lte: [{ $add: ["$paidAmount", amount] }, "$totalAmount"] },
      status: { $nin: ["refunded", "cancelled"] },
    };
    const invoice = await Invoice.findOneAndUpdate(
      query,
      {
        $inc: { paidAmount: amount },
        $push: { payments: { amount, method, status: "paid", reference: request.body.reference, paidAt: new Date() } },
        $set: { paymentMethod: method, paymentDate: new Date() },
      },
      { new: true, runValidators: true },
    );
    if (!invoice) return response.status(409).json({ message: "Invoice was not found or the payment exceeds its remaining balance." });
    invoice.status = invoice.paidAmount >= invoice.totalAmount ? "paid" : "partially-paid";
    await invoice.save();
    return response.status(200).json({ invoice: invoiceShape(invoice.toObject()) });
  } catch (error) {
    return next(error);
  }
}

export async function refundInvoicePayment(request, response, next) {
  try {
    const amount = Number(request.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) fail("Enter a valid refund amount.");
    const invoice = await Invoice.findOne({
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      $or: [
        { invoiceId: request.params.invoiceId },
        ...(mongoose.isValidObjectId(request.params.invoiceId) ? [{ _id: request.params.invoiceId }] : []),
      ],
      $expr: { $gte: ["$paidAmount", amount] },
    });
    if (!invoice) return response.status(409).json({ message: "Refund exceeds the amount paid or the invoice was not found." });
    invoice.paidAmount -= amount;
    invoice.payments.push({ amount, method: "refund", status: "refunded", reference: request.body.reference, paidAt: new Date() });
    invoice.status = invoice.paidAmount === 0 ? "refunded" : invoice.paidAmount >= invoice.totalAmount ? "paid" : "partially-paid";
    await invoice.save();
    return response.status(200).json({ invoice: invoiceShape(invoice.toObject()) });
  } catch (error) {
    return next(error);
  }
}
