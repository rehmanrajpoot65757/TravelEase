import { expect, test } from "@playwright/test";

test("local TravelEase frontend loads and reaches the local backend", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/TravelEase/);
  await expect(page.getByRole("link", { name: /TravelEase/ }).first()).toBeVisible();

  const journeysRequest = await page.evaluate(async (backendURL) => {
    const response = await fetch(new URL("/api/journeys?limit=1", backendURL));
    return { status: response.status, isList: Array.isArray(await response.json()) };
  }, testInfo.config.metadata.backendURL);

  expect(journeysRequest).toEqual({ status: 200, isList: true });
});
