import mongoose from "mongoose";
import Appointment from "../../models/Appointment.js";
import Branch from "../../models/Branch.js";
import ClinicSettings from "../../models/ClinicSettings.js";
import WhatsAppReminderLog from "../../models/WhatsAppReminderLog.js";
import { sendClinicAppointmentReminder } from "../../services/whatsapp.service.js";

function appointmentDateTime(appointment, timezone) {
  const date = new Date(appointment.appointmentDate);
  if (Number.isNaN(date.getTime()) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(appointment.startTime || "")) {
    return null;
  }
  const [hours, minutes] = appointment.startTime.split(":").map(Number);
  const targetUtc = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    hours,
    minutes,
  );
  let guess = targetUtc;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  for (let index = 0; index < 3; index += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]));
    const representedUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
    );
    const adjustment = targetUtc - representedUtc;
    if (adjustment === 0) break;
    guess += adjustment;
  }
  return new Date(guess);
}

export async function getDueWhatsAppReminders(request, response, next) {
  try {
    const reminderType = String(request.query.reminderType || "");
    if (!["24h-before", "2h-before"].includes(reminderType)) {
      return response.status(400).json({ message: "reminderType must be 24h-before or 2h-before." });
    }
    const branch = await Branch.findOne({ status: "active" }).sort({ isPrimary: -1, createdAt: 1 }).lean();
    if (!branch) return response.status(404).json({ message: "Active clinic branch not found." });

    const settings = await ClinicSettings.findOne({ tenantId: branch.tenantId, branchId: branch._id }).lean();
    if (settings?.automationsPaused) return response.json({ reminders: [] });
    const hours = reminderType === "24h-before"
      ? Number(settings?.reminderDefaultHours ?? 24)
      : Number(settings?.reminderAdditionalHours ?? 2);
    const now = new Date();
    const target = now.getTime() + hours * 60 * 60 * 1000;
    const from = new Date(target - 15 * 60 * 1000);
    const to = new Date(target + 15 * 60 * 1000);

    const appointments = await Appointment.find({
      tenantId: branch.tenantId,
      branchId: branch._id,
      status: { $in: ["scheduled", "confirmed"] },
      appointmentDate: { $gte: new Date(from.toISOString().slice(0, 10) + "T00:00:00.000Z"), $lte: to },
    })
      .populate({ path: "patientId", select: "name whatsappNumber whatsappConsent communicationPreferences" })
      .populate({ path: "doctorId", select: "name" })
      .lean();

    const appointmentIds = appointments.map((appointment) => appointment._id);
    const sentLogs = appointmentIds.length ? await WhatsAppReminderLog.find({
      tenantId: branch.tenantId,
      branchId: branch._id,
      appointmentId: { $in: appointmentIds },
      reminderType,
      status: { $ne: "failed" },
    }).select("appointmentId").lean() : [];
    const alreadySent = new Set(sentLogs.map((log) => String(log.appointmentId)));

    const reminders = [];
    for (const appointment of appointments) {
      if (alreadySent.has(String(appointment._id))) continue;
      const patient = appointment.patientId;
      if (!patient?.whatsappNumber
        || !(patient.communicationPreferences?.whatsappOptIn ?? patient.whatsappConsent)
        || patient.communicationPreferences?.transactionalNotifications === false) continue;
      const appointmentAt = appointmentDateTime(appointment, branch.timezone);
      if (!appointmentAt || appointmentAt < from || appointmentAt > to) continue;
      reminders.push({
        appointmentId: appointment.appointmentId,
        reminderType,
        appointmentDate: appointment.appointmentDate,
        startTime: appointment.startTime,
        patientName: patient.name,
        whatsappNumber: patient.whatsappNumber,
        doctorName: appointment.doctorId?.name || "",
      });
    }
    return response.json({ reminders });
  } catch (error) {
    return next(error);
  }
}

export async function sendN8nWhatsAppReminder(request, response, next) {
  try {
    const branch = await Branch.findOne({ status: "active" }).sort({ isPrimary: -1, createdAt: 1 }).lean();
    if (!branch) return response.status(404).json({ message: "Active clinic branch not found." });
    const { appointmentId, reminderType } = request.body || {};
    if (!mongoose.isValidObjectId(branch._id) || !appointmentId || !reminderType) {
      return response.status(400).json({ message: "appointmentId and reminderType are required." });
    }
    const result = await sendClinicAppointmentReminder({
      tenantId: branch.tenantId.toString(),
      branchId: branch._id.toString(),
      appointmentId,
      reminderType,
    });
    return response.json({ message: "WhatsApp reminder sent.", ...result });
  } catch (error) {
    return next(error);
  }
}
