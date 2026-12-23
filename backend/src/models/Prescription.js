import mongoose from "mongoose";

const prescriptionSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
    consultationDate: { type: Date, default: Date.now, required: true },
    medicines: {
      type: [new mongoose.Schema({
        medicineName: { type: String, required: true, trim: true, maxlength: 120 },
        dosage: { type: String, trim: true, maxlength: 120 },
        frequency: { type: String, trim: true, maxlength: 120 },
        duration: { type: String, trim: true, maxlength: 80 },
        instructions: { type: String, trim: true, maxlength: 500 },
        beforeAfterFood: { type: String, enum: ["before-food", "after-food", "with-food", "anytime", ""] },
      }, { _id: false })],
      default: [],
    },
    medicineName: { type: String, required: true, trim: true },
    dosage: { type: String, trim: true },
    frequency: { type: String, trim: true },
    duration: { type: String, trim: true }, // e.g., "7 days", "14 days"
    instructions: { type: String, trim: true },
    beforeAfterFood: { type: String, enum: ["before-food", "after-food", "with-food", "anytime", ""] },
    additionalNotes: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["active", "completed", "discontinued"], default: "active", index: true },
  },
  { timestamps: true },
);

prescriptionSchema.index({ tenantId: 1, patientId: 1, createdAt: -1 });

export default mongoose.models.Prescription || mongoose.model("Prescription", prescriptionSchema);