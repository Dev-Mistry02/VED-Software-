import api from "./api.js";

const PUBLIC_CLINIC_CACHE_KEY = "ved.publicClinic";

function readClinicCache() {
  try {
    const cached = window.localStorage.getItem(PUBLIC_CLINIC_CACHE_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch {
    return null;
  }
}

function writeClinicCache(clinic) {
  try {
    window.localStorage.setItem(PUBLIC_CLINIC_CACHE_KEY, JSON.stringify(clinic));
  } catch {
    // Cache is optional; the live API remains the source of truth.
  }
}

export function getCachedPublicClinic() {
  return readClinicCache();
}

export async function getPublicClinic() {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { data } = await api.get("/api/public/clinic", { timeout: 15000 });
      writeClinicCache(data.clinic);
      return data.clinic;
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 750));
      }
    }
  }
  throw lastError;
}

export async function createAppointmentRequest(input) {
  const { data } = await api.post("/api/public/clinic/appointment-requests", input);
  return data;
}
