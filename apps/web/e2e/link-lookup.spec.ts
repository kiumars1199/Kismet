// A bet link pasted in the header's search with no answer from the server said "That bet isn't open on Kalshi right now": nobody had looked (Dec 25).
import { expect, test } from "@playwright/test";

const LOST = "Couldn't look that bet up. Check your connection and try again.";
for (const [name, link, route, gone] of [
  ["Kalshi", "https://kalshi.com/markets/kxnflgame/professional-football-game/kxnflgame-26dec00x", "**/api/check/search**", "That bet isn't open on Kalshi right now."],
  ["Polymarket", "https://polymarket.com/event/nfl-no-such-game-2026", "**/api/events/by-slug/**", "That bet isn't open in our scan."],
] as const) {
  test(`${name} link: a lost request says so, a real "no" says it isn't open`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "networkidle" });
    const box = page.getByRole("banner").getByRole("combobox");
    await page.route(route, (r) => r.abort());
    await box.fill(link);
    await box.press("Enter");
    await expect(page.getByText(LOST)).toBeVisible({ timeout: 15_000 });
    await page.unroute(route);
    await page.route(route, (r) => (name === "Kalshi" ? r.fulfill({ json: { markets: [] } }) : r.fulfill({ status: 404, json: { error: "Event not found" } })));
    await box.fill(link);
    await box.press("Enter");
    await expect(page.getByText(gone)).toBeVisible();
    await expect(page.getByText(LOST)).toHaveCount(0);
  });
}
