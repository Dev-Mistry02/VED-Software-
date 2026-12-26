import cors from "cors";
import express from "express";
import helmet from "helmet";
import { isFrontendOrigin } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { clinicContext } from "./middleware/clinicContext.js";
import tenantRoutes from "./modules/tenants/dashboard.routes.js";
import {
  finishWhatsAppOAuth,
  receiveWhatsAppWebhook,
  verifyWhatsAppWebhookRequest,
} from "./modules/tenants/whatsapp.controller.js";
import { setupClinic } from "./modules/tenants/setup.controller.js";
import publicClinicRoutes from "./modules/public/clinic.routes.js";
import { requireN8nSecret } from "./middleware/n8nAuth.js";
import {
  getDueWhatsAppFollowUps,
  getDueWhatsAppReminders,
  sendN8nWhatsAppGreeting,
  sendN8nWhatsAppFollowUp,
  sendN8nWhatsAppReminder,
} from "./modules/n8n/n8n.whatsapp.controller.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  contentSecurityPolicy: false,
}));
app.use(cors({
  origin: (origin, callback) => callback(null, isFrontendOrigin(origin)),
}));
app.use(express.json({
  limit: "32kb",
  verify: (request, _response, buffer) => {
    request.rawBody = Buffer.from(buffer);
  },
}));
app.get("/api/health", (_request, response) => response.json({ status: "ok" }));
app.use("/api/public/clinic", publicClinicRoutes);
app.post("/api/setup/clinic", setupClinic);
app.get("/api/whatsapp/webhook", verifyWhatsAppWebhookRequest);
app.post("/api/whatsapp/webhook", receiveWhatsAppWebhook);
app.get("/api/whatsapp/oauth/callback", finishWhatsAppOAuth);
app.get("/api/n8n/whatsapp/reminders/due", requireN8nSecret, getDueWhatsAppReminders);
app.post("/api/n8n/whatsapp/reminders/send", requireN8nSecret, sendN8nWhatsAppReminder);
app.post("/api/n8n/whatsapp/greeting/send", requireN8nSecret, sendN8nWhatsAppGreeting);
app.get("/api/n8n/whatsapp/followups/due", requireN8nSecret, getDueWhatsAppFollowUps);
app.post("/api/n8n/whatsapp/followups/send", requireN8nSecret, sendN8nWhatsAppFollowUp);
app.use("/api/clinic", clinicContext, tenantRoutes);
app.use((_request, response) => response.status(404).json({ message: "Route not found." }));
app.use(errorHandler);

export default app;