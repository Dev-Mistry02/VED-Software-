import mongoose from "mongoose";

const consultationSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment" },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
    consultationDate: { type: Date, default: Date.now, required: true, index: true },
    symptoms: { type: String, trim: true },
    diagnosis: { type: String, trim: true },
    treatmentPlan: { type: String, trim: true },
    followUpDate: { type: Date },
    status: { type: String, enum: ["pending", "in-progress", "completed"], default: "pending", index: true },
    notes: { type: String, trim: true },
  },
  { timestamps: true },
);

consultationSchema.index({ tenantId: 1, patientId: 1, consultationDate: -1 });

export default mongoose.models.Consultation || mongoose.model("Consultation", consultationSchema);