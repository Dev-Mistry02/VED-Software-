import { timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";

export function requireN8nSecret(request, response, next) {
  if (!env.n8nWebhookSecret) {
    return response.status(503).json({ message: "N8N webhook integration is not configured." });
  }
  const supplied = request.get("x-n8n-secret");
  if (typeof supplied !== "string") {
    return response.status(401).json({ message: "Missing n8n webhook secret." });
  }
  const expectedBuffer = Buffer.from(env.n8nWebhookSecret);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length
    || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    return response.status(401).json({ message: "Invalid n8n webhook secret." });
  }
  return next();
}
