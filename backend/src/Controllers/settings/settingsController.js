import bcryptjs from "bcryptjs";
const bcrypt = bcryptjs.default ?? bcryptjs;
import Restaurant from "../../Models/Restaurant.js";
import StaffUser from "../../Models/StaffUser.js";

/**
 * GET /api/admin/restaurant/me
 * Own restaurant profile + billing settings
 */
export const getMyRestaurant = async (req, res) => {
  try {
    const rid = req.user.restaurantId;
    if (!rid) {
      return res.status(400).json({ success: false, message: "No restaurant linked to this account." });
    }
    const restaurant = await Restaurant.findById(rid);
    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurant not found." });
    }
    return res.status(200).json({ success: true, data: restaurant });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Server error." });
  }
};

/**
 * PUT /api/admin/restaurant/me
 * Update own restaurant branding + tax settings (client_admin)
 */
export const updateMyRestaurant = async (req, res) => {
  try {
    const rid = req.user.restaurantId;
    if (!rid) {
      return res.status(400).json({ success: false, message: "No restaurant linked to this account." });
    }
    if (req.user.role !== "client_admin" && req.user.role !== "superadmin") {
      return res.status(403).json({ success: false, message: "Only restaurant owners can update these settings." });
    }

    const {
      name,
      logo,
      color,
      cuisine,
      contactNumber,
      settings,
    } = req.body;

    const patch = {};
    if (name != null) patch.name = String(name).trim();
    if (logo != null) patch.logo = logo;
    if (color != null) patch.color = color;
    if (cuisine != null) patch.cuisine = cuisine;
    if (contactNumber != null) patch.contactNumber = contactNumber;

    if (settings && typeof settings === "object") {
      if (settings.currency != null) patch["settings.currency"] = settings.currency;
      if (settings.taxRate != null) patch["settings.taxRate"] = Number(settings.taxRate);
      if (settings.taxType != null) patch["settings.taxType"] = settings.taxType;
      if (settings.timezone != null) patch["settings.timezone"] = settings.timezone;
    }

    const restaurant = await Restaurant.findByIdAndUpdate(rid, { $set: patch }, {
      new: true,
      runValidators: true,
    });
    if (!restaurant) {
      return res.status(404).json({ success: false, message: "Restaurant not found." });
    }
    return res.status(200).json({ success: true, data: restaurant, message: "Restaurant settings saved." });
  } catch (err) {
    return res.status(500).json({ success: false, message: "Server error.", error: err.message });
  }
};

/**
 * PATCH /api/admin/me/password
 * Change password for the logged-in staff user
 */
export const changeMyPassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: "currentPassword and newPassword are required." });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: "New password must be at least 6 characters." });
    }

    const userId = req.user?.id || req.user?._id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized." });
    }

    const staff = await StaffUser.findById(userId).select("+password");
    if (!staff) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const ok = await staff.comparePassword(currentPassword);
    if (!ok) {
      return res.status(400).json({ success: false, message: "Current password is incorrect." });
    }

    staff.password = newPassword;
    await staff.save();

    // Keep restaurant admin credentials in sync (login fallback uses them)
    if (staff.restaurantId) {
      const hashed = await bcrypt.hash(String(newPassword), 12);
      await Restaurant.updateOne(
        { _id: staff.restaurantId, adminEmail: staff.email },
        { $set: { adminPassword: hashed } },
      );
    }

    return res.status(200).json({ success: true, message: "Password updated successfully." });
  } catch (err) {
    console.error("changeMyPassword:", err);
    return res.status(500).json({ success: false, message: "Server error.", error: err.message });
  }
};
