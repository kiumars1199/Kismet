// More of the ways in, in WebKit at iPhone sizes (Dec 26; see overhaul-iphone-journey.spec.ts): signing up by email link, picking a plan
// before having an account, and a forgotten password. The file name puts it in the iphone-390 and iphone-430 projects.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

/** No script error and never the error screens. WebKit logs every request that leaving a page cuts short, and Playwright reports those
 *  lines as page errors: a page being left, not a fault on it. */
function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => { const m = String(e).slice(0, 300); if (!/^(Error: )?Fetch API cannot load \S+ ?\S* due to access control checks/.test(m)) errors.push(m); });
  return async () => {
    expect(errors, "script errors on the way").toEqual([]);
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
  };
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "nothing wider than the screen").toBeLessThanOrEqual(0);
const fresh = async (page: Page, name: string) => {
  await page.context().clearCookies();
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}` });
  return `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
};
const inbox = async (page: Page, email: string) => ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string }).url;
const today = (page: Page) => expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Today" })).toBeVisible({ timeout: 30_000 });

test("iPhone: sign up by email link, skip setup, land on Today", async ({ page }) => {
  test.setTimeout(180_000);
  const clean = watch(page);
  const email = await fresh(page, "iphone-link");
  await page.goto("/signup");
  await expect(async () => {   // a tap before the scripts are ready does nothing, by design: tap until the tab takes
    await page.getByRole("tab", { name: "Email link" }).tap({ timeout: 2_000 });
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).tap();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  await fits(page);
  await page.goto(await inbox(page, email));
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  const skip = page.getByRole("button", { name: "Skip setup" });
  await expect(skip).toBeEnabled({ timeout: 30_000 });
  await skip.tap();
  await expect(page).toHaveURL((u) => u.pathname === "/", { timeout: 60_000 });
  await today(page);
  await fits(page);
  await clean();
});

test("iPhone: pick a plan before having an account, sign up, and the email link opens that plan's payment page", async ({ page }) => {
  test.setTimeout(240_000);
  const clean = watch(page);
  const email = await fresh(page, "iphone-plan");
  await page.goto("/pricing");
  const pick = page.getByTestId("start-trial-pro");
  await expect(pick).toBeVisible({ timeout: 30_000 });
  await fits(page);
  await pick.tap();
  await expect(page).toHaveURL(/\/signup\?next=/, { timeout: 30_000 });
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("an iphone password 2");
    if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).tap({ timeout: 2_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  // the link: confirm → Pricing → the plan's checkout by itself → (the mock pays at once) → Account
  await page.goto(await inbox(page, email)).catch(() => undefined);   // the page moves on by itself: a goto cut short by that is fine
  await expect(page).toHaveURL(/\/account(\?checkout=success)?$/, { timeout: 90_000 });
  await expectPlanActive(page);
  await fits(page);
  await clean();
});

test("iPhone: forgot password, the reset link, a new password, and it logs in", async ({ page }) => {
  test.setTimeout(240_000);
  const clean = watch(page);
  const email = await fresh(page, "iphone-reset");
  const OLD = "an iphone password 3", NEW = "a newer iphone password 4";
  await page.goto("/signup");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(OLD);
    if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).tap({ timeout: 2_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await page.goto(await inbox(page, email));
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  await page.context().clearCookies();   // another day, signed out, password forgotten

  await page.goto("/login");
  const forgot = page.getByRole("button", { name: "Forgot password?" });
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await forgot.tap({ timeout: 2_000 });
    await expect(page.getByRole("status").filter({ hasText: "we sent a reset link" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await fits(page);
  const link = await inbox(page, email);
  expect(link).toContain("next=%2Freset-password");
  await page.goto(link);
  await expect(page).toHaveURL(/\/reset-password$/, { timeout: 30_000 });
  const save = page.getByRole("button", { name: "Save new password" });
  await expect(async () => {
    await page.getByLabel("New password").fill(NEW);
    await save.tap({ timeout: 2_000 });
    await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  await fits(page);

  await page.context().clearCookies();
  await page.goto("/login");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(NEW);
    await page.getByRole("button", { name: "Log in", exact: true }).tap({ timeout: 2_000 });
    await expect(page).toHaveURL((u) => u.pathname !== "/login", { timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/onboarding|\/$/, { timeout: 30_000 });
  await clean();
});
