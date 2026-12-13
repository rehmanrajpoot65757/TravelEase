import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

const operator = {
  _id: "000000000000000000000002",
  fullName: "Test Operator",
  email: "operator@example.test",
  role: "operator"
};

const journey = {
  _id: "000000000000000000000001",
  company: "Test Transit",
  transportType: "Bus",
  origin: "Lahore",
  destination: "Islamabad",
  departureDateTime: "2030-01-01T08:00:00.000Z",
  arrivalDateTime: "2030-01-01T12:00:00.000Z",
  ticketPrice: 1200,
  totalSeats: 30,
  availableSeats: 30,
  status: "scheduled"
};

async function prepareAdmin(page) {
  await page.addInitScript(() => sessionStorage.setItem("travelease_token", "e2e-test-token"));
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/users/me") {
      return route.fulfill({ status: 200, json: { user: { _id: "000000000000000000000003", fullName: "Test Admin", email: "admin@example.test", role: "admin" } } });
    }
    if (url.pathname === "/api/journeys" && url.searchParams.has("limit")) {
      return route.fulfill({ status: 200, json: [] });
    }
    if (url.pathname === "/api/journeys/manage") {
      return route.fulfill({ status: 200, json: [journey] });
    }
    if (url.pathname === "/api/users" && url.searchParams.get("role") === "operator") {
      return route.fulfill({ status: 200, json: { users: [operator], page: 1, limit: 100, total: 1 } });
    }
    if (url.pathname === "/api/admin/dashboard") {
      return route.fulfill({ status: 200, json: {} });
    }
    return route.fulfill({ status: 200, json: [] });
  });
  await page.goto("/?page=journey-management");
}

test("loads operators and displays them in the journey assignment dropdown", async ({ page }) => {
  await prepareAdmin(page);

  await expect(page.getByRole("heading", { name: "Journey management" })).toBeVisible();
  const assignment = page.getByRole("combobox", { name: "Operator assignment for Test Transit" });
  await expect(assignment).toBeVisible();
  await expect(assignment.getByRole("option", { name: "Test Operator · operator@example.test" })).toBeAttached();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("still requests operators when managed journey loading fails", async ({ page }) => {
  let operatorRequestSeen = false;
  await page.addInitScript(() => sessionStorage.setItem("travelease_token", "e2e-test-token"));
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/users/me") {
      return route.fulfill({ status: 200, json: { user: { _id: "000000000000000000000003", fullName: "Test Admin", email: "admin@example.test", role: "admin" } } });
    }
    if (url.pathname === "/api/journeys" && url.searchParams.has("limit")) {
      return route.fulfill({ status: 200, json: [] });
    }
    if (url.pathname === "/api/journeys/manage") {
      return route.fulfill({ status: 503, json: { message: "Journey service unavailable" } });
    }
    if (url.pathname === "/api/users" && url.searchParams.get("role") === "operator") {
      operatorRequestSeen = true;
      return route.fulfill({ status: 200, json: { users: [operator], page: 1, limit: 100, total: 1 } });
    }
    return route.fulfill({ status: 200, json: [] });
  });

  await page.goto("/?page=journey-management");
  await expect(page.getByRole("heading", { name: "Journey management" })).toBeVisible();
  await expect.poll(() => operatorRequestSeen).toBe(true);
  await expect(page.getByRole("alert")).toContainText("Journey service unavailable");
  await expect(page.getByText("Unable to load operators.")).toHaveCount(0);
});

test("shows a useful message when the operators API fails", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("travelease_token", "e2e-test-token"));
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/users/me") {
      return route.fulfill({ status: 200, json: { user: { _id: "000000000000000000000003", fullName: "Test Admin", email: "admin@example.test", role: "admin" } } });
    }
    if (url.pathname === "/api/journeys" && url.searchParams.has("limit")) {
      return route.fulfill({ status: 200, json: [] });
    }
    if (url.pathname === "/api/journeys/manage") {
      return route.fulfill({ status: 200, json: [journey] });
    }
    if (url.pathname === "/api/users" && url.searchParams.get("role") === "operator") {
      return route.fulfill({ status: 503, json: { message: "Operator service unavailable" } });
    }
    return route.fulfill({ status: 200, json: [] });
  });

  await page.goto("/?page=journey-management");
  await expect(page.getByRole("alert")).toContainText("Unable to load operators.");
  await expect(page.getByRole("alert")).toContainText("Journey assignment is unavailable.");
  await expect(page.getByRole("combobox", { name: "Operator assignment for Test Transit" })).toHaveValue("");
});
