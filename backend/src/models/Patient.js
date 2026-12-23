import mongoose from "mongoose";

const patientSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    patientId: { type: String, trim: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    dateOfBirth: { type: Date },
    gender: { type: String, enum: ["female", "male", "non-binary", "prefer-not-to-say"] },
    phone: { type: String, required: true, trim: true },
    normalizedPhone: { type: String, trim: true, select: false },
    whatsappNumber: { type: String, trim: true },
    whatsappConsent: { type: Boolean, default: false },
    communicationPreferences: {
      whatsappOptIn: { type: Boolean, default: false },
      whatsappOptInAt: { type: Date },
      transactionalNotifications: { type: Boolean, default: true },
      marketingConsent: { type: Boolean, default: false },
      marketingConsentAt: { type: Date },
    },
    email: { type: String, lowercase: true, trim: true },
    address: { type: String, trim: true, maxlength: 500 },
    emergencyContact: {
      name: { type: String, trim: true, maxlength: 120 },
      phone: { type: String, trim: true, maxlength: 25 },
      relationship: { type: String, trim: true, maxlength: 60 },
    },
    bloodGroup: { type: String, trim: true },
    allergies: { type: String, trim: true },
    medicalHistory: { type: String, trim: true },
    registrationDate: { type: Date, default: Date.now },
    status: { type: String, enum: ["active", "archived"], default: "active", index: true },
    lastConsultationAt: { type: Date },
    totalAppointments: { type: Number, default: 0 },
    totalVisits: { type: Number, default: 0 },
  },
  { timestamps: true },
);

patientSchema.index({ tenantId: 1, branchId: 1, createdAt: -1 });
patientSchema.index(
  { tenantId: 1, normalizedPhone: 1 },
  { unique: true, partialFilterExpression: { normalizedPhone: { $type: "string" } } },
);

export default mongoose.models.Patient || mongoose.model("Patient", patientSchema);