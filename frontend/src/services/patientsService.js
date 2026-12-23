import api from "./api.js";

export async function listPatients(filters) {
  const { data } = await api.get("/api/clinic/patients", { params: filters });
  return data;
}

export async function createPatient(input) {
  const { data } = await api.post("/api/clinic/patients", input);
  return data;
}

export async function getPatient(patientId) {
  const { data } = await api.get(`/api/clinic/patients/${patientId}`);
  return data;
}

export async function updatePatient(patientId, input) {
  const { data } = await api.put(`/api/clinic/patients/${patientId}`, input);
  return data;
}

export async function archivePatient(patientId) {
  const { data } = await api.delete(`/api/clinic/patients/${patientId}`);
  return data;
}

export async function restorePatient(patientId) {
  const { data } = await api.patch(`/api/clinic/patients/${encodeURIComponent(patientId)}/restore`);
  return data;
}