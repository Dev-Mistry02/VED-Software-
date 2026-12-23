import mongoose from "mongoose";

const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, index: true },
    ownerEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    ownerPhone: { type: String, required: true, trim: true },
    clinicSetupCompletedAt: { type: Date },
    business: {
      type: new mongoose.Schema(
        {
          currency: { type: String },
          timezone: { type: String },
        },
        { _id: false },
      ),
    },
    logo: {
      data: { type: Buffer },
      contentType: { type: String, enum: ["image/png", "image/jpeg", "image/webp"] },
      originalName: { type: String, maxlength: 180 },
    },
    legalAcceptance: {
      termsAcceptedAt: { type: Date },
      privacyAcceptedAt: { type: Date },
      termsVersion: { type: String },
      privacyVersion: { type: String },
    },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
  },
  { timestamps: true },
);

export default mongoose.models.Tenant || mongoose.model("Tenant", tenantSchema);