import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

test("academic sample journeys stay labeled through booking, sandbox payment and booking history", async ({ page }) => {
  const journey = {
    _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
    company: "Faisal Movers (DEMO)",
    transportType: "Bus",
    origin: "Lahore",
    destination: "Islamabad",
    departureDateTime: "2030-04-01T03:00:00.000Z",
    arrivalDateTime: "2030-04-01T07:00:00.000Z",
    ticketPrice: 1800,
    totalSeats: 40,
    availableSeats: 40,
    status: "scheduled",
    isDemo: true
  };
  const customer = { id: "bbbbbbbbbbbbbbbbbbbbbbbb", fullName: "Academic Test Customer", email: "academic@example.test", role: "customer" };
  let booking;
  await page.addInitScript(() => sessionStorage.setItem("travelease_token", "browser-demo-test-token"));
  await page.route("**/socket.io/**", (route) => route.abort());
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, "");
    const method = request.method();

    if (path === "/users/me") return route.fulfill({ status: 200, json: { user: customer } });
    if (path === "/journeys" && method === "GET") return route.fulfill({ status: 200, json: [journey] });
    if (path === "/bookings" && method === "GET") return route.fulfill({ status: 200, json: booking ? [booking] : [] });
    if (path === "/bookings" && method === "POST") {
      booking = {
        _id: "cccccccccccccccccccccccc",
        bookingReference: "TE-ACADEMIC-DEMO",
        journey: journey._id,
        company: journey.company,
        journeyIsDemo: true,
        from: journey.origin,
        to: journey.destination,
        travelDate: journey.departureDateTime,
        passengers: 1,
        totalPrice: journey.ticketPrice,
        status: "confirmed",
        paymentStatus: "unpaid"
      };
      return route.fulfill({ status: 201, json: { booking } });
    }
    if (path === "/payments/sandbox" && method === "POST") {
      booking = { ...booking, paymentStatus: "test_succeeded" };
      return route.fulfill({ status: 201, json: { sandbox: true, payment: { status: "test_succeeded" }, booking } });
    }
    if (path === "/bookings/" + booking?._id + "/cancel" && method === "PATCH") {
      booking = { ...booking, status: "cancelled", paymentStatus: "cancelled" };
      return route.fulfill({ status: 200, json: { booking } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found in demo browser mock" } });
  });

  await page.goto("/?page=search-results");
  await expect(page.getByRole("heading", { name: "Available journeys" })).toBeVisible();
  await expect(page.getByText("DEMO / ACADEMIC SAMPLE").first()).toBeVisible();
  await page.getByRole("button", { name: "View journey" }).click();
  await expect(page.getByRole("heading", { name: "Faisal Movers (DEMO)" })).toBeVisible();
  await expect(page.getByText("DEMO / ACADEMIC SAMPLE").first()).toBeVisible();

  await page.getByRole("button", { name: /Continue to booking/ }).click();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByText("BOOKING SAVED", { exact: true })).toBeVisible();
  await expect(page.getByText("DEMO / ACADEMIC SAMPLE").first()).toBeVisible();
  await expect(page.getByText("TEST ONLY")).toBeVisible();
  await page.getByRole("button", { name: "Run sandbox payment" }).click();
  await expect(page.getByText("Sandbox payment status: test_succeeded")).toBeVisible();
  await page.getByRole("button", { name: "View my bookings" }).click();
  await expect(page.getByText("Payment status: test_succeeded")).toBeVisible();
  await expect(page.getByText("DEMO / ACADEMIC SAMPLE").first()).toBeVisible();
  await page.getByRole("button", { name: "Cancel booking" }).click();
  await expect(page.getByText("Booking cancelled. Reserved seats were released.")).toBeVisible();
});
