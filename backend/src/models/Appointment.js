import mongoose from "mongoose";

const appointmentTypeOptions = ["consultation", "follow-up", "check-up", "procedure", "telehealth"];
const appointmentStatusOptions = ["scheduled", "confirmed", "checked-in", "in-consultation", "completed", "cancelled", "no-show"];

const appointmentSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    appointmentId: { type: String, trim: true, unique: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
    appointmentDate: { type: Date, required: true, index: true },
    startTime: { type: String, required: true }, // e.g., "09:00"
    endTime: { type: String, required: true }, // e.g., "09:30"
    appointmentType: { type: String, enum: appointmentTypeOptions, default: "consultation" },
    reasonForVisit: { type: String, trim: true },
    status: { type: String, enum: appointmentStatusOptions, default: "scheduled", index: true },
    notes: { type: String, trim: true },
  },
  { timestamps: true },
);

// Index to prevent overlapping appointments for the same doctor
appointmentSchema.index({ tenantId: 1, branchId: 1, doctorId: 1, appointmentDate: 1, status: 1 });

export default mongoose.models.Appointment || mongoose.model("Appointment", appointmentSchema);