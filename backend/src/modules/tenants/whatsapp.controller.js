import {
  completeWhatsAppConnection,
  completeWhatsAppOAuthCallback,
  createWhatsAppOAuthUrl,
  disconnectWhatsAppAccount,
  getWhatsAppConnectionOptions,
  getWhatsAppAccount,
  getWhatsAppAnalytics,
  listApprovedTemplates,
  listWhatsAppConsent,
  listWhatsAppMessages,
  processWhatsAppWebhook,
  retryWhatsAppMessage,
  sendWhatsAppTest,
  updateWhatsAppConsent,
  verifyWhatsAppWebhook,
} from "../../services/whatsapp.service.js";
import { env } from "../../config/env.js";

function handler(action, statusCode = 200) {
  return async (request, response, next) => {
    try {
      return response.status(statusCode).json(await action(request));
    } catch (error) {
      return next(error);
    }
  };
}

export const whatsAppOverview = handler(async (request) => {
  const tenantId = request.auth.tenantId;
  const [account, analytics] = await Promise.all([
    getWhatsAppAccount(tenantId),
    getWhatsAppAnalytics(tenantId),
  ]);
  return { ...account, analytics };
});

export const startWhatsAppConnection = handler((request) => createWhatsAppOAuthUrl(
  request.auth.tenantId,
));

export const whatsAppConnectionOptions = handler((request) => getWhatsAppConnectionOptions(
  request.auth.tenantId,
));

export const completeWhatsAppAccountConnection = handler((request) => completeWhatsAppConnection({
  tenantId: request.auth.tenantId,
  businessAccountId: request.body?.businessAccountId,
  phoneNumberId: request.body?.phoneNumberId,
}));

export const disconnectWhatsApp = handler((request) => disconnectWhatsAppAccount(
  request.auth.tenantId
));

export const whatsAppTemplates = handler((request) => listApprovedTemplates(
  request.auth.tenantId
));

export const whatsAppMessages = handler((request) => listWhatsAppMessages({
  tenantId: request.auth.tenantId,
  status: request.query.status,
  page: request.query.page,
  pageSize: request.query.pageSize,
}));

export const sendWhatsAppTestMessage = handler((request) => sendWhatsAppTest({
  tenantId: request.auth.tenantId,
  templateName: request.body?.templateName,
  language: request.body?.language,
}));

export const retryWhatsAppFailedMessage = handler((request) => retryWhatsAppMessage({
  tenantId: request.auth.tenantId,
  messageId: request.params.messageId,
}));

export const whatsAppConsent = handler((request) => listWhatsAppConsent({
  tenantId: request.auth.tenantId,
  query: request.query.q,
  page: request.query.page,
  pageSize: request.query.pageSize,
}));

export const updateWhatsAppMemberConsent = handler((request) => updateWhatsAppConsent({
  tenantId: request.auth.tenantId,
  memberId: request.params.memberId,
  input: request.body,
}));

export async function verifyWhatsAppWebhookRequest(request, response, next) {
  try {
    const challenge = await verifyWhatsAppWebhook(
      request.query["hub.mode"],
      request.query["hub.verify_token"],
      request.query["hub.challenge"],
    );
    return response.type("text/plain").status(200).send(challenge);
  } catch (error) {
    return next(error);
  }
}

export async function receiveWhatsAppWebhook(request, response, next) {
  try {
    await processWhatsAppWebhook({
      rawBody: request.rawBody,
      signature: request.get("x-hub-signature-256"),
    });
    return response.sendStatus(200);
  } catch (error) {
    return next(error);
  }
}

export async function finishWhatsAppOAuth(request, response) {
  const redirect = new URL("/app/whatsapp", env.frontendOrigin);
  if (request.query.error || !request.query.code || !request.query.state) {
    redirect.searchParams.set("whatsapp", "error");
    if (request.query.error === "access_denied") {
      redirect.searchParams.set("reason", "cancelled");
    } else if (request.query.error) {
      redirect.searchParams.set("reason", "provider");
    } else {
      redirect.searchParams.set("reason", "invalid");
    }
    return response.redirect(303, redirect.toString());
  }
  try {
    await completeWhatsAppOAuthCallback({
      code: request.query.code,
      state: request.query.state,
    });
    redirect.searchParams.set("whatsapp", "choose");
  } catch (error) {
    console.error("WhatsApp OAuth callback failed:", error.message);
    redirect.searchParams.set("whatsapp", "error");
    if (error.status === 400 && /authorization|expired|invalid/i.test(error.message)) {
      redirect.searchParams.set("reason", /expired/i.test(error.message) ? "expired" : "exchange");
    } else {
      redirect.searchParams.set("reason", "exchange");
    }
  }
  return response.redirect(303, redirect.toString());
}
