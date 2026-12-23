import mongoose from "mongoose";

const doctorSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    doctorId: { type: String, trim: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    specialization: { type: String, required: true, trim: true, maxlength: 100 },
    qualification: { type: String, trim: true, maxlength: 200 },
    phone: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    consultationFee: { type: Number, required: true, min: 0 },
    availableDays: [{ type: String, enum: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] }],
    workingHours: { type: String, trim: true }, // e.g., "09:00 - 17:00"
    appointmentDuration: { type: Number, default: 30, min: 15, max: 120 }, // in minutes
    status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
  },
  { timestamps: true },
);

doctorSchema.index({ tenantId: 1, branchId: 1, createdAt: -1 });

export default mongoose.models.Doctor || mongoose.model("Doctor", doctorSchema);