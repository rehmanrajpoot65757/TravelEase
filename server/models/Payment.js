const crypto = require("crypto");
const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, immutable: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    amount: { type: Number, required: true, min: [0.01, "Payment amount must be positive"] },
    currency: { type: String, enum: ["PKR"], default: "PKR", immutable: true },
    paymentMethod: { type: String, enum: ["sandbox_card", "sandbox_wallet"], required: true, immutable: true },
    status: {
      type: String,
      enum: ["test_succeeded", "test_failed"],
      required: true,
      immutable: true
    },
    transactionReference: {
      type: String,
      unique: true,
      required: true,
      immutable: true,
      default: () => `TEST-${crypto.randomBytes(10).toString("hex").toUpperCase()}`
    },
    paymentDate: { type: Date, default: Date.now, immutable: true },
    mode: { type: String, enum: ["sandbox"], default: "sandbox", immutable: true }
  },
  { timestamps: true }
);

paymentSchema.index({ customer: 1, createdAt: -1 });
paymentSchema.index({ booking: 1, createdAt: -1 });

module.exports = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
