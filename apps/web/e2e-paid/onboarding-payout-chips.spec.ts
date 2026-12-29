// Onboarding step 2 (Dec 28, five-second review): of the three payout chips, "Safer ~1.3x", "~2x" and "Big 3x+", the middle one was the
// only one with no word on it. It is "Middle ~2x" now. One line at 440 px; on a 360 px phone the last chip wraps under the first, whole.
import { expect, test } from "./fixtures";

for (const width of [440, 360]) {
  test(`the three payout chips are named and fit at ${width}px`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 800 });
    const email = `chips-${width}-${Date.now()}@example.com`;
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
    await expect(async () => {
      await page.getByTestId("onboarding-bar").getByRole("button", { name: "Next" }).click();
      await expect(page).toHaveURL(/#step-2$/, { timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    const chips = page.getByTestId("payout-pref").getByRole("button");
    await expect(chips).toHaveText(["Safer ~1.3x", "Middle ~2x", "Big 3x+"]);
    const boxes = await chips.evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { top: Math.round(b.top), right: b.right, h: b.height }; }));
    expect(new Set(boxes.map((b) => b.top)).size, "lines").toBe(width >= 440 ? 1 : 2);
    for (const b of boxes) { expect(b.right, "inside the screen").toBeLessThanOrEqual(width); expect(b.h, "a full-size tap target, its words on one line").toBeGreaterThanOrEqual(44); expect(b.h).toBeLessThan(60); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}
