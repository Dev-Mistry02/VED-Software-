import Branch from "../../models/Branch.js";
import ClinicSettings from "../../models/ClinicSettings.js";
import { clearPublicClinicCache } from "../public/publicClinicCache.js";

const settingFields = [
  "whatsappNumber",
  "workingHours",
  "appointmentDuration",
  "defaultConsultationFee",
  "invoicePrefix",
  "reminderDefaultHours",
  "reminderAdditionalHours",
  "reminder24hTemplate",
  "reminder2hTemplate",
  "greetingTemplate",
  "followUpTemplate",
  "reminderTemplateLanguage",
  "prescriptionTemplate",
  "invoiceTemplate",
  "alertOnReminderFailure",
  "dailySummaryEnabled",
  "soundAlertsEnabled",
  "automationsPaused",
];

export async function getClinicSettings(request, response, next) {
  try {
    const [branch, settings] = await Promise.all([
      Branch.findOne({ _id: request.auth.branchId, tenantId: request.auth.tenantId, status: "active" }).lean(),
      ClinicSettings.findOne({ tenantId: request.auth.tenantId, branchId: request.auth.branchId }).lean(),
    ]);
    if (!branch) return response.status(404).json({ message: "Clinic branch not found." });
    return response.status(200).json({
      settings: {
        clinicName: branch.name,
        clinicPhone: branch.contactNumber,
        clinicEmail: branch.email,
        clinicAddress: Object.values(branch.address || {}).filter(Boolean).join(", "),
        address: branch.address || {},
        currency: branch.currency || settings?.currency || "INR",
        timezone: branch.timezone,
        ...settings,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateClinicSettings(request, response, next) {
  try {
    const { clinicName, clinicPhone, clinicEmail, address, currency, timezone } = request.body;
    const branchUpdate = {};
    if (clinicName !== undefined) branchUpdate.name = clinicName;
    if (clinicPhone !== undefined) branchUpdate.contactNumber = clinicPhone;
    if (clinicEmail !== undefined) branchUpdate.email = clinicEmail;
    if (address && typeof address === "object") branchUpdate.address = address;
    if (currency !== undefined) branchUpdate.currency = currency;
    if (timezone !== undefined) branchUpdate.timezone = timezone;

    const updates = Object.fromEntries(settingFields
      .filter((field) => field in request.body)
      .map((field) => [field, request.body[field]]));
    const [branch, settings] = await Promise.all([
      Object.keys(branchUpdate).length
        ? Branch.findOneAndUpdate(
          { _id: request.auth.branchId, tenantId: request.auth.tenantId },
          branchUpdate,
          { new: true, runValidators: true },
        ).lean()
        : Branch.findOne({ _id: request.auth.branchId, tenantId: request.auth.tenantId }).lean(),
      ClinicSettings.findOneAndUpdate(
        { tenantId: request.auth.tenantId, branchId: request.auth.branchId },
        { $set: { ...updates, ...(currency ? { currency } : {}) }, $setOnInsert: { tenantId: request.auth.tenantId, branchId: request.auth.branchId } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
      ).lean(),
    ]);
    if (!branch) return response.status(404).json({ message: "Clinic branch not found." });
    clearPublicClinicCache();
    return response.status(200).json({
      settings: {
        clinicName: branch.name,
        clinicPhone: branch.contactNumber,
        clinicEmail: branch.email,
        clinicAddress: Object.values(branch.address || {}).filter(Boolean).join(", "),
        address: branch.address || {},
        timezone: branch.timezone,
        ...settings,
      },
    });
  } catch (error) {
    return next(error);
  }
}
