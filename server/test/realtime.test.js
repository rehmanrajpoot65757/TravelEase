const test = require("node:test");
const assert = require("node:assert/strict");
const { emitAvailability, emitBookingCreated, emitBookingStatus } = require("../realtime/emitters");

function captureEmits() {
  const calls = [];
  return {
    calls,
    io: {
      to(room) {
        return { emit: (event, payload) => calls.push({ room, event, payload }) };
      }
    }
  };
}

test("availability events publish only journey inventory fields", () => {
  const { io, calls } = captureEmits();
  emitAvailability(io, { _id: "journey-1", availableSeats: 12, status: "scheduled", passengerName: "private" });
  assert.deepEqual(calls, [{
    room: "journey:journey-1",
    event: "journey:availability",
    payload: { journeyId: "journey-1", availableSeats: 12, status: "scheduled" }
  }]);
});

test("booking events use private rooms and exclude passenger details", () => {
  const { io, calls } = captureEmits();
  const booking = {
    _id: "booking-1",
    bookingReference: "TE-REFERENCE",
    journey: "journey-1",
    customer: "customer-1",
    status: "confirmed",
    passengerName: "Private Name",
    email: "private@example.test"
  };
  emitBookingCreated(io, booking, { operator: "operator-1" });
  emitBookingStatus(io, { ...booking, status: "cancelled" }, { operator: "operator-1" });

  assert.ok(calls.some((call) => call.room === "role:admin" && call.event === "booking:created"));
  assert.ok(calls.some((call) => call.room === "operator:operator-1" && call.event === "booking:created"));
  assert.ok(calls.some((call) => call.room === "user:customer-1" && call.event === "booking:status"));
  assert.ok(calls.some((call) => call.room === "role:admin" && call.event === "booking:status"));
  assert.ok(calls.some((call) => call.room === "operator:operator-1" && call.event === "booking:status"));
  for (const call of calls) {
    assert.equal(Object.hasOwn(call.payload, "passengerName"), false);
    assert.equal(Object.hasOwn(call.payload, "email"), false);
  }
});
