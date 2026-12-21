import { Router } from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import Stripe from "stripe";
import { z } from "zod";
import Cart from "../models/Cart.js";
import Product from "../models/Product.js";
import Order, { ORDER_STATUSES } from "../models/Order.js";
import Transaction from "../models/Transaction.js";
import { verifyToken, allowRoles } from "../middleware/auth.js";
import { buildGroups } from "../utils/pricing.js";

const router = Router();
const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

router.use(verifyToken);

const checkoutSchema = z.object({
  delivery: z.object({
    name: z.string().trim().min(2, "Enter the receiver name").max(60),
    phone: z
      .string()
      .trim()
      .regex(
        /^(?:\+?88)?01[3-9]\d{8}$/,
        "Enter a valid Bangladeshi mobile number",
      ),
    address: z
      .string()
      .trim()
      .min(10, "Please enter a full delivery address")
      .max(250),
  }),
  paymentMethod: z.enum(["cod", "stripe"]),
});

const statusSchema = z.object({ status: z.enum(ORDER_STATUSES) });

const toMinor = (amount) => {
  const currency = (process.env.STRIPE_CURRENCY || "bdt").toLowerCase();
  const rate = Number(process.env.STRIPE_BDT_PER_USD) || 120;
  const value = currency === "bdt" ? amount : amount / rate;
  return Math.round(value * 100);
};

const makeOrderNumber = () =>
  `FL-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

const loadCartItems = async (userId) => {
  const cart = await Cart.findOne({ user: userId }).populate("items.product");
  return (cart?.items || [])
    .filter((item) => item.product)
    .map((item) => ({ product: item.product, quantity: item.quantity }));
};

const releaseStock = async (list) => {
  await Promise.all(
    list.map((item) =>
      Product.updateOne(
        { _id: item.product._id },
        { $inc: { stock: item.quantity } },
      ),
    ),
  );
};

const restoreStock = async (order) => {
  await Promise.all(
    order.items.map((item) =>
      Product.updateOne(
        { _id: item.product },
        { $inc: { stock: item.quantity } },
      ),
    ),
  );
};

const cancelOrder = async (order) => {
  let refundFailed = false;
  if (order.paymentMethod === "stripe" && order.paymentStatus === "Paid") {
    try {
      await stripe.refunds.create({
        payment_intent: order.transactionId,
        amount: toMinor(order.total),
      });
      order.paymentStatus = "Unpaid";
      await Transaction.updateOne({ order: order._id }, { status: "Unpaid" });
    } catch {
      refundFailed = true;
    }
  }
  order.status = "Cancelled";
  order.awaitingPayment = false;
  await order.save();
  await restoreStock(order);
  return { refundFailed };
};

const cancelAwaiting = async (userId, checkoutId) => {
  const filter = {
    customer: userId,
    awaitingPayment: true,
    paymentStatus: "Unpaid",
  };
  if (checkoutId) filter.checkoutId = checkoutId;
  const orders = await Order.find(filter);
  for (const order of orders) {
    await cancelOrder(order);
  }
  return orders.length;
};

const clearCart = (userId) =>
  Cart.updateOne({ user: userId }, { $set: { items: [] } });

router.get("/preview", allowRoles("customer"), async (req, res) => {
  const items = await loadCartItems(req.user._id);
  const groups = buildGroups(items);
  const sum = (key) => groups.reduce((total, group) => total + group[key], 0);
  res.json({
    groups: groups.map((group) => ({
      storeName: group.storeName,
      itemCount: group.items.reduce((total, item) => total + item.quantity, 0),
      subtotal: group.subtotal,
      discount: group.discount,
      deliveryCharge: group.deliveryCharge,
      total: group.total,
    })),
    subtotal: sum("subtotal"),
    discount: sum("discount"),
    deliveryCharge: sum("deliveryCharge"),
    total: sum("total"),
  });
});

router.post("/checkout", allowRoles("customer"), async (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  const { delivery, paymentMethod } = parsed.data;
  if (paymentMethod === "stripe" && !stripe) {
    return res
      .status(503)
      .json({ message: "Online payment is not available right now" });
  }

  await cancelAwaiting(req.user._id);

  const items = await loadCartItems(req.user._id);
  if (items.length === 0) {
    return res.status(400).json({ message: "Your cart is empty" });
  }

  const reserved = [];
  for (const item of items) {
    const result = await Product.updateOne(
      { _id: item.product._id, stock: { $gte: item.quantity } },
      { $inc: { stock: -item.quantity } },
    );
    if (result.modifiedCount === 0) {
      await releaseStock(reserved);
      return res
        .status(400)
        .json({ message: `${item.product.name} does not have enough stock` });
    }
    reserved.push(item);
  }

  const checkoutId = crypto.randomUUID();
  const groups = buildGroups(items);
  let orders;

  try {
    orders = await Order.insertMany(
      groups.map((group) => ({
        orderNumber: makeOrderNumber(),
        checkoutId,
        customer: req.user._id,
        customerName: req.user.name,
        store: group.store,
        storeName: group.storeName,
        manager: group.manager,
        items: group.items.map(({ product, quantity }) => ({
          product: product._id,
          name: product.name,
          image: product.image,
          unit: product.unit,
          price: product.price,
          unitPrice: product.finalPrice,
          quantity,
        })),
        subtotal: group.subtotal,
        discount: group.discount,
        deliveryCharge: group.deliveryCharge,
        total: group.total,
        delivery,
        paymentMethod,
        awaitingPayment: paymentMethod === "stripe",
      })),
    );
    await Transaction.insertMany(
      orders.map((order) => ({
        order: order._id,
        orderNumber: order.orderNumber,
        customer: req.user._id,
        customerName: req.user.name,
        amount: order.total,
        method: paymentMethod,
        status: "Unpaid",
        transactionId:
          paymentMethod === "cod"
            ? `COD-${order.orderNumber}`
            : `PENDING-${order.orderNumber}`,
      })),
    );
  } catch (error) {
    await releaseStock(reserved);
    await Order.deleteMany({ checkoutId });
    throw error;
  }

  if (paymentMethod === "cod") {
    await clearCart(req.user._id);
    return res.status(201).json({
      message: "Order placed successfully",
      orders: orders.map((order) => order.orderNumber),
    });
  }

  try {
    const currency = (process.env.STRIPE_CURRENCY || "bdt").toLowerCase();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      customer_email: req.user.email,
      client_reference_id: String(req.user._id),
      line_items: orders.map((order) => ({
        quantity: 1,
        price_data: {
          currency,
          unit_amount: toMinor(order.total),
          product_data: {
            name: `Order ${order.orderNumber} - ${order.storeName}`,
          },
        },
      })),
      metadata: { checkoutId },
      success_url: `${process.env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.CLIENT_URL}/payment/cancel?checkout=${checkoutId}`,
    });
    res.status(201).json({ url: session.url });
  } catch (error) {
    console.error(error.message);
    await cancelAwaiting(req.user._id, checkoutId);
    res
      .status(502)
      .json({ message: "Could not start the payment. Please try again." });
  }
});

router.post("/confirm", allowRoles("customer"), async (req, res) => {
  const sessionId = req.body?.sessionId;
  if (
    typeof sessionId !== "string" ||
    !sessionId.startsWith("cs_") ||
    !stripe
  ) {
    return res.status(400).json({ message: "Invalid payment session" });
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const checkoutId = session.metadata?.checkoutId;
  if (!checkoutId || session.client_reference_id !== String(req.user._id)) {
    return res
      .status(403)
      .json({ message: "This payment does not belong to you" });
  }
  if (session.payment_status !== "paid") {
    return res.status(400).json({ message: "Payment was not completed" });
  }

  const orders = await Order.find({
    checkoutId,
    customer: req.user._id,
    status: { $ne: "Cancelled" },
  });
  if (orders.length === 0) {
    return res.status(404).json({ message: "Order not found" });
  }

  const paymentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id;

  for (const order of orders) {
    order.paymentStatus = "Paid";
    order.awaitingPayment = false;
    order.transactionId = paymentId || session.id;
    await order.save();
  }

  await Transaction.updateMany(
    { order: { $in: orders.map((order) => order._id) } },
    {
      status: "Paid",
      transactionId: paymentId || session.id,
      paidAt: new Date(),
    },
  );
  await clearCart(req.user._id);

  res.json({
    orders: orders.map((order) => order.orderNumber),
    total: orders.reduce((sum, order) => sum + order.total, 0),
  });
});

router.post("/cancel-payment", allowRoles("customer"), async (req, res) => {
  const checkoutId =
    typeof req.body?.checkoutId === "string" ? req.body.checkoutId : undefined;
  const cancelled = await cancelAwaiting(req.user._id, checkoutId);
  res.json({ cancelled });
});

router.get("/mine", allowRoles("customer"), async (req, res) => {
  const orders = await Order.find({
    customer: req.user._id,
    awaitingPayment: { $ne: true },
  })
    .sort({ createdAt: -1 })
    .limit(100);
  res.json({ orders });
});

router.patch("/:id/cancel", allowRoles("customer"), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: "Order not found" });
  }
  const order = await Order.findOne({
    _id: req.params.id,
    customer: req.user._id,
  });
  if (!order) {
    return res.status(404).json({ message: "Order not found" });
  }
  if (!["Pending", "Confirmed"].includes(order.status)) {
    return res
      .status(400)
      .json({ message: "This order can no longer be cancelled" });
  }
  const { refundFailed } = await cancelOrder(order);
  res.json({
    message: refundFailed
      ? "Order cancelled. Your refund will be processed manually."
      : "Order cancelled successfully",
    order,
  });
});

router.get("/manager", allowRoles("manager"), async (req, res) => {
  const filter = { manager: req.user._id, awaitingPayment: { $ne: true } };
  if (ORDER_STATUSES.includes(req.query.status))
    filter.status = req.query.status;
  const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ orders });
});

router.patch("/manager/:id/status", allowRoles("manager"), async (req, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid order status" });
  }
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: "Order not found" });
  }
  const order = await Order.findOne({
    _id: req.params.id,
    manager: req.user._id,
    awaitingPayment: { $ne: true },
  });
  if (!order) {
    return res.status(404).json({ message: "Order not found" });
  }
  if (["Delivered", "Cancelled"].includes(order.status)) {
    return res.status(400).json({ message: "This order is already closed" });
  }
  if (parsed.data.status === order.status) {
    return res.json({ message: "Order status updated", order });
  }

  let message = "Order status updated";
  if (parsed.data.status === "Cancelled") {
    const { refundFailed } = await cancelOrder(order);
    if (refundFailed)
      message = "Order cancelled. The online payment needs a manual refund.";
  } else {
    order.status = parsed.data.status;
    if (parsed.data.status === "Delivered" && order.paymentMethod === "cod") {
      order.paymentStatus = "Paid";
      await Transaction.updateOne(
        { order: order._id },
        { status: "Paid", paidAt: new Date() },
      );
    }
    await order.save();
  }
  res.json({ message, order });
});

export default router;
