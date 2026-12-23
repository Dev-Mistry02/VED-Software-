import mongoose from "mongoose";
import Appointment from "../../models/Appointment.js";
import Consultation from "../../models/Consultation.js";
import Doctor from "../../models/Doctor.js";
import Patient from "../../models/Patient.js";

function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function findClinicRecord(Model, value, context) {
  if (!value) return null;
  const query = { tenantId: context.tenantId, branchId: context.branchId };
  query[Model === Patient ? "patientId" : Model === Doctor ? "doctorId" : "appointmentId"] = value;
  const byCode = await Model.findOne(query).select("_id").lean();
  if (byCode) return byCode;
  if (!mongoose.isValidObjectId(value)) return null;
  return Model.findOne({ ...query, _id: value }).select("_id").lean();
}

export async function listConsultations(request, response, next) {
  try {
    const { q, status, from, to, patientId, doctorId } = request.query;
    const filter = { tenantId: request.auth.tenantId, branchId: request.auth.branchId };
    if (status) filter.status = status;
    if (from || to) {
      filter.consultationDate = {};
      if (from) filter.consultationDate.$gte = new Date(`${from}T00:00:00.000Z`);
      if (to) filter.consultationDate.$lt = new Date(`${to}T23:59:59.999Z`);
    }
    if (patientId) {
      const patient = await findClinicRecord(Patient, patientId, request.auth);
      if (!patient) return response.status(200).json({ consultations: [] });
      filter.patientId = patient._id;
    }
    if (doctorId) {
      const doctor = await findClinicRecord(Doctor, doctorId, request.auth);
      if (!doctor) return response.status(200).json({ consultations: [] });
      filter.doctorId = doctor._id;
    }

    let rows = await Consultation.find(filter)
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name specialization" })
      .sort({ consultationDate: -1 })
      .limit(500)
      .lean();
    if (q) {
      const expression = new RegExp(String(q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      rows = rows.filter((item) => expression.test(item.patientId?.name || "")
        || expression.test(item.patientId?.patientId || "")
        || expression.test(item.doctorId?.name || ""));
    }
    return response.status(200).json({
      consultations: rows.map((item) => ({
        ...item,
        id: item._id.toString(),
        patientName: item.patientId?.name || "",
        patientPhone: item.patientId?.phone || "",
        patientCode: item.patientId?.patientId || "",
        doctorName: item.doctorId?.name || "",
        doctorCode: item.doctorId?.doctorId || "",
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function createConsultation(request, response, next) {
  try {
    const { patientId, doctorId, appointmentId, consultationDate, date, symptoms, diagnosis, treatmentPlan, followUpDate, notes } = request.body;
    const context = request.auth;
    const [patient, doctor, appointment] = await Promise.all([
      findClinicRecord(Patient, patientId, context),
      findClinicRecord(Doctor, doctorId, context),
      appointmentId ? findClinicRecord(Appointment, appointmentId, context) : null,
    ]);
    if (!patient) return response.status(400).json({ message: "Choose an existing patient." });
    if (!doctor) return response.status(400).json({ message: "Choose an existing doctor." });
    if (appointmentId && !appointment) return response.status(400).json({ message: "Choose an existing appointment." });
    const visitDate = new Date(consultationDate || date || Date.now());
    if (Number.isNaN(visitDate.getTime())) invalid("Enter a valid visit date.");
    const record = await Consultation.create({
      tenantId: context.tenantId,
      branchId: context.branchId,
      patientId: patient._id,
      doctorId: doctor._id,
      ...(appointment ? { appointmentId: appointment._id } : {}),
      consultationDate: visitDate,
      symptoms,
      diagnosis,
      treatmentPlan,
      followUpDate: followUpDate || undefined,
      notes,
      status: request.body.status || "pending",
    });
    return response.status(201).json({ consultation: record });
  } catch (error) {
    return next(error);
  }
}

export async function updateConsultation(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.consultationId)) {
      return response.status(400).json({ message: "Choose a valid consultation." });
    }
    const allowed = ["consultationDate", "symptoms", "diagnosis", "treatmentPlan", "followUpDate", "status", "notes"];
    const updates = Object.fromEntries(allowed.filter((key) => key in request.body).map((key) => [key, request.body[key]]));
    if ("date" in request.body) updates.consultationDate = request.body.date;
    const consultation = await Consultation.findOneAndUpdate(
      { _id: request.params.consultationId, tenantId: request.auth.tenantId, branchId: request.auth.branchId },
      updates,
      { new: true, runValidators: true },
    ).lean();
    if (!consultation) return response.status(404).json({ message: "Consultation not found." });
    return response.status(200).json({ consultation });
  } catch (error) {
    return next(error);
  }
}
