// Jan 2, slow phone: "Monthly" tapped before the code starts. The button under the price already followed the tap (it starts the monthly
// plan), but the line under it went on saying "then $119.99 a year".
import { expect, test } from "./fixtures";

test("before the code starts: the line under Start trial names the period that was tapped", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `esp-${Date.now()}` } });
  const page = await ctx.newPage();
  await page.goto("/pricing");
  const note = page.getByTestId("trial-note-pro");
  await expect(note).toBeVisible();
  expect(await note.innerText()).toMatch(/^New here\? Your first 7 days are free, then \$[\d.,]+ a year\. Cancel anytime\.$/);
  await page.getByTestId("period-monthly").click();          // only a mark in the address until the code is here
  await expect(page).toHaveURL(/#monthly$/);
  expect(await note.innerText()).toMatch(/^New here\? Your first 7 days are free, then \$[\d.,]+ a month\. Cancel anytime\.$/);
  await expect(page.getByTestId("start-trial-pro-early-monthly").first()).toBeVisible();   // and the button beside it agrees
  expect(await page.getByTestId("trial-note-premium").innerText()).toContain("a month");
  await ctx.close();
});

test("with the code: one line, following the switch", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  const note = page.getByTestId("trial-note-pro");
  await expect(note).toHaveText(/then \$[\d.,]+ a year\./);
  await expect(page.getByTestId("trial-note-pro-early-monthly")).toHaveCount(0);
  await page.getByTestId("period-monthly").click();
  await expect(note).toHaveText(/^New here\? Your first 7 days are free, then \$[\d.,]+ a month\. Cancel anytime\.$/);
});
