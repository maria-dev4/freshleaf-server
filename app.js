import "dotenv/config";
import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import cookieParser from "cookie-parser";
import mongoSanitize from "express-mongo-sanitize";
import { rateLimit } from "express-rate-limit";
import { toNodeHandler } from "better-auth/node";
import { initAuth } from "./auth.js";
import productRoutes from "./routes/products.js";
import cartRoutes from "./routes/cart.js";
import wishlistRoutes from "./routes/wishlist.js";
import orderRoutes from "./routes/orders.js";
import statsRoutes from "./routes/stats.js";
import adminRoutes from "./routes/admin.js";
import profileRoutes from "./routes/profile.js";
import uploadRoutes from "./routes/upload.js";
import aiRoutes from "./routes/ai.js";

const app = express();

let connection = null;

export const connectDb = () => {
  if (!connection) {
    connection = mongoose.connect(process.env.MONGODB_URI).catch((error) => {
      connection = null;
      throw error;
    });
  }
  return connection;
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  message: { message: "Too many attempts, please try again later" },
});

let authHandler = null;
const lazyAuthHandler = async (req, res, next) => {
  try {
    const auth = await initAuth();
    if (!authHandler) authHandler = toNodeHandler(auth);
    await authHandler(req, res);
  } catch (error) {
    next(error);
  }
};

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(cookieParser());
app.use(mongoSanitize());
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 600 }));

app.use(async (req, res, next) => {
  await connectDb();
  next();
});

app.get("/", (req, res) => {
  res.json({ message: "FreshLeaf server is running" });
});

app.use("/api/auth", authLimiter, lazyAuthHandler);
app.use(express.json({ limit: "10kb" }));
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/ai", aiRoutes);

app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

app.use((error, req, res, next) => {
  console.error(error.message);
  res.status(500).json({ message: "Something went wrong on the server" });
});

export default app;
