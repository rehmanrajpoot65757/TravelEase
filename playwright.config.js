import { defineConfig, devices } from "@playwright/test";

const frontendURL = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:5173";
const backendURL = process.env.PLAYWRIGHT_BACKEND_URL || "http://localhost:5000";

for (const [service, value] of [["frontend", frontendURL], ["backend", backendURL]]) {
  const hostname = new URL(value).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    throw new Error(`Playwright ${service} URL must point to localhost.`);
  }
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  reporter: "list",
  metadata: { backendURL },
  use: {
    baseURL: frontendURL,
    trace: "retain-on-failure"
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] }
    }
  ]
});
