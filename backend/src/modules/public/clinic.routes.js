import { Router } from "express";
import { appointmentRequestLimiter } from "../../middleware/rateLimiter.js";
import { createPublicAppointmentRequest, getPublicClinic } from "./clinic.controller.js";

const router = Router();

router.get("/", getPublicClinic);
router.post("/appointment-requests", appointmentRequestLimiter, createPublicAppointmentRequest);

export default router;
