import { findActiveClinicBranch } from "../utils/clinicBranch.js";

export async function clinicContext(request, response, next) {
  try {
    const branch = await findActiveClinicBranch()
      .select("_id tenantId timezone")
      .lean();

    request.auth = {
      tenantId: branch?.tenantId?.toString() || null,
      branchId: branch?._id?.toString() || null,
      role: "owner",
    };
    request.clinicBranch = branch;
    return next();
  } catch (error) {
    return next(error);
  }
}
