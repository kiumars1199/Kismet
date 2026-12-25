// Alerts demo: a loose "new market in a view" rule fires once; a second check does not duplicate it.
import { expect, test } from "@playwright/test";

const rule = {
  id: "e2e-rule", name: "All markets", enabled: true, kind: "preset_match",
  query: { _view: "builtin:all", _view_name: "All markets" }, market_id: null, side_index: null, threshold: 1,
  channels: [], webhook_url: null, cooldown_minutes: 60, quiet_hours: null,
  created_at: "2026-11-16T00:00:00Z", last_fired_at: null,
};

test("Run now fires one alert, running again keeps one", async ({ page }) => {
  await page.addInitScript((r) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("me:v1:alert_rules", JSON.stringify([r]));
      sessionStorage.setItem("seeded", "1");
    }
  }, rule);
  await page.goto("/alerts?tab=inbox");
  const items = page.getByTestId("inbox").locator("li");
  await page.getByRole("button", { name: "Run now" }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole("button", { name: "Run now" }).click();
  await expect(page.getByRole("status")).toHaveText("No new alerts.");
  await expect(items).toHaveCount(1);
});

// Dec 25: "Your week" opened a bet called "weekly", which doesn't exist; and a title cut to one line lost its end, which is the side of the bet.
test("the inbox: Your week opens My bets, and a long title is read whole", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const long = "Jacksonville Jaguars at Tampa Bay Buccaneers: Jacksonville to win";
  await page.addInitScript((title) => {
    const at = "2026-11-16T12:00:00Z", base = { side_index: null, read_at: null, fired_at: at };
    localStorage.setItem("me:v1:alert_events", JSON.stringify([
      { ...base, id: 1, rule_id: "r1", market_id: "weekly", dedupe_key: "a", payload: { title: "Your week", message: "This week: 3–1 on the bets you logged.", rule_name: "Weekly results", kind: "weekly_results" } },
      { ...base, id: 2, rule_id: "r2", market_id: "6417673", dedupe_key: "b", payload: { title, message: "It's 60% now.", rule_name: "Mine", kind: "market_price" } },
      { ...base, id: 3, rule_id: "r3", market_id: "kalshi:KXNFLGAME-26DEC00-X", side_index: 0, dedupe_key: "c", payload: { title: "Colts at Texans: Houston to win", message: "It's 82% now.", rule_name: "Mine", kind: "market_price" } },
    ]));
  }, long);
  await page.goto("/alerts?tab=inbox");
  const title = page.getByTestId("inbox").getByText(long);
  expect(await title.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
  await page.getByTestId("inbox").getByRole("button", { name: /Your week/ }).click();
  await expect(page).toHaveURL(/\/bets$/);
  await expect(page.getByRole("heading", { level: 1, name: "My bets" })).toBeVisible();   // the page itself, not only its address

  // a Kalshi bet has a page of its own: its alert changed the address and opened nothing
  await page.goto("/alerts?tab=inbox");
  await page.getByTestId("inbox").getByRole("button", { name: /Houston to win/ }).click();
  await expect(page).toHaveURL(/\/m\/kalshi/);
  await expect(page.getByTestId("inbox")).toHaveCount(0);

  await page.goto("/alerts?tab=inbox");   // any other bet opens over this page
  await page.getByTestId("inbox").getByRole("button", { name: /Jacksonville/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
