import mongoose from "mongoose";

const notificationLogSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    memberId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", index: true },
    channel: { type: String, enum: ["email", "sms", "whatsapp", "push"], required: true },
    event: { type: String, required: true },
    status: { type: String, enum: ["queued", "sent", "delivered", "read", "failed"], required: true, index: true },
    message: { type: String, trim: true, maxlength: 500 },
    recipient: { type: String, trim: true, maxlength: 25 },
    providerMessageId: { type: String, trim: true },
    providerErrorCode: { type: String, trim: true, maxlength: 40 },
    templateName: { type: String, trim: true, maxlength: 120 },
    templateLanguage: { type: String, trim: true, maxlength: 20 },
    category: { type: String, enum: ["utility", "marketing", "authentication", "unknown"] },
    retryable: { type: Boolean, default: false },
    cost: { type: Number, min: 0 },
  },
  { timestamps: true },
);

notificationLogSchema.index({ tenantId: 1, branchId: 1, status: 1, createdAt: -1 });
notificationLogSchema.index({ tenantId: 1, channel: 1, createdAt: -1 });
notificationLogSchema.index(
  { providerMessageId: 1 },
  {
    name: "providerMessageId_unique",
    unique: true,
    partialFilterExpression: { providerMessageId: { $type: "string" } },
  },
);

export default mongoose.models.NotificationLog || mongoose.model("NotificationLog", notificationLogSchema);