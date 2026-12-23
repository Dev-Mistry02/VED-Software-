export let publicClinicCache = null;
export const PUBLIC_CLINIC_CACHE_MS = 5 * 60 * 1000;

export function setPublicClinicCache(data) {
  publicClinicCache = {
    data,
    expiresAt: Date.now() + PUBLIC_CLINIC_CACHE_MS,
  };
}

export function clearPublicClinicCache() {
  publicClinicCache = null;
}
