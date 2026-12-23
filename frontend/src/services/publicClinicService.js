import api from "./api.js";

export async function getPublicClinic() {
  const { data } = await api.get("/api/public/clinic");
  return data.clinic;
}

export async function createAppointmentRequest(input) {
  const { data } = await api.post("/api/public/clinic/appointment-requests", input);
  return data;
}
