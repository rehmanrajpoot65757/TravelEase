const test = require("node:test");
const assert = require("node:assert/strict");
const Journey = require("../models/Journey");
const Booking = require("../models/Booking");
const Payment = require("../models/Payment");
const User = require("../models/User");

function validJourney(overrides = {}) {
  return new Journey({
    company: "TravelEase Transit",
    transportType: "Bus",
    origin: "Lahore",
    destination: "Islamabad",
    departureDateTime: new Date("2030-04-01T08:00:00.000Z"),
    arrivalDateTime: new Date("2030-04-01T13:00:00.000Z"),
    ticketPrice: 2500,
    totalSeats: 40,
    availableSeats: 40,
    ...overrides
  });
}

test("journey model accepts valid journey data", async () => {
  await assert.doesNotReject(validJourney().validate());
});

test("demo journeys retain a public demo marker and hide their seed key", async () => {
  const journey = validJourney({ isDemo: true, demoKey: "academic-demo-test" });
  await journey.validate();
  const serialized = journey.toJSON();
  assert.equal(serialized.isDemo, true);
  assert.equal(Object.hasOwn(serialized, "demoKey"), false);
});

test("journey model rejects invalid route, schedule and inventory", async () => {
  const journey = validJourney({
    destination: "lahore",
    arrivalDateTime: new Date("2030-04-01T07:00:00.000Z"),
    totalSeats: 5,
    availableSeats: 6
  });
  await assert.rejects(journey.validate(), (error) => {
    assert.equal(error.name, "ValidationError");
    assert.ok(error.errors.destination);
    assert.ok(error.errors.arrivalDateTime);
    assert.ok(error.errors.availableSeats);
    return true;
  });
});

test("booking model validates passenger count and status", async () => {
  const booking = new Booking({
    customer: "64b000000000000000000001",
    journey: "64b000000000000000000002",
    passengerName: "Demo Passenger",
    email: "passenger@example.test",
    company: "TravelEase Transit",
    transportType: "Bus",
    from: "Lahore",
    to: "Islamabad",
    travelDate: new Date("2030-04-01T08:00:00.000Z"),
    departureDateTime: new Date("2030-04-01T08:00:00.000Z"),
    arrivalDateTime: new Date("2030-04-01T13:00:00.000Z"),
    passengers: 1.5,
    totalPrice: 2500,
    status: "unknown"
  });
  await assert.rejects(booking.validate(), (error) => {
    assert.equal(error.name, "ValidationError");
    assert.ok(error.errors.passengers);
    assert.ok(error.errors.status);
    return true;
  });
});

test("payment model only accepts explicitly labeled sandbox statuses", async () => {
  const payment = new Payment({
    booking: "64b000000000000000000002",
    customer: "64b000000000000000000001",
    amount: 2500,
    paymentMethod: "sandbox_card",
    status: "paid"
  });
  await assert.rejects(payment.validate(), (error) => {
    assert.equal(error.name, "ValidationError");
    assert.ok(error.errors.status);
    return true;
  });
});

test("user JSON serialization never includes password or token version", () => {
  const user = new User({ fullName: "Demo User", email: "demo@example.test", password: "hashed-value", tokenVersion: 3 });
  const serialized = user.toJSON();
  assert.equal(Object.hasOwn(serialized, "password"), false);
  assert.equal(Object.hasOwn(serialized, "tokenVersion"), false);
});

test("user roles default to customer and reject unsupported privileges", async () => {
  const customer = new User({ fullName: "Customer", email: "customer@example.test", password: "hashed-value" });
  assert.equal(customer.role, "customer");
  await assert.doesNotReject(customer.validate());

  for (const role of ["operator", "admin"]) {
    const user = new User({ fullName: "Role User", email: `${role}@example.test`, password: "hashed-value", role });
    await assert.doesNotReject(user.validate());
  }

  const invalid = new User({ fullName: "Invalid Role", email: "invalid-role@example.test", password: "hashed-value", role: "superadmin" });
  await assert.rejects(invalid.validate(), (error) => {
    assert.ok(error.errors.role);
    return true;
  });
});
