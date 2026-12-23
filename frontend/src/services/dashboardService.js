import api from "./api.js";

export async function getOwnerDashboard(filters) {
  const { data } = await api.get("/api/clinic/dashboard", { params: filters });
  return data;
}

export async function setupClinic(input) {
  const { data } = await api.post("/api/setup/clinic", input);
  return data.clinic;
}

export async function searchClinicPatients(query, branchId = "all") {
  const { data } = await api.get("/api/clinic/patients/search", { params: { q: query, branchId } });
  return data.patients;
}
