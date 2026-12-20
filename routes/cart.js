import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import Cart from "../models/Cart.js";
import Product from "../models/Product.js";
import { verifyToken, allowRoles } from "../middleware/auth.js";

const router = Router();
router.use(verifyToken, allowRoles("customer"));

const addSchema = z.object({
  productId: z.string(),
  quantity: z.coerce.number().int().min(1).max(20).default(1),
});

const quantitySchema = z.object({
  quantity: z.coerce.number().int().min(1).max(20),
});

const getCart = async (userId) => {
  const existing = await Cart.findOne({ user: userId });
  if (existing) return existing;
  return Cart.create({ user: userId, items: [] });
};

const buildResponse = async (userId) => {
  const cart = await Cart.findOne({ user: userId }).populate("items.product");
  const items = (cart?.items || [])
    .filter((item) => item.product)
    .map((item) => ({ product: item.product, quantity: item.quantity }));
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = items.reduce(
    (sum, item) => sum + item.quantity * item.product.finalPrice,
    0,
  );
  return { items, count, total };
};

router.get("/", async (req, res) => {
  res.json(await buildResponse(req.user._id));
});

router.post("/add", async (req, res) => {
  const parsed = addSchema.safeParse(req.body);
  if (!parsed.success || !mongoose.isValidObjectId(parsed.data.productId)) {
    return res.status(400).json({ message: "Invalid product" });
  }
  const { productId, quantity } = parsed.data;
  const product = await Product.findById(productId);
  if (!product) {
    return res.status(404).json({ message: "Product not found" });
  }
  if (product.stock === 0) {
    return res.status(400).json({ message: "This product is out of stock" });
  }
  const cart = await getCart(req.user._id);
  const item = cart.items.find((entry) => entry.product.equals(product._id));
  const nextQuantity = (item ? item.quantity : 0) + quantity;
  if (nextQuantity > product.stock) {
    return res
      .status(400)
      .json({ message: `Only ${product.stock} available in stock` });
  }
  if (item) {
    item.quantity = nextQuantity;
  } else {
    cart.items.push({ product: product._id, quantity });
  }
  await cart.save();
  res.json(await buildResponse(req.user._id));
});

router.patch("/:productId", async (req, res) => {
  const parsed = quantitySchema.safeParse(req.body);
  if (!parsed.success || !mongoose.isValidObjectId(req.params.productId)) {
    return res.status(400).json({ message: "Invalid quantity" });
  }
  const product = await Product.findById(req.params.productId);
  if (!product) {
    return res.status(404).json({ message: "Product not found" });
  }
  if (parsed.data.quantity > product.stock) {
    return res
      .status(400)
      .json({ message: `Only ${product.stock} available in stock` });
  }
  const cart = await getCart(req.user._id);
  const item = cart.items.find((entry) => entry.product.equals(product._id));
  if (!item) {
    return res.status(404).json({ message: "Item is not in your cart" });
  }
  item.quantity = parsed.data.quantity;
  await cart.save();
  res.json(await buildResponse(req.user._id));
});

router.delete("/:productId", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) {
    return res.status(404).json({ message: "Item not found" });
  }
  const cart = await getCart(req.user._id);
  cart.items = cart.items.filter(
    (entry) => !entry.product.equals(req.params.productId),
  );
  await cart.save();
  res.json(await buildResponse(req.user._id));
});

router.delete("/", async (req, res) => {
  const cart = await getCart(req.user._id);
  cart.items = [];
  await cart.save();
  res.json(await buildResponse(req.user._id));
});

export default router;
