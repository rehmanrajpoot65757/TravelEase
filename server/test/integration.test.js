const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { io: createSocketClient } = require("socket.io-client");

const testMongoUri = process.env.TEST_MONGO_URI;

function assertSafeTestMongoUri(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error("TEST_MONGO_URI must target the approved local travelease_test database");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const port = parsed.port || "27017";
  const approvedHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  const approvedPorts = new Set(["27017", "63841"]);
  const databaseName = parsed.pathname.replace(/^\//, "");

  if (
    parsed.protocol !== "mongodb:" ||
    !approvedHosts.has(hostname) ||
    !approvedPorts.has(port) ||
    databaseName !== "travelease_test" ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error("TEST_MONGO_URI must target the approved local travelease_test database");
  }
}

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

function rejectTestSocket(origin, token) {
  return new Promise((resolve, reject) => {
    const socketOrigin = origin.replace(/^http/, "ws");
    const socket = new WebSocket(`${socketOrigin}/socket.io/?EIO=4&transport=websocket`);
    const timeout = setTimeout(() => { socket.close(); reject(new Error("Socket.IO rejection timed out")); }, 5000);
    socket.addEventListener("message", function receive(message) {
      const packet = String(message.data);
      if (packet === "2") return socket.send("3");
      if (packet.startsWith("0{")) return socket.send(`40${JSON.stringify(token ? { token } : {})}`);
      if (packet.startsWith("44")) {
        clearTimeout(timeout);
        socket.close();
        return resolve(JSON.parse(packet.slice(2)).message);
      }
      if (packet.startsWith("40")) {
        clearTimeout(timeout);
        socket.close();
        reject(new Error("Socket.IO accepted an invalid test session"));
      }
    });
    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Socket.IO invalid-session test connection failed"));
    }, { once: true });
  });
}

function watchRawSocketEvent(socket, eventName) {
  const events = [];
  const receive = (message) => {
    const packet = String(message.data);
    if (packet === "2") return socket.send("3");
    if (!packet.startsWith("42")) return;
    const event = JSON.parse(packet.slice(2));
    if (event[0] === eventName) events.push(event[1]);
  };
  socket.addEventListener("message", receive);
  return { events, stop: () => socket.removeEventListener("message", receive) };
}

function watchSocketClientEvent(socket, eventName) {
  const events = [];
  const receive = (payload) => events.push(payload);
  socket.on(eventName, receive);
  return { events, stop: () => socket.off(eventName, receive) };
}

function waitForSocketClientEvent(socket, eventName, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, receive);
      reject(new Error(`Timed out waiting for Socket.IO ${eventName}`));
    }, timeoutMs);
    const receive = (payload) => {
      clearTimeout(timeout);
      socket.off(eventName, receive);
      resolve(payload);
    };
    socket.on(eventName, receive);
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
  assertSafeTestMongoUri(testMongoUri);
  process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
  process.env.PAYMENT_MODE = "sandbox";

  const User = require("../models/User");
  const Journey = require("../models/Journey");
  const Booking = require("../models/Booking");
  const Payment = require("../models/Payment");
  const { httpServer, io } = require("../server");

  const suffix = crypto.randomUUID();
  const customerEmail = `integration-${suffix}@example.test`;
  const otherCustomerEmail = `integration-other-customer-${suffix}@example.test`;
  const adminEmail = `integration-admin-${suffix}@example.test`;
  const operatorEmail = `integration-operator-${suffix}@example.test`;
  let customer;
  let otherCustomer;
  let admin;
  let operator;
  let otherOperator;
  let createdOperator;
  let journeyId;
  let demoJourneyId;
  let duplicateGuardJourneyId;
  let disposableJourneyId;
  let adminJourneyId;
  let otherOperatorJourneyId;
  let origin;
  const sockets = [];
  const socketClients = [];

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
        body: { fullName: "Integration Customer", email: customerEmail, password: "integration-password-123", role: "admin" }
      });
      assert.equal(result.response.status, 201);
      assert.equal(result.payload.user.role, "customer", "public registration must not grant elevated roles");

      result = await send("/api/auth/login", {
        method: "POST",
        body: { email: customerEmail, password: "integration-password-123" }
      });
      assert.equal(result.response.status, 200);
      const customerToken = result.payload.token;
      assert.ok(customerToken);
      customer = await User.findOne({ email: customerEmail });
      otherCustomer = await User.create({
        fullName: "Integration Other Customer",
        email: otherCustomerEmail,
        password: await bcrypt.hash("integration-other-customer-password", 10),
        role: "customer"
      });

      result = await send("/api/users/me", { token: customerToken });
      assert.equal(result.response.status, 200);
      assert.equal(Object.hasOwn(result.payload.user, "tokenVersion"), false);
      assert.equal(Object.hasOwn(result.payload.user, "password"), false);
      assert.equal(await rejectTestSocket(origin), "Authentication required", "unauthenticated sockets must be rejected");
      assert.equal(await rejectTestSocket(origin, "invalid.jwt.token"), "Invalid or expired session", "invalid JWTs must be rejected");
      const expiredToken = jwt.sign(
        { id: customer.id, role: "customer", tokenVersion: 0 },
        process.env.JWT_SECRET,
        { expiresIn: -1, issuer: "travelease-api", audience: "travelease-client" }
      );
      assert.equal(await rejectTestSocket(origin, expiredToken), "Invalid or expired session", "expired JWTs must be rejected");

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
      const otherCustomerToken = signTestToken(otherCustomer);

      for (const method of ["POST", "PUT", "DELETE"]) {
        const options = { method, token: customerToken };
        if (method === "POST") options.body = journeyData();
        if (method === "PUT") options.body = { ticketPrice: 2000 };
        result = await send(method === "POST" ? "/api/journeys" : "/api/journeys/000000000000000000000001", options);
        assert.equal(result.response.status, 403, `customers must not ${method.toLowerCase()} journeys`);
      }
      for (const method of ["GET", "POST", "PUT", "DELETE"]) {
        const path = method === "GET" ? "/api/journeys/manage" : method === "POST" ? "/api/journeys" : "/api/journeys/000000000000000000000001";
        result = await send(path, { method, ...(method === "POST" ? { body: journeyData() } : method === "PUT" ? { body: { ticketPrice: 2000 } } : {}) });
        assert.equal(result.response.status, 401, `unauthenticated ${method} journey requests must be rejected`);
      }

      for (const [path, token, role] of [
        ["/api/admin/dashboard", customerToken, "customer"],
        ["/api/admin/dashboard", operatorToken, "operator"],
        ["/api/users", customerToken, "customer"],
        ["/api/users", operatorToken, "operator"],
        ["/api/journeys/manage", customerToken, "customer"]
      ]) {
        result = await send(path, { token });
        assert.equal(result.response.status, 403, `${role} must be denied ${path}`);
      }
      result = await send("/api/admin/dashboard", { token: adminToken });
      assert.equal(result.response.status, 200);
      assert.equal(result.payload.totals.operators, await User.countDocuments({ role: "operator" }));
      result = await send("/api/users", { token: adminToken });
      assert.equal(result.response.status, 200);
      result = await send("/api/users?role=operator&q=Integration&page=1&limit=10", { token: adminToken });
      assert.equal(result.response.status, 200);
      assert.equal(result.payload.users.every((user) => user.role === "operator"), true);
      result = await send(`/api/users/${otherCustomer.id}/role`, { method: "PATCH", token: operatorToken, body: { role: "operator" } });
      assert.equal(result.response.status, 403, "operators cannot change account roles");
      result = await send(`/api/users/${otherCustomer.id}/role`, { method: "PATCH", token: adminToken, body: { role: "operator" } });
      assert.equal(result.response.status, 200, "admins can promote an existing customer to operator");
      assert.equal(result.payload.user.role, "operator");
      result = await send(`/api/users/${otherCustomer.id}/role`, { method: "PATCH", token: adminToken, body: { role: "customer" } });
      assert.equal(result.response.status, 200, "admins can restore the customer role");
      result = await send("/api/users/operators", { method: "POST", body: {
        fullName: "Unauthenticated Operator", email: `unauthenticated-${suffix}@example.test`, password: "operator-test-password-123"
      } });
      assert.equal(result.response.status, 401, "operator account creation requires authentication");
      result = await send("/api/users/operators", { method: "POST", token: customerToken, body: {
        fullName: "Customer Operator", email: `customer-operator-${suffix}@example.test`, password: "operator-test-password-123"
      } });
      assert.equal(result.response.status, 403, "customers cannot create operator accounts");
      result = await send("/api/users/operators", { method: "POST", token: operatorToken, body: {
        fullName: "Unauthorized Operator", email: `unauthorized-${suffix}@example.test`, password: "operator-test-password-123"
      } });
      assert.equal(result.response.status, 403, "operators cannot create operator accounts");
      result = await send("/api/users/operators", { method: "POST", token: adminToken, body: {
        fullName: "Created Integration Operator", email: `created-operator-${suffix}@example.test`, password: "operator-test-password-123"
      } });
      assert.equal(result.response.status, 201, "admins can create operator accounts");
      assert.equal(result.payload.user.role, "operator");
      assert.equal(Object.hasOwn(result.payload.user, "password"), false, "operator creation must never return the password");
      createdOperator = result.payload.user._id;
      result = await send("/api/users/operators", { method: "POST", token: adminToken, body: {
        fullName: "Privilege Escalation", email: `invalid-role-${suffix}@example.test`, password: "operator-test-password-123", role: "admin"
      } });
      assert.equal(result.response.status, 400, "operator creation cannot accept a privileged role field");

      otherOperator = await User.create({
        fullName: "Integration Other Operator",
        email: `integration-other-operator-${suffix}@example.test`,
        password: await bcrypt.hash("integration-other-operator-password", 10),
        role: "operator"
      });
      const otherOperatorToken = signTestToken(otherOperator);
      result = await send("/api/journeys/manage", { token: otherOperatorToken });
      assert.equal(result.response.status, 200);
      assert.deepEqual(result.payload, [], "operators should initially see only their own journeys");
      result = await send("/api/journeys/manage", { token: operatorToken });
      assert.equal(result.response.status, 200);

      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData() });
      assert.equal(result.response.status, 201, JSON.stringify(result.payload));
      journeyId = result.payload.journey._id;
      assert.equal(result.payload.journey.operator, operator.id);
      assert.equal(result.payload.journey.isDemo, false, "normal Admin and Operator journey creation cannot label records as demos");
      assert.equal(Object.hasOwn(result.payload.journey, "deduplicationKey"), false, "internal duplicate guard keys are not returned by the API");
      const demoJourney = await Journey.create({
        ...journeyData({ company: "Faisal Movers (DEMO)", origin: "Multan", destination: "Lahore", transportType: "Bus", availableSeats: 5 }),
        operator: null,
        isDemo: true,
        demoKey: `academic-demo-integration-${suffix}`
      });
      demoJourneyId = demoJourney.id;
      result = await send(`/api/journeys/${demoJourneyId}`);
      assert.equal(result.response.status, 200);
      assert.equal(result.payload.isDemo, true, "public journey details expose the academic sample marker");
      assert.equal(Object.hasOwn(result.payload, "demoKey"), false, "seed identity keys are never exposed");
      assert.equal(Object.hasOwn(result.payload, "deduplicationKey"), false, "deduplication keys are never exposed");
      result = await send("/api/journeys?origin=Multan&destination=Lahore&transportType=Bus");
      assert.ok(result.payload.some((item) => item._id === demoJourneyId && item.isDemo === true), "customer search returns clearly marked demo journeys");
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({
        company: " INTEGRATION TRANSIT ", origin: "lahore", destination: "ISLAMABAD", ticketPrice: 1900, totalSeats: 8
      }) });
      assert.equal(result.response.status, 409, "the same company, route and departure must not be listed twice");

      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: { company: "Missing Fields Transit" } });
      assert.equal(result.response.status, 400, "journey creation must reject missing required fields");
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({ transportType: "Ferry" }) });
      assert.equal(result.response.status, 400, "journey creation must reject unsupported transport types");
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({ destination: "Lahore" }) });
      assert.equal(result.response.status, 400, "journey creation must reject identical origin and destination");
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({ totalSeats: 0 }) });
      assert.equal(result.response.status, 400, "journey creation must reject invalid seat counts");
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({ totalSeats: 5, availableSeats: 6 }) });
      assert.equal(result.response.status, 400, "available seats cannot exceed total seats");
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({ ticketPrice: 0 }) });
      assert.equal(result.response.status, 400, "journey creation must reject zero fares");
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({ ticketPrice: -1 }) });
      assert.equal(result.response.status, 400, "journey creation must reject negative fares");
      const duplicateRaceBody = journeyData({ company: "Duplicate Race Transit", origin: "Sialkot" });
      const duplicateRaceAttempts = await Promise.all([
        send("/api/journeys", { method: "POST", token: operatorToken, body: duplicateRaceBody }),
        send("/api/journeys", { method: "POST", token: operatorToken, body: duplicateRaceBody })
      ]);
      assert.deepEqual(duplicateRaceAttempts.map((attempt) => attempt.response.status).sort(), [201, 409],
        "the database uniqueness guard must prevent concurrent duplicate journey creation");
      duplicateGuardJourneyId = duplicateRaceAttempts.find((attempt) => attempt.response.status === 201).payload.journey._id;

      result = await send(`/api/journeys/${journeyId}`, { method: "PUT", token: operatorToken, body: {} });
      assert.equal(result.response.status, 400, "journey updates must reject empty bodies");
      result = await send(`/api/journeys/${journeyId}`, { method: "PUT", token: operatorToken, body: { operator: otherOperator.id } });
      assert.equal(result.response.status, 400, "operators must not change journey ownership");
      for (const method of ["GET", "PUT", "DELETE"]) {
        result = await send("/api/journeys/not-an-object-id", {
          method, token: method === "GET" ? undefined : operatorToken,
          ...(method === "PUT" ? { body: { ticketPrice: 2000 } } : {})
        });
        assert.equal(result.response.status, 400, `malformed journey IDs must be rejected for ${method}`);
      }
      result = await send("/api/journeys/000000000000000000000099");
      assert.equal(result.response.status, 404, "well-formed unknown journey IDs must return not found");

      result = await send("/api/journeys", { token: customerToken });
      assert.equal(result.response.status, 200);
      assert.ok(result.payload.some((journey) => journey._id === journeyId), "public listing should include scheduled journeys");
      const travelDate = futureDeparture.toISOString().slice(0, 10);
      result = await send(`/api/journeys?origin=lahore&destination=ISLAM&transportType=Bus&travelDate=${travelDate}&status=scheduled`);
      assert.equal(result.response.status, 200);
      assert.deepEqual(result.payload.map((journey) => journey._id), [journeyId], "search should apply route, type, date and status filters");
      result = await send("/api/journeys?transportType=Ferry");
      assert.equal(result.response.status, 400, "search must reject invalid transport filters");
      result = await send("/api/journeys?travelDate=2026-02-30");
      assert.equal(result.response.status, 400, "search must reject invalid calendar dates");

      result = await send("/api/journeys/manage", { token: operatorToken });
      assert.equal(result.response.status, 200);
      assert.deepEqual(result.payload.map((journey) => journey._id).sort(), [journeyId, duplicateGuardJourneyId].sort(),
        "operators should see only their assigned journeys, including the duplicate-guard fixture");
      result = await send("/api/journeys/manage", { token: otherOperatorToken });
      assert.deepEqual(result.payload, [], "other operators must not see unassigned journeys");
      result = await send("/api/journeys/manage", { token: adminToken });
      assert.ok(result.payload.some((journey) => journey._id === journeyId), "admins should see operator-owned journeys");

      result = await send("/api/journeys", { method: "POST", token: otherOperatorToken, body: journeyData({ origin: "Karachi" }) });
      assert.equal(result.response.status, 201);
      otherOperatorJourneyId = result.payload.journey._id;
      result = await send("/api/journeys/manage", { token: operatorToken });
      assert.equal(result.payload.some((journey) => journey._id === otherOperatorJourneyId), false);
      result = await send("/api/journeys/manage", { token: adminToken });
      assert.ok(result.payload.some((journey) => journey._id === otherOperatorJourneyId), "admins should see journeys assigned to every operator");

      result = await send(`/api/journeys/${journeyId}`, {
        method: "PUT", token: otherOperatorToken, body: { ticketPrice: 1 }
      });
      assert.equal(result.response.status, 403, "an operator cannot update another operator's journey");
      result = await send(`/api/journeys/${journeyId}`, { method: "DELETE", token: otherOperatorToken });
      assert.equal(result.response.status, 403, "an operator cannot delete another operator's journey");

      result = await send(`/api/journeys/${journeyId}`);
      assert.equal(result.response.status, 200);
      assert.equal(result.payload.availableSeats, 5);
      assert.equal(result.payload._id, journeyId, "journey detail API should return the requested record");

      result = await send(`/api/journeys/${journeyId}`, {
        method: "PUT", token: adminToken, body: { ticketPrice: 2100 }
      });
      assert.equal(result.response.status, 200, JSON.stringify(result.payload));
      assert.equal(result.payload.journey.ticketPrice, 2100);
      result = await send(`/api/journeys/${otherOperatorJourneyId}`, {
        method: "PUT", token: adminToken, body: { ticketPrice: 2200 }
      });
      assert.equal(result.response.status, 200, "admins may update journeys owned by other operators");
      assert.equal(result.payload.journey.ticketPrice, 2200);
      result = await send(`/api/journeys/${otherOperatorJourneyId}`, { method: "DELETE", token: operatorToken });
      assert.equal(result.response.status, 403, "an operator cannot delete another operator's journey");
      result = await send(`/api/journeys/${otherOperatorJourneyId}`, { method: "DELETE", token: adminToken });
      assert.equal(result.response.status, 200, "admins may delete journeys owned by other operators");
      otherOperatorJourneyId = null;

      result = await send("/api/journeys", { method: "POST", token: adminToken, body: journeyData({ origin: "Peshawar" }) });
      assert.equal(result.response.status, 201);
      adminJourneyId = result.payload.journey._id;
      assert.equal(result.payload.journey.operator, null, "admin-created journeys should not be assigned to an operator");
      result = await send(`/api/journeys/${adminJourneyId}`, { method: "PUT", token: adminToken, body: {
        company: "Managed by Admin Transit", transportType: "Train", origin: "Peshawar", destination: "Quetta",
        departureDateTime: futureDeparture.toISOString(), arrivalDateTime: futureArrival.toISOString(), ticketPrice: 2300, totalSeats: 8
      } });
      assert.equal(result.response.status, 200, "admins may update unassigned journeys");
      assert.equal(result.payload.journey.company, "Managed by Admin Transit");
      assert.equal(result.payload.journey.transportType, "Train");
      result = await send(`/api/journeys/${adminJourneyId}/operator`, { method: "PATCH", token: operatorToken, body: { operatorId: operator.id } });
      assert.equal(result.response.status, 403, "operators cannot assign journeys");
      result = await send(`/api/journeys/${adminJourneyId}/operator`, { method: "PATCH", token: customerToken, body: { operatorId: operator.id } });
      assert.equal(result.response.status, 403, "customers cannot assign journeys");
      result = await send(`/api/journeys/${adminJourneyId}/operator`, { method: "PATCH", body: { operatorId: operator.id } });
      assert.equal(result.response.status, 401, "journey assignment requires authentication");
      result = await send(`/api/journeys/${adminJourneyId}/operator`, { method: "PATCH", token: adminToken, body: { operatorId: customer.id } });
      assert.equal(result.response.status, 400, "only operator accounts may receive journey assignments");
      result = await send(`/api/journeys/${adminJourneyId}/operator`, { method: "PATCH", token: adminToken, body: { operatorId: operator.id } });
      assert.equal(result.response.status, 200, "admins can assign an unassigned journey");
      assert.equal(String(result.payload.journey.operator._id), operator.id);
      result = await send("/api/journeys/manage", { token: operatorToken });
      assert.ok(result.payload.some((item) => item._id === adminJourneyId), "the assigned operator can manage the journey");
      result = await send("/api/journeys/manage", { token: otherOperatorToken });
      assert.equal(result.payload.some((item) => item._id === adminJourneyId), false, "other operators cannot view assigned journeys");
      result = await send(`/api/journeys/${adminJourneyId}/operator`, { method: "PATCH", token: adminToken, body: { operatorId: null } });
      assert.equal(result.response.status, 200, "admins can unassign journeys without booking history");
      result = await send(`/api/journeys/${adminJourneyId}`, { method: "DELETE", token: adminToken });
      assert.equal(result.response.status, 200, "admins may delete unassigned journeys");
      adminJourneyId = null;

      const boundaryDeparture = new Date(futureDeparture);
      boundaryDeparture.setUTCHours(21, 15, 0, 0);
      const boundaryArrival = new Date(boundaryDeparture.getTime() + 2 * 60 * 60 * 1000);
      const boundaryDateParts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit"
      }).formatToParts(boundaryDeparture).map((part) => [part.type, part.value]));
      const pakistanTravelDate = `${boundaryDateParts.year}-${boundaryDateParts.month}-${boundaryDateParts.day}`;
      result = await send("/api/journeys", { method: "POST", token: operatorToken, body: journeyData({
        company: "Boundary Date Rail", transportType: "Train", origin: "Karachi", destination: "Lahore",
        departureDateTime: boundaryDeparture.toISOString(), arrivalDateTime: boundaryArrival.toISOString(),
        totalSeats: 20, availableSeats: 17
      }) });
      assert.equal(result.response.status, 201);
      disposableJourneyId = result.payload.journey._id;
      assert.equal(result.payload.journey.availableSeats, 17, "the supplied starting seat inventory should be persisted");
      result = await send(`/api/journeys?origin=karachi&destination=lahore&transportType=Train&travelDate=${pakistanTravelDate}&status=scheduled`);
      assert.ok(result.payload.some((item) => item._id === disposableJourneyId), "date search uses the Pakistan travel calendar date");
      result = await send(`/api/journeys?origin=karachi&destination=lahore&transportType=Train&travelDate=${futureDeparture.toISOString().slice(0, 10)}&status=scheduled`);
      assert.equal(result.payload.some((item) => item._id === disposableJourneyId), false, "UTC previous-day filters do not misclassify the journey");
      result = await send(`/api/journeys/${disposableJourneyId}`, { method: "GET" });
      assert.equal(result.response.status, 200, "journey details should be publicly viewable");
      assert.equal(Object.hasOwn(result.payload, "deduplicationKey"), false, "internal duplicate keys are not exposed by the API");
      result = await send(`/api/journeys/${disposableJourneyId}`, { method: "DELETE", token: operatorToken });
      assert.equal(result.response.status, 200);

      sockets.push(
        await connectTestSocket(origin, customerToken),
        await connectTestSocket(origin, adminToken),
        await connectTestSocket(origin, operatorToken),
        await connectTestSocket(origin, signTestToken(otherOperator)),
        await connectTestSocket(origin, signTestToken(otherCustomer))
      );
      for (const socket of sockets) {
        assert.deepEqual(await subscribeToJourney(socket, journeyId), { ok: true }, "authenticated roles may subscribe to public seat availability");
      }

      const reconnectingClient = createSocketClient(origin, {
        auth: { token: customerToken },
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: 3,
        reconnectionDelay: 100,
        reconnectionDelayMax: 100,
        timeout: 5000
      });
      socketClients.push(reconnectingClient);
      await waitForSocketClientEvent(reconnectingClient, "connect");
      const initialSubscription = await new Promise((resolve) => reconnectingClient.emit("journey:subscribe", journeyId, resolve));
      assert.deepEqual(initialSubscription, { ok: true });
      const reconnectPromise = waitForSocketClientEvent(reconnectingClient, "connect", 8000);
      reconnectingClient.io.engine.transport.close();
      await reconnectPromise;
      const recoveredSubscription = await new Promise((resolve) => reconnectingClient.emit("journey:subscribe", journeyId, resolve));
      assert.deepEqual(recoveredSubscription, { ok: true }, "a reconnected authenticated client can restore journey subscription");

      const bookingPayload = {
        journeyId,
        passengers: 2,
        passengerName: "Integration Passenger",
        email: customerEmail
      };
      const idempotencyHeaders = { "Idempotency-Key": `test-${suffix}` };
      const eventWatches = [
        watchRawSocketEvent(sockets[0], "booking:status"),
        watchRawSocketEvent(sockets[0], "booking:created"),
        watchRawSocketEvent(sockets[1], "booking:created"),
        watchRawSocketEvent(sockets[1], "booking:status"),
        watchRawSocketEvent(sockets[2], "booking:created"),
        watchRawSocketEvent(sockets[2], "booking:status"),
        watchRawSocketEvent(sockets[3], "booking:created"),
        watchRawSocketEvent(sockets[3], "booking:status"),
        watchRawSocketEvent(sockets[4], "booking:created"),
        watchRawSocketEvent(sockets[4], "booking:status"),
        watchSocketClientEvent(reconnectingClient, "booking:status"),
        watchSocketClientEvent(reconnectingClient, "booking:created")
      ];
      const availabilityWatches = [
        ...sockets.map((socket) => watchRawSocketEvent(socket, "journey:availability")),
        watchSocketClientEvent(reconnectingClient, "journey:availability")
      ];
      const availabilityWaiters = sockets.map((socket) => waitForSocketEvent(socket, "journey:availability"));
      availabilityWaiters.push(waitForSocketClientEvent(reconnectingClient, "journey:availability"));
      const creationEvents = [
        waitForSocketEvent(sockets[0], "booking:status"),
        waitForSocketEvent(sockets[1], "booking:created"),
        waitForSocketEvent(sockets[2], "booking:created"),
        ...availabilityWaiters,
        waitForSocketClientEvent(reconnectingClient, "booking:status")
      ];
      const [firstAttempt, repeatedAttempt] = await Promise.all([
        send("/api/bookings", { method: "POST", token: customerToken, body: bookingPayload, headers: idempotencyHeaders }),
        send("/api/bookings", { method: "POST", token: customerToken, body: bookingPayload, headers: idempotencyHeaders })
      ]);
      assert.ok([200, 201].includes(firstAttempt.response.status));
      assert.ok([200, 201].includes(repeatedAttempt.response.status));
      assert.equal(firstAttempt.payload.booking._id, repeatedAttempt.payload.booking._id);
      const [customerEvent, adminEvent, operatorEvent, ...additionalEvents] = await Promise.all(creationEvents);
      assert.equal(customerEvent.bookingId, firstAttempt.payload.booking._id);
      assert.equal(adminEvent.bookingId, firstAttempt.payload.booking._id);
      assert.equal(operatorEvent.bookingId, firstAttempt.payload.booking._id);
      const availabilityEvents = additionalEvents.slice(0, availabilityWaiters.length);
      const reconnectedCustomerEvent = additionalEvents.at(-1);
      assert.ok(availabilityEvents.every((event) => event.availableSeats === 3), "seat availability should reach every subscribed role");
      assert.deepEqual(availabilityEvents[0], { journeyId, availableSeats: 3, status: "scheduled" },
        "availability events should contain only the public inventory fields");
      assert.equal(reconnectedCustomerEvent.bookingId, firstAttempt.payload.booking._id,
        "the reconnected customer should receive future private booking updates");
      for (const event of [customerEvent, adminEvent, operatorEvent, reconnectedCustomerEvent]) {
        assert.deepEqual(Object.keys(event).sort(), ["bookingId", "bookingReference", "journeyId", "paymentStatus", "status"].sort());
        assert.equal(Object.hasOwn(event, "passengerName"), false);
        assert.equal(Object.hasOwn(event, "email"), false);
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.deepEqual(eventWatches.map((watch) => watch.events.length), [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0],
        "booking events should reach only the customer, admin and assigned operator, once each");
      assert.deepEqual(availabilityWatches.map((watch) => watch.events.length), [1, 1, 1, 1, 1, 1],
        "each subscribed socket should receive one availability event");
      for (const watch of eventWatches) watch.stop();
      for (const watch of availabilityWatches) watch.stop();
      const bookingId = firstAttempt.payload.booking._id;
      assert.equal(firstAttempt.payload.booking.paymentStatus, "unpaid");
      result = await send("/api/bookings", { token: operatorToken });
      assert.ok(result.payload.some((item) => item._id === bookingId), "the journey's operator can view its customer booking");
      result = await send("/api/bookings", { token: otherOperatorToken });
      assert.equal(result.payload.some((item) => item._id === bookingId), false, "other operators cannot list this journey's booking");
      result = await send(`/api/bookings/${bookingId}`, { token: otherOperatorToken });
      assert.equal(result.response.status, 403, "other operators cannot open this journey's booking");
      result = await send(`/api/journeys/${journeyId}/operator`, { method: "PATCH", token: operatorToken, body: { operatorId: otherOperator.id } });
      assert.equal(result.response.status, 403, "operators cannot reassign a journey with bookings");
      result = await send(`/api/journeys/${journeyId}/operator`, { method: "PATCH", token: adminToken, body: { operatorId: otherOperator.id } });
      assert.equal(result.response.status, 409, "journeys with booking history cannot be moved to another operator");

      journey = await Journey.findById(journeyId);
      assert.equal(journey.availableSeats, 3, "the repeated request must reserve inventory only once");
      assert.equal(await Booking.countDocuments({ customer: customer._id, idempotencyKey: idempotencyHeaders["Idempotency-Key"] }), 1,
        "replaying the same idempotency key must persist only one booking");

      result = await send("/api/bookings", {
        method: "POST", token: customerToken, body: { ...bookingPayload, passengers: 1 }, headers: idempotencyHeaders
      });
      assert.equal(result.response.status, 409, "reusing a key with a different payload must conflict");

      const paymentPayload = { bookingId, paymentMethod: "sandbox_card", testOutcome: "declined" };
      const paymentErrors = [
        { options: {}, expected: 401, label: "unauthenticated payment attempt" },
        { options: { token: operatorToken }, expected: 403, label: "operator payment attempt" },
        { options: { token: adminToken }, expected: 403, label: "admin payment attempt" },
        { options: { token: otherCustomerToken, headers: { "Idempotency-Key": `other-customer-${suffix}` } }, expected: 404, label: "payment attempt against another customer's booking" },
        { options: { token: customerToken, body: { ...paymentPayload, extra: true } }, expected: 400, label: "unexpected payment field" },
        { options: { token: customerToken, body: { ...paymentPayload, bookingId: "not-an-object-id" } }, expected: 400, label: "malformed booking id" },
        { options: { token: customerToken, body: { ...paymentPayload, bookingId: "000000000000000000000099" }, headers: { "Idempotency-Key": `unknown-booking-${suffix}` } }, expected: 404, label: "unknown booking id" },
        { options: { token: customerToken, body: { ...paymentPayload, paymentMethod: "card" } }, expected: 400, label: "unsupported payment method" },
        { options: { token: customerToken, body: { ...paymentPayload, testOutcome: "refunded" } }, expected: 400, label: "unsupported test outcome" },
        { options: { token: customerToken, body: { bookingId } }, expected: 400, label: "missing payment method and outcome" },
        { options: { token: customerToken, body: paymentPayload }, expected: 400, label: "missing payment idempotency key" },
        { options: { token: customerToken, body: paymentPayload, headers: { "Idempotency-Key": "bad key" } }, expected: 400, label: "malformed payment idempotency key" }
      ];
      for (const { options, expected, label } of paymentErrors) {
        result = await send("/api/payments/sandbox", { method: "POST", body: options.body ?? paymentPayload, ...options });
        assert.equal(result.response.status, expected, `${label} should return ${expected}`);
      }
      const previousPaymentMode = process.env.PAYMENT_MODE;
      try {
        process.env.PAYMENT_MODE = "disabled";
        result = await send("/api/payments/sandbox", { method: "POST", token: customerToken, body: paymentPayload });
      } finally {
        process.env.PAYMENT_MODE = previousPaymentMode;
      }
      assert.equal(result.response.status, 503, "sandbox payments must respect the disabled mode");

      const declinedPayload = { ...paymentPayload };
      const declinedKey = { "Idempotency-Key": `payment-declined-${suffix}` };
      const paymentStatusEvents = [
        waitForSocketEvent(sockets[0], "booking:status"),
        waitForSocketEvent(sockets[1], "booking:status"),
        waitForSocketEvent(sockets[2], "booking:status")
      ];
      const declinedAttempts = await Promise.all([
        send("/api/payments/sandbox", { method: "POST", token: customerToken, body: declinedPayload, headers: declinedKey }),
        send("/api/payments/sandbox", { method: "POST", token: customerToken, body: declinedPayload, headers: declinedKey })
      ]);
      assert.deepEqual(declinedAttempts.map((attempt) => attempt.response.status).sort(), [200, 201],
        "concurrent identical declined requests with one key must create one sandbox attempt and replay it");
      assert.equal(declinedAttempts[0].payload.payment._id, declinedAttempts[1].payload.payment._id);
      assert.equal(declinedAttempts.find((attempt) => attempt.response.status === 200).payload.replayed, true);
      const declinedAttempt = declinedAttempts.find((attempt) => attempt.response.status === 201);
      const declinedPaymentId = declinedAttempt.payload.payment._id;
      assert.equal(declinedAttempt.payload.sandbox, true);
      assert.equal(declinedAttempt.payload.payment.status, "test_failed");
      assert.equal(declinedAttempt.payload.payment.mode, "sandbox");
      assert.equal(declinedAttempt.payload.payment.amount, bookingPayload.passengers * 2100);
      assert.equal(declinedAttempt.payload.booking.paymentStatus, "test_failed");
      assert.equal(Object.hasOwn(declinedAttempt.payload.payment, "idempotencyKey"), false);
      assert.equal(Object.hasOwn(declinedAttempt.payload.payment, "idempotencyFingerprint"), false);
      assert.equal(Object.hasOwn(declinedAttempt.payload.payment, "idempotencyKey"), false);
      assert.equal(Object.hasOwn(declinedAttempt.payload.payment, "idempotencyFingerprint"), false);
      assert.equal(await Payment.countDocuments({ booking: bookingId, status: "test_failed" }), 1,
        "an idempotent retry must not create a second declined record");
      let storedBooking = await Booking.findById(bookingId);
      assert.equal(storedBooking.paymentStatus, "test_failed");
      const paymentEvents = await Promise.all(paymentStatusEvents);
      assert.ok(paymentEvents.every((event) => event.paymentStatus === "test_failed"));

      result = await send("/api/payments/sandbox", {
        method: "POST", token: customerToken,
        body: { ...declinedPayload, testOutcome: "approved" }, headers: declinedKey
      });
      assert.equal(result.response.status, 409, "one key cannot be reused for a different payment outcome");

      result = await send("/api/payments", { token: otherCustomerToken });
      assert.equal(result.response.status, 200);
      assert.deepEqual(result.payload, [], "customers should only see their own payment attempts");
      result = await send(`/api/payments/${declinedPaymentId}`, { token: otherCustomerToken });
      assert.equal(result.response.status, 404, "customers cannot access another customer's payment");

      const approvalRequests = ["payment-approved-a", "payment-approved-b"].map((key) => send("/api/payments/sandbox", {
        method: "POST", token: customerToken,
        body: { bookingId, paymentMethod: "sandbox_wallet", testOutcome: "approved" },
        headers: { "Idempotency-Key": `${key}-${suffix}` }
      }));
      const approvalAttempts = await Promise.all(approvalRequests);
      assert.deepEqual(approvalAttempts.map((attempt) => attempt.response.status).sort(), [201, 409],
        "concurrent successful attempts must permit at most one success per booking");
      const successfulAttempt = approvalAttempts.find((attempt) => attempt.response.status === 201);
      const successfulPaymentId = successfulAttempt.payload.payment._id;
      assert.equal(successfulAttempt.payload.payment.status, "test_succeeded");
      assert.equal(successfulAttempt.payload.booking.paymentStatus, "test_succeeded");
      assert.equal(await Payment.countDocuments({ booking: bookingId, status: "test_succeeded" }), 1);
      storedBooking = await Booking.findById(bookingId);
      assert.equal(storedBooking.paymentStatus, "test_succeeded");

      const successfulIndex = approvalAttempts.findIndex((attempt) => attempt.response.status === 201);
      const replayedSuccess = await send("/api/payments/sandbox", {
        method: "POST", token: customerToken,
        body: { bookingId, paymentMethod: "sandbox_wallet", testOutcome: "approved" },
        headers: { "Idempotency-Key": `payment-approved-${successfulIndex === 0 ? "a" : "b"}-${suffix}` }
      });
      assert.equal(replayedSuccess.response.status, 200);
      assert.equal(replayedSuccess.payload.payment._id, successfulPaymentId);
      assert.equal(replayedSuccess.payload.replayed, true);
      result = await send("/api/payments/sandbox", {
        method: "POST", token: customerToken,
        body: { bookingId, paymentMethod: "sandbox_card", testOutcome: "approved" },
        headers: { "Idempotency-Key": `payment-approved-new-${suffix}` }
      });
      assert.equal(result.response.status, 409, "a booking already paid successfully cannot receive another successful payment");
      assert.equal(await Payment.countDocuments({ booking: bookingId, status: "test_succeeded" }), 1);

      result = await send(`/api/payments/${successfulPaymentId}`, { token: customerToken });
      assert.equal(result.response.status, 200);
      assert.equal(result.payload.payment.status, "test_succeeded");

      result = await send(`/api/bookings/${bookingId}/cancel`, { method: "PATCH", token: customerToken, body: {} });
      assert.equal(result.response.status, 200, JSON.stringify(result.payload));
      assert.equal(result.payload.booking.status, "cancelled");
      assert.equal(result.payload.booking.paymentStatus, "cancelled");
      const cancelledBooking = await Booking.findById(bookingId);
      assert.equal(cancelledBooking.paymentStatus, "cancelled", "cancellation should update the booking payment state");
      const immutablePaymentRecords = await Payment.find({ booking: bookingId }).sort({ status: 1 });
      assert.equal(immutablePaymentRecords.length, 2);
      assert.deepEqual(immutablePaymentRecords.map((payment) => payment.status).sort(), ["test_failed", "test_succeeded"],
        "payment attempt outcomes remain immutable when the booking is cancelled");
      result = await send(`/api/bookings/${bookingId}/cancel`, { method: "PATCH", token: customerToken, body: {} });
      assert.equal(result.response.status, 200, "repeated customer cancellation should not double-restore seats");

      journey = await Journey.findById(journeyId);
      assert.equal(journey.availableSeats, 5, "cancellation must restore the reserved seats");

      result = await send(`/api/journeys/${journeyId}`, { method: "DELETE", token: adminToken });
      assert.equal(result.response.status, 409, "journeys with booking history must remain stored");
    });
  } finally {
    if (customer) {
      await Payment.deleteMany({ customer: customer._id });
      await Booking.deleteMany({ customer: customer._id });
      await Journey.deleteMany({ _id: { $in: [journeyId, demoJourneyId, duplicateGuardJourneyId, disposableJourneyId, adminJourneyId, otherOperatorJourneyId].filter(Boolean) } });
      await User.deleteOne({ _id: customer._id });
    }
    if (otherCustomer) await User.deleteOne({ _id: otherCustomer._id });
    if (admin) await User.deleteOne({ _id: admin._id });
    if (operator) await User.deleteOne({ _id: operator._id });
    if (otherOperator) await User.deleteOne({ _id: otherOperator._id });
    if (createdOperator) await User.deleteOne({ _id: createdOperator });
    for (const socket of socketClients) socket.disconnect();
    for (const socket of sockets) socket.close();
    await new Promise((resolve) => io.close(resolve));
    await mongoose.disconnect();
  }
});
