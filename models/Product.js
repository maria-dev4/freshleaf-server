import mongoose from "mongoose";
import { CATEGORIES } from "../constants/categories.js";

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    image: { type: String, required: true, trim: true },
    category: { type: String, enum: CATEGORIES, required: true },
    unit: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    discountPrice: { type: Number, default: 0, min: 0 },
    finalPrice: { type: Number, default: 0 },
    stock: { type: Number, required: true, min: 0, default: 0 },
    store: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Store",
      required: true,
    },
    storeName: { type: String, required: true },
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

productSchema.index({ category: 1, finalPrice: 1 });
productSchema.index({ store: 1 });
productSchema.index({ createdAt: -1 });

productSchema.pre("validate", function () {
  this.finalPrice = this.discountPrice > 0 ? this.discountPrice : this.price;
});

export default mongoose.model("Product", productSchema);

