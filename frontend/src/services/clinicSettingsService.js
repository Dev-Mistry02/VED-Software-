import api from "./api.js";

export async function getClinicSettings() {
  const { data } = await api.get("/api/clinic/settings");
  return data.settings;
}

export async function saveClinicSettings(input) {
  const { data } = await api.put("/api/clinic/settings", input);
  return data.settings;
}
