import Appointment from "../../models/Appointment.js";
import WhatsAppReminderLog from "../../models/WhatsAppReminderLog.js";
import { sendClinicAppointmentReminder } from "../../services/whatsapp.service.js";

const REMINDER_TYPES = ["24h-before", "2h-before"];

function hasConsent(patient) {
  const preferences = patient?.communicationPreferences;
  return Boolean(
    patient
      && (preferences?.whatsappOptIn ?? patient.whatsappConsent)
      && preferences?.transactionalNotifications !== false
      && patient.whatsappNumber,
  );
}

export async function getEligibleAppointments(request, response, next) {
  try {
    const now = new Date();
    const startDate = request.query.from ? new Date(request.query.from) : now;
    const endDate = request.query.to
      ? new Date(request.query.to)
      : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || startDate > endDate) {
      return response.status(400).json({ message: "Provide a valid appointment date range." });
    }

    const appointments = await Appointment.find({
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      appointmentDate: { $gte: startDate, $lte: endDate },
      status: { $in: ["scheduled", "confirmed"] },
    })
      .populate({ path: "patientId", select: "whatsappConsent whatsappNumber communicationPreferences name" })
      .populate({ path: "doctorId", select: "name specialization" })
      .sort({ appointmentDate: 1, startTime: 1 })
      .lean();
    const eligible = appointments.filter((appointment) => hasConsent(appointment.patientId));
    const appointmentIds = eligible.map((appointment) => appointment._id);
    const logs = appointmentIds.length
      ? await WhatsAppReminderLog.find({
        tenantId: request.auth.tenantId,
        branchId: request.auth.branchId,
        appointmentId: { $in: appointmentIds },
      }).select("appointmentId reminderType status errorMessage").lean()
      : [];
    const logByReminder = new Map(logs.map((log) => [
      `${log.appointmentId}:${log.reminderType}`,
      { status: log.status, error: log.errorMessage || "" },
    ]));

    return response.status(200).json({
      appointments: eligible.map((appointment) => ({
        appointmentId: appointment.appointmentId,
        appointmentDate: appointment.appointmentDate,
        startTime: appointment.startTime,
        patientId: appointment.patientId._id,
        patientName: appointment.patientId.name,
        whatsappNumber: appointment.patientId.whatsappNumber,
        doctorName: appointment.doctorId?.name || "—",
        reminders: Object.fromEntries(REMINDER_TYPES.map((type) => [
          type,
          logByReminder.get(`${appointment._id}:${type}`) || null,
        ])),
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function getWhatsAppReminderHistory(request, response, next) {
  try {
    const logs = await WhatsAppReminderLog.find({
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
    })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate({ path: "patientId", select: "name whatsappNumber" })
      .populate({ path: "appointmentId", select: "appointmentId appointmentDate startTime" })
      .lean();
    return response.status(200).json({
      reminders: logs.map((log) => ({
        ...log,
        id: log._id.toString(),
        patientName: log.patientId?.name || "—",
        whatsappNumber: log.patientId?.whatsappNumber || "—",
        appointmentCode: log.appointmentId?.appointmentId || "—",
        appointmentDate: log.appointmentDate,
        appointmentTime: log.appointmentId?.startTime || "—",
        patientId: log.patientId?._id?.toString() || "",
        appointmentId: log.appointmentId?._id?.toString() || "",
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function sendWhatsAppReminder(request, response, next) {
  try {
    const { appointmentId, reminderType } = request.body;
    const result = await sendClinicAppointmentReminder({
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      appointmentId,
      reminderType,
    });
    return response.status(200).json({ message: "WhatsApp reminder sent.", ...result });
  } catch (error) {
    return next(error);
  }
}

export async function updateReminderStatus(request, response, next) {
  try {
    const { logId, status, whatsappMessageId, errorCode, errorMessage } = request.body;
    if (!["sent", "delivered", "read", "failed"].includes(status)) {
      return response.status(400).json({ message: "Choose a valid WhatsApp reminder status." });
    }
    const log = await WhatsAppReminderLog.findOneAndUpdate(
      {
        _id: logId,
        tenantId: request.auth.tenantId,
        branchId: request.auth.branchId,
      },
      {
        $set: {
          status,
          ...(whatsappMessageId ? { whatsappMessageId } : {}),
          ...(status === "sent" ? { sentAt: new Date() } : {}),
          ...(status === "delivered" ? { deliveredAt: new Date() } : {}),
          ...(status === "read" ? { readAt: new Date() } : {}),
          ...(status === "failed" ? {
            errorCode: String(errorCode || "DELIVERY_FAILED").slice(0, 40),
            errorMessage: String(errorMessage || "WhatsApp delivery failed").slice(0, 500),
          } : {}),
        },
      },
      { new: true, runValidators: true },
    );
    if (!log) return response.status(404).json({ message: "Reminder log not found." });
    return response.status(200).json({ log });
  } catch (error) {
    return next(error);
  }
}
