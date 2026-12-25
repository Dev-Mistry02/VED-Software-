import mongoose from "mongoose";

const followUpSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor" },
    consultationId: { type: mongoose.Schema.Types.ObjectId, ref: "Consultation" },
    appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment" },
    followUpDate: { type: Date, required: true, index: true },
    notes: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["pending", "scheduled", "completed", "cancelled"], default: "pending", index: true },
    whatsappReminderEnabled: { type: Boolean, default: false },
    patientName: { type: String, trim: true, maxlength: 120 },
    whatsappNumber: { type: String, trim: true, maxlength: 25 },
    whatsappConsent: { type: Boolean, default: false },
    reminderStatus: { type: String, enum: ["pending", "sending", "sent", "failed"], default: "pending", index: true },
    reminderSentAt: { type: Date },
    reminderAttemptAt: { type: Date },
    reminderErrorCode: { type: String, trim: true, maxlength: 40 },
    reminderErrorMessage: { type: String, trim: true, maxlength: 500 },
    whatsappMessageId: { type: String, trim: true, maxlength: 120 },
  },
  { timestamps: true },
);

followUpSchema.index({ tenantId: 1, branchId: 1, followUpDate: 1, status: 1 });

export default mongoose.models.FollowUp || mongoose.model("FollowUp", followUpSchema);
