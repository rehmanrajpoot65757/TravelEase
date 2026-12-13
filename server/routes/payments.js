const express = require("express");
const mongoose = require("mongoose");
const Payment = require("../models/Payment");
const Booking = require("../models/Booking");
const Journey = require("../models/Journey");
const { authenticate, authorize } = require("../middleware/auth");
const { emitBookingStatus } = require("../realtime/emitters");

const router = express.Router();
router.use(authenticate);

router.get("/", authorize("customer", "admin"), async (req, res, next) => {
  try {
    const page = Number.parseInt(req.query.page || "1", 10);
    const limit = Number.parseInt(req.query.limit || "50", 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: "page must be positive and limit must be between 1 and 100" });
    }
    const filter = req.user.role === "admin" ? {} : { customer: req.user._id };
    const [payments, total] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate("booking", "bookingReference status")
        .lean(),
      Payment.countDocuments(filter)
    ]);
    res.set("X-Total-Count", String(total));
    res.set("X-Page", String(page));
    res.set("X-Limit", String(limit));
    res.json(payments);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", authorize("customer", "admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid payment id" });
    const filter = req.user.role === "admin"
      ? { _id: req.params.id }
      : { _id: req.params.id, customer: req.user._id };
    const payment = await Payment.findOne(filter).populate("booking", "bookingReference status");
    if (!payment) return res.status(404).json({ message: "Payment not found" });
    res.json({ payment });
  } catch (error) {
    next(error);
  }
});

router.post("/sandbox", authorize("customer"), async (req, res, next) => {
  let session;
  try {
    if (process.env.PAYMENT_MODE !== "sandbox") {
      return res.status(503).json({ message: "Sandbox payment mode is disabled" });
    }
    const { bookingId, paymentMethod, testOutcome } = req.body || {};
    if (Object.keys(req.body || {}).some((key) => !["bookingId", "paymentMethod", "testOutcome"].includes(key))) {
      return res.status(400).json({ message: "Only bookingId, paymentMethod and testOutcome are accepted" });
    }
    if (!mongoose.isValidObjectId(bookingId)) return res.status(400).json({ message: "A valid bookingId is required" });
    if (!["sandbox_card", "sandbox_wallet"].includes(paymentMethod)) {
      return res.status(400).json({ message: "Choose sandbox_card or sandbox_wallet" });
    }
    if (!["approved", "declined"].includes(testOutcome)) {
      return res.status(400).json({ message: "testOutcome must be approved or declined" });
    }

    let booking;
    let payment;
    let journey;
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      booking = await Booking.findOne({ _id: bookingId, customer: req.user._id }).session(session);
      if (!booking) {
        const error = new Error("Booking not found");
        error.status = 404;
        throw error;
      }
      if (booking.status !== "confirmed") {
        const error = new Error("Only confirmed bookings can enter sandbox checkout");
        error.status = 409;
        throw error;
      }
      if (booking.paymentStatus === "test_succeeded") {
        const error = new Error("This booking already has a successful sandbox payment");
        error.status = 409;
        throw error;
      }

      const paymentStatus = testOutcome === "approved" ? "test_succeeded" : "test_failed";
      [payment] = await Payment.create([{
        booking: booking._id,
        customer: req.user._id,
        amount: booking.totalPrice,
        paymentMethod,
        status: paymentStatus
      }], { session });
      booking.paymentStatus = paymentStatus;
      await booking.save({ session, validateModifiedOnly: true });
      journey = await Journey.findById(booking.journey).session(session);
    });

    emitBookingStatus(req.app.get("io"), booking, journey);
    res.status(201).json({
      message: "Sandbox simulation recorded; no real payment was processed",
      sandbox: true,
      payment,
      booking
    });
  } catch (error) {
    next(error);
  } finally {
    if (session) await session.endSession();
  }
});

module.exports = router;
