import Order from "../../Models/Order.js";
import Branch from "../../Models/Branch.js";
import Product from "../../Models/Product.js";
import Restaurant from "../../Models/Restaurant.js";
import Customer from "../../Models/Customer.js";

const cleanNumber = (val) => {
  if (!val) return 0;
  if (typeof val === "number") return val;
  return Number(String(val).replace(/,/g, "")) || 0;
};

const normalizePkPhone = (raw) => {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("92") && d.length >= 12) d = `0${d.slice(2)}`;
  if (d.length === 10 && d.startsWith("3")) d = `0${d}`;
  return d;
};

const normalizeUrl = (url) =>
  String(url || "")
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?/, "")
    .replace(/\/$/, "")
    .trim();

/**
 * POST /create
 * Used by the customer website checkout to place a new order.
 * Customer name/phone always come from the logged-in Customer record
 * (never trust stale localStorage / mistyped checkout fields for identity).
 */
const createPublicOrder = async (req, res) => {
  try {
    const {
      customerName, phoneNumber, email, registeredFromWebsite,
      items, totalBill, deliveryFee, city, area,
      orderType, deliveryTime, paymentMethod, userId, branchId, note,
    } = req.body;

    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, message: "Your cart is empty!" });
    }
    if (!area) {
      return res.status(400).json({ success: false, message: "Required information is missing." });
    }
    if (!city) {
      return res.status(400).json({ success: false, message: "Please select your delivery city." });
    }

    // Prefer cookie-authenticated customer; fall back to userId lookup
    let customer = req.customer || null;
    const lookupId = customer?._id || userId || null;
    if (!customer && lookupId) {
      customer = await Customer.findById(lookupId).select("name phone email");
    }
    if (!customer) {
      return res.status(401).json({
        success: false,
        message: "Please log in to place an order.",
      });
    }

    const finalName = String(customer.name || customerName || "").trim();
    const finalPhone = normalizePkPhone(customer.phone || phoneNumber);
    if (!finalName || !finalPhone) {
      return res.status(400).json({
        success: false,
        message: "Your profile is missing name or phone. Please update your profile.",
      });
    }

    const townFromArea = String(area).split("—")[0].trim();

    let restaurantId = null;
    if (registeredFromWebsite) {
      const cleanUrl = normalizeUrl(registeredFromWebsite);
      const restaurant = await Restaurant.findOne({
        frontendUrl: { $regex: new RegExp(`^(https?:\\/\\/)?(www\\.)?${cleanUrl}(\\/)?$`, "i") },
        status: "active",
      }).lean();
      if (restaurant) restaurantId = restaurant._id;
    }

    let branch = null;
    if (branchId) {
      branch = await Branch.findById(branchId);
      if (restaurantId && branch && String(branch.restaurantId) !== String(restaurantId)) {
        branch = null;
      }
    }
    if (!branch) {
      branch = await Branch.findOne({
        city: { $regex: new RegExp(`^${city}$`, "i") },
        areas: { $in: [townFromArea] },
        ...(restaurantId ? { restaurantId } : {}),
      });
    }

    if (!branch) {
      return res.status(404).json({
        success: false,
        message: `No branch currently available for this area (${townFromArea}).`,
      });
    }

    const formattedItems = items.map((item) => ({
      productId: item._id || item.id || "",
      name: item.name || "Unknown Item",
      price: cleanNumber(item.price),
      qty: Number(item.quantity) || 1,
      total: cleanNumber(item.totalPrice),
      image: item.img || item.image || "",
      selectedSize: item.selectedSize || null,
      extras: item.extras || [],
      addons: item.addons || [],
      instructions: String(item.instructions || item.specialInstructions || item.note || "").trim(),
    }));

    const itemNotes = formattedItems
      .filter((i) => i.instructions)
      .map((i) => `${i.name}: ${i.instructions}`)
      .join(" | ");
    const orderNote = String(note || itemNotes || "").trim();

    const typeMap = { "Pick-Up": "takeaway", Takeaway: "takeaway", Delivery: "delivery", Dining: "dine-in" };
    const paymentMap = { cod: "cod", card_on_delivery: "card", online_card: "online" };

    const orderTypeKey = typeMap[orderType] || "delivery";
    const subtotal = formattedItems.reduce((s, i) => s + i.total, 0);

    const fee =
      orderTypeKey === "delivery"
        ? Number(branch.deliveryFee) || 0
        : 0;

    if (orderTypeKey === "delivery" && Number(branch.minOrderAmt) > 0 && subtotal < Number(branch.minOrderAmt)) {
      return res.status(400).json({
        success: false,
        message: `Minimum order amount is PKR ${branch.minOrderAmt}.`,
      });
    }

    const payMethod = paymentMap[paymentMethod] || "cod";
    const confirmStatus = payMethod === "cod" ? "pending_call" : null;

    const newOrder = await Order.create({
      restaurantId: branch.restaurantId,
      branchId: branch._id,
      userId: customer._id,
      customerName: finalName,
      customerPhone: finalPhone,
      customerAddress: area,
      city: city || "",
      area,
      items: formattedItems,
      subtotal,
      deliveryFee: fee,
      total: subtotal + fee,
      type: orderTypeKey,
      paymentMethod: payMethod,
      status: "pending",
      confirmStatus,
      source: "website",
      note: orderNote,
      deliveryTime: deliveryTime || branch.deliveryTime || "30-45 min",
      registeredFromWebsite: registeredFromWebsite || "",
    });

    formattedItems.forEach((item) => {
      if (item.productId) {
        Product.findByIdAndUpdate(item.productId, { $inc: { sold: item.qty } }).catch(() => {});
      }
    });

    // Keep customer stats in sync
    Customer.findByIdAndUpdate(customer._id, {
      $inc: { totalOrders: 1, totalSpent: subtotal + fee },
      lastOrderAt: new Date(),
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      message: "Order has been placed successfully! 🎉",
      order: newOrder,
    });
  } catch (error) {
    console.error("Order Save Error:", error);
    return res.status(500).json({ success: false, message: "Server error: order could not be saved.", error: error.message });
  }
};

export default createPublicOrder;
