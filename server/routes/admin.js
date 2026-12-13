const express = require("express");
const User = require("../models/User");
const Journey = require("../models/Journey");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const { authenticate, authorize } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate, authorize("admin"));

router.get("/dashboard", async (req, res, next) => {
  try {
    const [users, operators, journeys, bookings, bookingStatuses, paymentSummary, recentBookings, recentPayments] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: "operator" }),
      Journey.countDocuments(),
      Booking.countDocuments(),
      Booking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Payment.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } }
      ]),
      Booking.find().sort({ createdAt: -1 }).limit(10)
        .select("bookingReference passengerName from to totalPrice status createdAt")
        .populate("customer", "fullName email")
        .populate("journey", "company transportType origin destination departureDateTime")
        .lean(),
      Payment.find().sort({ createdAt: -1 }).limit(10).populate("booking", "bookingReference").lean()
    ]);

    const paymentByStatus = Object.fromEntries(paymentSummary.map((row) => [row._id, row]));
    res.json({
      totals: { users, operators, journeys, bookings },
      bookingStatuses: Object.fromEntries(bookingStatuses.map((row) => [row._id, row.count])),
      revenue: {
        actual: 0,
        sandbox: paymentByStatus.test_succeeded?.amount || 0,
        currency: "PKR",
        note: "No real payment gateway is configured; sandbox totals are simulations."
      },
      paymentStatuses: Object.fromEntries(paymentSummary.map((row) => [row._id, { count: row.count, amount: row.amount }])),
      recentBookings,
      recentPayments
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
