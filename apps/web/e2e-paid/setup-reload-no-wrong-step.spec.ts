// Jan 2, slow phone: setup reloaded on step 2 showed "Step 1 of 3 · What do you bet on?" with nothing ticked for 4 s, until the code
// started and jumped to step 2. It read as the choices being lost. The first step is held back until the code is here.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("setup reloaded on step 2: the first step is not shown in its place, and the right step comes", async ({ page, browser }) => {
  const email = `setup-reload-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url).catch(() => undefined);
  await page.waitForURL(/\/onboarding/, { timeout: 30_000 });
  const first = page.getByRole("heading", { name: "What do you bet on?" });
  await expect(first).toBeVisible();

  // before the code starts (its files held back 4 s, as on a slow phone): step 2's address does not show step 1
  const slow = await browser.newContext({ viewport: { width: 440, height: 956 }, storageState: await page.context().storageState() });
  await slow.route("**/_next/static/chunks/**", async (route) => { await new Promise((r) => setTimeout(r, 4_000)); await route.continue().catch(() => {}); });
  const still = await slow.newPage();
  await still.goto("/onboarding#step-2", { waitUntil: "commit" });
  const early = still.locator("[data-setup]:not([data-ready])");
  await expect(early).toBeAttached({ timeout: 3_500 });
  expect(await early.locator("h1").evaluate((el) => `${el.textContent}|${getComputedStyle(el).visibility}`)).toBe("What do you bet on?|hidden");
  expect(await early.evaluate((el) => getComputedStyle(el, "::before").content)).toContain("One moment");
  expect(await still.evaluate(() => window.scrollY)).toBe(0);
  await expect(still.getByRole("heading", { name: "How do you bet?" })).toBeVisible({ timeout: 20_000 });   // then the step it names
  const fresh = await slow.newPage();                   // the first step's own address: shown at once, as before
  await fresh.goto("/onboarding", { waitUntil: "commit" });
  await expect(fresh.locator("[data-setup]:not([data-ready]) h1")).toBeVisible({ timeout: 3_500 });
  expect(await fresh.locator("[data-setup] h1").textContent()).toBe("What do you bet on?");
  await slow.close();

  // with the code: the step the address names, and nothing held back
  await page.goto("/onboarding#step-2");
  await expect(page.getByRole("heading", { name: "How do you bet?" })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-setup][data-ready]")).toBeAttached();
  await expect(page.locator("[data-step-mark]")).toHaveCount(0);   // the marks are gone: Back onto "#step-2" must not move the focus to one
  await page.reload();
  await expect(page.getByRole("heading", { name: "How do you bet?" })).toBeVisible({ timeout: 15_000 });
  await expect(first).toHaveCount(0);
});
