// Dec 25: with "a saved bet is decided" on, an open page asked about each saved bet by itself, and about decided ones again every 2 minutes.
import { expect, test } from "@playwright/test";

test("decided bets: one request for all of them, each told once, and the next look asks only about the rest", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const asked: string[][] = [];
  await page.route("**/api/settle", async (r) => {
    const { ids } = r.request().postDataJSON() as { ids: string[] };
    asked.push(ids);
    await r.fulfill({ json: Object.fromEntries(ids.map((id) => [id, { resolved: id !== "open-1", winner_side_index: id !== "open-1" ? 0 : null, closing_prices: [null, null] }])) });
  });
  // before the page opens, once: written into an open page, a slow machine's first look could read it too and ask twice
  await page.addInitScript(() => {
    if (localStorage.getItem("me:v1:alert_rules")) return;
    const now = Date.now(), at = new Date(now).toISOString(), base = { user_id: "local", created_at: at, updated_at: at };
    const saved = (id: string, h: number) => ({ ...base, id: `w-${id}`, market_id: id, side_index: 0, note: null, target_price: null, snapshot: { question: id, outcome: "Yes", ask: 0.6, roi_pct: 1, closes_at: now / 1000 + h * 3600, saved_side: 0 } });
    localStorage.setItem("me:v1:watchlist", JSON.stringify([saved("over-1", -2), saved("open-1", 90), saved("over-2", -5)]));
    localStorage.setItem("me:v1:alert_rules", JSON.stringify([{ ...base, id: "r1", name: "Decided", enabled: true, kind: "settled", query: null, market_id: null, side_index: null, threshold: null, channels: ["inapp"], webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null }]));
  });
  await page.goto("/about");
  const told = () => page.evaluate(() => (JSON.parse(localStorage.getItem("me:v1:alert_events") ?? "[]") as { market_id: string }[]).map((e) => e.market_id).sort());
  await expect.poll(told).toEqual(["over-1", "over-2"]);
  expect(asked).toEqual([["over-1", "over-2", "open-1"]]);
  await page.reload();
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]).toEqual(["open-1"]);
  expect(await told()).toEqual(["over-1", "over-2"]);
});
