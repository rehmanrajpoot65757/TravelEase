const test = require("node:test");
const assert = require("node:assert/strict");
const { io: createSocket } = require("socket.io-client");
const { httpServer, io } = require("../server");

let origin;

test.before(async () => {
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${httpServer.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => io.close(resolve));
});

test("health route and security headers are available without a database connection", async () => {
  const response = await fetch(`${origin}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy") || "", /default-src/);
});

test("booking and profile APIs reject unauthenticated requests", async () => {
  const bookings = await fetch(`${origin}/api/bookings`);
  const profile = await fetch(`${origin}/api/users/me`);
  assert.equal(bookings.status, 401);
  assert.equal(profile.status, 401);
});

test("registration validates input before attempting database access", async () => {
  const response = await fetch(`${origin}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fullName: "", email: "bad", password: "short" })
  });
  assert.equal(response.status, 400);
});

test("unknown routes return JSON 404", async () => {
  const response = await fetch(`${origin}/missing-route`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: "Route not found" });
});

test("Socket.IO rejects connections without a valid JWT", async () => {
  const socket = createSocket(origin, {
    transports: ["websocket"],
    reconnection: false,
    timeout: 3000
  });
  const message = await new Promise((resolve) => {
    const timeout = setTimeout(() => resolve("connection timed out"), 4000);
    socket.once("connect_error", (error) => {
      clearTimeout(timeout);
      resolve(error.message);
    });
  });
  socket.disconnect();
  assert.equal(message, "Authentication required");
});
