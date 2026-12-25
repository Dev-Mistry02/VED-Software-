import { Router } from "express";
import multer from "multer";
import { ownerDashboard } from "./dashboard.controller.js";
import {
  listDoctors,
  createDoctor,
  getDoctor,
  updateDoctor,
  toggleDoctorStatus,
} from "./doctors.controller.js";
import {
  listConsultations,
  createConsultation,
  updateConsultation,
} from "./consultations.controller.js";
import {
  listPrescriptions,
  createPrescription,
  updatePrescription,
} from "./prescriptions.controller.js";
import { listFollowUps, createFollowUp, updateFollowUp, retryFollowUpReminder } from "./followUps.controller.js";
import { listInvoices, createInvoice, addInvoicePayment, refundInvoicePayment } from "./clinicBilling.controller.js";
import { getClinicSettings, updateClinicSettings } from "./settings.controller.js";
import { getClinicReport } from "./reports.controller.js";
import {
  completeWhatsAppAccountConnection,
  whatsAppOverview,
  disconnectWhatsApp,
  retryWhatsAppFailedMessage,
  sendWhatsAppTestMessage,
  updateWhatsAppMemberConsent,
  whatsAppConsent,
  whatsAppMessages,
  whatsAppTemplates,
  startWhatsAppConnection,
  whatsAppConnectionOptions,
} from "./whatsapp.controller.js";
import { whatsAppSendLimiter } from "../../middleware/rateLimiter.js";
import { listAppointmentRequests, updateAppointmentRequestStatus } from "./appointmentRequests.controller.js";
import {
  listPatients,
  createPatient,
  getPatient,
  updatePatient,
  archivePatient,
  restorePatient,
} from "./patients.controller.js";
import {
  listAppointments,
  createAppointment,
  getAppointment,
  updateAppointment,
  cancelAppointment,
  checkInAppointment,
} from "./appointments.controller.js";
import {
  getEligibleAppointments,
  getWhatsAppReminderHistory,
  sendWhatsAppReminder,
  updateReminderStatus,
} from "./whatsapp.reminder.controller.js";

const router = Router();

router.get("/dashboard", ownerDashboard);
router.get("/doctors", listDoctors);
router.post("/doctors", createDoctor);
router.get("/doctors/:doctorId", getDoctor);
router.put("/doctors/:doctorId", updateDoctor);
router.patch("/doctors/:doctorId/status", toggleDoctorStatus);
router.get("/whatsapp/connection/start", startWhatsAppConnection);
router.get("/whatsapp", whatsAppOverview);
router.get("/whatsapp/connection/options", whatsAppConnectionOptions);
router.post("/whatsapp/connection/complete", completeWhatsAppAccountConnection);
router.delete("/whatsapp/connection", disconnectWhatsApp);
router.get("/whatsapp/templates", whatsAppTemplates);
router.get("/whatsapp/messages", whatsAppMessages);
router.post("/whatsapp/test", whatsAppSendLimiter, sendWhatsAppTestMessage);
router.post("/whatsapp/messages/:messageId/retry", whatsAppSendLimiter, retryWhatsAppFailedMessage);
router.get("/whatsapp/consent", whatsAppConsent);
router.patch("/whatsapp/consent/:memberId", updateWhatsAppMemberConsent);
router.get("/patients", listPatients);
router.get("/patients/search", listPatients);
router.post("/patients", createPatient);
router.get("/patients/:patientId", getPatient);
router.patch("/patients/:patientId", updatePatient);
router.put("/patients/:patientId", updatePatient);
router.patch("/patients/:patientId/restore", restorePatient);
router.delete("/patients/:patientId", archivePatient);
router.get("/appointments", listAppointments);
router.get("/appointment-requests", listAppointmentRequests);
router.patch("/appointment-requests/:requestId/status", updateAppointmentRequestStatus);
router.post("/appointments", createAppointment);
router.get("/appointments/:appointmentId", getAppointment);
router.patch("/appointments/:appointmentId", updateAppointment);
router.put("/appointments/:appointmentId", updateAppointment);
router.patch("/appointments/:appointmentId/cancel", cancelAppointment);
router.patch("/appointments/:appointmentId/check-in", checkInAppointment);
router.post("/appointments/:appointmentId/check-in", checkInAppointment);
router.get("/consultations", listConsultations);
router.post("/consultations", createConsultation);
router.put("/consultations/:consultationId", updateConsultation);
router.get("/prescriptions", listPrescriptions);
router.post("/prescriptions", createPrescription);
router.put("/prescriptions/:prescriptionId", updatePrescription);
router.get("/follow-ups", listFollowUps);
router.post("/follow-ups", createFollowUp);
router.patch("/follow-ups/:followUpId", updateFollowUp);
router.post("/follow-ups/:followUpId/reminder/retry", retryFollowUpReminder);
router.get("/billing", listInvoices);
router.post("/billing", createInvoice);
router.post("/billing/:invoiceId/payments", addInvoicePayment);
router.post("/billing/:invoiceId/refunds", refundInvoicePayment);
router.get("/settings", getClinicSettings);
router.put("/settings", updateClinicSettings);
router.get("/reports", getClinicReport);
router.get("/whatsapp/reminders/eligible", getEligibleAppointments);
router.get("/whatsapp/reminders", getWhatsAppReminderHistory);
router.post("/whatsapp/reminders/send", whatsAppSendLimiter, sendWhatsAppReminder);
router.post("/whatsapp/reminders/update-status", updateReminderStatus);

export default router;