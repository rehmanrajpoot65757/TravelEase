function emitAvailability(io, journey) {
  if (!io || !journey) return;
  io.to(`journey:${journey._id}`).emit("journey:availability", {
    journeyId: journey._id.toString(),
    availableSeats: journey.availableSeats,
    status: journey.status
  });
}

function emitBookingCreated(io, booking, journey) {
  if (!io || !booking) return;
  const event = {
    bookingId: booking._id.toString(),
    bookingReference: booking.bookingReference,
    journeyId: booking.journey.toString(),
    status: booking.status,
    paymentStatus: booking.paymentStatus || "unpaid"
  };
  io.to(`user:${booking.customer}`).emit("booking:status", event);
  io.to("role:admin").emit("booking:created", event);
  if (journey?.operator) io.to(`operator:${journey.operator}`).emit("booking:created", event);
}

function emitBookingStatus(io, booking, journey) {
  if (!io || !booking) return;
  const event = {
    bookingId: booking._id.toString(),
    bookingReference: booking.bookingReference,
    journeyId: booking.journey.toString(),
    status: booking.status,
    paymentStatus: booking.paymentStatus || "unpaid"
  };
  io.to(`user:${booking.customer}`).emit("booking:status", event);
  io.to("role:admin").emit("booking:status", event);
  if (journey?.operator) io.to(`operator:${journey.operator}`).emit("booking:status", event);
}

module.exports = { emitAvailability, emitBookingCreated, emitBookingStatus };
