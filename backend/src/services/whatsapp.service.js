import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import Patient from "../models/Patient.js";
import NotificationLog from "../models/NotificationLog.js";
import Tenant from "../models/Tenant.js";
import WhatsAppAccount from "../models/WhatsAppAccount.js";
import WhatsAppOAuthSession from "../models/WhatsAppOAuthSession.js";
import WhatsAppReminderLog from "../models/WhatsAppReminderLog.js";
import ClinicSettings from "../models/ClinicSettings.js";

const RETRYABLE_META_CODES = new Set(["2", "4", "80007", "130429", "131016"]);
const MESSAGE_STATUSES = new Set(["queued", "sent", "delivered", "read", "failed"]);

function failure(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function graphVersion() {
  if (!/^v\d+\.\d+$/.test(env.whatsappGraphApiVersion)) {
    failure("WhatsApp Graph API version is invalid in server configuration.", 503);
  }
  return env.whatsappGraphApiVersion;
}

function encryptionKey() {
  if (!env.whatsappEncryptionKey || !/^[a-f\d]{64}$/i.test(env.whatsappEncryptionKey)) {
    failure("WhatsApp token encryption is not configured. Contact the system administrator.", 503);
  }
  return Buffer.from(env.whatsappEncryptionKey, "hex");
}

function encryptToken(token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}.${cipher.getAuthTag().toString("hex")}.${ciphertext.toString("hex")}`;
}

function decryptToken(encrypted) {
  const [ivHex, tagHex, ciphertextHex] = encrypted.split(".");
  if (!ivHex || !tagHex || !ciphertextHex) failure("Stored WhatsApp credentials cannot be read.", 503);
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    failure("Stored WhatsApp credentials cannot be decrypted. Contact the system administrator.", 503);
  }
}

function publicAccount(account) {
  return account ? {
    connected: account.status === "connected",
    status: account.status,
    phoneNumberId: account.phoneNumberId,
    businessAccountId: account.businessAccountId,
    displayPhoneNumber: account.displayPhoneNumber || "",
    verifiedName: account.verifiedName || "",
    lastCheckedAt: account.lastCheckedAt || null,
  } : {
    connected: false,
    status: "not_connected",
    phoneNumberId: "",
    businessAccountId: "",
    displayPhoneNumber: "",
    verifiedName: "",
    lastCheckedAt: null,
  };
}

function graphUrl(path, params = {}) {
  const url = new URL(`https://graph.facebook.com/${graphVersion()}/${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url;
}

function normalizeWhatsAppRecipient(recipient) {
  let digits = String(recipient || "").replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits;
}

async function graphRequest(path, token, { method = "GET", body, params } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(graphUrl(path, params), {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = result?.error?.code ? String(result.error.code) : "";
      const status = response.status === 401 || response.status === 403 ? 400 : 502;
      const error = new Error(
        status === 400
          ? "WhatsApp rejected these credentials or permissions. Verify the token and account access."
          : "WhatsApp could not complete the request. Check the account and try again.",
      );
      error.status = status;
      error.providerCode = code;
      error.retryable = RETRYABLE_META_CODES.has(code);
      throw error;
    }
    return result;
  } catch (error) {
    if (error.status) throw error;
    const requestError = new Error(error.name === "AbortError"
      ? "The WhatsApp request timed out. Try again shortly."
      : "Unable to reach WhatsApp. Check the connection and try again.");
    requestError.status = 502;
    requestError.retryable = error.name === "AbortError";
    throw requestError;
  } finally {
    clearTimeout(timeout);
  }
}

function accountToken(account) {
  if (!account) failure("Connect a WhatsApp Business account first.", 409);
  if (account.status !== "connected" || !account.encryptedAccessToken) {
    failure("The WhatsApp Business account is disconnected. Reconnect it in Settings.", 409);
  }
  return decryptToken(account.encryptedAccessToken);
}

function oauthConfig() {
  if (!env.whatsappAppId || !env.whatsappAppSecret || !env.whatsappOAuthRedirectUri) {
    failure("WhatsApp Business OAuth is not configured. Contact the system administrator.", 503);
  }
  if (!/^\d+$/.test(env.whatsappAppId)) {
    failure("WhatsApp App ID is invalid in server configuration.", 503);
  }
  if (!/^[a-f\d]{32}$/i.test(env.whatsappAppSecret)) {
    failure("WhatsApp App Secret is invalid in server configuration.", 503);
  }
  let redirectUri;
  try {
    redirectUri = new URL(env.whatsappOAuthRedirectUri);
  } catch {
    failure("WhatsApp OAuth callback URL is invalid in server configuration.", 503);
  }
  if (!["https:", ...(redirectUri.hostname === "localhost" ? ["http:"] : [])].includes(redirectUri.protocol)) {
    failure("WhatsApp OAuth callback URL must use HTTPS.", 503);
  }
  return { redirectUri: redirectUri.toString() };
}

async function validateWhatsAppApp() {
  oauthConfig();
  const url = graphUrl("oauth/access_token", {
    client_id: env.whatsappAppId,
    client_secret: env.whatsappAppSecret,
    grant_type: "client_credentials",
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { redirect: "error", signal: controller.signal });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.access_token !== "string") {
      const code = result?.error?.code ? String(result.error.code) : "";
      if (code === "190") {
        failure("The Meta App ID or App Secret is invalid. Update the WhatsApp app credentials.", 503);
      }
      if (code === "101" || code === "104") {
        failure("The Meta app is not active. Activate it or use a valid app in Meta Developer Dashboard.", 503);
      }
      failure("Meta could not verify the WhatsApp app. Check the app status and credentials.", 503);
    }
  } catch (error) {
    if (error.status) throw error;
    failure(error.name === "AbortError"
      ? "Meta app verification timed out. Try connecting again."
      : "Unable to reach Meta while verifying the WhatsApp app.", 502);
  } finally {
    clearTimeout(timeout);
  }
}

export async function createWhatsAppOAuthUrl(tenantId) {
  const { redirectUri } = oauthConfig();
  await validateWhatsAppApp();
  const state = randomBytes(32).toString("hex");
  await WhatsAppOAuthSession.create({
    tenantId: new mongoose.Types.ObjectId(tenantId),
    stateHash: createHash("sha256").update(state).digest("hex"),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  const url = new URL(`https://www.facebook.com/${graphVersion()}/dialog/oauth`);
  url.searchParams.set("client_id", env.whatsappAppId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "business_management,whatsapp_business_management,whatsapp_business_messaging");
  return { authorizationUrl: url.toString() };
}

async function exchangeOAuthCode(code) {
  const { redirectUri } = oauthConfig();
  const url = graphUrl("oauth/access_token", {
    client_id: env.whatsappAppId,
    client_secret: env.whatsappAppSecret,
    redirect_uri: redirectUri,
    code,
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { redirect: "error", signal: controller.signal });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.access_token !== "string") {
      failure("Meta could not complete WhatsApp authorization. Restart the account connection.", 400);
    }
    return result.access_token;
  } catch (error) {
    if (error.status) throw error;
    failure(error.name === "AbortError"
      ? "Meta authorization timed out. Try connecting again."
      : "Unable to complete Meta authorization. Try connecting again.", 502);
  } finally {
    clearTimeout(timeout);
  }
}

export async function completeWhatsAppOAuthCallback({ code, state }) {
  if (typeof code !== "string" || code.length > 4096 || typeof state !== "string" || !/^[a-f\d]{64}$/i.test(state)) {
    failure("WhatsApp authorization was cancelled or invalid.", 400);
  }
  oauthConfig();
  const stateHash = createHash("sha256").update(state).digest("hex");
  const pending = await WhatsAppOAuthSession.findOneAndDelete({
    stateHash,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!pending) failure("WhatsApp authorization expired. Start the connection again.", 400);

  const accessToken = await exchangeOAuthCode(code);
  const result = await graphRequest("me/businesses", accessToken, {
    params: {
      fields: "id,name,owned_whatsapp_business_accounts{id,name,phone_numbers{id,display_phone_number,verified_name,quality_rating}}",
      limit: 100,
    },
  });
  const accounts = (result.data || []).flatMap((business) => (
    business.owned_whatsapp_business_accounts?.data || []
  ).map((account) => ({
    businessAccountId: String(account.id),
    businessName: account.name || business.name || "",
    phoneNumbers: (account.phone_numbers?.data || []).map((phone) => ({
      phoneNumberId: String(phone.id),
      displayPhoneNumber: phone.display_phone_number || "",
      verifiedName: phone.verified_name || "",
      qualityRating: phone.quality_rating || "",
    })),
  })).filter((account) => account.phoneNumbers.length));
  if (!accounts.length) {
    failure("No WhatsApp Business numbers were found for this Meta account. Check its business permissions and try again.", 403);
  }
  await WhatsAppOAuthSession.create({
    tenantId: pending.tenantId,
    stateHash,
    encryptedAccessToken: encryptToken(accessToken),
    accounts,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  return { status: "choose_account" };
}

export async function getWhatsAppConnectionOptions(tenantId) {
  const options = await WhatsAppOAuthSession.findOne({
    tenantId,
    expiresAt: { $gt: new Date() },
    encryptedAccessToken: { $exists: true },
  }).select("accounts expiresAt").lean();
  return {
    accounts: options?.accounts || [],
    expiresAt: options?.expiresAt || null,
  };
}

export async function completeWhatsAppConnection({ tenantId, businessAccountId, phoneNumberId }) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const pending = await WhatsAppOAuthSession.findOne({
    tenantId: tenantObjectId,
    expiresAt: { $gt: new Date() },
    encryptedAccessToken: { $exists: true },
  }).select("+encryptedAccessToken accounts").lean();
  if (!pending) failure("WhatsApp account selection expired. Connect to Meta again.", 409);
  const accountOption = pending.accounts.find((account) => account.businessAccountId === businessAccountId);
  const phoneOption = accountOption?.phoneNumbers.find((phone) => phone.phoneNumberId === phoneNumberId);
  if (!accountOption || !phoneOption) failure("Choose a WhatsApp Business number available to this Meta account.");
  const accessToken = decryptToken(pending.encryptedAccessToken);
  const phone = await graphRequest(phoneNumberId, accessToken, {
    params: { fields: "id,display_phone_number,verified_name,quality_rating" },
  });
  if (String(phone.id) !== phoneNumberId) failure("Meta could not verify the selected WhatsApp number.", 400);
  const account = await WhatsAppAccount.findOneAndUpdate(
    { tenantId: tenantObjectId },
    {
      $set: {
        businessAccountId,
        phoneNumberId,
        displayPhoneNumber: phone.display_phone_number || phoneOption.displayPhoneNumber || "",
        verifiedName: phone.verified_name || phoneOption.verifiedName || "",
        encryptedAccessToken: encryptToken(accessToken),
        status: "connected",
        lastCheckedAt: new Date(),
      },
    },
    { new: true, upsert: true, runValidators: true },
  );
  await WhatsAppOAuthSession.deleteMany({ tenantId: tenantObjectId });
  return { account: publicAccount(account) };
}

export async function disconnectWhatsAppAccount(tenantId) {
  const account = await WhatsAppAccount.findOneAndUpdate(
    { tenantId },
    { $set: { status: "disconnected" }, $unset: { encryptedAccessToken: "" } },
    { new: true },
  );
  return { account: publicAccount(account) };
}

export async function getWhatsAppAccount(tenantId) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const account = await WhatsAppAccount.findOne({ tenantId: tenantObjectId }).select("+encryptedAccessToken").lean();
  let connection = publicAccount(account);
  if (account?.status === "connected") {
    try {
      const token = decryptToken(account.encryptedAccessToken);
      const phone = await graphRequest(account.phoneNumberId, token, {
        params: { fields: "id,display_phone_number,verified_name,quality_rating" },
      });
      connection = {
        ...connection,
        connected: true,
        displayPhoneNumber: phone.display_phone_number || connection.displayPhoneNumber,
        verifiedName: phone.verified_name || connection.verifiedName,
        qualityRating: phone.quality_rating || "unknown",
        lastCheckedAt: new Date(),
      };
      await WhatsAppAccount.updateOne({ _id: account._id }, {
        $set: {
          status: "connected",
          displayPhoneNumber: connection.displayPhoneNumber,
          verifiedName: connection.verifiedName,
          lastCheckedAt: connection.lastCheckedAt,
        },
      });
    } catch (error) {
      if (error.status === 503) throw error;
      if (error.status === 502) {
        connection = {
          ...connection,
          connected: true,
          connectionWarning: "Could not refresh the account status from WhatsApp. Retrying shortly may resolve this.",
        };
        await WhatsAppAccount.updateOne({ _id: account._id }, { $set: { lastCheckedAt: new Date() } });
        return { account: connection };
      }
      connection = { ...connection, connected: false, status: "error" };
      await WhatsAppAccount.updateOne({ _id: account._id }, { $set: { status: "error", lastCheckedAt: new Date() } });
    }
  }
  return { account: connection };
}

export async function listApprovedTemplates(tenantId) {
  const account = await WhatsAppAccount.findOne({ tenantId }).select("+encryptedAccessToken").lean();
  const token = accountToken(account);
  const response = await graphRequest(`${account.businessAccountId}/message_templates`, token, {
    params: { fields: "name,status,language,category,components", limit: 100 },
  });
  return {
    templates: (response.data || [])
      .filter((template) => template.status === "APPROVED")
      .map((template) => ({
        name: template.name,
        language: template.language,
        category: (template.category || "unknown").toLowerCase(),
        components: (template.components || []).map((component) => ({
          type: (component.type || "").toLowerCase(),
          text: component.text || "",
          format: component.format || "",
        })),
        supportedForTest: (template.components || []).every((component) => (
          ["BODY", "HEADER", "FOOTER"].includes(component.type)
          && (component.type !== "HEADER" || component.format === "TEXT")
          && !/\{\{(?!\d+\}\})[^}]+\}\}/.test(component.text || "")
        )),
      })),
  };
}

function testTemplatePayload(template, parameterValues) {
  if (!template || template.status !== "APPROVED") failure("Choose an approved WhatsApp template.");
  const components = [];
  for (const component of template.components || []) {
    if (!["BODY", "HEADER", "FOOTER"].includes(component.type)
      || (component.type === "HEADER" && component.format !== "TEXT")) {
      failure("This template uses media or unsupported buttons and cannot be sent by the clinic.");
    }
    const matches = component.type === "BODY" || component.type === "HEADER"
      ? [...(component.text || "").matchAll(/\{\{(\d+)\}\}/g)]
      : [];
    if (!matches.length) continue;
    const values = matches.map((match, index) => ({
      type: "text",
      text: parameterValues
        ? parameterValues[Number(match[1]) - 1] ?? ""
        : index === 0 ? "Clinic contact" : `Sample ${index + 1}`,
    }));
    if (parameterValues && values.some((value) => !value.text)) {
      failure("The approved template requires more patient and appointment variables than this clinic can provide.");
    }
    components.push({ type: component.type.toLowerCase(), parameters: values });
  }
  return components.length ? components : undefined;
}

async function sendApprovedTemplate({
  tenantId,
  account,
  token,
  recipient,
  templateName,
  language,
  memberId,
  branchId,
  category = "utility",
  test = false,
  templateParameters,
}) {
  const templateResponse = await graphRequest(`${account.businessAccountId}/message_templates`, token, {
    params: { fields: "name,status,language,category,components", limit: 100 },
  });
  const template = (templateResponse.data || []).find((item) => (
    item.name === templateName && item.language === language && item.status === "APPROVED"
  ));
  const templateComponents = testTemplatePayload(template, templateParameters);
  const recipientDigits = normalizeWhatsAppRecipient(recipient);
  if (recipientDigits.length < 7 || recipientDigits.length > 15) failure("The recipient phone number is invalid.");

  const messageLog = await NotificationLog.create({
    tenantId,
    ...(memberId ? { memberId } : {}),
    ...(branchId ? { branchId } : {}),
    channel: "whatsapp",
    event: test ? "whatsapp:test" : `whatsapp:${templateName}`,
    status: "queued",
    recipient: recipientDigits,
    templateName,
    templateLanguage: language,
    category,
    retryable: false,
    message: `Approved template: ${templateName}`,
  });
  try {
    const result = await graphRequest(`${account.phoneNumberId}/messages`, token, {
      method: "POST",
      body: {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipientDigits,
        type: "template",
        template: {
          name: templateName,
          language: { code: language },
          ...(templateComponents ? { components: templateComponents } : {}),
        },
      },
    });
    const providerMessageId = result.messages?.[0]?.id;
    await NotificationLog.updateOne({ _id: messageLog._id }, {
      $set: {
        status: "sent",
        ...(providerMessageId ? { providerMessageId } : {}),
        retryable: false,
      },
    });
    return {
      id: messageLog._id.toString(),
      status: "sent",
      ...(providerMessageId ? { whatsappMessageId: providerMessageId } : {}),
    };
  } catch (error) {
    await NotificationLog.updateOne({ _id: messageLog._id }, {
      $set: {
        status: "failed",
        providerErrorCode: error.providerCode || "NETWORK",
        retryable: Boolean(error.retryable),
      },
    });
    throw error;
  }
}

export async function sendWhatsAppTest({ tenantId, templateName, language }) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const [account, tenant] = await Promise.all([
    WhatsAppAccount.findOne({ tenantId: tenantObjectId }).select("+encryptedAccessToken").lean(),
    Tenant.findById(tenantObjectId).select("ownerPhone").lean(),
  ]);
  const token = accountToken(account);
  if (!tenant?.ownerPhone) failure("Add a clinic contact phone number before sending a test message.", 409);
  const result = await sendApprovedTemplate({
    tenantId: tenantObjectId,
    account,
    token,
    recipient: tenant.ownerPhone,
    templateName,
    language,
    test: true,
  });
  return { message: "Test message accepted by WhatsApp.", ...result };
}

export async function sendClinicAppointmentGreeting({ tenantId, branchId, name, phone, requestCode }) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const settings = await ClinicSettings.findOne({ tenantId: tenantObjectId, branchId }).lean();
  const templateName = settings?.greetingTemplate;
  if (!templateName) failure("Configure an approved WhatsApp greeting template in clinic settings.", 409);

  const recipientDigits = normalizeWhatsAppRecipient(phone);
  if (recipientDigits.length < 7 || recipientDigits.length > 15) {
    failure("The recipient phone number is invalid.");
  }

  const account = await WhatsAppAccount.findOne({ tenantId: tenantObjectId })
    .select("+encryptedAccessToken")
    .lean();
  const token = accountToken(account);
  const language = settings?.reminderTemplateLanguage || "en";
  return sendApprovedTemplate({
    tenantId: tenantObjectId,
    branchId,
    account,
    token,
    recipient: recipientDigits,
    templateName,
    language,
    category: "utility",
    templateParameters: [name, requestCode || ""],
  });
}

export async function sendClinicFollowUpReminder({ tenantId, branchId, followUpId }) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const branchObjectId = new mongoose.Types.ObjectId(branchId);
  const FollowUp = mongoose.model("FollowUp");
  const staleBefore = new Date(Date.now() - 10 * 60 * 1000);
  const claimed = await FollowUp.findOneAndUpdate(
    {
      _id: followUpId,
      tenantId: tenantObjectId,
      branchId: branchObjectId,
      status: { $in: ["pending", "scheduled"] },
      whatsappReminderEnabled: true,
      whatsappConsent: true,
      reminderStatus: { $nin: ["sent", "sending"] },
    },
    {
      $set: { reminderStatus: "sending", reminderAttemptAt: new Date() },
    },
    { new: true },
  ).lean();
  const retryClaim = !claimed ? await FollowUp.findOneAndUpdate(
    {
      _id: followUpId,
      tenantId: tenantObjectId,
      branchId: branchObjectId,
      status: { $in: ["pending", "scheduled"] },
      whatsappReminderEnabled: true,
      whatsappConsent: true,
      reminderStatus: "sending",
      reminderAttemptAt: { $lte: staleBefore },
    },
    { $set: { reminderStatus: "sending", reminderAttemptAt: new Date() } },
    { new: true },
  ).lean() : null;
  const followUp = claimed || retryClaim;
  if (!followUp) failure("Follow-up is not eligible or has already been sent.", 409);

  const patient = await mongoose.model("Patient").findById(followUp.patientId).lean();
  const recipient = followUp.whatsappNumber || patient?.whatsappNumber || patient?.phone;
  if (!recipient) {
    await FollowUp.updateOne({ _id: followUp._id }, { $set: { reminderStatus: "failed", reminderErrorCode: "NO_PHONE", reminderErrorMessage: "Patient WhatsApp number is missing." } });
    failure("Patient WhatsApp number is not recorded.", 409);
  }
  const settings = await ClinicSettings.findOne({ tenantId: tenantObjectId, branchId: branchObjectId }).lean();
  const templateName = settings?.followUpTemplate;
  if (!templateName) {
    await FollowUp.updateOne({ _id: followUp._id }, { $set: { reminderStatus: "failed", reminderErrorCode: "TEMPLATE_MISSING", reminderErrorMessage: "Follow-up WhatsApp template is not configured." } });
    failure("Configure an approved WhatsApp follow-up template in clinic settings.", 409);
  }
  try {
    const account = await WhatsAppAccount.findOne({ tenantId: tenantObjectId }).select("+encryptedAccessToken").lean();
    const token = accountToken(account);
    const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" })
      .format(new Date(followUp.followUpDate));
    const result = await sendApprovedTemplate({
      tenantId: tenantObjectId,
      branchId: branchObjectId,
      account,
      token,
      recipient,
      templateName,
      language: settings?.reminderTemplateLanguage || "en",
      memberId: followUp.patientId,
      category: "utility",
      templateParameters: [followUp.patientName || patient?.name || "Patient", date],
    });
    await FollowUp.updateOne(
      { _id: followUp._id },
      {
        $set: {
          reminderStatus: "sent",
          reminderSentAt: new Date(),
          ...(result.whatsappMessageId ? { whatsappMessageId: result.whatsappMessageId } : {}),
        },
        $unset: { reminderErrorCode: 1, reminderErrorMessage: 1 },
      },
    );
    return { ...result, followUpId: followUp._id.toString() };
  } catch (error) {
    await FollowUp.updateOne(
      { _id: followUp._id },
      {
        $set: {
          reminderStatus: "failed",
          reminderErrorCode: String(error.providerCode || error.code || "SEND_FAILED").slice(0, 40),
          reminderErrorMessage: String(error.message || "WhatsApp delivery failed").slice(0, 500),
        },
      },
    );
    throw error;
  }
}

export async function sendClinicAppointmentReminder({ tenantId, branchId, appointmentId, reminderType }) {
  const automationSettings = await ClinicSettings.findOne({ tenantId, branchId })
    .select("automationsPaused")
    .lean();
  if (automationSettings?.automationsPaused) {
    failure("WhatsApp reminder dispatches are paused in clinic settings.", 409);
  }
  if (!["24h-before", "2h-before"].includes(reminderType)) {
    failure("Choose a valid appointment reminder type.");
  }
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const appointmentFilter = mongoose.isValidObjectId(appointmentId)
    ? { $or: [{ _id: appointmentId }, { appointmentId }] }
    : { appointmentId };
  const appointment = await mongoose.model("Appointment")
    .findOne({ tenantId: tenantObjectId, branchId, ...appointmentFilter })
    .populate({ path: "patientId", select: "name whatsappNumber whatsappConsent communicationPreferences" })
    .populate({ path: "doctorId", select: "name" })
    .lean();
  if (!appointment) failure("Appointment not found.", 404);
  if (!["scheduled", "confirmed"].includes(appointment.status)) {
    failure("Only scheduled or confirmed appointments can be reminded.", 409);
  }
  if (new Date(appointment.appointmentDate) <= new Date()) {
    failure("Past appointments cannot be reminded.", 409);
  }
  const patient = appointment.patientId;
  const preferences = patient?.communicationPreferences;
  if (!patient || !(preferences?.whatsappOptIn ?? patient.whatsappConsent)
    || preferences?.transactionalNotifications === false) {
    failure("The patient has not consented to transactional WhatsApp reminders.", 409);
  }
  if (!patient.whatsappNumber) failure("Patient WhatsApp number is not recorded.", 409);

  const settings = await ClinicSettings.findOne({ tenantId: tenantObjectId, branchId }).lean();
  const templateName = reminderType === "24h-before"
    ? settings?.reminder24hTemplate
    : settings?.reminder2hTemplate;
  if (!templateName) failure("Configure an approved WhatsApp reminder template in clinic settings.", 409);
  const language = settings?.reminderTemplateLanguage || "en";
  const existingFilter = { tenantId: tenantObjectId, appointmentId: appointment._id, reminderType };
  const previous = await WhatsAppReminderLog.findOne(existingFilter).lean();
  if (previous && previous.status !== "failed") {
    failure(`This ${reminderType} reminder is already ${previous.status}.`, 409);
  }
  let reminderLog;
  if (previous) {
    reminderLog = await WhatsAppReminderLog.findOneAndUpdate(
      { ...existingFilter, status: "failed" },
      { $set: { status: "pending", appointmentDate: appointment.appointmentDate }, $unset: { errorCode: 1, errorMessage: 1 } },
      { new: true },
    );
    if (!reminderLog) failure("This reminder is already being processed.", 409);
  } else {
    try {
      reminderLog = await WhatsAppReminderLog.create({
        ...existingFilter,
        branchId,
        patientId: patient._id,
        appointmentDate: appointment.appointmentDate,
        status: "pending",
      });
    } catch (error) {
      if (error?.code === 11000) failure("This reminder has already been queued.", 409);
      throw error;
    }
  }

  try {
    const account = await WhatsAppAccount.findOne({ tenantId: tenantObjectId })
      .select("+encryptedAccessToken")
      .lean();
    const token = accountToken(account);
    const date = new Date(appointment.appointmentDate);
    const result = await sendApprovedTemplate({
      tenantId: tenantObjectId,
      branchId,
      account,
      token,
      recipient: patient.whatsappNumber,
      templateName,
      language,
      memberId: patient._id,
      templateParameters: [
        patient.name,
        new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date),
        appointment.startTime,
        appointment.doctorId?.name || "Clinic doctor",
      ],
    });
    await WhatsAppReminderLog.updateOne(
      { _id: reminderLog._id, tenantId: tenantObjectId },
      { $set: { status: "sent", sentAt: new Date(), ...(result.whatsappMessageId ? { whatsappMessageId: result.whatsappMessageId } : {}) } },
    );
    return { ...result, reminderId: reminderLog._id.toString() };
  } catch (error) {
    await WhatsAppReminderLog.updateOne(
      { _id: reminderLog._id, tenantId: tenantObjectId },
      {
        $set: {
          status: "failed",
          errorCode: String(error.providerCode || error.code || "SEND_FAILED").slice(0, 40),
          errorMessage: String(error.message || "WhatsApp delivery failed").slice(0, 500),
        },
      },
    );
    throw error;
  }
}

export async function retryWhatsAppMessage({ tenantId, messageId }) {
  if (!mongoose.isValidObjectId(messageId)) failure("Message ID is invalid.");
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const original = await NotificationLog.findOne({
    _id: messageId,
    tenantId: tenantObjectId,
    channel: "whatsapp",
    status: "failed",
    retryable: true,
  }).lean();
  if (!original) failure("This message is not eligible for retry.", 409);
  if (!original.memberId && original.event !== "whatsapp:test") {
    failure("This message cannot be retried because its recipient consent cannot be verified.", 409);
  }
  if (original.memberId) {
    const member = await Patient.findOne({
      _id: original.memberId,
      tenantId: tenantObjectId,
      status: "active",
      whatsappConsent: true,
      $or: [
        { "communicationPreferences.whatsappOptIn": true },
        { "communicationPreferences.whatsappOptIn": { $exists: false } },
      ],
    }).select("_id");
    if (!member) failure("The patient no longer has WhatsApp consent. This message cannot be retried.", 409);
  }
  const account = await WhatsAppAccount.findOne({ tenantId: tenantObjectId }).select("+encryptedAccessToken").lean();
  const token = accountToken(account);
  const claimed = await NotificationLog.findOneAndUpdate(
    { _id: original._id, tenantId: tenantObjectId, status: "failed", retryable: true },
    { $set: { retryable: false } },
    { new: true },
  ).lean();
  if (!claimed) failure("This message has already been retried.", 409);
  return sendApprovedTemplate({
    tenantId: tenantObjectId,
    account,
    token,
    recipient: claimed.recipient,
    templateName: claimed.templateName,
    language: claimed.templateLanguage,
    memberId: claimed.memberId,
    branchId: claimed.branchId,
    category: claimed.category,
    test: claimed.event === "whatsapp:test",
  });
}

export async function listWhatsAppMessages({ tenantId, status = "", page = 1, pageSize = 25 }) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const currentPage = Number.isInteger(Number(page)) ? Math.max(1, Number(page)) : 1;
  const size = Number.isInteger(Number(pageSize)) ? Math.min(100, Math.max(1, Number(pageSize))) : 25;
  const match = { tenantId: tenantObjectId, channel: "whatsapp" };
  if (status) {
    if (!MESSAGE_STATUSES.has(status)) failure("Choose a valid WhatsApp delivery status.");
    match.status = status;
  }
  const [items, total] = await Promise.all([
    NotificationLog.find(match).sort({ createdAt: -1 }).skip((currentPage - 1) * size).limit(size)
      .select("memberId recipient event status message providerMessageId providerErrorCode templateName templateLanguage category retryable cost createdAt updatedAt")
      .populate("memberId", "name patientId")
      .lean(),
    NotificationLog.countDocuments(match),
  ]);
  return {
    messages: items.map((item) => ({
      id: item._id.toString(),
      memberId: item.memberId?._id?.toString() || "",
      memberName: item.memberId?.name || (item.event === "whatsapp:test" ? "Clinic contact · test" : "—"),
      memberCode: item.memberId?.patientId || "",
      recipient: item.recipient || "",
      templateName: item.templateName || "",
      templateLanguage: item.templateLanguage || "",
      category: item.category || "unknown",
      status: item.status,
      message: item.message || "",
      errorCode: item.providerErrorCode || "",
      retryable: Boolean(item.retryable) && item.status === "failed",
      cost: item.cost ?? null,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })),
    pagination: { page: currentPage, pageSize: size, total, pages: Math.max(1, Math.ceil(total / size)) },
  };
}

export async function getWhatsAppAnalytics(tenantId) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - 29);
  start.setUTCHours(0, 0, 0, 0);
  const [counts, dailyRows, optIn, optOut, marketingOptIn, totalMembers] = await Promise.all([
    NotificationLog.aggregate([
      { $match: { tenantId: tenantObjectId, channel: "whatsapp", createdAt: { $gte: start } } },
      { $group: { _id: "$status", count: { $sum: 1 }, cost: { $sum: { $ifNull: ["$cost", 0] } } } },
    ]),
    NotificationLog.aggregate([
      { $match: { tenantId: tenantObjectId, channel: "whatsapp", createdAt: { $gte: start } } },
      { $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } },
        sent: { $sum: { $cond: [{ $in: ["$status", ["sent", "delivered", "read"]] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
      } },
      { $sort: { _id: 1 } },
    ]),
    Patient.countDocuments({ tenantId: tenantObjectId, status: "active", whatsappConsent: true }),
    Patient.countDocuments({ tenantId: tenantObjectId, status: "active", whatsappConsent: false }),
    Patient.countDocuments({ tenantId: tenantObjectId, status: "active", "communicationPreferences.marketingConsent": true }),
    Patient.countDocuments({ tenantId: tenantObjectId, status: "active" }),
  ]);
  const statusCounts = Object.fromEntries([...MESSAGE_STATUSES].map((status) => [status, 0]));
  let totalCost = 0;
  for (const row of counts) {
    statusCounts[row._id] = row.count;
    totalCost += row.cost;
  }
  return {
    periodDays: 30,
    usage: {
      sent: statusCounts.sent + statusCounts.delivered + statusCounts.read,
      delivered: statusCounts.delivered + statusCounts.read,
      read: statusCounts.read,
      failed: statusCounts.failed,
      queued: statusCounts.queued,
      estimatedCost: totalCost,
      costCurrency: "USD",
    },
    daily: dailyRows.map((row) => ({ date: row._id, sent: row.sent, failed: row.failed })),
    consent: {
      totalMembers,
      optedIn: optIn,
      optedOut: optOut,
      marketingOptIn,
    },
  };
}

export async function listWhatsAppConsent({ tenantId, query = "", page = 1, pageSize = 25 }) {
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const currentPage = Number.isInteger(Number(page)) ? Math.max(1, Number(page)) : 1;
  const size = Number.isInteger(Number(pageSize)) ? Math.min(100, Math.max(1, Number(pageSize))) : 25;
  const search = typeof query === "string" ? query.trim().slice(0, 80) : "";
  const match = { tenantId: tenantObjectId, status: "active" };
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    match.$or = [{ name: { $regex: escaped, $options: "i" } }, { phone: { $regex: escaped } }, { patientId: { $regex: escaped, $options: "i" } }];
  }
  const [members, total, optedIn, marketingOptIn, totalActive] = await Promise.all([
    Patient.find(match).sort({ name: 1 }).skip((currentPage - 1) * size).limit(size)
      .select("name phone patientId communicationPreferences whatsappConsent")
      .lean(),
    Patient.countDocuments(match),
    Patient.countDocuments({ tenantId: tenantObjectId, status: "active", whatsappConsent: true }),
    Patient.countDocuments({ tenantId: tenantObjectId, status: "active", "communicationPreferences.marketingConsent": true }),
    Patient.countDocuments({ tenantId: tenantObjectId, status: "active" }),
  ]);
  return {
    members: members.map((member) => ({
      id: member._id.toString(),
      name: member.name,
      phone: member.phone,
      memberCode: member.patientId || "",
      whatsappOptIn: Boolean(member.communicationPreferences?.whatsappOptIn || member.whatsappConsent),
      transactionalNotifications: member.communicationPreferences?.transactionalNotifications ?? true,
      marketingConsent: Boolean(member.communicationPreferences?.marketingConsent),
    })),
    summary: { total: totalActive, optedIn, optedOut: Math.max(0, totalActive - optedIn), marketingOptIn },
    pagination: { page: currentPage, pageSize: size, total, pages: Math.max(1, Math.ceil(total / size)) },
  };
}

export async function updateWhatsAppConsent({ tenantId, memberId, input }) {
  if (!mongoose.isValidObjectId(memberId)) failure("Member ID is invalid.");
  const allowed = ["whatsappOptIn", "transactionalNotifications", "marketingConsent"];
  if (!input || typeof input !== "object" || Array.isArray(input)
    || !Object.keys(input).length || Object.keys(input).some((key) => !allowed.includes(key))
    || Object.values(input).some((value) => typeof value !== "boolean")) {
    failure("Provide valid WhatsApp consent preferences.");
  }
  const tenantObjectId = new mongoose.Types.ObjectId(tenantId);
  const member = await Patient.findOne({ _id: memberId, tenantId: tenantObjectId, status: "active" })
    .select("communicationPreferences whatsappConsent whatsappNumber");
  if (!member) failure("Active member was not found.", 404);
  if (input.whatsappOptIn === true && !member.whatsappNumber) {
    failure("Add a WhatsApp number before recording consent.", 409);
  }
  const preferences = member.communicationPreferences?.toObject?.() || { ...(member.communicationPreferences || {}) };
  const nextOptIn = input.whatsappOptIn ?? Boolean(preferences.whatsappOptIn || member.whatsappConsent);
  if (input.marketingConsent === true && !nextOptIn) {
    failure("Marketing consent requires WhatsApp opt-in.");
  }
  if (input.whatsappOptIn === false) {
    preferences.whatsappOptIn = false;
    preferences.marketingConsent = false;
    preferences.whatsappOptInAt = undefined;
    preferences.marketingConsentAt = undefined;
    member.whatsappConsent = false;
  } else {
    if (input.whatsappOptIn === true) {
      preferences.whatsappOptIn = true;
      preferences.whatsappOptInAt = new Date();
      member.whatsappConsent = true;
    }
    if ("transactionalNotifications" in input) {
      preferences.transactionalNotifications = input.transactionalNotifications;
    }
    if ("marketingConsent" in input) {
      preferences.marketingConsent = input.marketingConsent;
      preferences.marketingConsentAt = input.marketingConsent ? new Date() : undefined;
    }
  }
  if (input.whatsappOptIn === false && "transactionalNotifications" in input) {
    preferences.transactionalNotifications = input.transactionalNotifications;
  }
  member.communicationPreferences = preferences;
  await member.save();
  return {
    id: member._id.toString(),
    whatsappOptIn: Boolean(member.whatsappConsent),
    transactionalNotifications: member.communicationPreferences.transactionalNotifications ?? true,
    marketingConsent: Boolean(member.communicationPreferences.marketingConsent),
  };
}

export async function verifyWhatsAppWebhook(mode, token, challenge) {
  if (!env.whatsappWebhookVerifyToken) failure("WhatsApp webhook verification is not configured.", 503);
  if (mode !== "subscribe" || typeof token !== "string" || typeof challenge !== "string" || !challenge) {
    failure("WhatsApp webhook verification parameters are missing or invalid.", 400);
  }
  const expected = Buffer.from(env.whatsappWebhookVerifyToken);
  const supplied = Buffer.from(token);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    failure("WhatsApp webhook verification failed.", 403);
  }
  return challenge;
}

function validWebhookSignature(rawBody, signature) {
  if (!env.whatsappAppSecret || typeof signature !== "string" || !/^sha256=[a-f\d]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", env.whatsappAppSecret).update(rawBody).digest();
  const supplied = Buffer.from(signature.slice(7), "hex");
  return supplied.length === expected.length && timingSafeEqual(expected, supplied);
}

export async function processWhatsAppWebhook({ rawBody, signature }) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    failure("WhatsApp webhook payload is invalid.", 400);
  }
  if (!validWebhookSignature(rawBody, signature)) failure("WhatsApp webhook signature is invalid.", 401);
  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    failure("WhatsApp webhook payload is invalid.");
  }
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      const phoneNumberId = change.value?.metadata?.phone_number_id;
      if (typeof phoneNumberId !== "string") continue;
      const account = await WhatsAppAccount.findOne({ phoneNumberId }).select("tenantId").lean();
      if (!account) continue;
      for (const status of change.value?.statuses || []) {
        if (!status.id || !MESSAGE_STATUSES.has(status.status)) continue;
        const errorCode = status.errors?.[0]?.code ? String(status.errors[0].code) : "";
        const notification = await NotificationLog.findOneAndUpdate(
          { tenantId: account.tenantId, channel: "whatsapp", providerMessageId: status.id },
          {
            $set: {
              status: status.status,
              ...(errorCode ? {
                providerErrorCode: errorCode,
                retryable: RETRYABLE_META_CODES.has(errorCode),
              } : {}),
              updatedAt: new Date(),
            },
          },
          { new: true },
        );
        if (notification?.event?.startsWith("whatsapp:")) {
          await WhatsAppReminderLog.updateOne(
            { tenantId: account.tenantId, whatsappMessageId: status.id },
            {
              $set: {
                status: status.status,
                ...(status.status === "delivered" ? { deliveredAt: new Date() } : {}),
                ...(status.status === "read" ? { readAt: new Date() } : {}),
                ...(errorCode ? {
                  errorCode,
                  errorMessage: String(status.errors?.[0]?.title || status.errors?.[0]?.message || "WhatsApp delivery failed").slice(0, 500),
                } : {}),
              },
            },
          );
        }
      }
    }
  }
}