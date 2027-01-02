// Onboarding's Back / Next bar and the tab bar under it (Dec 28). From 768 px wide the bar dropped its allowance for the tabs, which are
// there up to 1024: on a phone held sideways, or a tablet, Next was underneath them. With larger text the tabs grew over Next's lower
// edge. And a new step kept the last one's scroll, so it could open on the footer.
import { expect, test, type Page } from "./fixtures";

async function newAccount(page: Page) {
  const email = `bar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.goto("/signup");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled({ timeout: 30_000 });
}

/** Next is on screen, not under anything, and above the tab bar. */
async function nextIsClear(page: Page) {
  const next = page.getByRole("button", { name: /^(Next|Show my list)$/ });
  const tabs = page.locator('nav[aria-label="Main"].fixed');
  const b = (await next.boundingBox())!;
  const t = (await tabs.boundingBox())!;
  expect(b.y + b.height, "Next ends above the tab bar").toBeLessThanOrEqual(t.y);
  expect(b.y, "Next is on screen").toBeGreaterThanOrEqual(0);
  const top = await next.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
  expect(top, "nothing covers Next").toBe(true);
}

for (const vp of [{ width: 844, height: 390 }, { width: 956, height: 440 }, { width: 820, height: 1180 }, { width: 440, height: 956 }]) {
  test(`${vp.width}x${vp.height}: Next is above the tab bar on every step, and each step opens at its top`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(vp);
    await newAccount(page);
    await nextIsClear(page);
    await page.evaluate(() => scrollTo(0, 600));
    await nextIsClear(page);
    await page.locator("button[aria-pressed]").first().click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    await nextIsClear(page);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Step 3 of 3")).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await nextIsClear(page);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  });
}

test("larger text (24 px): the tab bar grows, and Next stays above it", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await newAccount(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = "24px"; });
  await page.waitForTimeout(500);
  await nextIsClear(page);
});
