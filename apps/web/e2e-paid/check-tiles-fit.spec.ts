// The three numbers on a Check a bet result fit their tiles (Dec 28): at 150% zoom on a phone (293 px wide), and with larger text,
// "1.16x" was wider than its tile and ran over the edge.
import { expect, test } from "./fixtures";

const fits = async (page: import("@playwright/test").Page) => {
  for (const id of ["ours", "market", "mult"]) {
    const dd = page.getByTestId(`chk-${id}`);
    if (!(await dd.count())) continue;
    const [inner, outer] = await dd.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(inner, `${id} fits its tile`).toBeLessThanOrEqual(outer);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
};

for (const vp of [{ width: 293, height: 637 }, { width: 320, height: 568 }, { width: 375, height: 667 }, { width: 440, height: 956 }]) {
  test(`${vp.width} px wide: every tile's number fits`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.setExtraHTTPHeaders({ "x-e2e-device": `tiles-${vp.width}-${Date.now()}` });
    await page.goto("/check?m=6417673&side=1");
    await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
    await fits(page);
    if (vp.width >= 375) expect(await page.getByTestId("chk-mult").evaluate((el) => getComputedStyle(el).fontSize)).toBe("24px");   // unchanged on a phone
  });
}

test("440 px wide with larger text (24 px): every tile's number fits", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.setExtraHTTPHeaders({ "x-e2e-device": `tiles-big-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "24px"; });
  await fits(page);
});
