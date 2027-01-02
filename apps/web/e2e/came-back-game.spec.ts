// A game's page and the parlay checker kept the prices of hours ago when someone came back to them (Dec 28); the lists already asked again.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

/** The tab goes to the background and comes back `min` minutes later. */
const away = (page: Page, min: number) => page.evaluate((ms) => {
  const real = Date.now, set = (v: string) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };
  set("hidden");
  Date.now = () => real.call(Date) + ms;
  set("visible");
  Date.now = real;
}, min * 60_000);

for (const [what, path, wanted] of [
  ["a game's page", "/event/1313371", /\/event\/1313371\?.*_rsc=/],
  ["a checked parlay", "/check/combo?legs=6417673:0,7037452:0", /\/api\/check\/combo/],
] as const) {
  test(`${what}: back after 20 minutes asks again, a quick look away does not, and nothing moves`, async ({ page }) => {
    await page.goto(path, { waitUntil: "networkidle" });
    if (path.startsWith("/check")) await expect(page.getByTestId("combo-why")).toBeVisible();
    const asked: string[] = [];
    page.on("request", (r) => { if (wanted.test(r.url())) asked.push(r.url()); });
    const h1 = await page.locator("h1").first().boundingBox(), tall = await page.evaluate(() => document.body.scrollHeight);
    await away(page, 2);
    await page.waitForTimeout(700);
    expect(asked).toEqual([]);
    await away(page, 20);
    await expect.poll(() => asked.length).toBe(1);
    await page.waitForLoadState("networkidle");
    expect(await page.locator("h1").first().boundingBox()).toEqual(h1);
    expect(await page.evaluate(() => document.body.scrollHeight)).toBe(tall);
  });
}
