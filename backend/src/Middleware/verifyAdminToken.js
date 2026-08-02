import jwt from "jsonwebtoken";
import { findRestaurantByDomain } from "../Utils/resolveRestaurant.js";

/**
 * Verifies the Bearer JWT for admin/staff routes.
 * Attaches decoded token to req.user.
 * When a browser Origin/Referer is present, also ensures the token's
 * restaurant matches that site (stops cross-tenant admin portal use).
 */
const verifyAdminToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ success: false, message: "No token provided." });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;

    const isSuper =
      decoded.role === "superadmin" || decoded.accountType === "superadmin";
    if (isSuper) return next();

    const siteHint =
      req.get("origin") ||
      req.get("referer") ||
      req.query?.frontendUrl ||
      req.body?.frontendUrl;

    if (!siteHint || !decoded.restaurantId) return next();

    const tenant = await findRestaurantByDomain(siteHint);
    if (!tenant) {
      return res.status(403).json({
        success: false,
        message:
          "This site is not linked to an active restaurant. Check the hosting URL.",
      });
    }

    if (String(tenant._id) !== String(decoded.restaurantId)) {
      return res.status(403).json({
        success: false,
        message:
          "Session is not valid for this restaurant site. Please log in on your own admin URL.",
      });
    }

    next();
  } catch (err) {
    return res.status(403).json({
      success: false,
      message: "Invalid or expired token.",
      error: err.message,
    });
  }
};

export default verifyAdminToken;
