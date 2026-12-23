import mongoose from "mongoose";
import Doctor from "../../models/Doctor.js";
import Patient from "../../models/Patient.js";
import Prescription from "../../models/Prescription.js";

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

async function resolveRecord(Model, key, codeKey, value, context) {
  if (!value) return null;
  const scope = { tenantId: context.tenantId, branchId: context.branchId };
  const foundByCode = await Model.findOne({ ...scope, [codeKey]: value }).select("_id").lean();
  if (foundByCode) return foundByCode;
  if (!mongoose.isValidObjectId(value)) return null;
  return Model.findOne({ ...scope, _id: value }).select("_id").lean();
}

export async function listPrescriptions(request, response, next) {
  try {
    const { q, patientId, doctorId, from, to, status } = request.query;
    const filter = { tenantId: request.auth.tenantId, branchId: request.auth.branchId };
    if (status) filter.status = status;
    if (from || to) {
      filter.consultationDate = {};
      if (from) filter.consultationDate.$gte = new Date(`${from}T00:00:00.000Z`);
      if (to) filter.consultationDate.$lte = new Date(`${to}T23:59:59.999Z`);
    }
    const patient = patientId ? await resolveRecord(Patient, "patientId", "patientId", patientId, request.auth) : null;
    const doctor = doctorId ? await resolveRecord(Doctor, "doctorId", "doctorId", doctorId, request.auth) : null;
    if (patientId && !patient) return response.status(200).json({ prescriptions: [] });
    if (doctorId && !doctor) return response.status(200).json({ prescriptions: [] });
    if (patient) filter.patientId = patient._id;
    if (doctor) filter.doctorId = doctor._id;

    let prescriptions = await Prescription.find(filter)
      .populate({ path: "patientId", select: "patientId name phone" })
      .populate({ path: "doctorId", select: "doctorId name specialization" })
      .sort({ consultationDate: -1 })
      .limit(500)
      .lean();
    if (q) {
      const expression = new RegExp(String(q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      prescriptions = prescriptions.filter((item) => (
        expression.test(item.patientId?.name || "")
        || expression.test(item.patientId?.patientId || "")
        || expression.test(item.doctorId?.name || "")
        || expression.test(item.medicineName || "")
      ));
    }
    return response.status(200).json({
      prescriptions: prescriptions.map((item) => ({
        ...item,
        id: item._id.toString(),
        patientName: item.patientId?.name || "",
        patientPhone: item.patientId?.phone || "",
        patientCode: item.patientId?.patientId || "",
        doctorName: item.doctorId?.name || "",
        doctorCode: item.doctorId?.doctorId || "",
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function createPrescription(request, response, next) {
  try {
    const context = request.auth;
    const {
      patientId, doctorId, consultationDate, date, medicineName, dosage, frequency, duration,
      instructions, beforeAfterFood, additionalNotes, medicines, status,
    } = request.body;
    const [patient, doctor] = await Promise.all([
      resolveRecord(Patient, "patientId", "patientId", patientId, context),
      resolveRecord(Doctor, "doctorId", "doctorId", doctorId, context),
    ]);
    if (!patient) invalid("Choose an existing patient.");
    if (!doctor) invalid("Choose an existing doctor.");
    const medicationList = Array.isArray(medicines) && medicines.length
      ? medicines
      : [{ medicineName, dosage, frequency, duration, instructions, beforeAfterFood }];
    if (medicationList.length > 30) invalid("A prescription may contain no more than 30 medicines.");
    const normalizedMedicines = medicationList.map((medicine) => {
      if (!String(medicine.medicineName || "").trim()) invalid("Medicine name is required for every prescription item.");
      return {
        medicineName: String(medicine.medicineName).trim(),
        dosage: medicine.dosage,
        frequency: medicine.frequency,
        duration: medicine.duration,
        instructions: medicine.instructions,
        beforeAfterFood: medicine.beforeAfterFood || "",
      };
    });
    const prescriptionDate = new Date(consultationDate || date || Date.now());
    if (Number.isNaN(prescriptionDate.getTime())) invalid("Enter a valid prescription date.");
    const prescription = await Prescription.create({
      tenantId: context.tenantId,
      branchId: context.branchId,
      patientId: patient._id,
      doctorId: doctor._id,
      consultationDate: prescriptionDate,
      medicines: normalizedMedicines,
      medicineName: normalizedMedicines[0].medicineName,
      dosage: normalizedMedicines[0].dosage,
      frequency: normalizedMedicines[0].frequency,
      duration: normalizedMedicines[0].duration,
      instructions: normalizedMedicines[0].instructions,
      beforeAfterFood: normalizedMedicines[0].beforeAfterFood,
      additionalNotes,
      status: status || "active",
    });
    return response.status(201).json({ prescription });
  } catch (error) {
    return next(error);
  }
}

export async function updatePrescription(request, response, next) {
  try {
    if (!mongoose.isValidObjectId(request.params.prescriptionId)) {
      return response.status(400).json({ message: "Choose a valid prescription." });
    }
    const allowed = ["consultationDate", "medicineName", "dosage", "frequency", "duration", "instructions", "beforeAfterFood", "additionalNotes", "status"];
    const updates = Object.fromEntries(allowed.filter((key) => key in request.body).map((key) => [key, request.body[key]]));
    if ("date" in request.body) updates.consultationDate = request.body.date;
    if ("medicines" in request.body) {
      if (!Array.isArray(request.body.medicines) || !request.body.medicines.length || request.body.medicines.length > 30) {
        invalid("Add between 1 and 30 prescription medicines.");
      }
      const medicines = request.body.medicines.map((item) => {
        if (!String(item.medicineName || "").trim()) invalid("Medicine name is required for every prescription item.");
        return { ...item, medicineName: String(item.medicineName).trim() };
      });
      updates.medicines = medicines;
      updates.medicineName = medicines[0].medicineName;
      updates.dosage = medicines[0].dosage;
      updates.frequency = medicines[0].frequency;
      updates.duration = medicines[0].duration;
      updates.instructions = medicines[0].instructions;
      updates.beforeAfterFood = medicines[0].beforeAfterFood;
    }
    const prescription = await Prescription.findOneAndUpdate(
      { _id: request.params.prescriptionId, tenantId: request.auth.tenantId, branchId: request.auth.branchId },
      updates,
      { new: true, runValidators: true },
    ).lean();
    if (!prescription) return response.status(404).json({ message: "Prescription not found." });
    return response.status(200).json({ prescription });
  } catch (error) {
    return next(error);
  }
}
