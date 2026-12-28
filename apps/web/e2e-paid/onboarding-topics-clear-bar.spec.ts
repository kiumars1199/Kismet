// Onboarding step 1 with a keyboard (Dec 28, accessibility review): a topic reached by Tab was scrolled only just into the screen, which
// is under the Back/Next bar and the tab bar. About 14 topics took focus where nobody could see them.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("every topic reached by Tab is above the Next bar", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `onbtab-${Date.now()}@example.com`;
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
  await expect(page.getByRole("button", { name: /^NFL/ })).toContainText("open", { timeout: 60_000 });
  await page.waitForTimeout(800);

  await page.getByRole("button", { name: /^NFL/ }).focus();
  const hidden: string[] = [];
  let topics = 0;
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(60);
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const bar = document.querySelector<HTMLElement>('[data-testid="onboarding-bar"]')!;
      if (bar.contains(el) || !el.closest("main")) return null;
      return { name: (el.textContent || el.tagName).trim().slice(0, 24), bottom: Math.round(el.getBoundingClientRect().bottom), bar: Math.round(bar.getBoundingClientRect().top), topic: el.hasAttribute("aria-pressed") };
    });
    if (!r) break;
    if (r.topic) topics++;
    if (r.bottom > r.bar + 1) hidden.push(`${r.name} (bottom ${r.bottom}, bar at ${r.bar})`);
  }
  expect(topics, "went through the topics").toBeGreaterThan(20);
  expect(hidden).toEqual([]);
});
