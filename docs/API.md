# TravelEase API

Base URL for local development: `http://localhost:5000/api`.

Protected requests send `Authorization: Bearer <JWT>`. JSON request bodies use `Content-Type: application/json`. Roles are `customer`, `operator`, and `admin`. Public registration can only create customers.

## Authentication

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | Public | Register customer: `{ "fullName": "A User", "email": "a@example.test", "password": "at-least-8-chars" }` |
| POST | `/auth/login` | Public | Login and receive `{ token, user }` |
| POST | `/auth/logout` | Signed in | Revoke the account's active JWT version |

Registration validates email and password and does not accept a role field.

## Users

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/users/me` | Signed in | Current profile |
| PATCH | `/users/me` | Signed in | Update `fullName` and/or `phone` |
| PATCH | `/users/me/password` | Signed in | Change password with `{ "currentPassword": "...", "newPassword": "..." }`; invalidates existing sessions |
| GET | `/users?page=1&limit=50` | Admin | Paginated users (password/token fields excluded) |
| PATCH | `/users/:id/role` | Admin | Set role to `customer`, `operator`, or `admin` |
| DELETE | `/users/:id` | Admin | Delete an unreferenced account; rejected when bookings or journeys still refer to it |

## Journeys

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/journeys` | Public | List with pagination headers; filters: `origin`, `destination`, `transportType`, `travelDate=YYYY-MM-DD`, `status`, `page`, `limit` |
| GET | `/journeys/:id` | Public | Journey details |
| GET | `/journeys/manage` | Operator/Admin | Operator-owned journeys or all journeys for admins |
| POST | `/journeys` | Operator/Admin | Create a scheduled journey |
| PUT | `/journeys/:id` | Owner operator/Admin | Update allowed journey fields; booked inventory is preserved |
| DELETE | `/journeys/:id` | Owner operator/Admin | Delete only if no booking records reference the journey |

Example creation body:

```json
{
  "company": "TravelEase Transit",
  "transportType": "Bus",
  "origin": "Lahore",
  "destination": "Islamabad",
  "departureDateTime": "2030-04-01T08:00:00.000Z",
  "arrivalDateTime": "2030-04-01T13:00:00.000Z",
  "ticketPrice": 2500,
  "totalSeats": 40
}
```

## Bookings

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/bookings?page=1&limit=50` | Signed in | Customer's own bookings, operator's journey bookings, or all for admin |
| GET | `/bookings/:id` | Owner, journey operator, Admin | Read booking details |
| POST | `/bookings` | Customer | Reserve journey seats and save passenger details; requires an `Idempotency-Key` request header |
| PUT | `/bookings/:id` | Owner, journey operator, Admin | Set status to `cancelled` or `completed` |
| PATCH | `/bookings/:id/cancel` | Owner, journey operator, Admin | Cancel booking and release seats |
| DELETE | `/bookings/:id` | Owner, journey operator, Admin | Legacy URL; performs cancellation and retains history |

Example booking body:

```json
{
  "journeyId": "64b000000000000000000002",
  "passengers": 2,
  "passengerName": "A User",
  "email": "a@example.test"
}
```

Use a stable, unique `Idempotency-Key` for one booking attempt and reuse it when retrying that same request. Reusing the key with the same request returns the existing booking without reserving seats again; reusing it with different booking details returns `409 Conflict`.

Price and available inventory are computed by the server. Booking creation and cancellation use MongoDB transactions. Lists return arrays and include `X-Total-Count`, `X-Page`, and `X-Limit` headers.

## Payments and admin

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/payments/sandbox` | Customer, `PAYMENT_MODE=sandbox` | Record a clearly marked test outcome and atomically update the booking's `paymentStatus`; `{ "bookingId": "...", "paymentMethod": "sandbox_card", "testOutcome": "approved" }` |
| GET | `/payments` | Customer/Admin | Own payments or all payments for admins |
| GET | `/payments/:id` | Owner/Admin | Payment record details |
| GET | `/admin/dashboard` | Admin | Counts, booking statuses, recent records, sandbox revenue separated from real revenue |

No endpoint processes real money. Payment records use `test_succeeded` or `test_failed`; the associated booking records the same sandbox outcome in `paymentStatus`. A successful sandbox outcome cannot be submitted a second time for the same booking. Cancellation marks the booking payment status `cancelled`; this does not represent a refund because no funds were collected.

## Socket.IO events

Connect to the API origin using Socket.IO auth `{ "token": "<JWT>" }`. Expired/revoked tokens are rejected.

- Client emits `journey:subscribe` with a journey ID and may later emit `journey:unsubscribe`.
- Client receives `journey:availability` with `{ journeyId, availableSeats, status }`.
- The booking owner, admins, and the journey's operator receive `booking:status` with booking ID/reference, booking status, and sandbox payment status only.
- Admins and the journey's operator receive `booking:created` with booking ID/reference, journey ID, and status only.

Sockets do not broadcast passenger names, emails, or payment details.
