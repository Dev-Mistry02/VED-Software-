import { randomUUID } from "node:crypto";
import Doctor from "../../models/Doctor.js";
import mongoose from "mongoose";

function scopedDoctorQuery(value, request) {
  return {
    tenantId: request.auth.tenantId,
    branchId: request.auth.branchId,
    $or: [
      { doctorId: value },
      ...(mongoose.isValidObjectId(value) ? [{ _id: value }] : []),
    ],
  };
}

export async function listDoctors(request, response, next) {
  try {
    const { q, status } = request.query;
    const filter = {
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      ...(status && status !== "all" ? { status } : {}),
    };

    if (q) {
      const expression = new RegExp(String(q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { name: expression },
        { specialization: expression },
        { doctorId: expression },
      ];
    }

    const doctors = await Doctor.find(filter)
      .select("doctorId name specialization qualification phone email consultationFee availableDays workingHours status")
      .sort({ name: 1 })
      .lean();

    return response.status(200).json({
      doctors: doctors.map((doctor) => ({
        ...doctor,
        id: doctor._id.toString(),
      })),
    });
  } catch (error) {
    return next(error);
  }
}

export async function createDoctor(request, response, next) {
  try {
    const { doctorId, name, specialization, qualification, phone, email, consultationFee, availableDays, workingHours, appointmentDuration } = request.body;
    if (!name?.trim() || !specialization?.trim() || !phone?.trim()) {
      return response.status(400).json({ message: "Name, specialization and phone are required." });
    }
    const existingByDoctorId = doctorId
      ? await Doctor.findOne({ tenantId: request.auth.tenantId, branchId: request.auth.branchId, doctorId })
      : null;
    if (existingByDoctorId) {
      return response.status(400).json({ message: "A doctor with this Doctor ID already exists." });
    }

    const existingByPhone = await Doctor.findOne({ tenantId: request.auth.tenantId, branchId: request.auth.branchId, phone });
    if (existingByPhone) {
      return response.status(400).json({ message: "A doctor with this phone number already exists." });
    }

    const doctor = new Doctor({
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      doctorId: doctorId?.trim() || `DR-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      name,
      specialization,
      qualification,
      phone,
      email,
      consultationFee: Number(consultationFee || 0),
      availableDays: availableDays || ["monday", "tuesday", "wednesday", "thursday", "friday"],
      workingHours: workingHours || "09:00 - 17:00",
      appointmentDuration: Number(appointmentDuration || 30),
    });

    await doctor.save();

    return response.status(201).json({
      doctor: {
        id: doctor._id,
        doctorId: doctor.doctorId,
        name: doctor.name,
        specialization: doctor.specialization,
        qualification: doctor.qualification,
        phone: doctor.phone,
        email: doctor.email,
        consultationFee: doctor.consultationFee,
        availableDays: doctor.availableDays,
        workingHours: doctor.workingHours,
        appointmentDuration: doctor.appointmentDuration,
        status: doctor.status,
      }
    });
  } catch (error) {
    return next(error);
  }
}

export async function getDoctor(request, response, next) {
  try {
    const doctor = await Doctor.findOne(scopedDoctorQuery(request.params.doctorId, request))
      .lean();

    if (!doctor) {
      return response.status(404).json({ message: "Doctor not found." });
    }

    return response.status(200).json({ doctor });
  } catch (error) {
    return next(error);
  }
}

export async function updateDoctor(request, response, next) {
  try {
    const { doctorId, name, specialization, qualification, phone, email, consultationFee, availableDays, workingHours, appointmentDuration } = request.body;
    const existing = await Doctor.findOne(scopedDoctorQuery(request.params.doctorId, request))
      .lean();
    if (!existing) return response.status(404).json({ message: "Doctor not found." });

    const updates = {
      doctorId,
      name,
      specialization,
      qualification,
      phone,
      email,
      consultationFee,
      availableDays: availableDays || ["monday", "tuesday", "wednesday", "thursday", "friday"],
      workingHours: workingHours || "09:00 - 17:00",
      appointmentDuration: appointmentDuration || 30,
    };
    const doctor = await Doctor.findOneAndUpdate(
      { _id: existing._id, tenantId: request.auth.tenantId, branchId: request.auth.branchId },
      updates,
      { new: true, runValidators: true },
    ).lean();
    if (!doctor) {
      return response.status(404).json({ message: "Doctor not found." });
    }

    return response.status(200).json({ doctor });
  } catch (error) {
    return next(error);
  }
}

export async function toggleDoctorStatus(request, response, next) {
  try {
    const doctor = await Doctor.findOneAndUpdate(
      scopedDoctorQuery(request.params.doctorId, request),
      { status: request.body.status === "activate" ? "active" : "inactive" },
      { new: true }
    ).lean();

    if (!doctor) {
      return response.status(404).json({ message: "Doctor not found." });
    }

    return response.status(200).json({ doctor });
  } catch (error) {
    return next(error);
  }
}