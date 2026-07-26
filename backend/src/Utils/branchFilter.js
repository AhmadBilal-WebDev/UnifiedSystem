import mongoose from "mongoose";
import Branch from "../Models/Branch.js";

/**
 * Branch scope for admin list APIs.
 * - queryBranchId set → that branch only
 * - "All Branches" (no query) → all branches of the restaurant / assigned staff branches
 */
export const buildBranchFilter = async (user = {}, queryBranchId) => {
  const filter = {};

  if (queryBranchId) {
    filter.branchId = new mongoose.Types.ObjectId(String(queryBranchId));
    return filter;
  }

  const role = user.role;

  if (role === "superadmin") {
    return filter;
  }

  if (role === "client_admin" && user.restaurantId) {
    const rid = new mongoose.Types.ObjectId(String(user.restaurantId));
    const branchIds = await Branch.find({ restaurantId: rid }).distinct("_id");
    if (branchIds.length) {
      filter.branchId = { $in: branchIds };
    } else {
      filter.restaurantId = rid;
    }
    return filter;
  }

  const ids = [
    ...new Set(
      [...(user.branchIds || []), user.branchId]
        .filter(Boolean)
        .map((id) => String(id)),
    ),
  ];

  if (ids.length > 1) {
    filter.branchId = {
      $in: ids.map((id) => new mongoose.Types.ObjectId(id)),
    };
  } else if (ids.length === 1) {
    filter.branchId = new mongoose.Types.ObjectId(ids[0]);
  } else if (user.restaurantId) {
    const rid = new mongoose.Types.ObjectId(String(user.restaurantId));
    const branchIds = await Branch.find({ restaurantId: rid }).distinct("_id");
    if (branchIds.length) {
      filter.branchId = { $in: branchIds };
    } else {
      filter.restaurantId = rid;
    }
  }

  return filter;
};

export default buildBranchFilter;
