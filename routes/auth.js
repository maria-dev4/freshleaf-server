import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import User from "../models/User.js";
import Store from "../models/Store.js";
import { verifyToken } from "../middleware/auth.js";
import { sendMail } from "../utils/mailer.js";

const router = Router();
const isProduction = process.env.NODE_ENV === "production";
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  message: { message: "Too many attempts, please try again later" },
});

const passwordRule = z
  .string()
  .min(6, "Password must be at least 6 characters")
  .regex(/[A-Z]/, "Password must have an uppercase letter")
  .regex(/[a-z]/, "Password must have a lowercase letter");

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  email: z.string().trim().email("Enter a valid email"),
  photoURL: z
    .string()
    .trim()
    .url("Enter a valid photo URL")
    .optional()
    .or(z.literal("")),
  password: passwordRule,
  role: z.enum(["customer", "manager"]),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const googleSchema = z.object({
  credential: z.string().min(20),
  role: z.enum(["customer", "manager"]).default("customer"),
});

const forgotSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
});

const resetSchema = z.object({
  email: z.string().trim().email(),
  token: z.string().length(64),
  password: passwordRule,
});

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  photoURL: user.photoURL,
  role: user.role,
  storeName: user.storeName,
});

const issueToken = (res, user) => {
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
  res.cookie("token", token, {
    ...cookieOptions,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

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
  issueToken(res, user);
  res.json({ message: "Login successful", user: publicUser(user) });
});

router.post("/google", authLimiter, async (req, res) => {
  const parsed = googleSchema.safeParse(req.body);
  if (!parsed.success || !process.env.GOOGLE_CLIENT_ID) {
    return res.status(400).json({ message: "Google sign-in is not available" });
  }
  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: parsed.data.credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch {
    return res
      .status(401)
      .json({ message: "Google sign-in could not be verified" });
  }
  if (!payload?.email || !payload.email_verified) {
    return res
      .status(401)
      .json({ message: "Your Google email is not verified" });
  }

  let user = await User.findOne({ email: payload.email.toLowerCase() });
  if (user && !["customer", "manager", "admin"].includes(user.role)) {
    user.role = "customer";
    await user.save();
  }
  if (!user) {
    const role = parsed.data.role;
    const name = payload.name || payload.email.split("@")[0];
    user = await User.create({
      name,
      email: payload.email,
      photoURL: payload.picture || "",
      role,
      provider: "google",
      storeName: role === "manager" ? `${name}'s Store` : "",
    });
    if (role === "manager") {
      await Store.create({ name: user.storeName, manager: user._id });
    }
  }
  if (!user.isActive) {
    return res
      .status(403)
      .json({ message: "Your account has been deactivated" });
  }
  issueToken(res, user);
  res.json({ message: "Login successful", user: publicUser(user) });
});

router.post("/forgot-password", authLimiter, async (req, res) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  const user = await User.findOne({ email: parsed.data.email.toLowerCase() });
  if (user && user.isActive) {
    const token = crypto.randomBytes(32).toString("hex");
    user.resetTokenHash = hashToken(token);
    user.resetExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    const link = `${process.env.CLIENT_URL}/reset-password?token=${token}&email=${encodeURIComponent(user.email)}`;
    try {
      await sendMail({
        to: user.email,
        subject: "Reset your FreshLeaf password",
        text: `Hello ${user.name},\n\nUse this link to set a new password. It expires in 30 minutes.\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
        html: `<p>Hello ${user.name},</p><p>Use the button below to set a new password. The link expires in 30 minutes.</p><p><a href="${link}" style="background:#405b35;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none">Reset password</a></p><p>If you did not ask for this, you can ignore this email.</p>`,
      });
    } catch (error) {
      console.error("Reset email failed:", error.message);
    }
  }
  res.json({
    message: "If an account exists for this email, a reset link has been sent.",
  });
});

router.post("/reset-password", authLimiter, async (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  const { email, token, password } = parsed.data;
  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+resetTokenHash +resetExpires",
  );
  const valid =
    user &&
    user.resetTokenHash &&
    user.resetExpires &&
    user.resetExpires > new Date() &&
    user.resetTokenHash === hashToken(token);
  if (!valid) {
    return res
      .status(400)
      .json({ message: "This reset link is invalid or has expired" });
  }
  user.password = await bcrypt.hash(password, 12);
  user.resetTokenHash = undefined;
  user.resetExpires = undefined;
  await user.save();
  res.json({ message: "Password updated. You can login now." });
});

router.get("/me", verifyToken, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post("/logout", (req, res) => {
  res.clearCookie("token", cookieOptions);
  res.json({ message: "Logged out" });
});

export default router;
