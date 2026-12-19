import mongoose from "mongoose";

const transactionSchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    orderNumber: { type: String, required: true },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    customerName: String,
    amount: { type: Number, required: true },
    method: { type: String, enum: ["cod", "stripe"], required: true },
    status: { type: String, enum: ["Paid", "Unpaid"], default: "Unpaid" },
    transactionId: { type: String, required: true },
    paidAt: Date,
  },
  { timestamps: true },
);

transactionSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model("Transaction", transactionSchema);
