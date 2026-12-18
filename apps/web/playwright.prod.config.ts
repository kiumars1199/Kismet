import { defineConfig } from "@playwright/test";

// Signed-out checks against the live site (PLAN-dec3 M1/M8). No web server: it hits PROD_URL (default kismetodds.com).
// Run: pnpm exec playwright test -c playwright.prod.config.ts
export default defineConfig({
  testDir: "e2e-prod",
  timeout: 90_000,
  retries: 0,
  workers: 1,
  use: { baseURL: process.env.PROD_URL ?? "https://kismetodds.com" },
  projects: [{ name: "chromium", use: { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } } }],
});
