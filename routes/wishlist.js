import { Router } from "express";
import mongoose from "mongoose";
import Wishlist from "../models/Wishlist.js";
import Product from "../models/Product.js";
import { verifyToken, allowRoles } from "../middleware/auth.js";

const router = Router();
router.use(verifyToken, allowRoles("customer"));

const getProducts = async (userId) => {
  const list = await Wishlist.findOne({ user: userId }).populate("products");
  return (list?.products || []).filter(Boolean);
};

router.get("/", async (req, res) => {
  res.json({ products: await getProducts(req.user._id) });
});

router.post("/:productId", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) {
    return res.status(404).json({ message: "Product not found" });
  }
  const exists = await Product.exists({ _id: req.params.productId });
  if (!exists) {
    return res.status(404).json({ message: "Product not found" });
  }
  await Wishlist.findOneAndUpdate(
    { user: req.user._id },
    { $addToSet: { products: req.params.productId } },
    { upsert: true },
  );
  res.json({ products: await getProducts(req.user._id) });
});

router.delete("/:productId", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) {
    return res.status(404).json({ message: "Product not found" });
  }
  await Wishlist.findOneAndUpdate(
    { user: req.user._id },
    { $pull: { products: req.params.productId } },
  );
  res.json({ products: await getProducts(req.user._id) });
});

export default router;
