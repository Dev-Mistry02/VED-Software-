import mongoose from "mongoose";
import Doctor from "../../models/Doctor.js";
import FollowUp from "../../models/FollowUp.js";
import Patient from "../../models/Patient.js";

function resolveDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

async function findReference(Model, codeKey, value, context) {
  if (!value) return null;
  const filter = { tenantId: context.tenantId, branchId: context.branchId };
  const result = await Model.findOne({ ...filter, [codeKey]: value }).select("_id").lean();
  if (result) return result;
  return mongoose.isValidObjectId(value) ? Model.findOne({ ...filter, _id: value }).select("_id").lean() : null;
}

export async function listFollowUps(request, response, next) {
  try {
    const filter = { tenantId: request.auth.tenantId, branchId: request.auth.branchId };
    if (request.query.status && request.query.status !== "all") filter.status = request.query.status;
    if (request.query.from || request.query.to) {
      filter.followUpDate = {};
      if (request.query.from) filter.followUpDate.$gte = resolveDate(request.query.from);
      if (request.query.to) filter.followUpDate.$lt = new Date(`${request.query.to}T23:59:59.999Z`);
    }
    if (request.query.bucket === "overdue") filter.followUpDate = { $lt: new Date(), ...filter.followUpDate };
    if (request.query.bucket === "today") {
      const today = resolveDate(new Date().toISOString().slice(0, 10));
      filter.followUpDate = { $gte: today, $lt: new Date(today.getTime() + 86400000) };
    }
    let followUps = await FollowUp.find(filter)
      .populate({ path: "patientId", select: "patientId name phone whatsappNumber" })
      .populate({ path: "doctorId", select: "doctorId name" })
      .sort({ followUpDate: 1 })
      .limit(500)
      .lean();
    if (request.query.q) {
      const term = String(request.query.q).slice(0, 80).toLowerCase();
      followUps = followUps.filter((item) => item.patientId?.name?.toLowerCase().includes(term)
        || item.patientId?.patientId?.toLowerCase().includes(term)
        || item.patientId?.phone?.toLowerCase().includes(term)
        || item.patientId?.whatsappNumber?.toLowerCase().includes(term));
    }
    return response.status(200).json({
      followUps: followUps.map((item) => ({
        ...item,
        id: item._id.toString(),
        patientName: item.patientId?.name || "",
        patientPhone: item.patientId?.phone || "",
        patientWhatsApp: item.patientId?.whatsappNumber || "",
        doctorName: item.doctorId?.name || "",
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function createFollowUp(request, response, next) {
  try {
    const context = request.auth;
    const { patientId, doctorId, followUpDate, notes, consultationId, appointmentId, whatsappReminderEnabled } = request.body;
    const date = resolveDate(followUpDate);
    if (!date) return response.status(400).json({ message: "Choose a valid follow-up date." });
    const [patient, doctor] = await Promise.all([
      findReference(Patient, "patientId", patientId, context),
      doctorId ? findReference(Doctor, "doctorId", doctorId, context) : null,
    ]);
    if (!patient) return response.status(400).json({ message: "Choose an existing patient." });
    const patientRecord = await Patient.findById(patient._id).lean();
    if (!patientRecord) return response.status(400).json({ message: "Choose an existing patient." });
    const whatsappConsent = Boolean(
      patientRecord.communicationPreferences?.whatsappOptIn
      ?? patientRecord.whatsappConsent,
    ) && patientRecord.communicationPreferences?.transactionalNotifications !== false;
    if (doctorId && !doctor) return response.status(400).json({ message: "Choose an existing doctor." });
    const followUp = await FollowUp.create({
      tenantId: context.tenantId,
      branchId: context.branchId,
      patientId: patient._id,
      ...(doctor ? { doctorId: doctor._id } : {}),
      followUpDate: date,
      notes,
      whatsappReminderEnabled: whatsappReminderEnabled === true,
      patientName: patientRecord.name,
      whatsappNumber: patientRecord.whatsappNumber || patientRecord.phone,
      whatsappConsent,
      reminderStatus: whatsappReminderEnabled === true ? "pending" : undefined,
      ...(consultationId && mongoose.isValidObjectId(consultationId) ? { consultationId } : {}),
      ...(appointmentId && mongoose.isValidObjectId(appointmentId) ? { appointmentId } : {}),
    });
    return response.status(201).json({ followUp });
  } catch (error) {
    return next(error);
  }
}

export async function updateFollowUp(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.followUpId)) {
      return response.status(400).json({ message: "Choose a valid follow-up." });
    }
    const updates = {};
    for (const key of ["status", "notes"]) if (key in request.body) updates[key] = request.body[key];
    if ("status" in request.body && !["pending", "scheduled", "completed", "cancelled"].includes(request.body.status)) {
      return response.status(400).json({ message: "Choose a valid follow-up status." });
    }
    if ("whatsappReminderEnabled" in request.body) {
      updates.whatsappReminderEnabled = request.body.whatsappReminderEnabled === true;
      updates.reminderStatus = request.body.whatsappReminderEnabled === true ? "pending" : "failed";
    }
    if ("notes" in request.body) updates.notes = String(request.body.notes || "").slice(0, 1000);
    if ("followUpDate" in request.body) {
      const date = resolveDate(request.body.followUpDate);
      if (!date) return response.status(400).json({ message: "Choose a valid follow-up date." });
      updates.followUpDate = date;
      updates.reminderStatus = "pending";
    }
    const followUp = await FollowUp.findOneAndUpdate(
      { _id: request.params.followUpId, tenantId: request.auth.tenantId, branchId: request.auth.branchId },
      {
        $set: updates,
        $unset: request.body.followUpDate
          ? { reminderSentAt: 1, whatsappMessageId: 1, reminderErrorCode: 1, reminderErrorMessage: 1 }
          : ("whatsappReminderEnabled" in request.body && request.body.whatsappReminderEnabled === false
            ? { reminderErrorCode: 1, reminderErrorMessage: 1 }
            : {}),
      },
      { new: true, runValidators: true },
    ).lean();
    if (!followUp) return response.status(404).json({ message: "Follow-up not found." });
    return response.status(200).json({ followUp });
  } catch (error) {
    return next(error);
  }
}

export async function retryFollowUpReminder(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.followUpId)) {
      return response.status(400).json({ message: "Choose a valid follow-up." });
    }
    const followUp = await FollowUp.findOneAndUpdate(
      {
        _id: request.params.followUpId,
        tenantId: request.auth.tenantId,
        branchId: request.auth.branchId,
        status: { $in: ["pending", "scheduled"] },
        whatsappReminderEnabled: true,
        reminderStatus: { $ne: "sent" },
      },
      {
        $set: {
          reminderStatus: "pending",
        },
        $unset: { reminderErrorCode: 1, reminderErrorMessage: 1 },
      },
      { new: true, runValidators: true },
    ).lean();
    if (!followUp) return response.status(404).json({ message: "Eligible follow-up not found." });
    return response.status(200).json({ followUp });
  } catch (error) {
    return next(error);
  }
}
