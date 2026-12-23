import mongoose from "mongoose";
import Branch from "../../models/Branch.js";
import Tenant from "../../models/Tenant.js";
import { clearPublicClinicCache } from "../public/publicClinicCache.js";

const currencies = new Set(["INR", "USD", "GBP", "EUR", "AED"]);

function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function requiredString(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    invalid(`${label} is required and must be no longer than ${maxLength} characters.`);
  }
  return value.trim();
}

export async function setupClinic(request, response, next) {
  try {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? request.body : {};
    const clinicName = requiredString(body.clinicName, "Clinic name", 120);
    const clinicPhone = requiredString(body.clinicPhone, "Clinic phone", 25);
    const clinicEmail = requiredString(body.clinicEmail, "Clinic email", 254).toLowerCase();
    const address = body.address || {};
    const street = requiredString(address.street, "Street address", 180);
    const city = requiredString(address.city, "City", 100);
    const state = requiredString(address.state, "State", 100);
    const pinCode = requiredString(address.pinCode, "PIN code", 10);
    const currency = requiredString(body.currency || "INR", "Currency", 3).toUpperCase();
    const timezone = requiredString(body.timezone || "Asia/Kolkata", "Timezone", 64);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clinicEmail)) invalid("Enter a valid clinic email.");
    const phoneDigits = clinicPhone.replace(/\D/g, "");
    if (phoneDigits.length < 7 || phoneDigits.length > 15) invalid("Enter a valid clinic phone number.");
    if (!currencies.has(currency)) invalid("Choose a supported clinic currency.");
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    } catch {
      invalid("Enter a valid clinic timezone.");
    }

    const session = await mongoose.startSession();
    let clinicBranch;
    try {
      await session.withTransaction(async () => {
        if (await Branch.exists({ status: "active" }).session(session)) {
          invalid("Clinic setup has already been completed.", 409);
        }

        const tenants = await Tenant.find().limit(2).session(session);
        let tenant = tenants.length === 1 ? tenants[0] : null;
        if (tenants.length > 1) {
          invalid("Multiple clinic workspaces exist. Contact your administrator to configure a branch.", 409);
        }

        if (!tenant) {
          tenant = new Tenant({
            name: clinicName,
            slug: "clinic-workspace",
            ownerEmail: clinicEmail,
            ownerPhone: clinicPhone,
            clinicSetupCompletedAt: new Date(),
          });
          await tenant.save({ session });
        } else {
          const claim = await Tenant.updateOne(
            { _id: tenant._id, clinicSetupCompletedAt: { $exists: false } },
            { $set: { clinicSetupCompletedAt: new Date() } },
            { session },
          );
          if (claim.modifiedCount !== 1) {
            invalid("Clinic setup has already been completed.", 409);
          }
        }

        const [createdBranch] = await Branch.create([{
          tenantId: tenant._id,
          name: clinicName,
          contactNumber: clinicPhone,
          email: clinicEmail,
          address: { street, city, state, pinCode },
          currency,
          timezone,
          isPrimary: true,
        }], { session });
        clinicBranch = createdBranch;
      });
    } finally {
      await session.endSession();
    }

    clearPublicClinicCache();
    return response.status(201).json({
      clinic: { id: clinicBranch._id.toString(), name: clinicBranch.name },
    });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ message: "Clinic setup has already been completed." });
    }
    return next(error);
  }
}
