import mongoose from "mongoose";
import Branch from "../models/Branch.js";
import NotificationLog from "../models/NotificationLog.js";
import Patient from "../models/Patient.js";
import WhatsAppAccount from "../models/WhatsAppAccount.js";
import WhatsAppOAuthSession from "../models/WhatsAppOAuthSession.js";
import Tenant from "../models/Tenant.js";
import { env } from "./env.js";
import Appointment from "../models/Appointment.js";
import Consultation from "../models/Consultation.js";
import Doctor from "../models/Doctor.js";
import Invoice from "../models/Invoice.js";
import Prescription from "../models/Prescription.js";
import FollowUp from "../models/FollowUp.js";
import ClinicSettings from "../models/ClinicSettings.js";
import WhatsAppReminderLog from "../models/WhatsAppReminderLog.js";

export async function connectDatabase() {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.mongoUri);
  let notificationIndexes = [];
  try {
    notificationIndexes = await NotificationLog.collection.indexes();
  } catch (error) {
    if (error.code !== 26) throw error;
  }
  const legacyProviderIndex = notificationIndexes.find((index) => (
    index.name === "providerMessageId_1"
    && index.key?.providerMessageId === 1
    && !index.unique
  ));
  if (legacyProviderIndex) {
    await NotificationLog.collection.dropIndex(legacyProviderIndex.name);
  }
  await Promise.all([
    Tenant.init(),
    Branch.init(),
    Patient.init(),
    NotificationLog.init(),
    WhatsAppAccount.init(),
    WhatsAppOAuthSession.init(),
    Appointment.init(),
    Consultation.init(),
    Doctor.init(),
    Invoice.init(),
    Prescription.init(),
    FollowUp.init(),
    ClinicSettings.init(),
    WhatsAppReminderLog.init(),
  ]);
}