import mongoose from "mongoose";

const whatsAppReminderLogSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment" },
    reminderType: { type: String, enum: ["24h-before", "2h-before"], required: true },
    appointmentDate: { type: Date, required: true },
    scheduledAt: { type: Date, default: Date.now, required: true },
    sentAt: { type: Date },
    deliveredAt: { type: Date },
    readAt: { type: Date },
    status: { type: String, enum: ["pending", "sent", "delivered", "read", "failed"], default: "pending", index: true },
    whatsappMessageId: { type: String },
    errorCode: { type: String },
    errorMessage: { type: String },
  },
  { timestamps: true }
);

whatsAppReminderLogSchema.index(
  { tenantId: 1, appointmentId: 1, reminderType: 1 },
  { unique: true, partialFilterExpression: { appointmentId: { $type: "objectId" } } },
);

export default mongoose.models.WhatsAppReminderLog || mongoose.model("WhatsAppReminderLog", whatsAppReminderLogSchema);