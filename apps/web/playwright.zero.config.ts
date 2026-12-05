import { defineConfig } from "@playwright/test";

// T-hon1: the zero-picks state. The engine fails closed (T-mdl1), so a scan can publish no Best bet at all; these flows
// check every surface still answers plainly (e2e-zero/zero-picks.spec.ts). Its own data (e2e-zero/make-fixtures.mjs)
// and its own production build, because the force-static pages prerender from the data. Same port as the demo and
// paid runs; `pnpm e2e` runs them one after the other.
const PORT = Number(process.env.PW_PORT ?? 3100);
export default defineConfig({
  testDir: "e2e-zero",
  workers: 1,
  timeout: 90_000,
  use: { baseURL: `http://localhost:${PORT}`, launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } },
  webServer: {
    command: `node e2e-zero/make-fixtures.mjs && pnpm exec next build && pnpm exec next start -p ${PORT}`,
    timeout: 600_000,
    port: PORT,
    reuseExistingServer: false,
    env: { DATA_DIR: "test-results/zero-fixtures", HISTORY_LIVE: "off", DATA_SOURCE: "local", DATA_CLOCK: "scan", DEMO_MODE: "true", KALSHI_DATA_PERMISSION: "true", KALSHI_HOME_DEFAULT: "0" },   // K1: as playwright.paid.config.ts
  },
});
