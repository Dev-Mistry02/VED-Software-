import mongoose from "mongoose";

const invoiceSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", required: true, index: true },
    invoiceId: { type: String, trim: true, unique: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: "Patient", required: true, index: true },
    appointmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment" },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor" },
    consultationDate: { type: Date, default: Date.now, required: true },
    consultationFee: { type: Number, required: true, min: 0 },
    treatmentCharges: { type: Number, default: 0, min: 0 },
    medicineCharges: { type: Number, default: 0, min: 0 },
    otherCharges: { type: Number, default: 0, min: 0 },
    items: {
      type: [new mongoose.Schema({
        description: { type: String, required: true, trim: true, maxlength: 160 },
        quantity: { type: Number, required: true, min: 1 },
        unitPrice: { type: Number, required: true, min: 0 },
        amount: { type: Number, required: true, min: 0 },
      }, { _id: false })],
      default: [],
    },
    additionalServices: {
      type: [new mongoose.Schema({
        serviceName: { type: String, trim: true },
        amount: { type: Number, min: 0 },
      }, { _id: false })],
      default: undefined,
    },
    discount: { type: Number, default: 0, min: 0 },
    tax: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ["unpaid", "partially-paid", "paid", "refunded", "cancelled"], default: "unpaid", index: true },
    paymentMethod: { type: String, enum: ["cash", "upi", "card", "bank-transfer", "other"] },
    paymentDate: { type: Date },
    transactionId: { type: String },
    payments: {
      type: [new mongoose.Schema({
        amount: { type: Number, required: true, min: 0 },
        method: { type: String, enum: ["cash", "upi", "card", "bank-transfer", "other", "refund"], required: true },
        status: { type: String, enum: ["paid", "refunded"], default: "paid" },
        reference: { type: String, trim: true },
        paidAt: { type: Date, default: Date.now },
      }, { timestamps: true })],
      default: [],
    },
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

invoiceSchema.index({ tenantId: 1, patientId: 1, status: 1 });

export default mongoose.models.Invoice || mongoose.model("Invoice", invoiceSchema);