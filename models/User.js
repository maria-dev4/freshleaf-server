import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    emailVerified: { type: Boolean, default: false },
    password: { type: String, select: false },
    photoURL: { type: String, default: "" },
    role: {
      type: String,
      enum: ["customer", "manager", "admin"],
      default: "customer",
    },
    storeName: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    provider: {
      type: String,
      enum: ["credentials", "google"],
      default: "credentials",
    },
    resetTokenHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
  },
  { timestamps: true },
);

export default mongoose.model("User", userSchema);
