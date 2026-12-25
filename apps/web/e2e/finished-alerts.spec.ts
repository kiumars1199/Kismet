// Dec 25: an alert on a game that is over can't go off, but it stayed in the list, switched on, for good.
import { expect, test } from "@playwright/test";

test("alerts on finished bets say so, and one tap clears only those", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/alerts");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    const at = new Date().toISOString();
    const rule = (id: string, kind: string, market_id: string, name: string) => ({ id, created_at: at, kind, market_id, side_index: 0, threshold: 0.5, enabled: true, name, channels: ["push"], query: null, webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null });
    localStorage.setItem("me:v1:alert_rules", JSON.stringify([
      rule("a", "market_price", "gone", "Gone bet"), rule("b", "market_price", "played", "Played bet"), rule("c", "market_price", "later", "Later bet"),
      rule("d", "market_price", "busy", "Busy bet"), rule("e", "settled", "gone", "Result of the gone bet"),
    ]));
  });
  const now = Date.now() / 1000;
  await page.route(/\/api\/markets\/(gone|played|later|busy)/, async (r) => {
    const id = new URL(r.request().url()).pathname.split("/").pop()!;
    if (id === "gone") return r.fulfill({ status: 404, json: { error: "not found" } });
    if (id === "busy") return r.fulfill({ status: 503, json: { error: "busy" } });
    return r.fulfill({ json: { market: { id, closes_at: id === "played" ? now - 60 : now + 9e5, sides: [], best: {}, tokens: [] } } });
  });
  await page.reload();
  const clear = page.getByTestId("remove-over-alerts"), row = (name: string) => page.getByRole("listitem").filter({ hasText: name });
  await expect(clear).toHaveText("Remove alerts on finished bets · 2", { timeout: 30_000 });
  await expect(row("Played bet")).toContainText("won't go off");
  await expect(row("Later bet")).toContainText("When the price is 50% or lower");
  await expect(row("Busy bet")).toContainText("When the price is 50% or lower");   // a failed request says nothing about the bet
  await expect(row("Result of the gone bet")).toContainText("When this bet is decided");
  page.once("dialog", (d) => void d.accept());
  await clear.click();
  await expect(clear).toHaveCount(0);
  await expect(row("Played bet")).toHaveCount(0);
  for (const n of ["Later bet", "Busy bet", "Result of the gone bet"]) await expect(row(n)).toBeVisible();
});
