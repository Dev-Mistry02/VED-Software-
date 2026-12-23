import api from "./api.js";

export async function listDoctors(filters) {
  const { data } = await api.get("/api/clinic/doctors", { params: filters });
  return data;
}

export async function createDoctor(input) {
  const { data } = await api.post("/api/clinic/doctors", input);
  return data;
}

export async function getDoctor(patientId) {
  const { data } = await api.get(`/api/clinic/doctors/${patientId}`);
  return data;
}

export async function updateDoctor(patientId, input) {
  const { data } = await api.put(`/api/clinic/doctors/${patientId}`, input);
  return data;
}

export async function toggleDoctorStatus(patientId, input) {
  const { data } = await api.patch(`/api/clinic/doctors/${patientId}/status`, input);
  return data;
}