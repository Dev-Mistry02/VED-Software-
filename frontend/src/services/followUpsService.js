import api from "./api.js";

export async function listFollowUps(filters) {
  const { data } = await api.get("/api/clinic/follow-ups", { params: filters });
  return data.followUps;
}

export async function createFollowUp(input) {
  const { data } = await api.post("/api/clinic/follow-ups", input);
  return data.followUp;
}

export async function updateFollowUp(followUpId, input) {
  const { data } = await api.patch(`/api/clinic/follow-ups/${encodeURIComponent(followUpId)}`, input);
  return data.followUp;
}

export async function retryFollowUpReminder(followUpId) {
  const { data } = await api.post(`/api/clinic/follow-ups/${encodeURIComponent(followUpId)}/reminder/retry`);
  return data.followUp;
}
