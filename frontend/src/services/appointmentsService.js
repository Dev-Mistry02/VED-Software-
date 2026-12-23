import api from "./api.js";

export async function listAppointments(filters) {
  const { data } = await api.get("/api/clinic/appointments", { params: filters });
  return data;
}

export async function listAppointmentRequests(filters) {
  const { data } = await api.get("/api/clinic/appointment-requests", { params: filters });
  return data;
}

export async function updateAppointmentRequestStatus(requestId, status) {
  const { data } = await api.patch(`/api/clinic/appointment-requests/${encodeURIComponent(requestId)}/status`, { status });
  return data.request;
}

export async function createAppointment(input) {
  const { data } = await api.post("/api/clinic/appointments", input);
  return data;
}

export async function getAppointment(appointmentId) {
  const { data } = await api.get(`/api/clinic/appointments/${appointmentId}`);
  return data;
}

export async function updateAppointment(appointmentId, input) {
  const { data } = await api.put(`/api/clinic/appointments/${appointmentId}`, input);
  return data;
}

export async function cancelAppointment(appointmentId) {
  const { data } = await api.patch(`/api/clinic/appointments/${encodeURIComponent(appointmentId)}/cancel`);
  return data;
}

export async function checkInAppointment(appointmentId) {
  const { data } = await api.post(`/api/clinic/appointments/${encodeURIComponent(appointmentId)}/check-in`);
  return data;
}