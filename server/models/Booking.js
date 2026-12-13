const crypto = require("crypto");
const mongoose = require("mongoose");

const bookingSchema = new mongoose.Schema(
  {
    bookingReference: {
      type: String,
      unique: true,
      required: true,
      immutable: true,
      default: () => `TE-${crypto.randomBytes(8).toString("hex").toUpperCase()}`
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true
    },
    idempotencyKey: {
      type: String,
      maxlength: [128, "Idempotency key cannot exceed 128 characters"],
      select: false
    },
    idempotencyFingerprint: {
      type: String,
      select: false
    },
    journey: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Journey",
      required: true,
      immutable: true
    },
    passengerName: {
      type: String,
      required: true,
      trim: true,
      maxlength: [120, "Passenger name cannot exceed 120 characters"]
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: [254, "Email cannot exceed 254 characters"]
    },
    company: { type: String, required: true, trim: true },
    journeyIsDemo: { type: Boolean, default: false, immutable: true },
    transportType: { type: String, enum: ["Bus", "Train", "Flight"], required: true },
    from: { type: String, required: true, trim: true },
    to: { type: String, required: true, trim: true },
    travelDate: { type: Date, required: true },
    departureDateTime: { type: Date, required: true },
    arrivalDateTime: { type: Date, required: true },
    passengers: {
      type: Number,
      required: true,
      min: [1, "At least one seat must be booked"],
      validate: { validator: Number.isInteger, message: "Passenger count must be a whole number" }
    },
    totalPrice: {
      type: Number,
      required: true,
      min: [0.01, "Total price must be greater than zero"],
      max: [20000000000, "Total price exceeds the supported limit"],
      validate: { validator: Number.isFinite, message: "Total price must be a valid number" }
    },
    status: {
      type: String,
      enum: ["confirmed", "cancelled", "completed"],
      default: "confirmed",
      required: true
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "test_succeeded", "test_failed", "cancelled"],
      default: "unpaid",
      required: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.idempotencyKey;
        delete ret.idempotencyFingerprint;
        delete ret.__v;
        return ret;
      }
    }
  }
);

bookingSchema.index({ customer: 1, createdAt: -1 });
bookingSchema.index({ journey: 1, status: 1 });
bookingSchema.index(
  { customer: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);

module.exports = mongoose.models.Booking || mongoose.model("Booking", bookingSchema);
