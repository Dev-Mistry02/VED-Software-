import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Patient from "../../models/Patient.js";

function patientScope(request) {
  return { tenantId: request.auth.tenantId, branchId: request.auth.branchId };
}

function patientQuery(value, request) {
  const query = patientScope(request);
  return {
    ...query,
    $or: [
      { patientId: value },
      ...(mongoose.isValidObjectId(value) ? [{ _id: value }] : []),
    ],
  };
}

function responsePatient(patient) {
  const { normalizedPhone: _normalizedPhone, ...publicPatient } = patient;
  return { ...publicPatient, id: patient._id.toString() };
}

function normalizePhone(value) {
  return value.replace(/\D/g, "");
}

export async function listPatients(request, response, next) {
  try {
    const { q, status, page = "1", pageSize = "100" } = request.query;
    const filter = patientScope(request);
    if (status && status !== "all") filter.status = status;
    if (q) {
      const expression = new RegExp(String(q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { name: expression },
        { phone: expression },
        { patientId: expression },
        { email: expression },
      ];
    }

    const limit = Math.min(Math.max(Number.parseInt(pageSize, 10) || 100, 1), 200);
    const pageNumber = Math.max(Number.parseInt(page, 10) || 1, 1);
    const [rows, total] = await Promise.all([
      Patient.find(filter).sort({ createdAt: -1 }).skip((pageNumber - 1) * limit).limit(limit).lean(),
      Patient.countDocuments(filter),
    ]);
    return response.status(200).json({
      patients: rows.map(responsePatient),
      pagination: { page: pageNumber, pageSize: limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createPatient(request, response, next) {
  try {
    const {
      name, dateOfBirth, gender, phone, whatsappNumber, email, address,
      emergencyContact, emergencyContactName, emergencyContactPhone,
      emergencyContactRelationship, bloodGroup, allergies, medicalHistory,
      whatsappConsent = false,
    } = request.body;
    if (typeof name !== "string" || !name.trim()) {
      return response.status(400).json({ message: "Patient name is required." });
    }
    if (typeof phone !== "string" || phone.replace(/\D/g, "").length < 7) {
      return response.status(400).json({ message: "Enter a valid patient phone number." });
    }
    if (typeof whatsappConsent !== "boolean") {
      return response.status(400).json({ message: "WhatsApp consent must be confirmed or declined." });
    }
    if (whatsappConsent && (typeof whatsappNumber !== "string" || !whatsappNumber.trim())) {
      return response.status(400).json({ message: "Add a WhatsApp number before recording consent." });
    }
    const scope = patientScope(request);
    const existing = await Patient.findOne({
      tenantId: scope.tenantId,
      status: { $ne: "archived" },
      $or: [
        { normalizedPhone: normalizePhone(phone) },
        { phone: phone.trim() },
      ],
    }).select("_id").lean();
    if (existing) {
      return response.status(409).json({ message: "A patient with this phone number already exists." });
    }

    const patient = await Patient.create({
      ...scope,
      patientId: `PAT-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      name: name.trim(),
      dateOfBirth: dateOfBirth || undefined,
      gender: gender || undefined,
      phone: phone.trim(),
      normalizedPhone: normalizePhone(phone),
      whatsappNumber: whatsappNumber || undefined,
      whatsappConsent,
      communicationPreferences: {
        whatsappOptIn: whatsappConsent,
        ...(whatsappConsent ? { whatsappOptInAt: new Date() } : {}),
      },
      email: email || undefined,
      address: address || undefined,
      emergencyContact: emergencyContact || {
        name: emergencyContactName || undefined,
        phone: emergencyContactPhone || undefined,
        relationship: emergencyContactRelationship || undefined,
      },
      bloodGroup: bloodGroup || undefined,
      allergies: allergies || undefined,
      medicalHistory: medicalHistory || undefined,
    });
    return response.status(201).json({ patient: responsePatient(patient.toObject()) });
  } catch (error) {
    return next(error);
  }
}

export async function getPatient(request, response, next) {
  try {
    const patient = await Patient.findOne(patientQuery(request.params.patientId, request)).lean();
    if (!patient) return response.status(404).json({ message: "Patient not found." });
    return response.status(200).json({ patient: responsePatient(patient) });
  } catch (error) {
    return next(error);
  }
}

export async function updatePatient(request, response, next) {
  try {
    const {
      name, dateOfBirth, gender, phone, whatsappNumber, email, address,
      emergencyContact, emergencyContactName, emergencyContactPhone,
      emergencyContactRelationship, bloodGroup, allergies, medicalHistory,
      whatsappConsent,
    } = request.body;
    if (name !== undefined && (typeof name !== "string" || !name.trim())) {
      return response.status(400).json({ message: "Patient name cannot be empty." });
    }
    if (phone !== undefined && (typeof phone !== "string" || phone.replace(/\D/g, "").length < 7)) {
      return response.status(400).json({ message: "Enter a valid patient phone number." });
    }
    if (whatsappConsent !== undefined && typeof whatsappConsent !== "boolean") {
      return response.status(400).json({ message: "WhatsApp consent must be confirmed or declined." });
    }
    if (whatsappConsent === true && !whatsappNumber) {
      return response.status(400).json({ message: "Add a WhatsApp number before recording consent." });
    }
    const update = {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth: dateOfBirth || null } : {}),
      ...(gender !== undefined ? { gender: gender || undefined } : {}),
      ...(phone !== undefined ? { phone: phone.trim() } : {}),
      ...(phone !== undefined ? { normalizedPhone: normalizePhone(phone) } : {}),
      ...(whatsappNumber !== undefined ? { whatsappNumber } : {}),
      ...(whatsappConsent !== undefined ? {
        whatsappConsent,
        "communicationPreferences.whatsappOptIn": whatsappConsent,
        ...(whatsappConsent
          ? { "communicationPreferences.whatsappOptInAt": new Date() }
          : {
            "communicationPreferences.whatsappOptInAt": null,
            "communicationPreferences.marketingConsent": false,
            "communicationPreferences.marketingConsentAt": null,
          }),
      } : {}),
      ...(email !== undefined ? { email } : {}),
      ...(address !== undefined ? { address } : {}),
      ...(emergencyContact !== undefined ? { emergencyContact } : {}),
      ...(emergencyContactName !== undefined || emergencyContactPhone !== undefined || emergencyContactRelationship !== undefined
        ? { emergencyContact: { name: emergencyContactName, phone: emergencyContactPhone, relationship: emergencyContactRelationship } }
        : {}),
      ...(bloodGroup !== undefined ? { bloodGroup } : {}),
      ...(allergies !== undefined ? { allergies } : {}),
      ...(medicalHistory !== undefined ? { medicalHistory } : {}),
    };
    const scope = patientScope(request);
    const current = await Patient.findOne(patientQuery(request.params.patientId, request)).select("_id").lean();
    if (!current) return response.status(404).json({ message: "Patient not found." });
    if (phone !== undefined) {
      const duplicate = await Patient.findOne({
        tenantId: scope.tenantId,
        status: { $ne: "archived" },
        _id: { $ne: current._id },
        $or: [
          { normalizedPhone: normalizePhone(phone) },
          { phone: phone.trim() },
        ],
      }).select("_id").lean();
      if (duplicate) return response.status(409).json({ message: "A patient with this phone number already exists." });
    }
    const patient = await Patient.findOneAndUpdate(
      patientQuery(request.params.patientId, request),
      update,
      { new: true, runValidators: true },
    ).lean();
    if (!patient) return response.status(404).json({ message: "Patient not found." });
    return response.status(200).json({ patient: responsePatient(patient) });
  } catch (error) {
    return next(error);
  }
}

export async function archivePatient(request, response, next) {
  try {
    const patient = await Patient.findOneAndUpdate(
      patientQuery(request.params.patientId, request),
      { status: "archived", $unset: { normalizedPhone: 1 } },
      { new: true, runValidators: true },
    ).lean();
    if (!patient) return response.status(404).json({ message: "Patient not found." });
    return response.status(200).json({ patient: responsePatient(patient) });
  } catch (error) {
    return next(error);
  }
}

export async function restorePatient(request, response, next) {
  try {
    const query = patientQuery(request.params.patientId, request);
    const current = await Patient.findOne(query).lean();
    if (!current) return response.status(404).json({ message: "Patient not found." });
    if (current.status !== "archived") {
      return response.status(409).json({ message: "Patient is already active." });
    }

    const normalizedPhone = normalizePhone(current.phone);
    const duplicate = await Patient.findOne({
      tenantId: current.tenantId,
      status: { $ne: "archived" },
      _id: { $ne: current._id },
      $or: [
        { normalizedPhone },
        { phone: current.phone.trim() },
      ],
    }).select("_id").lean();
    if (duplicate) {
      return response.status(409).json({
        message: "A patient with this phone number already exists. Update the archived patient's number before restoring.",
      });
    }

    const patient = await Patient.findOneAndUpdate(
      query,
      { status: "active", normalizedPhone },
      { new: true, runValidators: true },
    ).lean();
    if (!patient) return response.status(404).json({ message: "Patient not found." });
    return response.status(200).json({ patient: responsePatient(patient) });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({
        message: "A patient with this phone number already exists. Update the archived patient's number before restoring.",
      });
    }
    return next(error);
  }
}
