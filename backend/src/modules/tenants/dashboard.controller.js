import { getClinicDashboard } from "./dashboard.service.js";

export async function ownerDashboard(request, response, next) {
  try {
    const data = await getClinicDashboard({
      tenantId: request.auth.tenantId,
      branchId: request.auth.branchId,
      from: request.query.from,
      to: request.query.to,
      expandSchedule: request.query.expandSchedule === "true",
      expandPatients: request.query.expandPatients === "true",
    });
    return response.status(200).json(data);
  } catch (error) {
    return next(error);
  }
}
