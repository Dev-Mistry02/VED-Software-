import mongoose from "mongoose";

const appointmentRequestSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", index: true },
    requestCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 25 },
    email: { type: String, lowercase: true, trim: true, maxlength: 254 },
    appointmentType: { type: String, enum: ["consultation", "follow-up", "check-up", "procedure", "telehealth"], required: true },
    preferredDate: { type: Date },
    preferredPeriod: { type: String, enum: ["morning", "afternoon", "evening"] },
    contactConsentAt: { type: Date, required: true },
    status: { type: String, enum: ["pending", "contacted", "scheduled", "closed"], default: "pending", index: true },
  },
  { timestamps: true },
);

appointmentRequestSchema.index({ tenantId: 1, branchId: 1, status: 1, createdAt: -1 });

export default mongoose.models.AppointmentRequest || mongoose.model("AppointmentRequest", appointmentRequestSchema);
