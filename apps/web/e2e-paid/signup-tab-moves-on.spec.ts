// "Check your email" (Dec 24): the link is usually opened in another tab. That tab was signed in, and the first one stayed on
// "Check your email" with a signed-out header for good. Coming back to it now moves on, signed in.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

const comeBack = (page: import("@playwright/test").Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

test("confirming in another tab: the first tab moves on when the person comes back to it", async ({ page, context }) => {
  const email = `tab-${Date.now()}@example.com`;
  const checks: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/me") checks.push(r.url()); });
  await page.goto(`/signup?next=${encodeURIComponent("/check?find=colts")}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  // waiting asks nothing by itself
  await page.waitForLoadState("networkidle");   // the page asks once who this is as it loads; on a slow machine that is still out here
  checks.length = 0;
  await page.waitForTimeout(1500);
  expect(checks).toEqual([]);

  // back in the tab before confirming: one question, and the screen stays
  await comeBack(page);
  await expect.poll(() => checks.length).toBe(1);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByTestId("resend-email")).toBeVisible();

  // the link, in another tab
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  const other = await context.newPage();
  await other.goto(url);
  await expect(other).toHaveURL(/\/onboarding/);
  await other.close();

  await comeBack(page);
  await expect(page).toHaveURL(/\/check\?find=colts$/, { timeout: 15_000 });
  await expect(page.getByRole("link", { name: "My bets" }).first()).toBeVisible();   // the signed-in bar
});

test("a plan picked before sign-up: the returning tab goes to Pricing and starts no checkout of its own", async ({ page, context }) => {
  const email = `tab-plan-${Date.now()}@example.com`;
  await page.goto(`/signup?next=${encodeURIComponent("/pricing?start=premium_monthly")}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  // the other tab opens the link and its checkout is still open (held: as if on the payment page)
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  const other = await context.newPage();
  let otherStarted = 0;
  await other.route("**/api/stripe/checkout", () => { otherStarted++; });
  await other.goto(url, { waitUntil: "load" }).catch(() => undefined);
  await expect.poll(() => otherStarted, { timeout: 15_000 }).toBe(1);

  const started: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/stripe/checkout") started.push(r.url()); });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page).toHaveURL(/\/pricing$/, { timeout: 15_000 });
  await expect(page.locator('[data-plan-button="premium"]')).toBeVisible();
  await page.waitForTimeout(2500);
  expect(started, "the returning tab opened no payment page").toEqual([]);
  await other.close();
});
