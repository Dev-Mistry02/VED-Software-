import mongoose from "mongoose";

const whatsAppOAuthSessionSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    stateHash: { type: String, required: true, unique: true },
    encryptedAccessToken: { type: String, select: false },
    accounts: [{
      businessAccountId: { type: String, required: true },
      businessName: { type: String },
      phoneNumbers: [{
        phoneNumberId: { type: String, required: true },
        displayPhoneNumber: { type: String },
        verifiedName: { type: String },
        qualityRating: { type: String },
      }],
    }],
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export default mongoose.models.WhatsAppOAuthSession
  || mongoose.model("WhatsAppOAuthSession", whatsAppOAuthSessionSchema);
