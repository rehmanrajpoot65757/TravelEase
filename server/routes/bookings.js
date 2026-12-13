const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const Journey = require("../models/Journey");
const { authenticate, authorize } = require("../middleware/auth");
const { emitAvailability, emitBookingCreated, emitBookingStatus } = require("../realtime/emitters");

const router = express.Router();
router.use(authenticate);

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function validObjectId(value) {
  return mongoose.isValidObjectId(value);
}

async function canManageBooking(user, booking, session, loadedJourney) {
  if (user.role === "admin") return true;
  if (user.role === "customer") return booking.customer?.toString() === user.id;
  if (user.role === "operator") {
    const journeyId = booking.journey?._id || booking.journey;
    const journey = loadedJourney || await Journey.findById(journeyId).session(session);
    return Boolean(journey && journey.operator?.toString() === user.id);
  }
  return false;
}

async function changeBookingStatus(req, bookingId, nextStatus) {
  if (!validObjectId(bookingId)) throw httpError(400, "Invalid booking id");
  const session = await mongoose.startSession();
  let changedBooking;
  let changedJourney;

  try {
    await session.withTransaction(async () => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) throw httpError(404, "Booking not found");
      const journey = await Journey.findById(booking.journey).session(session);
      if (!(await canManageBooking(req.user, booking, session, journey))) {
        throw httpError(403, "You do not have permission to manage this booking");
      }
      changedJourney = journey;

      if (booking.status === nextStatus) {
        changedBooking = booking;
        return;
      }
      if (booking.status !== "confirmed") {
        throw httpError(409, `A ${booking.status} booking cannot be changed to ${nextStatus}`);
      }

      if (nextStatus === "completed" && booking.arrivalDateTime > new Date()) {
        throw httpError(409, "A booking cannot be completed before its arrival time");
      }
      if (nextStatus === "cancelled" && booking.departureDateTime <= new Date()) {
        throw httpError(409, "A booking cannot be cancelled after departure");
      }

      if (nextStatus === "cancelled") {
        if (!journey) throw httpError(409, "The journey for this booking no longer exists");
        if (journey.availableSeats + booking.passengers > journey.totalSeats) {
          throw httpError(409, "Seat inventory is inconsistent; contact an administrator");
        }
        journey.availableSeats += booking.passengers;
        await journey.save({ session });
        changedJourney = journey;
      }

      booking.status = nextStatus;
      if (nextStatus === "cancelled") booking.paymentStatus = "cancelled";
      await booking.save({ session, validateModifiedOnly: true });
      changedBooking = booking;
    });
  } finally {
    await session.endSession();
  }
  const io = req.app.get("io");
  if (changedJourney && changedBooking.status === "cancelled") emitAvailability(io, changedJourney);
  emitBookingStatus(io, changedBooking, changedJourney);
  return changedBooking;
}

// Customers see only their own bookings; operators see bookings for their journeys.
router.get("/", async (req, res, next) => {
  try {
    const page = Number.parseInt(req.query.page || "1", 10);
    const limit = Number.parseInt(req.query.limit || "50", 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: "page must be positive and limit must be between 1 and 100" });
    }

    const filter = {};
    if (req.user.role === "customer") {
      filter.customer = req.user._id;
    } else if (req.user.role === "operator") {
      const journeys = await Journey.find({ operator: req.user._id }).select("_id").lean();
      filter.journey = { $in: journeys.map((journey) => journey._id) };
    } else if (req.user.role !== "admin") {
      return res.status(403).json({ message: "You do not have permission to view bookings" });
    }

    const [bookings, total] = await Promise.all([
      Booking.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("journey", "company transportType origin destination departureDateTime arrivalDateTime")
        .lean(),
      Booking.countDocuments(filter)
    ]);
    res.set("X-Total-Count", String(total));
    res.set("X-Page", String(page));
    res.set("X-Limit", String(limit));
    res.json(bookings);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!validObjectId(req.params.id)) return res.status(400).json({ message: "Invalid booking id" });
    const booking = await Booking.findById(req.params.id)
      .populate("journey", "company transportType origin destination departureDateTime arrivalDateTime");
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    if (!(await canManageBooking(req.user, booking, null))) {
      return res.status(403).json({ message: "You do not have permission to view this booking" });
    }
    res.json({ booking });
  } catch (error) {
    next(error);
  }
});

router.post("/", authorize("customer"), async (req, res, next) => {
  const allowedFields = ["journeyId", "seats", "passengers", "passengerName", "email"];
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return res.status(400).json({ message: "Request body must be a JSON object" });
  }
  if (Object.keys(req.body).some((key) => !allowedFields.includes(key))) {
    return res.status(400).json({ message: "Only journeyId, seat count and passenger details may be supplied" });
  }

  const journeyId = req.body.journeyId;
  const idempotencyKey = req.get("Idempotency-Key");
  if (typeof idempotencyKey !== "string" || idempotencyKey.length < 8 || idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
    return res.status(400).json({ message: "A valid Idempotency-Key header is required" });
  }
  const seats = req.body.seats ?? req.body.passengers ?? 1;
  if (!validObjectId(journeyId)) return res.status(400).json({ message: "A valid journeyId is required" });
  if (!Number.isInteger(seats) || seats < 1 || seats > 20) {
    return res.status(400).json({ message: "Seat count must be a whole number between 1 and 20" });
  }
  const passengerName = req.body.passengerName ?? req.user.fullName;
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : req.user.email;
  if (typeof passengerName !== "string" || !passengerName.trim() || passengerName.length > 120) {
    return res.status(400).json({ message: "Passenger name is required and must not exceed 120 characters" });
  }
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ message: "A valid passenger email is required" });
  }

  const idempotencyFingerprint = crypto.createHash("sha256")
    .update(JSON.stringify([String(journeyId), seats, passengerName.trim(), email]))
    .digest("hex");
  const replayExisting = async () => {
    const previous = await Booking.findOne({ customer: req.user._id, idempotencyKey })
      .select("+idempotencyFingerprint");
    if (!previous) return false;
    if (previous.idempotencyFingerprint !== idempotencyFingerprint) {
      res.status(409).json({ message: "This Idempotency-Key was already used for a different booking request" });
    } else {
      res.status(200).json({ message: "Booking already created", booking: previous, replayed: true });
    }
    return true;
  };

  try {
    if (await replayExisting()) return;
  } catch (error) {
    return next(error);
  }

  const session = await mongoose.startSession();
  let booking;
  let reservedJourney;
  try {
    await session.withTransaction(async () => {
      const journey = await Journey.findOneAndUpdate(
        {
          _id: journeyId,
          status: "scheduled",
          departureDateTime: { $gt: new Date() },
          availableSeats: { $gte: seats }
        },
        { $inc: { availableSeats: -seats } },
        { returnDocument: "after", session }
      );

      if (!journey) {
        const exists = await Journey.exists({ _id: journeyId }).session(session);
        if (!exists) throw httpError(404, "Journey not found");
        throw httpError(409, "Journey is unavailable, has departed, or does not have enough seats");
      }
      reservedJourney = journey;

      const [created] = await Booking.create([{
        customer: req.user._id,
        journey: journey._id,
        idempotencyKey,
        idempotencyFingerprint,
        passengerName: passengerName.trim(),
        email,
        company: journey.company,
        journeyIsDemo: journey.isDemo === true,
        transportType: journey.transportType,
        from: journey.origin,
        to: journey.destination,
        travelDate: journey.departureDateTime,
        departureDateTime: journey.departureDateTime,
        arrivalDateTime: journey.arrivalDateTime,
        passengers: seats,
        totalPrice: journey.ticketPrice * seats,
        status: "confirmed"
      }], { session });
      booking = created;
    });

    const io = req.app.get("io");
    emitAvailability(io, reservedJourney);
    emitBookingCreated(io, booking, reservedJourney);
    res.status(201).json({ message: "Booking created successfully", booking });
  } catch (error) {
    if (error.code === 11000) {
      try {
        if (await replayExisting()) return;
      } catch (lookupError) {
        return next(lookupError);
      }
    }
    next(error);
  } finally {
    await session.endSession();
  }
});

// Keep the existing PUT endpoint, but accept status transitions only.
router.put("/:id", async (req, res, next) => {
  try {
    if (!req.body || Object.keys(req.body).length !== 1 || !["cancelled", "completed"].includes(req.body.status)) {
      return res.status(400).json({ message: "Supply only status: cancelled or completed" });
    }
    if (req.user.role === "customer" && req.body.status !== "cancelled") {
      return res.status(403).json({ message: "Customers may only cancel their own bookings" });
    }
    const booking = await changeBookingStatus(req, req.params.id, req.body.status);
    res.json({ message: "Booking status updated", booking });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/cancel", async (req, res, next) => {
  try {
    if (Object.keys(req.body || {}).length) return res.status(400).json({ message: "Cancellation does not accept a request body" });
    const booking = await changeBookingStatus(req, req.params.id, "cancelled");
    res.json({ message: "Booking cancelled", booking });
  } catch (error) {
    next(error);
  }
});

// Preserve the former DELETE URL while retaining the booking record as a cancellation.
router.delete("/:id", async (req, res, next) => {
  try {
    const booking = await changeBookingStatus(req, req.params.id, "cancelled");
    res.json({ message: "Booking cancelled", booking });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
