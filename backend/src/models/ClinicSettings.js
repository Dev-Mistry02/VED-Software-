import mongoose from "mongoose";

const clinicSettingsSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, unique: true, index: true },
    whatsappNumber: { type: String, trim: true, maxlength: 25 },
    workingHours: { type: String, trim: true, maxlength: 120 },
    appointmentDuration: { type: Number, min: 5, max: 240, default: 30 },
    defaultConsultationFee: { type: Number, min: 0, default: 0 },
    invoicePrefix: { type: String, trim: true, maxlength: 12, default: "INV" },
    currency: { type: String, trim: true, uppercase: true, default: "INR" },
    reminderDefaultHours: { type: Number, min: 1, max: 168, default: 24 },
    reminderAdditionalHours: { type: Number, min: 0, max: 168, default: 2 },
    reminder24hTemplate: { type: String, trim: true, maxlength: 120 },
    reminder2hTemplate: { type: String, trim: true, maxlength: 120 },
    greetingTemplate: { type: String, trim: true, maxlength: 120 },
    followUpTemplate: { type: String, trim: true, maxlength: 120 },
    reminderTemplateLanguage: { type: String, trim: true, maxlength: 20, default: "en" },
    prescriptionTemplate: { type: String, trim: true, maxlength: 5000 },
    invoiceTemplate: { type: String, trim: true, maxlength: 5000 },
    alertOnReminderFailure: { type: Boolean, default: true },
    dailySummaryEnabled: { type: Boolean, default: true },
    soundAlertsEnabled: { type: Boolean, default: false },
    automationsPaused: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export default mongoose.models.ClinicSettings || mongoose.model("ClinicSettings", clinicSettingsSchema);
