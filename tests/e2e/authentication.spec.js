import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test.use({ trace: "off" });

test("registration, login, logout, and protected booking access", async ({ page }, testInfo) => {
  const fullName = "TravelEase E2E Customer";
  const email = `travelease-e2e-${randomUUID()}@example.test`;
  const password = `E2E-${randomUUID()}-test-only`;
  const backendURL = testInfo.config.metadata.backendURL;

  await test.step("register a test-only customer", async () => {
    await page.goto("/?page=register");
    await page.getByLabel("Full name").fill(fullName);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByText("Account created and signed in.")).toBeVisible();
    await expect(page.getByRole("button", { name: fullName })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("travelease_token"))).toBeTruthy();
  });

  await test.step("reject duplicate registration", async () => {
    await page.goto("/?page=register");
    await expect(page.getByRole("button", { name: fullName })).toBeVisible();
    await page.getByLabel("Full name").fill(fullName);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByRole("alert")).toContainText("Email already registered");
  });

  let registrationToken;
  await test.step("logout and verify the old session token is revoked", async () => {
    registrationToken = await page.evaluate(() => sessionStorage.getItem("travelease_token"));
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("travelease_token"))).toBeNull();

    const response = await page.request.get(new URL("/api/users/me", backendURL).toString(), {
      headers: { Authorization: `Bearer ${registrationToken}` }
    });
    expect(response.status()).toBe(401);
  });

  await test.step("reject an incorrect password without creating a session", async () => {
    await page.goto("/?page=login");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill(`${password}-incorrect`);
    await page.locator("main form").getByRole("button", { name: "Log in" }).click();

    await expect(page.getByRole("alert")).toContainText("Invalid email or password");
    expect(await page.evaluate(() => sessionStorage.getItem("travelease_token"))).toBeNull();
  });

  let loginToken;
  await test.step("log in with valid credentials", async () => {
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.locator("main form").getByRole("button", { name: "Log in" }).click();

    await expect(page.getByText("Welcome back.")).toBeVisible();
    await expect(page.getByRole("button", { name: fullName })).toBeVisible();
    loginToken = await page.evaluate(() => sessionStorage.getItem("travelease_token"));
    expect(loginToken).toBeTruthy();
    await page.screenshot({ path: testInfo.outputPath("authenticated-home.png"), fullPage: true });
  });

  await test.step("logout and deny access to protected booking data", async () => {
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("travelease_token"))).toBeNull();

    const response = await page.request.get(new URL("/api/users/me", backendURL).toString(), {
      headers: { Authorization: `Bearer ${loginToken}` }
    });
    expect(response.status()).toBe(401);

    await page.goto("/?page=my-bookings");
    await expect(page.getByRole("heading", { name: "Sign in to view your bookings" })).toBeVisible();
  });
});
