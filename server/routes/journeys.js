const express = require("express");
const mongoose = require("mongoose");
const Journey = require("../models/Journey");
const Booking = require("../models/Booking");
const User = require("../models/User");
const { authenticate, authorize } = require("../middleware/auth");
const { emitAvailability } = require("../realtime/emitters");

const router = express.Router();
const editableFields = [
  "company",
  "transportType",
  "origin",
  "destination",
  "departureDateTime",
  "arrivalDateTime",
  "ticketPrice",
  "totalSeats",
  "status"
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function journeyIdentityFilter(journey) {
  const departureDateTime = new Date(journey.departureDateTime);
  if ([journey.company, journey.transportType, journey.origin, journey.destination].some((value) => typeof value !== "string" || !value.trim()) || Number.isNaN(departureDateTime.getTime())) {
    return null;
  }
  const exactText = (value) => ({ $regex: `^${escapeRegex(value.trim())}$`, $options: "i" });
  return {
    company: exactText(journey.company),
    transportType: journey.transportType,
    origin: exactText(journey.origin),
    destination: exactText(journey.destination),
    departureDateTime
  };
}

function canManageJourney(user, journey) {
  return user.role === "admin" || (user.role === "operator" && journey.operator?.toString() === user.id);
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function validateBody(req, res, allowedFields) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    res.status(400).json({ message: "Request body must be a JSON object" });
    return false;
  }
  const keys = Object.keys(req.body);
  if (!keys.length || keys.some((key) => !allowedFields.includes(key))) {
    res.status(400).json({ message: `Allowed fields: ${allowedFields.join(", ")}` });
    return false;
  }
  return true;
}

// Public listing and search. Supported filters: origin, destination, transportType, travelDate and status.
router.get("/", async (req, res, next) => {
  try {
    const query = {};
    const page = Number.parseInt(req.query.page || "1", 10);
    const limit = Number.parseInt(req.query.limit || "100", 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: "page must be positive and limit must be between 1 and 100" });
    }
    for (const key of ["origin", "destination"]) {
      if (req.query[key]) {
        const value = String(req.query[key]).trim();
        if (!value || value.length > 120) return res.status(400).json({ message: `Invalid ${key}` });
        query[key] = { $regex: escapeRegex(value), $options: "i" };
      }
    }

    if (req.query.transportType) {
      if (!["Bus", "Train", "Flight"].includes(req.query.transportType)) {
        return res.status(400).json({ message: "transportType must be Bus, Train or Flight" });
      }
      query.transportType = req.query.transportType;
    }

    if (req.query.status) {
      if (!["scheduled", "cancelled", "completed"].includes(req.query.status)) {
        return res.status(400).json({ message: "status must be scheduled, cancelled or completed" });
      }
      query.status = req.query.status;
    }

    if (req.query.travelDate) {
      const date = String(req.query.travelDate);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return res.status(400).json({ message: "travelDate must use YYYY-MM-DD format" });
      }
      const calendarDay = new Date(`${date}T00:00:00.000Z`);
      if (Number.isNaN(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== date) {
        return res.status(400).json({ message: "travelDate is not a valid calendar date" });
      }
      const start = new Date(`${date}T00:00:00+05:00`);
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 1);
      query.departureDateTime = { $gte: start, $lt: end };
    }

    const [journeys, total] = await Promise.all([
      Journey.find(query).sort({ departureDateTime: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Journey.countDocuments(query)
    ]);
    res.set("X-Total-Count", String(total));
    res.set("X-Page", String(page));
    res.set("X-Limit", String(limit));
    res.json(journeys);
  } catch (error) {
    next(error);
  }
});

router.get("/manage", authenticate, authorize("operator", "admin"), async (req, res, next) => {
  try {
    const page = Number.parseInt(req.query.page || "1", 10);
    const limit = Number.parseInt(req.query.limit || "200", 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 200) {
      return res.status(400).json({ message: "page must be positive and limit must be between 1 and 200" });
    }
    const filter = req.user.role === "admin" ? {} : { operator: req.user._id };
    if (req.query.transportType) {
      if (!["Bus", "Train", "Flight"].includes(req.query.transportType)) {
        return res.status(400).json({ message: "transportType must be Bus, Train or Flight" });
      }
      filter.transportType = req.query.transportType;
    }
    if (req.query.status) {
      if (!["scheduled", "cancelled", "completed"].includes(req.query.status)) {
        return res.status(400).json({ message: "Invalid journey status" });
      }
      filter.status = req.query.status;
    }
    if (req.query.q) {
      const search = String(req.query.q).trim();
      if (!search || search.length > 120) return res.status(400).json({ message: "Search must be between 1 and 120 characters" });
      const pattern = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ company: pattern }, { origin: pattern }, { destination: pattern }];
    }
    const [journeys, total] = await Promise.all([
      Journey.find(filter).sort({ departureDateTime: 1 }).skip((page - 1) * limit).limit(limit)
        .populate("operator", "fullName email").lean(),
      Journey.countDocuments(filter)
    ]);
    res.set("X-Total-Count", String(total));
    res.set("X-Page", String(page));
    res.set("X-Limit", String(limit));
    res.json(journeys);
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/operator", authenticate, authorize("admin"), async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid journey id" });
  if (!req.body || Object.keys(req.body).length !== 1 || !Object.hasOwn(req.body, "operatorId")) {
    return res.status(400).json({ message: "Supply only operatorId (or null to unassign)" });
  }
  const { operatorId } = req.body;
  if (operatorId !== null && (typeof operatorId !== "string" || !mongoose.isValidObjectId(operatorId))) {
    return res.status(400).json({ message: "operatorId must be a valid user id or null" });
  }
  const session = await mongoose.startSession();
  let journey;
  try {
    await session.withTransaction(async () => {
      journey = await Journey.findById(req.params.id).session(session);
      if (!journey) throw httpError(404, "Journey not found");
      if (journey.status !== "scheduled") throw httpError(409, "Only scheduled journeys can be assigned");
      if (operatorId && !(await User.exists({ _id: operatorId, role: "operator" }).session(session))) {
        throw httpError(400, "The selected account is not an operator");
      }
      if (String(journey.operator || "") === String(operatorId || "")) return;
      if (await Booking.exists({ journey: journey._id }).session(session)) {
        throw httpError(409, "Journeys with booking records cannot be reassigned");
      }
      journey.operator = operatorId;
      await journey.save({ session });
    });
  } catch (error) {
    return next(error);
  } finally {
    await session.endSession();
  }
  res.json({ message: "Journey operator assignment updated", journey: await Journey.findById(journey._id).populate("operator", "fullName email") });
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid journey id" });
    const journey = await Journey.findById(req.params.id);
    if (!journey) return res.status(404).json({ message: "Journey not found" });
    res.json(journey);
  } catch (error) {
    next(error);
  }
});

router.post("/", authenticate, authorize("operator", "admin"), async (req, res, next) => {
  try {
    if (!validateBody(req, res, [...editableFields, "availableSeats"])) return;
    if (req.body.status && req.body.status !== "scheduled") {
      return res.status(400).json({ message: "New journeys must have scheduled status" });
    }
    const journey = new Journey({
      ...req.body,
      operator: req.user.role === "operator" ? req.user._id : null,
      availableSeats: req.body.availableSeats ?? req.body.totalSeats
    });
    await journey.validate();
    const identityFilter = journeyIdentityFilter(journey);
    if (identityFilter && await Journey.exists(identityFilter)) {
      return res.status(409).json({ message: "An identical journey for this company, route and departure time already exists" });
    }
    await journey.save();
    res.status(201).json({ message: "Journey created successfully", journey });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "An identical journey for this company, route and departure time already exists" });
    next(error);
  }
});

router.put("/:id", authenticate, authorize("operator", "admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid journey id" });
    if (!validateBody(req, res, editableFields)) return;

    const session = await mongoose.startSession();
    let journey;
    try {
      await session.withTransaction(async () => {
        journey = await Journey.findById(req.params.id).session(session);
        if (!journey) throw httpError(404, "Journey not found");
        if (!canManageJourney(req.user, journey)) throw httpError(403, "You cannot manage this journey");
        if (journey.status !== "scheduled") throw httpError(409, "Only scheduled journeys can be edited");
        if (req.body.status === "completed" && journey.arrivalDateTime > new Date()) {
          throw httpError(409, "A journey cannot be completed before its arrival time");
        }
        if (req.body.status === "cancelled" && await Booking.exists({ journey: journey._id, status: "confirmed" }).session(session)) {
          throw httpError(409, "Cancel active bookings before cancelling this journey");
        }

        if (req.body.totalSeats !== undefined) {
          const bookedSeats = journey.totalSeats - journey.availableSeats;
          if (!Number.isInteger(req.body.totalSeats) || req.body.totalSeats < bookedSeats) {
            throw httpError(400, "Total seats cannot be less than seats already booked");
          }
          journey.availableSeats = req.body.totalSeats - bookedSeats;
        }
        for (const [key, value] of Object.entries(req.body)) journey[key] = value;
        const identityFilter = journeyIdentityFilter(journey);
        if (identityFilter && await Journey.exists({ ...identityFilter, _id: { $ne: journey._id } }).session(session)) {
          throw httpError(409, "Another journey already uses this company, route and departure time");
        }
        await journey.save({ session });
      });
    } finally {
      await session.endSession();
    }
    emitAvailability(req.app.get("io"), journey);
    res.json({ message: "Journey updated successfully", journey });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "Another journey already uses this company, route and departure time" });
    next(error);
  }
});

router.delete("/:id", authenticate, authorize("operator", "admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid journey id" });
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const journey = await Journey.findById(req.params.id).session(session);
        if (!journey) throw httpError(404, "Journey not found");
        if (!canManageJourney(req.user, journey)) throw httpError(403, "You cannot manage this journey");

        const existingBooking = await Booking.exists({ journey: journey._id }).session(session);
        if (existingBooking) {
          throw httpError(409, "A journey with booking records cannot be deleted; change its status instead");
        }
        await journey.deleteOne({ session });
      });
    } finally {
      await session.endSession();
    }
    res.json({ message: "Journey deleted successfully" });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
