const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const testMongoUri = process.env.TEST_MONGO_URI;
const databaseName = testMongoUri ? new URL(testMongoUri).pathname.replace(/^\//, "") : "";

function signTestToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, tokenVersion: 0 },
    process.env.JWT_SECRET,
    { expiresIn: "5m", issuer: "travelease-api", audience: "travelease-client" }
  );
}

function connectTestSocket(origin, token) {
  return new Promise((resolve, reject) => {
    const socketOrigin = origin.replace(/^http/, "ws");
    const socket = new WebSocket(`${socketOrigin}/socket.io/?EIO=4&transport=websocket`);
    const timeout = setTimeout(() => { socket.close(); reject(new Error("Socket.IO authentication timed out")); }, 5000);
    socket.addEventListener("message", function authenticateSocket(message) {
      const packet = String(message.data);
      if (packet === "2") return socket.send("3");
      if (packet.startsWith("0{")) return socket.send(`40${JSON.stringify({ token })}`);
      if (packet.startsWith("40")) {
        clearTimeout(timeout);
        socket.removeEventListener("message", authenticateSocket);
        return resolve(socket);
      }
      if (packet.startsWith("44")) {
        clearTimeout(timeout);
        socket.close();
        reject(new Error("Socket.IO rejected a valid test session"));
      }
    });
    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Socket.IO test connection failed"));
    }, { once: true });
  });
}

function waitForSocketEvent(socket, eventName) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.removeEventListener("message", receive);
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, 5000);
    function receive(message) {
      const packet = String(message.data);
      if (packet === "2") return socket.send("3");
      if (!packet.startsWith("42")) return;
      const event = JSON.parse(packet.slice(2));
      if (event[0] !== eventName) return;
      clearTimeout(timeout);
      socket.removeEventListener("message", receive);
      resolve(event[1]);
    }
    socket.addEventListener("message", receive);
  });
}

async function subscribeToJourney(socket, journeyId) {
  const acknowledgement = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.removeEventListener("message", receive);
      reject(new Error("Journey subscription acknowledgement timed out"));
    }, 5000);
    function receive(message) {
      const packet = String(message.data);
      if (!packet.startsWith("431")) return;
      clearTimeout(timeout);
      socket.removeEventListener("message", receive);
      resolve(JSON.parse(packet.slice(3))[0]);
    }
    socket.addEventListener("message", receive);
  });
  socket.send(`421${JSON.stringify(["journey:subscribe", journeyId])}`);
  return acknowledgement;
}

test("database-backed TravelEase API workflows", { skip: !testMongoUri }, async (t) => {
  assert.match(databaseName, /test/i, "TEST_MONGO_URI must point to a database whose name contains 'test'");
  process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
  process.env.PAYMENT_MODE = "sandbox";

  const User = require("../models/User");
  const Journey = require("../models/Journey");
  const Booking = require("../models/Booking");
  const Payment = require("../models/Payment");
  const { httpServer, io } = require("../server");

  const suffix = crypto.randomUUID();
  const customerEmail = `integration-${suffix}@example.test`;
  const adminEmail = `integration-admin-${suffix}@example.test`;
  const operatorEmail = `integration-operator-${suffix}@example.test`;
  let customer;
  let admin;
  let operator;
  let journeyId;
  let disposableJourneyId;
  let origin;
  const sockets = [];

  await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 8000 });
  await Promise.all([User.init(), Journey.init(), Booking.init(), Payment.init()]);
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${httpServer.address().port}`;

  const send = async (path, { method = "GET", token, body, headers = {} } = {}) => {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const payload = await response.json();
    return { response, payload };
  };

  const futureDeparture = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  futureDeparture.setUTCHours(8, 0, 0, 0);
  const futureArrival = new Date(futureDeparture.getTime() + 4 * 60 * 60 * 1000);
  const journeyData = (overrides = {}) => ({
    company: "Integration Transit",
    transportType: "Bus",
    origin: "Lahore",
    destination: "Islamabad",
    departureDateTime: futureDeparture.toISOString(),
    arrivalDateTime: futureArrival.toISOString(),
    ticketPrice: 1800,
    totalSeats: 5,
    ...overrides
  });

  try {
    await t.test("registration, login, journey CRUD, idempotent booking, payment lifecycle and cancellation", async () => {
      let result = await send("/api/auth/register", {
        method: "POST",
        body: { fullName: "Integration Customer", email: customerEmail, password: "integration-password-123" }
      });
      assert.equal(result.response.status, 201);

      result = await send("/api/auth/login", {
        method: "POST",
        body: { email: customerEmail, password: "integration-password-123" }
      });
      assert.equal(result.response.status, 200);
      const customerToken = result.payload.token;
      assert.ok(customerToken);
      customer = await User.findOne({ email: customerEmail });

      result = await send("/api/users/me", { token: customerToken });
      assert.equal(result.response.status, 200);
      assert.equal(Object.hasOwn(result.payload.user, "tokenVersion"), false);
      assert.equal(Object.hasOwn(result.payload.user, "password"), false);

      admin = await User.create({
        fullName: "Integration Admin",
        email: adminEmail,
        password: await bcrypt.hash("integration-admin-password", 10),
        role: "admin"
      });
      operator = await User.create({
        fullName: "Integration Operator",
        email: operatorEmail,
        password: await bcrypt.hash("integration-operator-password", 10),
        role: "operator"
      });
      const adminToken = signTestToken(admin);
      const operatorToken = signTestToken(operator);

      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData() });
      assert.equal(result.response.status, 201, JSON.stringify(result.payload));
      journeyId = result.payload.journey._id;

      result = await send(`/api/journeys/${journeyId}`);
      assert.equal(result.response.status, 200);
      assert.equal(result.payload.availableSeats, 5);

      result = await send(`/api/journeys/${journeyId}`, {
        method: "PUT", token: adminToken, body: { ticketPrice: 2100 }
      });
      assert.equal(result.response.status, 200, JSON.stringify(result.payload));
      assert.equal(result.payload.journey.ticketPrice, 2100);

      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({ origin: "Karachi" }) });
      assert.equal(result.response.status, 201);
      disposableJourneyId = result.payload.journey._id;
      result = await send(`/api/journeys/${disposableJourneyId}`, { method: "DELETE", token: operatorToken });
      assert.equal(result.response.status, 200);

      sockets.push(
        await connectTestSocket(origin, customerToken),
        await connectTestSocket(origin, adminToken),
        await connectTestSocket(origin, operatorToken)
      );
      assert.deepEqual(await subscribeToJourney(sockets[0], journeyId), { ok: true });

      const bookingPayload = {
        journeyId,
        passengers: 2,
        passengerName: "Integration Passenger",
        email: customerEmail
      };
      const idempotencyHeaders = { "Idempotency-Key": `test-${suffix}` };
      const creationEvents = [
        waitForSocketEvent(sockets[0], "booking:status"),
        waitForSocketEvent(sockets[1], "booking:created"),
        waitForSocketEvent(sockets[2], "booking:created"),
        waitForSocketEvent(sockets[0], "journey:availability")
      ];
      const [firstAttempt, repeatedAttempt] = await Promise.all([
        send("/api/bookings", { method: "POST", token: customerToken, body: bookingPayload, headers: idempotencyHeaders }),
        send("/api/bookings", { method: "POST", token: customerToken, body: bookingPayload, headers: idempotencyHeaders })
      ]);
      assert.ok([200, 201].includes(firstAttempt.response.status));
      assert.ok([200, 201].includes(repeatedAttempt.response.status));
      assert.equal(firstAttempt.payload.booking._id, repeatedAttempt.payload.booking._id);
      const [customerEvent, adminEvent, operatorEvent, availabilityEvent] = await Promise.all(creationEvents);
      assert.equal(customerEvent.bookingId, firstAttempt.payload.booking._id);
      assert.equal(adminEvent.bookingId, firstAttempt.payload.booking._id);
      assert.equal(operatorEvent.bookingId, firstAttempt.payload.booking._id);
      assert.equal(availabilityEvent.availableSeats, 3);
      const bookingId = firstAttempt.payload.booking._id;
      assert.equal(firstAttempt.payload.booking.paymentStatus, "unpaid");

      let journey = await Journey.findById(journeyId);
      assert.equal(journey.availableSeats, 3, "the repeated request must reserve inventory only once");

      result = await send("/api/bookings", {
        method: "POST", token: customerToken, body: { ...bookingPayload, passengers: 1 }, headers: idempotencyHeaders
      });
      assert.equal(result.response.status, 409, "reusing a key with a different payload must conflict");

      const paymentStatusEvents = [
        waitForSocketEvent(sockets[0], "booking:status"),
        waitForSocketEvent(sockets[1], "booking:status"),
        waitForSocketEvent(sockets[2], "booking:status")
      ];
      result = await send("/api/payments/sandbox", {
        method: "POST", token: customerToken,
        body: { bookingId, paymentMethod: "sandbox_card", testOutcome: "declined" }
      });
      assert.equal(result.response.status, 201, JSON.stringify(result.payload));
      assert.equal(result.payload.booking.paymentStatus, "test_failed");
      const paymentEvents = await Promise.all(paymentStatusEvents);
      assert.ok(paymentEvents.every((event) => event.paymentStatus === "test_failed"));

      result = await send("/api/payments/sandbox", {
        method: "POST", token: customerToken,
        body: { bookingId, paymentMethod: "sandbox_card", testOutcome: "approved" }
      });
      assert.equal(result.response.status, 201, JSON.stringify(result.payload));
      assert.equal(result.payload.booking.paymentStatus, "test_succeeded");

      result = await send(`/api/bookings/${bookingId}/cancel`, { method: "PATCH", token: customerToken, body: {} });
      assert.equal(result.response.status, 200, JSON.stringify(result.payload));
      assert.equal(result.payload.booking.status, "cancelled");
      assert.equal(result.payload.booking.paymentStatus, "cancelled");

      journey = await Journey.findById(journeyId);
      assert.equal(journey.availableSeats, 5, "cancellation must restore the reserved seats");

      result = await send(`/api/journeys/${journeyId}`, { method: "DELETE", token: adminToken });
      assert.equal(result.response.status, 409, "journeys with booking history must remain stored");
    });
  } finally {
    if (customer) {
      await Payment.deleteMany({ customer: customer._id });
      await Booking.deleteMany({ customer: customer._id });
      await Journey.deleteMany({ _id: { $in: [journeyId, disposableJourneyId].filter(Boolean) } });
      await User.deleteOne({ _id: customer._id });
    }
    if (admin) await User.deleteOne({ _id: admin._id });
    if (operator) await User.deleteOne({ _id: operator._id });
    for (const socket of sockets) socket.close();
    await new Promise((resolve) => io.close(resolve));
    await mongoose.disconnect();
  }
});
