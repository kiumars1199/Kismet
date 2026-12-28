// The header's "Log in" comes back to the page it was tapped on (Dec 28). A member, signed out and stopped at the free-check limit on
// a bet, tapped Log in, logged in, and landed on Today: the bet had to be found again.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const PASSWORD = "a long password 1";

test("log in from a bet on Check a bet: back on the same bet and side, signed in", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setExtraHTTPHeaders({ "x-e2e-device": `hdr-${Date.now()}` });
  const email = `hdr-${Date.now()}@example.com`;
  // an account with a password, then signed out
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await expect(async () => {   // setup done, so the next log-in goes straight on
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).not.toHaveURL(/\/onboarding/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
  await page.request.post("/api/auth/signout", { headers: { origin: new URL(page.url()).origin } });

  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const login = page.getByRole("banner").getByRole("link", { name: "Log in" });
  await expect(login).toHaveAttribute("href", "/login?next=%2Fcheck");
  await login.click();
  await expect(page).toHaveURL(/\/login\?next=%2Fcheck%3Fm%3D6417673%26side%3D1/, { timeout: 30_000 });   // the bet and side went along
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/, { timeout: 60_000 });
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  expect(((await (await page.request.get("/api/me")).json()) as { user?: { email?: string } }).user?.email).toBe(email);
});

test("from the homepage Log in is plain /login; from Pricing it returns to Pricing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  await page.goto("/pricing");
  await page.getByRole("banner").getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fpricing$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

// The tap that takes the bet along is opened by code, not by the link itself, so on a slow connection nothing showed it had been felt.
test("a slow connection: the log-in page's shape is up right after the tap", async ({ page }) => {
  await page.route(/[?&]_rsc=/, async (route) => {
    if (!route.request().headers()["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 3_000));
    await route.continue().catch(() => {});
  });
  await page.goto("/check?find=nfl");
  await page.waitForLoadState("networkidle");
  await page.getByRole("banner").getByRole("link", { name: "Log in" }).click();
  await expect(page.getByTestId("opening")).toBeVisible({ timeout: 1_500 });
  await expect(page).toHaveURL(/\/login\?next=%2Fcheck%3Ffind%3Dnfl$/, { timeout: 30_000 });
  await expect(page.getByTestId("opening")).toHaveCount(0);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
});
