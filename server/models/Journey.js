const mongoose = require("mongoose");
const crypto = require("crypto");

const journeySchema = new mongoose.Schema(
  {
    operator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    deduplicationKey: {
      type: String,
      select: false
    },
    isDemo: {
      type: Boolean,
      default: false,
      immutable: true
    },
    demoKey: {
      type: String,
      select: false,
      immutable: true
    },
    company: {
      type: String,
      required: [true, "Transport company is required"],
      trim: true,
      maxlength: [120, "Transport company cannot exceed 120 characters"]
    },
    transportType: {
      type: String,
      required: [true, "Transport type is required"],
      enum: {
        values: ["Bus", "Train", "Flight"],
        message: "Transport type must be Bus, Train or Flight"
      }
    },
    origin: {
      type: String,
      required: [true, "Origin is required"],
      trim: true,
      maxlength: [120, "Origin cannot exceed 120 characters"]
    },
    destination: {
      type: String,
      required: [true, "Destination is required"],
      trim: true,
      maxlength: [120, "Destination cannot exceed 120 characters"]
    },
    departureDateTime: {
      type: Date,
      required: [true, "Departure date and time are required"]
    },
    arrivalDateTime: {
      type: Date,
      required: [true, "Arrival date and time are required"]
    },
    ticketPrice: {
      type: Number,
      required: [true, "Ticket price is required"],
      min: [0.01, "Ticket price must be greater than zero"],
      max: [1000000000, "Ticket price exceeds the supported limit"],
      validate: {
        validator: Number.isFinite,
        message: "Ticket price must be a valid number"
      }
    },
    totalSeats: {
      type: Number,
      required: [true, "Total seats are required"],
      min: [1, "A journey must have at least one seat"],
      validate: {
        validator: Number.isInteger,
        message: "Total seats must be a whole number"
      }
    },
    availableSeats: {
      type: Number,
      required: [true, "Available seats are required"],
      min: [0, "Available seats cannot be negative"],
      validate: {
        validator: Number.isInteger,
        message: "Available seats must be a whole number"
      }
    },
    status: {
      type: String,
      enum: {
        values: ["scheduled", "cancelled", "completed"],
        message: "Status must be scheduled, cancelled or completed"
      },
      default: "scheduled",
      required: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.deduplicationKey;
        delete ret.demoKey;
        delete ret.__v;
        return ret;
      }
    }
  }
);

journeySchema.index({ status: 1, departureDateTime: 1 });
journeySchema.index({ operator: 1, departureDateTime: 1 });
journeySchema.index(
  { deduplicationKey: 1 },
  { unique: true, partialFilterExpression: { deduplicationKey: { $type: "string" } } }
);
journeySchema.index(
  { demoKey: 1 },
  { unique: true, partialFilterExpression: { demoKey: { $type: "string" } } }
);

journeySchema.pre("validate", function validateJourney() {
  if (this.origin && this.destination && this.origin.toLowerCase() === this.destination.toLowerCase()) {
    this.invalidate("destination", "Origin and destination must be different");
  }
  if (this.departureDateTime && this.arrivalDateTime && this.arrivalDateTime <= this.departureDateTime) {
    this.invalidate("arrivalDateTime", "Arrival must be after departure");
  }
  if (this.totalSeats != null && this.availableSeats != null && this.availableSeats > this.totalSeats) {
    this.invalidate("availableSeats", "Available seats cannot exceed total seats");
  }
  if (this.company && this.transportType && this.origin && this.destination && this.departureDateTime instanceof Date && !Number.isNaN(this.departureDateTime.getTime())) {
    const identity = [
      this.company.trim().toLowerCase(),
      this.transportType,
      this.origin.trim().toLowerCase(),
      this.destination.trim().toLowerCase(),
      this.departureDateTime.toISOString()
    ];
    this.deduplicationKey = crypto.createHash("sha256").update(JSON.stringify(identity)).digest("hex");
  }
});

module.exports = mongoose.models.Journey || mongoose.model("Journey", journeySchema);
