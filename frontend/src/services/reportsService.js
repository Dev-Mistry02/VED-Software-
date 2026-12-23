import api from "./api.js";

export async function getReport(params) {
  const { data } = await api.get("/api/clinic/reports", { params });
  return data;
}

export async function downloadReportCsv(params) {
  const { data } = await api.get("/api/clinic/reports", { params: { ...params, format: "csv" }, responseType: "blob" });
  return data;
}
