import api from "./api.js";

export async function listPrescriptions(filters) {
  const { data } = await api.get("/api/clinic/prescriptions", { params: filters });
  return data.prescriptions;
}

export async function createPrescription(input) {
  const { data } = await api.post("/api/clinic/prescriptions", input);
  return data;
}

export async function updatePrescription(prescriptionId, input) {
  const { data } = await api.put(`/api/clinic/prescriptions/${encodeURIComponent(prescriptionId)}`, input);
  return data;
}