// A phone keeps Kismet open in the background for hours: coming back showed the old bets until a reload (Dec 25). The lists ask again by themselves.
import { expect, test, type Page } from "@playwright/test";

/** The tab goes to the background and comes back `min` minutes later. */
const away = (page: Page, min: number) => page.evaluate((ms) => {
  const real = Date.now, set = (v: string) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };
  set("hidden");
  Date.now = () => real.call(Date) + ms;
  set("visible");
  Date.now = real;
}, min * 60_000);

for (const [path, wanted] of [["/", /\/api\/flags/], ["/markets", /\/api\/markets\?|\/api\/markets$/], ["/combos", /\/combos\?.*_rsc=/]] as const) {
  test(`${path}: back after 20 minutes asks for the bets again, a quick look away does not, and the page stays put`, async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    await page.goto(path, { waitUntil: "networkidle" });
    const asked: string[] = [];
    page.on("request", (r) => { if (wanted.test(r.url())) asked.push(r.url()); });
    const h1 = await page.locator("h1").first().boundingBox();
    await away(page, 2);
    await page.waitForTimeout(700);
    expect(asked).toEqual([]);
    await away(page, 20);
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    await page.waitForLoadState("networkidle");
    expect(await page.locator("h1").first().boundingBox()).toEqual(h1);
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  });
}
