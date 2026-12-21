import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import Product from "../models/Product.js";
import Store from "../models/Store.js";
import { verifyToken, allowRoles } from "../middleware/auth.js";
import { CATEGORIES } from "../constants/categories.js";

const router = Router();

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pick = (value) => (typeof value === "string" ? value.trim() : "");

const sortOptions = {
  newest: { createdAt: -1 },
  "price-low": { finalPrice: 1 },
  "price-high": { finalPrice: -1 },
  name: { name: 1 },
};

const productSchema = z
  .object({
    name: z.string().trim().min(2, "Name is too short").max(80),
    description: z.string().trim().min(10, "Description is too short").max(600),
    image: z
      .string()
      .trim()
      .refine(
        (value) => /^https?:\/\//.test(value) || value.startsWith("/products/"),
        "Enter a valid image URL",
      ),
    category: z.enum(CATEGORIES),
    unit: z.string().trim().min(1, "Unit is required").max(20),
    price: z.coerce.number().positive("Price must be greater than 0"),
    discountPrice: z.coerce.number().min(0).default(0),
    stock: z.coerce.number().int().min(0, "Stock cannot be negative"),
  })
  .refine(
    (data) => data.discountPrice === 0 || data.discountPrice < data.price,
    {
      message: "Discounted price must be less than the regular price",
      path: ["discountPrice"],
    },
  );

const getStore = async (user) => {
  const existing = await Store.findOne({ manager: user._id });
  if (existing) return existing;
  return Store.create({
    name: user.storeName || `${user.name}'s Store`,
    manager: user._id,
  });
};

router.get("/", async (req, res) => {
  const search = pick(req.query.search);
  const category = pick(req.query.category);
  const store = pick(req.query.store);
  const filter = {};

  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { name: pattern },
      { category: pattern },
      { storeName: pattern },
    ];
  }
  if (CATEGORIES.includes(category)) filter.category = category;
  if (mongoose.isValidObjectId(store)) filter.store = store;

  const minPrice = Number(req.query.minPrice);
  const maxPrice = Number(req.query.maxPrice);
  if (minPrice > 0 || maxPrice > 0) {
    filter.finalPrice = {};
    if (minPrice > 0) filter.finalPrice.$gte = minPrice;
    if (maxPrice > 0) filter.finalPrice.$lte = maxPrice;
  }

  if (req.query.inStock === "true") filter.stock = { $gt: 0 };
  if (req.query.onSale === "true") filter.discountPrice = { $gt: 0 };

  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 12, 1), 24);
  const sort = sortOptions[pick(req.query.sort)] || sortOptions.newest;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit),
    Product.countDocuments(filter),
  ]);

  res.json({ products, total, page, pages: Math.ceil(total / limit) });
});

router.get("/featured", async (req, res) => {
  const products = await Product.find({ stock: { $gt: 0 } })
    .sort({ createdAt: -1 })
    .limit(8);
  res.json({ products });
});

router.get("/offers", async (req, res) => {
  const products = await Product.find({
    discountPrice: { $gt: 0 },
    stock: { $gt: 0 },
  })
    .sort({ createdAt: -1 })
    .limit(8);
  res.json({ products });
});

router.get("/meta", async (req, res) => {
  const grouped = await Product.aggregate([
    {
      $group: {
        _id: "$category",
        count: { $sum: 1 },
        image: { $first: "$image" },
      },
    },
  ]);
  const categories = CATEGORIES.map((name) => {
    const found = grouped.find((item) => item._id === name);
    return {
      name,
      count: found ? found.count : 0,
      image: found ? found.image : "",
    };
  });
  const stores = await Store.find().select("name").sort({ name: 1 });
  res.json({ categories, stores });
});

router.get("/mine", verifyToken, allowRoles("manager"), async (req, res) => {
  const products = await Product.find({ manager: req.user._id }).sort({
    createdAt: -1,
  });
  res.json({ products });
});

router.post("/", verifyToken, allowRoles("manager"), async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  const store = await getStore(req.user);
  const product = await Product.create({
    ...parsed.data,
    store: store._id,
    storeName: store.name,
    manager: req.user._id,
  });
  res.status(201).json({ message: "Product added successfully", product });
});

router.get("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: "Product not found" });
  }
  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ message: "Product not found" });
  }
  res.json({ product });
});

router.put("/:id", verifyToken, allowRoles("manager"), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: "Product not found" });
  }
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ message: "Product not found" });
  }
  if (!product.manager.equals(req.user._id)) {
    return res
      .status(403)
      .json({ message: "You can only edit your own products" });
  }
  product.set(parsed.data);
  await product.save();
  res.json({ message: "Product updated successfully", product });
});

router.delete("/:id", verifyToken, allowRoles("manager"), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ message: "Product not found" });
  }
  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ message: "Product not found" });
  }
  if (!product.manager.equals(req.user._id)) {
    return res
      .status(403)
      .json({ message: "You can only delete your own products" });
  }
  await product.deleteOne();
  res.json({ message: "Product deleted successfully" });
});

export default router;
