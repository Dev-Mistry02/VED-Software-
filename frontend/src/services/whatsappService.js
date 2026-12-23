import api from "./api.js";

export async function getWhatsAppOverview() {
  const { data } = await api.get("/api/clinic/whatsapp");
  return data;
}

export async function startWhatsAppConnection() {
  const { data } = await api.get("/api/clinic/whatsapp/connection/start");
  return data;
}

export async function getWhatsAppConnectionOptions() {
  const { data } = await api.get("/api/clinic/whatsapp/connection/options");
  return data;
}

export async function completeWhatsAppConnection(input) {
  const { data } = await api.post("/api/clinic/whatsapp/connection/complete", input);
  return data;
}

export async function disconnectWhatsApp() {
  const { data } = await api.delete("/api/clinic/whatsapp/connection");
  return data;
}

export async function listWhatsAppTemplates() {
  const { data } = await api.get("/api/clinic/whatsapp/templates");
  return data;
}

export async function listWhatsAppMessages(params = {}) {
  const { data } = await api.get("/api/clinic/whatsapp/messages", { params });
  return data;
}

export async function sendWhatsAppTest(input) {
  const { data } = await api.post("/api/clinic/whatsapp/test", input);
  return data;
}

export async function retryWhatsAppMessage(id) {
  const { data } = await api.post(`/api/clinic/whatsapp/messages/${encodeURIComponent(id)}/retry`);
  return data;
}

export async function listWhatsAppConsent(params = {}) {
  const { data } = await api.get("/api/clinic/whatsapp/consent", { params });
  return data;
}

export async function updateWhatsAppConsent(id, input) {
  const { data } = await api.patch(`/api/clinic/whatsapp/consent/${encodeURIComponent(id)}`, input);
  return data;
}

export async function listWhatsAppReminders(params = {}) {
  const { data } = await api.get("/api/clinic/whatsapp/reminders", { params });
  return data.reminders;
}

export async function listEligibleAppointmentReminders(params = {}) {
  const { data } = await api.get("/api/clinic/whatsapp/reminders/eligible", { params });
  return data.appointments;
}

export async function sendAppointmentReminder(input) {
  const { data } = await api.post("/api/clinic/whatsapp/reminders/send", input);
  return data;
}
