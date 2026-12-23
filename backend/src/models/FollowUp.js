import mongoose from "mongoose";

const followUpSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor" },
    consultationId: { type: mongoose.Schema.Types.ObjectId, ref: "Consultation" },
    appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment" },
    followUpDate: { type: Date, required: true, index: true },
    notes: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["scheduled", "completed", "cancelled"], default: "scheduled", index: true },
  },
  { timestamps: true },
);

followUpSchema.index({ tenantId: 1, branchId: 1, followUpDate: 1, status: 1 });

export default mongoose.models.FollowUp || mongoose.model("FollowUp", followUpSchema);
