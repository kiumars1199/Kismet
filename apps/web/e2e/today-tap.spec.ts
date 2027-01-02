// Dec 25: tapping "Today" on Today while the page was still starting (a phone, the first half second) made React throw its page away and draw it
// again (error 418): the list was drawn short, as for a tap from another tab, over the server's whole one. The second test
// keeps Back on its place after such a tap (it held before the fix too).
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });

test("Today tapped while the page starts: nothing is drawn twice", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const cpu = await page.context().newCDPSession(page);
  await cpu.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  for (const wait of [0, 100, 250]) {
    await page.goto("/");
    await page.waitForTimeout(wait);
    await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Today" }).tap();
    await page.waitForTimeout(1_500);
  }
  expect(errors.filter((e) => /418|423|425/.test(e))).toEqual([]);
});

test("Back from a bet lands on the same place, after Today was tapped on Today", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Today" }).tap();
  await page.waitForTimeout(400);
  const cards = page.locator("[data-row]");
  await cards.last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(600);
  await page.getByRole("contentinfo").getByRole("link", { name: "Terms" }).evaluate((a: HTMLAnchorElement) => a.click());
  await expect(page).toHaveURL(/\/terms/);
  await page.goBack();
  await expect(cards.first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(120);
});
