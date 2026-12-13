
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");
const { createServer } = require("http");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { Server: SocketServer } = require("socket.io");
const jwt = require("jsonwebtoken");
const User = require("./models/User");
const Journey = require("./models/Journey");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const errorHandler = require("./middleware/errorHandler");

const app = express();
const httpServer = createServer(app);
const allowedOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const io = new SocketServer(httpServer, {
  cors: { origin: allowedOrigin, methods: ["GET", "POST"] },
  connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000, skipMiddlewares: false }
});
app.set("io", io);

// Middleware
app.use(helmet());
app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false }));
app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests; try again later" }
}));

// Routes
const bookingRoutes = require("./routes/bookings");
const authRoutes = require("./routes/auth");
const journeyRoutes = require("./routes/journeys");
const userRoutes = require("./routes/users");
const paymentRoutes = require("./routes/payments");
const adminRoutes = require("./routes/admin");

// API endpoints
app.use("/api/bookings", bookingRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/journeys", journeyRoutes);
app.use("/api/users", userRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
// Home route
app.get("/", (req, res) => {
  res.send("TravelEase Backend is Running!");
});

app.use((req, res) => res.status(404).json({ message: "Route not found" }));
app.use(errorHandler);

// Database connection and server start
const PORT = process.env.PORT || 5000;

function sanitizeStartupError(error) {
  let message = typeof error?.message === "string" ? error.message : "Unknown startup error";
  const sensitiveValues = new Set([process.env.MONGO_URI, process.env.JWT_SECRET].filter(Boolean));

  if (process.env.MONGO_URI) {
    try {
      const parsedUri = new URL(process.env.MONGO_URI);
      [parsedUri.hostname, parsedUri.username, parsedUri.password].forEach((value) => {
        if (value) sensitiveValues.add(decodeURIComponent(value));
      });
    } catch {
      // The raw configured URI is still redacted below, including when malformed.
    }
  }

  for (const value of [...sensitiveValues].sort((left, right) => right.length - left.length)) {
    message = message.split(value).join("[REDACTED]");
  }
  message = message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, "[REDACTED_MONGODB_URI]")
    .replace(/\b(password|passwd|pwd|secret|token|api[_-]?key|username|user)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1=[REDACTED]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 1200);

  const name = typeof error?.name === "string" && /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(error.name)
    ? error.name
    : "Error";
  const code = typeof error?.code === "string" || typeof error?.code === "number"
    ? String(error.code).replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 80)
    : undefined;

  return { name, ...(code ? { code } : {}), message };
}

async function startServer() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be set to a random value of at least 32 characters");
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log("MongoDB connected");
  httpServer.listen(PORT, () => console.log(`TravelEase server listening on port ${PORT}`));
}

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("Authentication required"));
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      issuer: "travelease-api",
      audience: "travelease-client"
    });
    const user = await User.findById(payload.id).select("role +tokenVersion");
    if (!user || (payload.tokenVersion || 0) !== (user.tokenVersion || 0)) {
      return next(new Error("Invalid or expired session"));
    }
    socket.data.user = { id: user.id, role: user.role };
    next();
  } catch {
    next(new Error("Invalid or expired session"));
  }
});

io.on("connection", (socket) => {
  const { id, role } = socket.data.user;
  socket.data.journeySubscriptions = new Set();
  socket.join(`user:${id}`);
  if (role === "admin") socket.join("role:admin");
  if (role === "operator") socket.join(`operator:${id}`);

  socket.on("journey:subscribe", async (journeyId, acknowledge) => {
    try {
      if (!mongoose.isValidObjectId(journeyId)) throw new Error("Invalid journey id");
      if (socket.data.journeySubscriptions.has(String(journeyId))) {
        if (typeof acknowledge === "function") acknowledge({ ok: true });
        return;
      }
      if (socket.data.journeySubscriptions.size >= 50) throw new Error("Subscription limit reached");
      const journey = await Journey.findById(journeyId).select("_id").lean();
      if (!journey) throw new Error("Journey not found");
      await socket.join(`journey:${journeyId}`);
      socket.data.journeySubscriptions.add(String(journeyId));
      if (typeof acknowledge === "function") acknowledge({ ok: true });
    } catch {
      if (typeof acknowledge === "function") acknowledge({ ok: false, message: "Unable to subscribe to journey" });
    }
  });

  socket.on("journey:unsubscribe", (journeyId) => {
    if (mongoose.isValidObjectId(journeyId)) {
      socket.data.journeySubscriptions.delete(String(journeyId));
      socket.leave(`journey:${journeyId}`);
    }
  });
});

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Server startup failed:", sanitizeStartupError(error));
    process.exit(1);
  });
}

module.exports = { app, startServer, httpServer, io };
