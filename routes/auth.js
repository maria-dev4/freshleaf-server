import { Router } from "express";
import Store from "../models/Store.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import User from "../models/User.js";
import { verifyToken } from "../middleware/auth.js";

const router = Router();
const isProduction = process.env.NODE_ENV === "production";

const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { message: "Too many attempts, please try again later" },
});

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  email: z.string().trim().email("Enter a valid email"),
  photoURL: z
    .string()
    .trim()
    .url("Enter a valid photo URL")
    .optional()
    .or(z.literal("")),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .regex(/[A-Z]/, "Password must have an uppercase letter")
    .regex(/[a-z]/, "Password must have a lowercase letter"),
  role: z.enum(["customer", "manager"]),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  photoURL: user.photoURL,
  role: user.role,
  storeName: user.storeName,
});

router.post("/register", authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  const { name, email, photoURL, password, role } = parsed.data;
  const exists = await User.findOne({ email: email.toLowerCase() });
  if (exists) {
    return res
      .status(409)
      .json({ message: "This email is already registered" });
  }
  const hashed = await bcrypt.hash(password, 12);
  const user = await User.create({
    name,
    email,
    photoURL,
    password: hashed,
    role,
    storeName: role === "manager" ? `${name}'s Store` : "",
  });
  if (role === "manager") {
    await Store.create({ name: user.storeName, manager: user._id });
  }
  res
    .status(201)
    .json({ message: "Registration successful", user: publicUser(user) });
});

router.post("/login", authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Email and password are required" });
  }
  const user = await User.findOne({
    email: parsed.data.email.toLowerCase(),
  }).select("+password");
  if (!user || !user.password) {
    return res.status(401).json({ message: "Invalid email or password" });
  }
  const match = await bcrypt.compare(parsed.data.password, user.password);
  if (!match) {
    return res.status(401).json({ message: "Invalid email or password" });
  }
  if (!user.isActive) {
    return res
      .status(403)
      .json({ message: "Your account has been deactivated" });
  }
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
  res.cookie("token", token, {
    ...cookieOptions,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ message: "Login successful", user: publicUser(user) });
});

router.get("/me", verifyToken, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post("/logout", (req, res) => {
  res.clearCookie("token", cookieOptions);
  res.json({ message: "Logged out" });
});

export default router;
