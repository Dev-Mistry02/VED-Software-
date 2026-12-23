import Appointment from "../../models/Appointment.js";
import Doctor from "../../models/Doctor.js";
import FollowUp from "../../models/FollowUp.js";
import Invoice from "../../models/Invoice.js";
import Patient from "../../models/Patient.js";

const reports = ["appointments", "patients", "doctor-wise", "revenue", "pending-payments", "cancelled-appointments", "follow-ups"];

function dateBound(value, endOfDay = false) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const error = new Error("Report dates must use YYYY-MM-DD.");
    error.status = 400;
    throw error;
  }
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    const error = new Error("Enter a valid report date.");
    error.status = 400;
    throw error;
  }
  return date;
}

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function csv(headers, rows) {
  return [headers, ...rows.map((row) => headers.map((header) => row[header]))]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

export async function getClinicReport(request, response, next) {
  try {
    const { type = "appointments" } = request.query;
    if (!reports.includes(type)) {
      return response.status(400).json({ message: `Choose a report type: ${reports.join(", ")}.` });
    }
    const from = dateBound(request.query.from);
    const to = dateBound(request.query.to, true);
    if (from && to && from > to) return response.status(400).json({ message: "Start date must be on or before end date." });
    const scope = { tenantId: request.auth.tenantId, branchId: request.auth.branchId };
    const dateFilter = (field) => ({
      ...scope,
      ...(from || to ? { [field]: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } } : {}),
    });
    let columns;
    let rows;

    if (type === "appointments" || type === "doctor-wise" || type === "cancelled-appointments") {
      const filter = dateFilter("appointmentDate");
      if (type === "cancelled-appointments") filter.status = "cancelled";
      const appointments = await Appointment.find(filter)
        .populate({ path: "patientId", select: "patientId name phone" })
        .populate({ path: "doctorId", select: "doctorId name specialization" })
        .sort({ appointmentDate: 1, startTime: 1 })
        .limit(5000)
        .lean();
      columns = ["appointmentId", "date", "startTime", "endTime", "patientId", "patient", "doctor", "status", "reason"];
      rows = appointments.map((item) => ({
        appointmentId: item.appointmentId,
        date: item.appointmentDate?.toISOString().slice(0, 10),
        startTime: item.startTime,
        endTime: item.endTime,
        patientId: item.patientId?.patientId,
        patient: item.patientId?.name,
        doctor: item.doctorId?.name,
        status: item.status,
        reason: item.reasonForVisit,
      }));
      if (type === "doctor-wise") {
        const totals = new Map();
        for (const row of rows) {
          const current = totals.get(row.doctor) || { doctor: row.doctor, appointments: 0, completed: 0, cancelled: 0 };
          current.appointments += 1;
          if (row.status === "completed") current.completed += 1;
          if (row.status === "cancelled") current.cancelled += 1;
          totals.set(row.doctor, current);
        }
        columns = ["doctor", "appointments", "completed", "cancelled"];
        rows = [...totals.values()];
      }
    } else if (type === "patients") {
      const patients = await Patient.find(dateFilter("registrationDate"))
        .sort({ registrationDate: -1 }).limit(5000).lean();
      columns = ["patientId", "name", "phone", "email", "registered"];
      rows = patients.map((item) => ({
        patientId: item.patientId,
        name: item.name,
        phone: item.phone,
        email: item.email,
        registered: (item.registrationDate || item.createdAt)?.toISOString().slice(0, 10),
      }));
    } else if (type === "revenue" || type === "pending-payments") {
      const field = type === "revenue" ? "paymentDate" : "consultationDate";
      const filter = dateFilter(field);
      if (type === "pending-payments") filter.status = { $in: ["unpaid", "partially-paid"] };
      const invoices = await Invoice.find(filter)
        .populate({ path: "patientId", select: "patientId name" })
        .sort({ [field]: -1 }).limit(5000).lean();
      columns = ["invoiceId", "patient", "date", "total", "paid", "balance", "status"];
      rows = invoices.map((item) => ({
        invoiceId: item.invoiceId,
        patient: item.patientId?.name,
        date: (type === "revenue" ? item.paymentDate : item.consultationDate)?.toISOString().slice(0, 10),
        total: item.totalAmount,
        paid: item.paidAmount,
        balance: Math.max(0, item.totalAmount - item.paidAmount),
        status: item.status,
      }));
    } else {
      const followUps = await FollowUp.find(dateFilter("followUpDate"))
        .populate({ path: "patientId", select: "patientId name phone" })
        .populate({ path: "doctorId", select: "name" })
        .sort({ followUpDate: 1 }).limit(5000).lean();
      columns = ["date", "patientId", "patient", "phone", "doctor", "status", "notes"];
      rows = followUps.map((item) => ({
        date: item.followUpDate?.toISOString().slice(0, 10),
        patientId: item.patientId?.patientId,
        patient: item.patientId?.name,
        phone: item.patientId?.phone,
        doctor: item.doctorId?.name,
        status: item.status,
        notes: item.notes,
      }));
    }

    if (request.query.format === "csv") {
      response.set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="clinic-${type}.csv"`,
        "Cache-Control": "no-store",
      });
      return response.status(200).send(`\uFEFF${csv(columns, rows)}`);
    }
    return response.status(200).json({ type, columns, rows });
  } catch (error) {
    return next(error);
  }
}
