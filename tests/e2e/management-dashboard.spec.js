import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

function journey(overrides = {}) {
  return {
    _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
    company: "Admin Transit",
    transportType: "Bus",
    origin: "Lahore",
    destination: "Islamabad",
    departureDateTime: "2030-04-01T08:00:00.000Z",
    arrivalDateTime: "2030-04-01T12:00:00.000Z",
    ticketPrice: 1800,
    totalSeats: 30,
    availableSeats: 30,
    status: "scheduled",
    operator: null,
    ...overrides
  };
}

async function mockManagementApi(page, role) {
  let currentJourney = journey();
  const operator = { _id: "bbbbbbbbbbbbbbbbbbbbbbbb", fullName: "Test Operator", email: "operator@example.test", role: "operator" };
  const requests = [];
  await page.addInitScript(() => sessionStorage.setItem("travelease_token", "browser-test-token"));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, "");
    const method = request.method();
    requests.push({ method, path, ...(method === "POST" ? { body: request.postDataJSON() } : {}) });

    if (path === "/users/me") {
      return route.fulfill({ status: 200, json: { user: { id: "cccccccccccccccccccccccc", fullName: "Test Account", email: role + "@example.test", role } } });
    }
    if (path === "/journeys" && method === "GET") return route.fulfill({ status: 200, json: [] });
    if (path === "/admin/dashboard") {
      return route.fulfill({ status: role === "admin" ? 200 : 403, json: { totals: { users: 12, operators: 3, journeys: 8, bookings: 21 }, revenue: { sandbox: 9000, note: "Sandbox totals only." }, recentBookings: [] } });
    }
    if (path === "/users" && method === "GET") return route.fulfill({ status: role === "admin" ? 200 : 403, json: { users: [operator], total: 1, page: 1, limit: 100 } });
    if (path === "/users/operators" && method === "POST") {
      const body = request.postDataJSON();
      return route.fulfill({ status: 201, json: { user: { _id: "dddddddddddddddddddddddd", fullName: body.fullName, email: body.email, role: "operator" } } });
    }
    if (path === "/journeys/manage" && method === "GET") {
      return route.fulfill({ status: role === "admin" || role === "operator" ? 200 : 403, json: role === "operator" ? [] : [currentJourney] });
    }
    if (path === "/bookings" && method === "GET") return route.fulfill({ status: 200, json: [] });
    if (path === "/journeys/" + currentJourney._id + "/operator" && method === "PATCH") {
      const body = request.postDataJSON();
      currentJourney = journey({ operator: body.operatorId ? operator : null });
      return route.fulfill({ status: 200, json: { message: "Journey operator assignment updated", journey: currentJourney } });
    }
    if (path === "/journeys/" + currentJourney._id && method === "PUT") {
      currentJourney = journey(request.postDataJSON());
      return route.fulfill({ status: 200, json: { message: "Journey updated successfully", journey: currentJourney } });
    }
    if (path === "/journeys" && method === "POST") {
      currentJourney = journey({ ...request.postDataJSON(), _id: "eeeeeeeeeeeeeeeeeeeeeeee" });
      return route.fulfill({ status: 201, json: { message: "Journey created successfully", journey: currentJourney } });
    }
    return route.fulfill({ status: 404, json: { message: "Not found in the browser test mock" } });
  });
  return { requests, getJourney: () => currentJourney };
}

test("admin dashboard manages journeys and assigns operators", async ({ page }) => {
  const mock = await mockManagementApi(page, "admin");
  await page.goto("/?page=admin");
  await expect(page.getByRole("heading", { name: "Admin dashboard" })).toBeVisible();
  await expect(page.getByText("Sandbox revenue")).toBeVisible();
  await expect(page.getByText("Operators", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Journeys" }).click();
  await expect(page.getByRole("heading", { name: "Journey management" })).toBeVisible();
  await expect(page.getByText("Lahore", { exact: false })).toBeVisible();
  await page.getByLabel("Operator assignment for Admin Transit").selectOption("bbbbbbbbbbbbbbbbbbbbbbbb");
  await expect.poll(() => mock.getJourney().operator?.fullName).toBe("Test Operator");
  expect(mock.requests.some((item) => item.method === "PATCH" && item.path.endsWith("/operator"))).toBe(true);

  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByLabel("Transport company").last().fill("Edited Transit");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => mock.getJourney().company).toBe("Edited Transit");
  await expect(page.getByText("Edited Transit")).toBeVisible();

  await page.getByText("Add a new journey").click();
  await page.getByLabel("Transport company").fill("Owner Supplied Transit");
  await page.locator(".journeyCreatePanel form select").selectOption("Train");
  await page.getByLabel("Origin").fill("Multan");
  await page.getByLabel("Destination").fill("Lahore");
  await page.getByLabel("Departure date and time").fill("2030-04-01T09:00");
  await page.getByLabel("Arrival date and time").fill("2030-04-01T13:00");
  await page.getByLabel("Fare (PKR)").first().fill("2100");
  await page.getByLabel("Total seats").first().fill("24");
  await page.getByLabel("Available seats at listing").fill("19");
  await page.getByRole("button", { name: "Save journey" }).click();
  await expect.poll(() => mock.requests.some((item) => item.method === "POST" && item.path === "/journeys")).toBe(true);
  const createRequest = mock.requests.find((item) => item.method === "POST" && item.path === "/journeys");
  expect(createRequest.body).toMatchObject({ company: "Owner Supplied Transit", transportType: "Train", totalSeats: 24, availableSeats: 19, ticketPrice: 2100 });

  await page.getByRole("button", { name: "Operators" }).click();
  await expect(page.getByRole("heading", { name: "Transport operators" })).toBeVisible();
  await page.getByLabel("Full name").fill("New Test Operator");
  await page.getByLabel("Email address").fill("new-operator@example.test");
  await page.getByLabel("Temporary password (12+ characters)").fill("temporary-test-password");
  await page.getByRole("button", { name: "Create operator" }).click();
  await expect(page.getByText("New Test Operator")).toBeVisible();
});

test("customer cannot open admin controls", async ({ page }) => {
  await mockManagementApi(page, "customer");
  await page.goto("/?page=admin");
  await expect(page.getByText("ACCESS RESTRICTED")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Management navigation" })).toHaveCount(0);
});

test("operator dashboard only displays journeys returned for the authenticated operator", async ({ page }) => {
  await mockManagementApi(page, "operator");
  await page.goto("/?page=operator");
  await expect(page.getByRole("heading", { name: "Operator dashboard" })).toBeVisible();
  await expect(page.getByText("Assigned journeys", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Operators" })).toHaveCount(0);
});

test("management layout fits a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockManagementApi(page, "admin");
  await page.goto("/?page=journey-management");
  await expect(page.getByRole("heading", { name: "Journey management" })).toBeVisible();
  const layout = await page.locator(".managementLayout").evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
    columns: getComputedStyle(element).gridTemplateColumns
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  expect(layout.columns.split(" ").length).toBe(1);
  await expect(page.locator(".managementSidebar nav")).toBeVisible();
});
