const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many authentication attempts; try again later" }
});

const publicUser = (user) => ({
  id: user._id,
  fullName: user.fullName,
  email: user.email,
  phone: user.phone,
  role: user.role
});

// REGISTER API
router.post("/register", authLimiter, async (req, res) => {
  try {
    const { fullName, email, password, phone } = req.body;

    if (typeof fullName !== "string" || !fullName.trim() || typeof email !== "string" || !email.trim() || typeof password !== "string") {
      return res.status(400).json({
        message: "Name, email and password are required"
      });
    }
    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ message: "Password must be between 8 and 72 characters" });
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!emailPattern.test(normalizedEmail) || normalizedEmail.length > 254) {
      return res.status(400).json({ message: "Enter a valid email address" });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });

    if (existingUser) {
      return res.status(409).json({
        message: "Email already registered"
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      fullName,
      email: normalizedEmail,
      password: hashedPassword,
      phone: typeof phone === "string" ? phone.trim() : "",
      role: "customer"
    });

    res.status(201).json({
      message: "Registration successful",
      user: publicUser(user)
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "Email already registered" });
    if (error.name === "ValidationError") return res.status(400).json({ message: error.message });
    console.error("Registration request failed:", error.name);
    res.status(500).json({ message: "Unable to complete registration" });
  }
});

// LOGIN API
router.post("/login", authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ message: "Email and password are required" });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+password +tokenVersion");

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        message: "Invalid email or password"
      });
    }

    // Convert accounts created by the earlier prototype role scheme.
    if (user.role === "user") {
      user.role = "customer";
      await user.save();
    }

    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, tokenVersion: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "1d", issuer: "travelease-api", audience: "travelease-client" }
    );

    res.json({
      message: "Login successful",
      token,
      user: publicUser(user)
    });
  } catch (error) {
    if (error.name === "ValidationError") return res.status(400).json({ message: error.message });
    console.error("Login request failed:", error.name);
    res.status(500).json({ message: "Unable to complete login" });
  }
});

router.post("/logout", authenticate, async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    req.app.get("io")?.in(`user:${req.user.id}`).disconnectSockets(true);
    res.json({ message: "Logged out successfully" });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
