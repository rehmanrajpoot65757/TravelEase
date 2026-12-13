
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
    console.error("Server startup failed. Check required configuration and database connectivity.");
    process.exit(1);
  });
}

module.exports = { app, startServer, httpServer, io };
