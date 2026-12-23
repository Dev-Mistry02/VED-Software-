import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Appointment from "../../models/Appointment.js";
import Doctor from "../../models/Doctor.js";
import Patient from "../../models/Patient.js";

const activeStatuses = ["scheduled", "confirmed", "checked-in", "in-consultation"];
const validStatuses = [...activeStatuses, "completed", "cancelled", "no-show"];
const allowedStatusTransitions = {
  scheduled: ["confirmed", "checked-in", "completed", "cancelled", "no-show"],
  confirmed: ["checked-in", "completed", "cancelled", "no-show"],
  "checked-in": ["in-consultation", "completed", "cancelled", "no-show"],
  "in-consultation": ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  "no-show": [],
};

function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function getDayRange(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid("Appointment date must use YYYY-MM-DD.");
  const start = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== value) invalid("Enter a valid appointment date.");
  return { start, end: new Date(start.getTime() + 86400000) };
}

function validTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

async function findRef(Model, codeKey, value, context) {
  if (!value) return null;
  const scope = { tenantId: context.tenantId, branchId: context.branchId };
  const byCode = await Model.findOne({ ...scope, [codeKey]: value }).select("_id status").lean();
  if (byCode) return byCode;
  if (!mongoose.isValidObjectId(value)) return null;
  return Model.findOne({ ...scope, _id: value }).select("_id status").lean();
}

async function assertSlotAvailable({ context, doctorId, date, startTime, endTime, exceptId }) {
  const { start, end } = getDayRange(date);
  const conflict = await Appointment.findOne({
    tenantId: context.tenantId,
    branchId: context.branchId,
    doctorId,
    appointmentDate: { $gte: start, $lt: end },
    status: { $in: activeStatuses },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  }).select("_id").lean();
  if (conflict) invalid("This appointment overlaps another booking for the selected doctor.", 409);
  return start;
}

function appointmentResponse(appointment) {
  const item = appointment.toObject ? appointment.toObject() : appointment;
  return {
    ...item,
    id: item._id.toString(),
    patientName: item.patientId?.name || "",
    patientPhone: item.patientId?.phone || "",
    patientCode: item.patientId?.patientId || "",
    doctorName: item.doctorId?.name || "",
    doctorCode: item.doctorId?.doctorId || "",
  };
}

export async function listAppointments(request, response, next) {
  try {
    const { q, status, from, to, doctorId, patientId } = request.query;
    const filter = { tenantId: request.auth.tenantId, branchId: request.auth.branchId };
    if (status && status !== "all") filter.status = status;
    if (from || to) {
      filter.appointmentDate = {};
      if (from) filter.appointmentDate.$gte = getDayRange(from).start;
      if (to) filter.appointmentDate.$lt = getDayRange(to).end;
    }
    if (doctorId) {
      const doctor = await findRef(Doctor, "doctorId", doctorId, request.auth);
      if (!doctor) return response.status(200).json({ appointments: [] });
      filter.doctorId = doctor._id;
    }
    if (patientId) {
      const patient = await findRef(Patient, "patientId", patientId, request.auth);
      if (!patient) return response.status(200).json({ appointments: [] });
      filter.patientId = patient._id;
    }
    let appointments = await Appointment.find(filter)
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name specialization" })
      .sort({ appointmentDate: 1, startTime: 1 })
      .limit(1000)
      .lean();
    if (q) {
      const expression = new RegExp(String(q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      appointments = appointments.filter((item) => expression.test(item.patientId?.name || "")
        || expression.test(item.patientId?.patientId || "")
        || expression.test(item.patientId?.phone || "")
        || expression.test(item.doctorId?.name || "")
        || expression.test(item.appointmentId || ""));
    }
    return response.status(200).json({ appointments: appointments.map(appointmentResponse) });
  } catch (error) {
    return next(error);
  }
}

export async function createAppointment(request, response, next) {
  try {
    const context = request.auth;
    const {
      patientId, doctorId, appointmentDate, startTime, endTime, appointmentType,
      reasonForVisit, notes,
    } = request.body;
    if (!validTime(startTime) || !validTime(endTime) || startTime >= endTime) {
      return response.status(400).json({ message: "Choose a valid appointment start and end time." });
    }
    const [patient, doctor] = await Promise.all([
      findRef(Patient, "patientId", patientId, context),
      findRef(Doctor, "doctorId", doctorId, context),
    ]);
    if (!patient) return response.status(400).json({ message: "Choose an existing patient." });
    if (!doctor || doctor.status !== "active") return response.status(400).json({ message: "Choose an active doctor." });
    const day = getDayRange(appointmentDate);
    if (day.start < new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z")) {
      return response.status(400).json({ message: "Appointment date cannot be in the past." });
    }
    const date = await assertSlotAvailable({ context, doctorId: doctor._id, date: appointmentDate, startTime, endTime });
    const appointment = await Appointment.create({
      ...context,
      appointmentId: `APT-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      patientId: patient._id,
      doctorId: doctor._id,
      appointmentDate: date,
      startTime,
      endTime,
      appointmentType: appointmentType || "consultation",
      reasonForVisit: reasonForVisit || "",
      notes: notes || "",
      status: "scheduled",
    });
    await appointment.populate([
      { path: "patientId", select: "patientId name phone" },
      { path: "doctorId", select: "doctorId name specialization" },
    ]);
    return response.status(201).json({ appointment: appointmentResponse(appointment) });
  } catch (error) {
    return next(error);
  }
}

export async function getAppointment(request, response, next) {
  try {
    const query = {
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      $or: [
        { appointmentId: request.params.appointmentId },
        ...(mongoose.isValidObjectId(request.params.appointmentId) ? [{ _id: request.params.appointmentId }] : []),
      ],
    };
    const appointment = await Appointment.findOne(query)
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name specialization" })
      .lean();
    if (!appointment) return response.status(404).json({ message: "Appointment not found." });
    return response.status(200).json({ appointment: appointmentResponse(appointment) });
  } catch (error) {
    return next(error);
  }
}

export async function updateAppointment(request, response, next) {
  try {
    const context = request.auth;
    const query = {
      tenantId: context.tenantId,
      branchId: context.branchId,
      $or: [
        { appointmentId: request.params.appointmentId },
        ...(mongoose.isValidObjectId(request.params.appointmentId) ? [{ _id: request.params.appointmentId }] : []),
      ],
    };
    const existing = await Appointment.findOne(query);
    if (!existing) return response.status(404).json({ message: "Appointment not found." });
    const updates = {};
    for (const key of ["status", "notes", "reasonForVisit", "appointmentType"]) {
      if (key in request.body) updates[key] = request.body[key];
    }
    if (updates.status && !validStatuses.includes(updates.status)) {
      return response.status(400).json({ message: "Choose a valid appointment status." });
    }
    if (
      updates.status
      && updates.status !== existing.status
      && !allowedStatusTransitions[existing.status]?.includes(updates.status)
    ) {
      return response.status(409).json({ message: `Appointment cannot move from ${existing.status} to ${updates.status}.` });
    }
    if (request.body.doctorId) {
      const doctor = await findRef(Doctor, "doctorId", request.body.doctorId, context);
      if (!doctor || doctor.status !== "active") return response.status(400).json({ message: "Choose an active doctor." });
      updates.doctorId = doctor._id;
    }
    const nextDate = request.body.appointmentDate || existing.appointmentDate.toISOString().slice(0, 10);
    const nextStart = request.body.startTime || existing.startTime;
    const nextEnd = request.body.endTime || existing.endTime;
    if (request.body.appointmentDate || request.body.startTime || request.body.endTime || updates.doctorId) {
      if (!validTime(nextStart) || !validTime(nextEnd) || nextStart >= nextEnd) {
        return response.status(400).json({ message: "Choose a valid appointment start and end time." });
      }
      if (getDayRange(nextDate).start < getDayRange(new Date().toISOString().slice(0, 10)).start) {
        return response.status(400).json({ message: "Appointment date cannot be in the past." });
      }
      updates.appointmentDate = await assertSlotAvailable({
        context,
        doctorId: updates.doctorId || existing.doctorId,
        date: nextDate,
        startTime: nextStart,
        endTime: nextEnd,
        exceptId: existing._id,
      });
      updates.startTime = nextStart;
      updates.endTime = nextEnd;
    }
    const appointment = await Appointment.findByIdAndUpdate(existing._id, updates, { new: true, runValidators: true })
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name specialization" });
    return response.status(200).json({ appointment: appointmentResponse(appointment) });
  } catch (error) {
    return next(error);
  }
}

async function setAppointmentStatus(request, response, status, next) {
  try {
    const value = request.params.appointmentId;
    const query = {
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      $or: [
        { appointmentId: value },
        ...(mongoose.isValidObjectId(value) ? [{ _id: value }] : []),
      ],
    };
    const existing = await Appointment.findOne(query).select("_id status").lean();
    if (!existing) return response.status(404).json({ message: "Appointment not found." });
    if (!allowedStatusTransitions[existing.status]?.includes(status)) {
      return response.status(409).json({ message: `Appointment cannot move from ${existing.status} to ${status}.` });
    }
    const appointment = await Appointment.findOneAndUpdate(
      { _id: existing._id, status: existing.status },
      { status },
      { new: true, runValidators: true },
    )
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name specialization" })
      .lean();
    if (!appointment) return response.status(409).json({ message: "Appointment status changed; reload and try again." });
    return response.status(200).json({ appointment: appointmentResponse(appointment) });
  } catch (error) {
    return next(error);
  }
}

export const cancelAppointment = (request, response, next) => setAppointmentStatus(request, response, "cancelled", next);
export const checkInAppointment = (request, response, next) => setAppointmentStatus(request, response, "checked-in", next);
