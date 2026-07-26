import mongoose from "mongoose";
import Order from "../../Models/Order.js";

const customerObjectId = (customer) => {
  const id = customer?._id || customer?.id;
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) return null;
  return new mongoose.Types.ObjectId(String(id));
};

const ownsOrder = (order, customerId) => {
  if (!order || !customerId) return false;
  return String(order.userId || "") === String(customerId);
};

/** GET /myorders — only this logged-in customer's orders */
export const getMyOrders = async (req, res) => {
  try {
    const customerId = customerObjectId(req.customer);
    if (!customerId) {
      return res.status(401).json({ message: "Not authorized." });
    }

    // Strict: never match by phone (shared/empty phones leaked other customers' orders)
    const orders = await Order.find({ userId: customerId }).sort({ createdAt: -1 });
    return res.status(200).json({ orders });
  } catch (error) {
    console.error("getMyOrders:", error);
    return res.status(500).json({ message: "Server error." });
  }
};

/** DELETE /myorders/clear-all */
export const clearAllOrders = async (req, res) => {
  try {
    const customerId = customerObjectId(req.customer);
    if (!customerId) {
      return res.status(401).json({ message: "Not authorized." });
    }

    await Order.deleteMany({
      userId: customerId,
      status: { $in: ["delivered", "cancelled"] },
    });
    return res.status(200).json({ message: "Order history cleared." });
  } catch (error) {
    console.error("clearAllOrders:", error);
    return res.status(500).json({ message: "Server error." });
  }
};

/** GET /orders/:id — single order detail (owner only) */
export const getOrderById = async (req, res) => {
  try {
    const customerId = customerObjectId(req.customer);
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found." });
    if (!ownsOrder(order, customerId)) {
      return res.status(403).json({ message: "Not allowed to view this order." });
    }
    return res.status(200).json({ order });
  } catch (error) {
    return res.status(500).json({ message: "Server error." });
  }
};

/** DELETE /orders/:id — cancel order (owner only, only if still pending) */
export const cancelOrder = async (req, res) => {
  try {
    const customerId = customerObjectId(req.customer);
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found." });
    if (!ownsOrder(order, customerId)) {
      return res.status(403).json({ message: "Not allowed to cancel this order." });
    }
    if (!["pending", "confirmed"].includes(order.status)) {
      return res.status(400).json({ message: "This order can no longer be cancelled." });
    }
    order.status = "cancelled";
    await order.save();
    return res.status(200).json({ message: "Order cancelled.", order });
  } catch (error) {
    return res.status(500).json({ message: "Server error." });
  }
};
