import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

test("empty journey results provide useful route and date retries", async ({ page }) => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const pad = (value) => String(value).padStart(2, "0");
  const tomorrowValue = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
  const journey = {
    _id: "000000000000000000000001",
    company: "E2E Common Route",
    transportType: "Bus",
    origin: "Lahore",
    destination: "Islamabad",
    departureDateTime: `${tomorrowValue}T12:00:00.000Z`,
    arrivalDateTime: `${tomorrowValue}T16:00:00.000Z`,
    ticketPrice: 1500,
    totalSeats: 3,
    availableSeats: 3,
    status: "scheduled"
  };
  const routeQueries = [];
  let showJourneyAfterDateReset = false;

  await page.route("**/api/journeys**", async (route) => {
    const url = new URL(route.request().url());
    const origin = url.searchParams.get("origin");
    const destination = url.searchParams.get("destination");
    if (origin) {
      routeQueries.push({
        transportType: url.searchParams.get("transportType"),
        origin,
        destination,
        travelDate: url.searchParams.get("travelDate")
      });
    }

    const shouldReturnJourney = showJourneyAfterDateReset &&
      url.searchParams.get("transportType") === "Bus" &&
      origin?.toLowerCase() === "lahore" &&
      destination?.toLowerCase() === "islamabad" &&
      !url.searchParams.has("travelDate");
    await route.fulfill({ status: 200, json: shouldReturnJourney ? [journey] : [] });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /Search journeys/ }).click();
  await expect(page.getByRole("heading", { name: "No journeys found" })).toBeVisible();
  await expect(page.getByText("No journeys are currently available for this search.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Search a common route" })).toHaveCount(0);

  const searchFields = page.locator(".searchFields label input");
  await page.getByRole("link", { name: "Home" }).click();
  await searchFields.nth(2).fill(tomorrowValue);
  await page.getByRole("button", { name: /Search journeys/ }).click();
  await expect(page.getByRole("heading", { name: "No journeys found" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Search without travel date" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Search a common route" })).toHaveCount(0);

  showJourneyAfterDateReset = true;
  await page.getByRole("button", { name: "Search without travel date" }).click();
  await expect(page.locator("article.tripCard").filter({ hasText: "E2E Common Route" })).toBeVisible();
  expect(routeQueries.at(-1)).toMatchObject({
    transportType: "Bus",
    origin: "Lahore",
    destination: "Islamabad",
    travelDate: null
  });

  await page.getByRole("link", { name: "Home" }).click();
  await searchFields.nth(0).fill("Skardu");
  await searchFields.nth(1).fill("Hunza Valley");
  await page.getByRole("button", { name: /Search journeys/ }).click();
  await expect(page.getByRole("heading", { name: "No journeys found" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Search a common route" })).toBeVisible();
  await page.getByRole("button", { name: "Search a common route" }).click();
  await expect(page.locator("article.tripCard").filter({ hasText: "E2E Common Route" })).toBeVisible();
  expect(routeQueries.at(-1)).toMatchObject({
    transportType: "Bus",
    origin: "Lahore",
    destination: "Islamabad",
    travelDate: null
  });
});
