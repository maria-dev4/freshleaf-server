import { Router } from "express";
import Order, { ORDER_STATUSES } from "../models/Order.js";
import Product from "../models/Product.js";
import Store from "../models/Store.js";
import Transaction from "../models/Transaction.js";
import User from "../models/User.js";
import { verifyToken, allowRoles } from "../middleware/auth.js";

const router = Router();
router.use(verifyToken);

const DAY = 24 * 60 * 60 * 1000;
const timezone = "Asia/Dhaka";

const statusChart = (rows) =>
  ORDER_STATUSES.map((name) => ({
    name,
    value: rows.find((row) => row._id === name)?.count || 0,
  }));

const lastSevenDays = (rows) => {
  const map = new Map(rows.map((row) => [row._id, row.value]));
  return Array.from({ length: 7 }).map((_, index) => {
    const id = new Date(Date.now() - (6 - index) * DAY).toLocaleDateString(
      "en-CA",
      {
        timeZone: timezone,
      },
    );
    return { date: id.slice(5), value: map.get(id) || 0 };
  });
};

const dayGroup = (field, sumField) => ({
  _id: { $dateToString: { format: "%Y-%m-%d", date: field, timezone } },
  value: { $sum: sumField },
});

const countOf = (rows, status) =>
  rows.find((row) => row._id === status)?.count || 0;

router.get("/customer", allowRoles("customer"), async (req, res) => {
  const match = { customer: req.user._id, awaitingPayment: { $ne: true } };
  const [rows, recent] = await Promise.all([
    Order.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Order.find(match)
      .sort({ createdAt: -1 })
      .limit(5)
      .select("orderNumber storeName total status paymentStatus createdAt"),
  ]);
  res.json({
    total: rows.reduce((sum, row) => sum + row.count, 0),
    pending: countOf(rows, "Pending"),
    completed: countOf(rows, "Delivered"),
    cancelled: countOf(rows, "Cancelled"),
    statusChart: statusChart(rows),
    recent,
  });
});

router.get("/manager", allowRoles("manager"), async (req, res) => {
  const orderMatch = { manager: req.user._id, awaitingPayment: { $ne: true } };
  const since = new Date(Date.now() - 7 * DAY);

  const [productRows, statusRows, salesRows, salesTotal] = await Promise.all([
    Product.aggregate([
      { $match: { manager: req.user._id } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          available: { $sum: { $cond: [{ $gt: ["$stock", 0] }, 1, 0] } },
          low: {
            $sum: {
              $cond: [
                { $and: [{ $gt: ["$stock", 0] }, { $lte: ["$stock", 10] }] },
                1,
                0,
              ],
            },
          },
          out: { $sum: { $cond: [{ $eq: ["$stock", 0] }, 1, 0] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: orderMatch },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      {
        $match: {
          ...orderMatch,
          status: { $ne: "Cancelled" },
          createdAt: { $gte: since },
        },
      },
      { $group: dayGroup("$createdAt", "$total") },
    ]),
    Order.aggregate([
      { $match: { ...orderMatch, status: { $ne: "Cancelled" } } },
      { $group: { _id: null, total: { $sum: "$total" } } },
    ]),
  ]);

  const products = productRows[0] || { total: 0, available: 0, low: 0, out: 0 };
  res.json({
    totalProducts: products.total,
    availableProducts: products.available,
    lowStock: products.low,
    outOfStock: products.out,
    totalOrders: statusRows.reduce((sum, row) => sum + row.count, 0),
    pendingOrders: countOf(statusRows, "Pending"),
    completedOrders: countOf(statusRows, "Delivered"),
    totalSales: salesTotal[0]?.total || 0,
    statusChart: statusChart(statusRows),
    salesChart: lastSevenDays(salesRows),
  });
});

router.get("/admin", allowRoles("admin"), async (req, res) => {
  const since = new Date(Date.now() - 7 * DAY);

  const [
    customers,
    managers,
    stores,
    products,
    statusRows,
    revenueRows,
    revenueTotal,
  ] = await Promise.all([
    User.countDocuments({ role: "customer" }),
    User.countDocuments({ role: "manager" }),
    Store.countDocuments(),
    Product.countDocuments(),
    Order.aggregate([
      { $match: { awaitingPayment: { $ne: true } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Transaction.aggregate([
      { $match: { status: "Paid", paidAt: { $gte: since } } },
      { $group: dayGroup("$paidAt", "$amount") },
    ]),
    Transaction.aggregate([
      { $match: { status: "Paid" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);

  res.json({
    customers,
    managers,
    stores,
    products,
    totalOrders: statusRows.reduce((sum, row) => sum + row.count, 0),
    pendingOrders: countOf(statusRows, "Pending"),
    deliveredOrders: countOf(statusRows, "Delivered"),
    revenue: revenueTotal[0]?.total || 0,
    statusChart: statusChart(statusRows),
    revenueChart: lastSevenDays(revenueRows),
  });
});

export default router;
