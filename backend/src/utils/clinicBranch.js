import Branch from "../models/Branch.js";

export function findActiveClinicBranch(filter = {}) {
  return Branch.findOne({ status: "active", ...filter }).sort({ isPrimary: -1, createdAt: 1 });
}
