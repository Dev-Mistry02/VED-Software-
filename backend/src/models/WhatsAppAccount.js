import mongoose from "mongoose";

const whatsAppAccountSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, unique: true },
    phoneNumberId: { type: String, required: true, trim: true },
    businessAccountId: { type: String, required: true, trim: true },
    displayPhoneNumber: { type: String, trim: true },
    verifiedName: { type: String, trim: true },
    encryptedAccessToken: { type: String, select: false },
    status: { type: String, enum: ["connected", "error", "disconnected"], default: "connected" },
    lastCheckedAt: { type: Date },
  },
  { timestamps: true },
);

export default mongoose.models.WhatsAppAccount || mongoose.model("WhatsAppAccount", whatsAppAccountSchema);
