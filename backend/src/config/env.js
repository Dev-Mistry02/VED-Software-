import "dotenv/config";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

const frontendOrigins = required("FRONTEND_ORIGIN")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

if (frontendOrigins.length === 0) {
  throw new Error("FRONTEND_ORIGIN must contain at least one valid origin.");
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port,
  mongoUri: required("MONGODB_URI"),
  frontendOrigin: frontendOrigins[0],
  frontendOrigins,
  whatsappEncryptionKey: process.env.WHATSAPP_ENCRYPTION_KEY?.trim(),
  whatsappGraphApiVersion: process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || "v22.0",
  whatsappWebhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim(),
  whatsappAppSecret: process.env.WHATSAPP_APP_SECRET?.trim(),
  whatsappAppId: process.env.WHATSAPP_APP_ID?.trim(),
  whatsappSystemUserAccessToken: process.env.WHATSAPP_SYSTEM_USER_ACCESS_TOKEN?.trim(),
  whatsappOAuthRedirectUri: process.env.WHATSAPP_OAUTH_REDIRECT_URI?.trim()
    || (process.env.NODE_ENV !== "production"
      ? `http://localhost:${port}/api/whatsapp/oauth/callback`
      : undefined),
  n8nWebhookSecret: process.env.N8N_WEBHOOK_SECRET?.trim(),
  n8nAppointmentWebhookUrl: process.env.N8N_APPOINTMENT_WEBHOOK_URL?.trim(),
  // Clinic-specific settings
  clinicName: process.env.CLINIC_NAME ?? "Clinic Management System",
  clinicAddress: process.env.CLINIC_ADDRESS,
  clinicPhone: process.env.CLINIC_PHONE,
  clinicEmail: process.env.CLINIC_EMAIL,
  // WhatsApp Business settings
  whatsappBusinessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim(),
  whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  // Reminder settings
  reminderDefaultHours: process.env.REMINDER_DEFAULT_HOURS ?? 24,
  reminderAdditionalHours: process.env.REMINDER_ADDITIONAL_HOURS ?? 2,
};

export function isFrontendOrigin(origin) {
  if (!origin) return true;
  const normalizedOrigin = origin.replace(/\/+$/, "");
  const localOrigins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ];
  return env.frontendOrigins.includes(normalizedOrigin)
    || localOrigins.includes(normalizedOrigin);
}