import api from "./api.js";

export async function listConsultations(filters) {
  const { data } = await api.get("/api/clinic/consultations", { params: filters });
  return data;
}

export async function createConsultation(input) {
  const { data } = await api.post("/api/clinic/consultations", input);
  return data;
}

export async function updateConsultation(consultationId, input) {
  const { data } = await api.put(`/api/clinic/consultations/${encodeURIComponent(consultationId)}`, input);
  return data;
}