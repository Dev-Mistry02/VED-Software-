import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import ClinicSettings from "../../models/ClinicSettings.js";
import AppointmentRequest from "../../models/AppointmentRequest.js";
import Patient from "../../models/Patient.js";
import { findActiveClinicBranch } from "../../utils/clinicBranch.js";
import { dateKeyInTimezone } from "../../utils/timezone.js";
import { emitNewAppointmentRequest } from "../../socket.js";
import { publicClinicCache, setPublicClinicCache } from "./publicClinicCache.js";

const appointmentTypes = new Set(["consultation", "follow-up", "check-up", "procedure", "telehealth"]);
const preferredPeriods = new Set(["morning", "afternoon", "evening"]);
function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

async function findPublicBranch() {
  const branch = await findActiveClinicBranch().lean();
  if (!branch) {
    const error = new Error("VED Clinic is not available right now.");
    error.status = 503;
    throw error;
  }
  return branch;
}

function parsePreferredDate(value, timezone) {
  if (!value) return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid("Choose a valid preferred date.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid("Choose a valid preferred date.");
  if (value < dateKeyInTimezone(new Date(), timezone || "UTC")) invalid("Preferred date cannot be in the past.");
  return date;
}

async function saveRequesterAsPatient(branch, { name, phone, email, whatsappOptIn }) {
  const normalizedPhone = phone.replace(/\D/g, "");
  const patientFilter = {
    tenantId: branch.tenantId,
    $or: [{ normalizedPhone }, { phone }],
  };
  const existingPatient = await Patient.findOne(patientFilter).select("_id").lean();
  if (existingPatient) {
    await Patient.updateOne(
      { _id: existingPatient._id },
      {
        $set: {
          name,
          phone,
          normalizedPhone,
          whatsappNumber: phone,
          whatsappConsent: whatsappOptIn,
          "communicationPreferences.whatsappOptIn": whatsappOptIn,
          "communicationPreferences.whatsappOptInAt": whatsappOptIn ? new Date() : null,
          ...(email ? { email } : {}),
        },
      },
    );
    return existingPatient._id;
  }

  try {
    const patient = await Patient.create({
      tenantId: branch.tenantId,
      branchId: branch._id,
      patientId: `PAT-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      name,
      phone,
      normalizedPhone,
      whatsappNumber: phone,
      whatsappConsent: whatsappOptIn,
      communicationPreferences: {
        whatsappOptIn,
        ...(whatsappOptIn ? { whatsappOptInAt: new Date() } : {}),
        transactionalNotifications: true,
      },
      ...(email ? { email } : {}),
    });
    return patient._id;
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const patientCreatedConcurrently = await Patient.findOne(patientFilter).select("_id").lean();
    if (!patientCreatedConcurrently) throw error;
    await Patient.updateOne(
      { _id: patientCreatedConcurrently._id },
      {
        $set: {
          name,
          phone,
          normalizedPhone,
          whatsappNumber: phone,
          whatsappConsent: whatsappOptIn,
          "communicationPreferences.whatsappOptIn": whatsappOptIn,
          "communicationPreferences.whatsappOptInAt": whatsappOptIn ? new Date() : null,
          ...(email ? { email } : {}),
        },
      },
    );
    return patientCreatedConcurrently._id;
  }
}

export async function getPublicClinic(_request, response, next) {
  try {
    if (publicClinicCache?.expiresAt > Date.now()) {
      response.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=300");
      return response.status(200).json(publicClinicCache.data);
    }
    const branch = await findPublicBranch();
    const settings = await ClinicSettings.findOne({ tenantId: branch.tenantId, branchId: branch._id })
      .select("workingHours")
      .lean();
    const data = {
      clinic: {
        name: branch.name,
        phone: branch.contactNumber,
        email: branch.email,
        address: branch.address,
        timezone: branch.timezone,
        workingHours: settings?.workingHours || "",
      },
    };
    setPublicClinicCache(data);
    response.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=300");
    return response.status(200).json(data);
  } catch (error) {
    return next(error);
  }
}

export async function createPublicAppointmentRequest(request, response, next) {
  try {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? request.body : {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const appointmentType = body.appointmentType;
    const preferredPeriod = body.preferredPeriod || undefined;
    const whatsappOptIn = body.whatsappOptIn !== false;

    if (!name || name.length > 120) invalid("Enter your name (up to 120 characters).");
    const phoneDigits = phone.replace(/\D/g, "");
    if (phoneDigits.length < 7 || phoneDigits.length > 15 || phone.length > 25) invalid("Enter a valid phone number.");
    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) invalid("Enter a valid email address.");
    if (!appointmentTypes.has(appointmentType)) invalid("Choose an appointment type.");
    if (preferredPeriod && !preferredPeriods.has(preferredPeriod)) invalid("Choose a valid preferred time.");

    const branch = await findPublicBranch();
    const preferredDate = parsePreferredDate(body.preferredDate, branch.timezone);
    const patientId = await saveRequesterAsPatient(branch, { name, phone, email, whatsappOptIn });
    const appointmentRequest = await AppointmentRequest.create({
      tenantId: branch.tenantId,
      branchId: branch._id,
      patientId,
      requestCode: `REQ-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      name,
      phone,
      ...(email ? { email } : {}),
      appointmentType,
      ...(preferredDate ? { preferredDate } : {}),
      ...(preferredPeriod ? { preferredPeriod } : {}),
      contactConsentAt: new Date(),
    });
    emitNewAppointmentRequest();
    if (env.n8nAppointmentWebhookUrl) {
      try {
        await fetch(env.n8nAppointmentWebhookUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name,
            phone,
            requestCode: appointmentRequest.requestCode,
            appointmentType,
            preferredDate: preferredDate?.toISOString() || null,
            preferredPeriod: preferredPeriod || "",
          }),
          signal: AbortSignal.timeout(5000),
        });
      } catch {
        // The appointment request is saved even if the automation webhook is unavailable.
      }
    }
    return response.status(201).json({
      message: "Your appointment request has been sent. The clinic will contact you to confirm a time.",
      requestCode: appointmentRequest.requestCode,
    });
  } catch (error) {
    return next(error);
  }
}
