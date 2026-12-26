// The new visitor's whole way in, in WebKit at iPhone sizes (Dec 26). Until now WebKit only loaded the signed-out pages and measured them:
// nothing signed up, set up, paid or checked a bet in Safari's engine, and a Safari-only bug (a page reloading itself in place of the
// page tapped for, Dec 25) was found by luck. The file name puts it in the iphone-390 and iphone-430 projects (playwright.paid.config.ts).
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

const PASSWORD = "an iphone password 1";
/** Nothing a visitor would see as broken: no script error, and never the error screens. */
function watch(page: Page) {
  const errors: string[] = [];
  // WebKit logs every request that leaving a page cuts short ("Fetch API cannot load … due to access control checks": the links fetched
  // ahead, /api/me) and Playwright reports those lines as page errors. That is a page being left, not a fault on it.
  page.on("pageerror", (e) => { const m = String(e).slice(0, 300); if (!/^(Error: )?Fetch API cannot load \S+ ?\S* due to access control checks/.test(m)) errors.push(m); });
  return async () => {
    expect(errors, "script errors on the way").toEqual([]);
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
  };
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "nothing wider than the screen").toBeLessThanOrEqual(0);

test("iPhone: sign up, confirm the email, set up, see Today, start a trial, sign out, log in again", async ({ page }) => {
  test.setTimeout(300_000);
  const clean = watch(page);
  const email = `iphone-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `iphone-${Date.now()}-${Math.random().toString(36).slice(2)}` });

  await test.step("the home page leads to sign-up", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Today's bets");
    await fits(page);
    await page.getByRole("link", { name: "See today's bets, free" }).first().tap();
    await expect(page).toHaveURL(/\/signup/, { timeout: 30_000 });
  });

  await test.step("sign up with a password", async () => {
    const create = page.getByRole("button", { name: "Create account" });
    await expect(async () => {   // a tap before the scripts are ready does nothing, by design: fill and tap until it takes
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
      if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
      await create.tap({ timeout: 2_000 });
      await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
    await fits(page);
  });

  await test.step("the link in the email signs in and opens setup", async () => {
    const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
    await page.goto(url);
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  });

  await test.step("setup: three steps, then the list", async () => {
    const step = (n: number) => expect(page.getByText(`Step ${n} of 3`)).toBeVisible({ timeout: 15_000 });
    const next = page.getByRole("button", { name: "Next", exact: true });
    await step(1);
    await expect(next).toBeEnabled({ timeout: 30_000 });
    const tile = page.locator("button[aria-pressed]").first();
    await tile.tap();
    await expect(tile).toHaveAttribute("aria-pressed", "true");
    await fits(page);
    await next.tap(); await step(2);
    await next.tap(); await step(3);
    await page.getByRole("button", { name: "Show my list" }).tap();
    await expect(page).toHaveURL((u) => u.pathname === "/", { timeout: 60_000 });
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await fits(page);
  });

  await test.step("Pricing: start the trial, and the plan is active", async () => {
    await page.goto("/pricing");
    const start = page.getByTestId("checkout-pro");
    await expect(start).toBeEnabled({ timeout: 30_000 });
    await fits(page);
    await start.tap();
    await expect(page).toHaveURL(/\/account\?checkout=success|\/account$/, { timeout: 60_000 });
    await expectPlanActive(page);
  });

  await test.step("sign out, then log in with the password (no tick needed)", async () => {
    await page.goto("/account");
    await page.getByRole("button", { name: "Sign out", exact: true }).tap();
    await expect(page.getByRole("banner").getByRole("link", { name: "Log in" })).toBeVisible({ timeout: 30_000 });
    await page.goto("/login");
    const logIn = page.getByRole("button", { name: "Log in", exact: true });
    await expect(async () => {
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
      await logIn.tap({ timeout: 2_000 });
      await expect(page).toHaveURL((u) => u.pathname !== "/login", { timeout: 8_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" })).toBeVisible({ timeout: 30_000 });
  });
  await clean();
});

test("iPhone, signed out: Check a bet finds a bet by words and shows its chance", async ({ page }) => {
  test.setTimeout(180_000);
  const clean = watch(page);
  await page.context().clearCookies();
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `iphone-chk-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  await page.goto("/check");
  const box = page.getByLabel("Bet link or words"), rows = page.getByTestId("check-hits").locator("li");
  await expect(async () => {
    await box.fill("colts");
    await page.getByRole("button", { name: "Check", exact: true }).tap({ timeout: 2_000 });
    await expect(rows.first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await fits(page);
  await rows.first().getByRole("button").first().tap();
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  await fits(page);
  await page.goBack();
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  await expect(box).toHaveValue("colts");
  await clean();
});
