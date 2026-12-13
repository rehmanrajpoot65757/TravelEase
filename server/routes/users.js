const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Booking = require("../models/Booking");
const Journey = require("../models/Journey");
const { authenticate, authorize } = require("../middleware/auth");

const router = express.Router();
const allowedProfileFields = ["fullName", "phone"];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

router.use(authenticate);

router.get("/me", (req, res) => res.json({ user: req.user }));

router.patch("/me", async (req, res, next) => {
  try {
    const keys = Object.keys(req.body || {});
    if (!keys.length || keys.some((key) => !allowedProfileFields.includes(key))) {
      return res.status(400).json({ message: "Only fullName and phone can be updated" });
    }
    if (req.body.fullName !== undefined && (typeof req.body.fullName !== "string" || !req.body.fullName.trim())) {
      return res.status(400).json({ message: "Full name cannot be empty" });
    }
    if (req.body.phone !== undefined && typeof req.body.phone !== "string") {
      return res.status(400).json({ message: "Phone must be a string" });
    }
    for (const key of keys) req.user[key] = typeof req.body[key] === "string" ? req.body[key].trim() : req.body[key];
    await req.user.save();
    res.json({ message: "Profile updated", user: req.user });
  } catch (error) {
    next(error);
  }
});

router.patch("/me/password", async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({ message: "Current and new passwords are required" });
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      return res.status(400).json({ message: "New password must be between 8 and 72 characters" });
    }

    const user = await User.findById(req.user._id).select("+password +tokenVersion");
    if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(401).json({ message: "Current password is incorrect" });
    }
    user.password = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    req.app.get("io")?.in(`user:${user.id}`).disconnectSockets(true);
    res.json({ message: "Password changed. Sign in again with the new password." });
  } catch (error) {
    next(error);
  }
});

router.get("/", authorize("admin"), async (req, res, next) => {
  try {
    const page = Number.parseInt(req.query.page || "1", 10);
    const limit = Number.parseInt(req.query.limit || "50", 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: "page must be positive and limit must be between 1 and 100" });
    }
    const filter = {};
    if (req.query.role) {
      if (!["customer", "operator", "admin"].includes(req.query.role)) return res.status(400).json({ message: "Invalid role filter" });
      filter.role = req.query.role;
    }
    if (req.query.q) {
      const search = String(req.query.q).trim();
      if (!search || search.length > 120) return res.status(400).json({ message: "Search must be between 1 and 120 characters" });
      const pattern = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ fullName: pattern }, { email: pattern }];
    }
    const [users, total] = await Promise.all([
      User.find(filter).select("-password -tokenVersion").sort({ createdAt: -1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    res.set("X-Total-Count", String(total));
    res.json({ users, page, limit, total });
  } catch (error) {
    next(error);
  }
});

router.post("/operators", authorize("admin"), async (req, res, next) => {
  try {
    const allowedFields = ["fullName", "email", "password", "phone"];
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
      Object.keys(req.body).some((key) => !allowedFields.includes(key))) {
      return res.status(400).json({ message: "Only name, email, password and optional phone are accepted" });
    }
    const { fullName, email, password, phone } = req.body;
    if (typeof fullName !== "string" || !fullName.trim() || fullName.trim().length > 120 ||
      typeof email !== "string" || !email.trim() || typeof password !== "string" ||
      (phone !== undefined && typeof phone !== "string")) {
      return res.status(400).json({ message: "Enter a valid name, email, password and phone value" });
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      return res.status(400).json({ message: "Enter a valid email address" });
    }
    if (password.length < 12 || password.length > 72) {
      return res.status(400).json({ message: "Operator passwords must be between 12 and 72 characters" });
    }
    const user = await User.create({
      fullName: fullName.trim(),
      email: normalizedEmail,
      password: await bcrypt.hash(password, 12),
      phone: typeof phone === "string" ? phone.trim() : "",
      role: "operator"
    });
    res.status(201).json({ message: "Operator account created", user: user.toJSON() });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "Email already registered" });
    if (error.name === "ValidationError") return res.status(400).json({ message: error.message });
    next(error);
  }
});

router.patch("/:id/role", authorize("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid user id" });
    if (!req.body || Object.keys(req.body).length !== 1 || !Object.hasOwn(req.body, "role")) {
      return res.status(400).json({ message: "Supply only a role" });
    }
    const { role } = req.body || {};
    if (!["customer", "operator", "admin"].includes(role)) {
      return res.status(400).json({ message: "Role must be customer, operator or admin" });
    }
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { returnDocument: "after", runValidators: true }).select("-password");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ message: "User role updated", user });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", authorize("admin"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid user id" });
    if (req.params.id === req.user.id) return res.status(400).json({ message: "You cannot delete your own account" });
    const [hasBookings, hasJourneys] = await Promise.all([
      Booking.exists({ customer: req.params.id }),
      Journey.exists({ operator: req.params.id })
    ]);
    if (hasBookings || hasJourneys) {
      return res.status(409).json({ message: "Reassign or resolve this user's bookings and journeys before deletion" });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ message: "User deleted" });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
