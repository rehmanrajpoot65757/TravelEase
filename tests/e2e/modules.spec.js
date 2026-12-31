import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

const backendURL = process.env.PLAYWRIGHT_BACKEND_URL || "http://127.0.0.1:5000";
const testMongoUri = "mongodb://127.0.0.1:63841/travelease_test?replicaSet=rs0";
const requireServer = createRequire(path.resolve("server/package.json"));
const mongoose = requireServer("mongoose");
const bcrypt = requireServer("bcryptjs");
const User = requireServer("./models/User");

const suffix = randomUUID();
const accounts = {
  customer: { name: "E2E Customer", email: `e2e-customer-${suffix}@example.test`, password: `test-${randomUUID()}-Aa1` },
  other: { name: "E2E Other Customer", email: `e2e-other-${suffix}@example.test`, password: `test-${randomUUID()}-Aa1` },
  admin: { name: "E2E Admin", email: `e2e-admin-${suffix}@example.test`, password: `test-${randomUUID()}-Aa1` },
  operator: { name: "E2E Operator", email: `e2e-operator-${suffix}@example.test`, password: `test-${randomUUID()}-Aa1` }
};
const busCompany = `E2E Bus ${suffix.slice(0, 8)}`;
const trainCompany = `E2E Rail ${suffix.slice(0, 8)}`;
const operatorCompany = `E2E Air ${suffix.slice(0, 8)}`;
const busFrom = `Busfrom${suffix.slice(0, 6)}`;
const busTo = `Busto${suffix.slice(0, 6)}`;
const trainFrom = `Trainfrom${suffix.slice(0, 6)}`;
const trainTo = `Trainto${suffix.slice(0, 6)}`;
const operatorFrom = `Opsfrom${suffix.slice(0, 6)}`;
const operatorTo = `Opsto${suffix.slice(0, 6)}`;

function localInputDate(daysAhead, hour = 12) {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  date.setHours(hour, 0, 0, 0);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:00`;
}

async function login(page, account) {
  await page.goto("/?page=login");
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.locator("main form").getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("button", { name: account.name })).toBeVisible();
}

async function pageApi(page, path, method = "GET", body, key) {
  return page.evaluate(async ({ apiBaseUrl, path, method, body, key }) => {
    const token = sessionStorage.getItem("travelease_token");
    const headers = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    const response = await fetch(`${apiBaseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  }, { apiBaseUrl: `${backendURL}/api`, path, method, body, key });
}

test.beforeEach(async ({ page }) => {
  await page.route(`${backendURL}/api/**`, (route) => route.continue());
});

test.beforeAll(async () => {
  await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
  const passwordHash = async (password) => bcrypt.hash(password, 12);
  const testUsers = await Promise.all(Object.values(accounts).map(async (account) => ({
    fullName: account.name,
    email: account.email,
    password: await passwordHash(account.password),
    role: "customer"
  })));
  await User.create(testUsers);
  await mongoose.disconnect();

  const promotion = spawnSync(process.execPath, ["scripts/promote-admin.js"], {
    cwd: path.resolve("server"),
    encoding: "utf8",
    env: { ...process.env, MONGO_URI: testMongoUri, ADMIN_EMAIL: accounts.admin.email }
  });
  if (promotion.status !== 0) throw new Error("Could not provision the test-only admin account through the existing promotion script.");
});

test("journeys, bookings, sandbox payments, customer data, and role dashboards", async ({ page }, testInfo) => {
  const evidence = (name) => testInfo.outputPath(name);
  let busJourney;
  let trainJourney;
  let operatorJourney;
  let primaryBooking;
  let approvedPayment;
  let declinedBooking;
  let declinedPayment;

  await test.step("Admin dashboard and create test journeys", async () => {
    await login(page, accounts.admin);
    await page.goto("/?page=admin");
    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
    const adminDashboard = await pageApi(page, "/admin/dashboard");
    expect(adminDashboard.status).toBe(200);
    const usersMetric = page.locator(".managementMetric").filter({ hasText: "All registered accounts" });
    await expect(usersMetric).toBeVisible();
    await expect(usersMetric.locator("small")).toHaveText("Users");
    await expect(usersMetric.locator("strong")).toHaveText(String(adminDashboard.body.totals.users));
    await page.screenshot({ path: await evidence("admin-dashboard.png"), fullPage: true });

    await page.goto("/?page=user-management");
    await expect(page.getByRole("heading", { name: "User Management" })).toBeVisible();
    const operatorRole = page.getByLabel(`Role for ${accounts.operator.email}`);
    await expect(operatorRole).toHaveValue("customer");
    await operatorRole.selectOption("operator");
    await expect(operatorRole).toHaveValue("operator");

    await page.goto("/?page=admin");
    await page.getByRole("button", { name: "Journey Management" }).click();
    await expect(page.getByRole("heading", { name: "Journey Management" })).toBeVisible();
    const createJourney = async (company, type, from, to, depart, arrive, price, seats) => {
      await page.getByLabel("Transport company").fill(company);
      await page.getByLabel("Transport type").selectOption(type);
      await page.getByLabel("Departure city").fill(from);
      await page.getByLabel("Destination city").fill(to);
      await page.getByLabel("Departure date and time").fill(depart);
      await page.getByLabel("Arrival date and time").fill(arrive);
      await page.getByLabel("Ticket price (PKR)").fill(String(price));
      await page.getByLabel("Total seats").fill(String(seats));
      await page.getByRole("button", { name: "Add journey" }).click();
      await expect(page.locator(".appNotice[role='status']")).toContainText("Journey added");
    };

    await createJourney(busCompany, "Bus", busFrom, busTo, localInputDate(3), localInputDate(3, 16), 1400, 4);
    await createJourney(trainCompany, "Train", trainFrom, trainTo, localInputDate(4), localInputDate(4, 16), 2100, 5);
    const journeyRows = await pageApi(page, "/journeys?limit=100");
    expect(journeyRows.status).toBe(200);
    busJourney = journeyRows.body.find((row) => row.company === busCompany);
    trainJourney = journeyRows.body.find((row) => row.company === trainCompany);
    expect(busJourney).toBeTruthy();
    expect(trainJourney).toBeTruthy();
  });

  await test.step("Operator access and ownership restrictions", async () => {
    await page.getByRole("button", { name: "Log out" }).click();
    await login(page, accounts.operator);
    await page.goto("/?page=operator");
    await expect(page.getByRole("heading", { name: "Operator Dashboard" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
    await page.screenshot({ path: await evidence("operator-dashboard.png"), fullPage: true });
    await page.goto("/?page=journey-management");
    await expect(page.getByRole("heading", { name: "Journey Management" })).toBeVisible();
    await page.getByLabel("Transport company").fill(operatorCompany);
    await page.getByLabel("Transport type").selectOption("Flight");
    await page.getByLabel("Departure city").fill(operatorFrom);
    await page.getByLabel("Destination city").fill(operatorTo);
    await page.getByLabel("Departure date and time").fill(localInputDate(5));
    await page.getByLabel("Arrival date and time").fill(localInputDate(5, 16));
    await page.getByLabel("Ticket price (PKR)").fill("3500");
    await page.getByLabel("Total seats").fill("3");
    await page.getByRole("button", { name: "Add journey" }).click();
    await expect(page.locator(".appNotice[role='status']")).toContainText("Journey added");
    const rows = await pageApi(page, "/journeys?limit=100");
    operatorJourney = rows.body.find((row) => row.company === operatorCompany);
    expect(operatorJourney).toBeTruthy();
    expect(String(operatorJourney.operator)).toBeTruthy();
    const adminEndpoint = await pageApi(page, "/users?page=1&limit=10");
    expect(adminEndpoint.status).toBe(403);
    const adminDashboard = await pageApi(page, "/admin/dashboard");
    expect(adminDashboard.status).toBe(403);
    const otherJourneyEdit = await pageApi(page, `/journeys/${busJourney._id}`, "PUT", { status: "cancelled" });
    expect(otherJourneyEdit.status).toBe(403);
    await page.goto("/?page=admin");
    await expect(page.getByRole("heading", { name: "Admin access required" })).toBeVisible();
  });

  await test.step("Journey route, date, transport, combined and empty searches", async () => {
    await page.getByRole("button", { name: "Log out" }).click();
    await login(page, accounts.customer);
    expect((await pageApi(page, "/admin/dashboard")).status).toBe(403);
    expect((await pageApi(page, "/users?page=1&limit=10")).status).toBe(403);
    expect((await pageApi(page, `/journeys/${busJourney._id}`, "PUT", { status: "cancelled" })).status).toBe(403);
    expect((await pageApi(page, `/journeys/${busJourney._id}`, "DELETE")).status).toBe(403);
    await page.goto("/?page=admin");
    await expect(page.getByRole("heading", { name: "Admin access required" })).toBeVisible();
    await page.goto("/");
    const searchFields = page.locator(".searchFields label input");
    await searchFields.nth(0).fill(busFrom);
    await searchFields.nth(1).fill(busTo);
    const busDate = new Date(busJourney.departureDateTime).toISOString().slice(0, 10);
    await searchFields.nth(2).fill(busDate);
    await page.getByRole("button", { name: "Search journeys" }).click();
    const busCard = page.locator("article.tripCard").filter({ hasText: busCompany });
    await expect(busCard).toBeVisible();
    await expect(busCard).toContainText("Rs. 1,400");
    await expect(busCard).toContainText("4 seats available");
    await expect(page.locator("article.tripCard")).toHaveCount(1);
    await page.screenshot({ path: await evidence("journey-search.png"), fullPage: true });

    await page.getByRole("button", { name: "Train", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No journeys found" })).toBeVisible();
    await page.goto("/");
    await searchFields.nth(0).fill(trainFrom);
    await searchFields.nth(1).fill(trainTo);
    await searchFields.nth(2).fill(new Date(trainJourney.departureDateTime).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Train", exact: true }).click();
    await page.getByRole("button", { name: "Search journeys" }).click();
    await expect(page.locator("article.tripCard").filter({ hasText: trainCompany })).toBeVisible();
    await expect(page.locator("article.tripCard").filter({ hasText: trainCompany })).toContainText("5 seats available");
    await page.getByRole("button", { name: "View journey" }).first().click();
    await expect(page.getByRole("heading", { name: trainCompany })).toBeVisible();
    await expect(page.getByText("Rs. 2,100")).toBeVisible();
    await page.goto("/");
    await searchFields.nth(0).fill(busFrom);
    await searchFields.nth(1).fill(busTo);
    await searchFields.nth(2).fill("2000-01-01");
    await page.getByRole("button", { name: "Search journeys" }).click();
    await expect(page.getByRole("heading", { name: "No journeys found" })).toBeVisible();
  });

  await test.step("Booking, idempotency, availability, insufficient seats and successful sandbox payment", async () => {
    await page.goto("/");
    const searchFields = page.locator(".searchFields label input");
    await searchFields.nth(0).fill(busFrom);
    await searchFields.nth(1).fill(busTo);
    await searchFields.nth(2).fill(new Date(busJourney.departureDateTime).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Bus", exact: true }).click();
    await page.getByRole("button", { name: "Search journeys" }).click();
    await page.locator("article.tripCard").filter({ hasText: busCompany }).getByRole("button", { name: "View journey" }).click();
    await page.getByRole("button", { name: "2", exact: true }).click();
    await page.getByRole("button", { name: "Continue to booking" }).click();
    const bookingResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/bookings") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Confirm booking" }).click();
    const bookingResponse = await bookingResponsePromise;
    expect(bookingResponse.status()).toBe(201);
    const requestBody = bookingResponse.request().postDataJSON();
    const bookingKey = bookingResponse.request().headers()["idempotency-key"];
    const bookingResponseBody = await bookingResponse.json();
    primaryBooking = bookingResponseBody.booking;
    expect(primaryBooking.passengers).toBe(2);
    expect(primaryBooking.totalPrice).toBe(2800);
    await expect(page.getByRole("heading", { name: "Your journey is reserved" })).toBeVisible();
    await expect(page.getByText(`Booking reference: ${primaryBooking.bookingReference}`)).toBeVisible();
    await page.screenshot({ path: await evidence("booking-confirmation.png"), fullPage: true });

    await page.getByRole("button", { name: "View my bookings" }).click();
    const unpaidBookingCard = page.locator(".tripCard").filter({ hasText: primaryBooking.bookingReference });
    await expect(unpaidBookingCard).toContainText("Payment status: unpaid");
    expect(await pageApi(page, "/payments")).toMatchObject({ status: 200, body: [] });
    await page.screenshot({ path: await evidence("my-bookings-unpaid.png"), fullPage: true });
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Your journey is reserved" })).toBeVisible();

    const replay = await pageApi(page, "/bookings", "POST", requestBody, bookingKey);
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect(String(replay.body.booking._id)).toBe(String(primaryBooking._id));
    let currentJourney = await pageApi(page, `/journeys/${busJourney._id}`);
    expect(currentJourney.body.availableSeats).toBe(2);
    const overCapacity = await pageApi(page, "/bookings", "POST", {
      journeyId: busJourney._id, passengers: 3, passengerName: accounts.customer.name, email: accounts.customer.email
    }, `over-capacity-${suffix}`);
    expect(overCapacity.status).toBe(409);
    currentJourney = await pageApi(page, `/journeys/${busJourney._id}`);
    expect(currentJourney.body.availableSeats).toBe(2);

    const paymentResponsePromise = page.waitForResponse((response) => response.url().endsWith("/api/payments/sandbox") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Run sandbox payment" }).click();
    const paymentResponse = await paymentResponsePromise;
    expect(paymentResponse.status()).toBe(201);
    const paymentBody = paymentResponse.request().postDataJSON();
    const paymentKey = paymentResponse.request().headers()["idempotency-key"];
    const paymentResponseBody = await paymentResponse.json();
    approvedPayment = paymentResponseBody.payment;
    expect(paymentResponseBody.sandbox).toBe(true);
    expect(paymentResponseBody.booking.paymentStatus).toBe("test_succeeded");
    expect(approvedPayment.mode).toBe("sandbox");
    await expect(page.getByText("Sandbox payment status: test_succeeded")).toBeVisible();
    const paymentReplay = await pageApi(page, "/payments/sandbox", "POST", paymentBody, paymentKey);
    expect(paymentReplay.status).toBe(200);
    expect(paymentReplay.body.replayed).toBe(true);
    expect(String(paymentReplay.body.payment._id)).toBe(String(approvedPayment._id));
    const secondSuccess = await pageApi(page, "/payments/sandbox", "POST", paymentBody, `second-success-${suffix}`);
    expect(secondSuccess.status).toBe(409);
  });

  await test.step("Customer dashboard, profile, payment ownership, cancellation and seat restoration", async () => {
    await page.goto("/?page=my-bookings");
    const bookingCard = page.locator(".tripCard").filter({ hasText: primaryBooking.bookingReference });
    await expect(bookingCard).toContainText("confirmed");
    await expect(bookingCard).toContainText("Payment status: test_succeeded");
    await page.screenshot({ path: await evidence("my-bookings-payment-status.png"), fullPage: true });
    await page.getByRole("button", { name: accounts.customer.name }).click();
    await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
    await expect(page.getByText(accounts.customer.email)).toBeVisible();
    await expect(page.getByText("customer", { exact: false }).first()).toBeVisible();

    const ownedPayment = await pageApi(page, `/payments/${approvedPayment._id}`);
    expect(ownedPayment.status).toBe(200);
    expect(String(ownedPayment.body.payment.booking._id || ownedPayment.body.payment.booking)).toBe(String(primaryBooking._id));

    await page.goto("/?page=my-bookings");
    await page.getByRole("button", { name: "Cancel booking" }).first().click();
    await expect(page.locator(".appNotice[role='status']")).toContainText("Reserved seats were released");
    await expect(bookingCard.locator(".bookingStatus.cancelled")).toBeVisible();
    await expect(bookingCard).toContainText("Payment status: cancelled");
    const cancelled = await pageApi(page, `/bookings/${primaryBooking._id}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking.paymentStatus).toBe("cancelled");
    const afterCancel = await pageApi(page, `/journeys/${busJourney._id}`);
    expect(afterCancel.body.availableSeats).toBe(4);

    await page.goto("/");
    const searchFields = page.locator(".searchFields label input");
    await searchFields.nth(0).fill(busFrom);
    await searchFields.nth(1).fill(busTo);
    await searchFields.nth(2).fill(new Date(busJourney.departureDateTime).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Bus", exact: true }).click();
    await page.getByRole("button", { name: "Search journeys" }).click();
    await page.locator("article.tripCard").filter({ hasText: busCompany }).getByRole("button", { name: "View journey" }).click();
    await page.getByRole("button", { name: "1", exact: true }).click();
    await page.getByRole("button", { name: "Continue to booking" }).click();
    const declinedBookingPromise = page.waitForResponse((response) => response.url().endsWith("/api/bookings") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Confirm booking" }).click();
    const declinedBookingResponse = await declinedBookingPromise;
    expect(declinedBookingResponse.status()).toBe(201);
    declinedBooking = (await declinedBookingResponse.json()).booking;
    await page.getByLabel("Sandbox outcome").selectOption("declined");
    const declinedPaymentPromise = page.waitForResponse((response) => response.url().endsWith("/api/payments/sandbox") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Run sandbox payment" }).click();
    const declinedPaymentResponse = await declinedPaymentPromise;
    expect(declinedPaymentResponse.status()).toBe(201);
    const declineResult = await declinedPaymentResponse.json();
    declinedPayment = declineResult.payment;
    expect(declineResult.sandbox).toBe(true);
    expect(declineResult.booking.paymentStatus).toBe("test_failed");
    await expect(page.getByText("Sandbox payment: test_failed")).toBeVisible();
    await page.screenshot({ path: await evidence("sandbox-declined.png"), fullPage: true });
    await page.getByRole("button", { name: "View my bookings" }).click();
    const declinedBookingCard = page.locator(".tripCard").filter({ hasText: declinedBooking.bookingReference });
    await expect(declinedBookingCard).toContainText("Payment status: test_failed");

    await page.getByRole("button", { name: "Log out" }).click();
    await login(page, accounts.other);
    await page.goto("/?page=my-bookings");
    await expect(page.getByRole("heading", { name: "No bookings yet" })).toBeVisible();
    const privateBooking = await pageApi(page, `/bookings/${primaryBooking._id}`);
    expect([403, 404]).toContain(privateBooking.status);
    const privatePayment = await pageApi(page, `/payments/${declinedPayment._id}`);
    expect(privatePayment.status).toBe(404);
    const privateCancel = await pageApi(page, `/bookings/${declinedBooking._id}/cancel`, "PATCH", {});
    expect([403, 404]).toContain(privateCancel.status);
  });

  await test.step("Administrative user management and operator restrictions", async () => {
    await page.getByRole("button", { name: "Log out" }).click();
    await login(page, accounts.admin);
    await page.goto("/?page=user-management");
    await expect(page.getByRole("heading", { name: "User Management" })).toBeVisible();
    await expect(page.getByText(accounts.operator.email)).toBeVisible();
    await page.screenshot({ path: await evidence("admin-user-management.png"), fullPage: true });
    const adminJourney = await pageApi(page, `/journeys/${busJourney._id}`);
    expect(adminJourney.status).toBe(200);
    const operatorFetch = await page.request.get(`${backendURL}/api/journeys?limit=100`, {
      headers: { Authorization: `Bearer ${await page.evaluate(() => sessionStorage.getItem("travelease_token"))}` }
    });
    expect(operatorFetch.status()).toBe(200);
    await page.goto("/?page=admin");
    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();

    await page.goto("/?page=journey-management");
    const operatorJourneyCard = page.locator(".tripCard").filter({ hasText: operatorCompany });
    await expect(operatorJourneyCard).toBeVisible();
    await page.getByLabel(`Status for ${operatorCompany}`).selectOption("cancelled");
    await expect(page.locator(".appNotice[role='status']")).toContainText("Journey status updated");
    await page.once("dialog", (dialog) => dialog.accept());
    await operatorJourneyCard.getByRole("button", { name: "Delete" }).click();
    await expect(page.locator(".tripCard").filter({ hasText: operatorCompany })).toHaveCount(0);
  });
});
