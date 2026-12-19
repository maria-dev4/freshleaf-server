import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import User from "../models/User.js";
import Transaction from "../models/Transaction.js";
import { verifyToken, allowRoles } from "../middleware/auth.js";

const router = Router();
router.use(verifyToken, allowRoles("admin"));

router.get("/managers", async (req, res) => {
  const managers = await User.find({ role: "manager" })
    .select("name email photoURL storeName isActive createdAt")
    .sort({ createdAt: -1 });
  res.json({ managers });
});

router.patch("/managers/:id/status", async (req, res) => {
  const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
  if (!parsed.success || !mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Invalid request" });
  }
  const manager = await User.findOne({ _id: req.params.id, role: "manager" });
  if (!manager) {
    return res.status(404).json({ message: "Store manager not found" });
  }
  manager.isActive = parsed.data.isActive;
  await manager.save();
  res.json({
    message: manager.isActive
      ? "Manager account activated"
      : "Manager account deactivated",
  });
});

router.get("/transactions", async (req, res) => {
  const filter = {};
  if (["Paid", "Unpaid"].includes(req.query.status))
    filter.status = req.query.status;
  const transactions = await Transaction.find(filter)
    .sort({ createdAt: -1 })
    .limit(200);
  res.json({ transactions });
});

export default router;
