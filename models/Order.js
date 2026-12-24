import mongoose from "mongoose";

export const ORDER_STATUSES = [
  "Pending",
  "Confirmed",
  "Processing",
  "Ready for Delivery",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
];

const itemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    name: String,
    image: String,
    unit: String,
    price: Number,
    unitPrice: Number,
    quantity: Number,
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    checkoutId: { type: String, required: true, index: true },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    customerName: String,
    store: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Store",
      required: true,
    },
    storeName: String,
    manager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    items: [itemSchema],
    subtotal: Number,
    discount: Number,
    deliveryCharge: Number,
    total: Number,
    delivery: { name: String, phone: String, address: String },
    paymentMethod: { type: String, enum: ["cod", "stripe"], required: true },
    paymentStatus: {
      type: String,
      enum: ["Paid", "Unpaid"],
      default: "Unpaid",
    },
    status: { type: String, enum: ORDER_STATUSES, default: "Pending" },
    awaitingPayment: { type: Boolean, default: false },
    transactionId: String,
  },
  { timestamps: true },
);

orderSchema.index({ manager: 1, createdAt: -1 });

export default mongoose.model("Order", orderSchema);
