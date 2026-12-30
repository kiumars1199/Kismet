// S5 (docs/12): star 2 markets → /watchlist shows them with "since saved"; unstar one.
import { expect, test } from "@playwright/test";

// Needs C1's /markets rows with a <WatchStar> each (accessible name "Save" / "Saved").
test("S5 star two markets from the screener", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-16T23:58:00Z"));   // the fixture scan's own day: a closed bet shows no "since saved"
  await page.goto("/markets");
  await page.locator("[data-row]").first().waitFor();
  const save = page.getByRole("button", { name: "Save", exact: true });
  await save.first().click();
  await save.first().click(); // the first one is now "Saved", so this stars the next market
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveCount(2);

  await page.goto("/watchlist");
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await expect(page.getByText(/since saved/i)).toHaveCount(2);

  await page.getByRole("button", { name: "Saved", exact: true }).first().click();
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("[data-row]")).toHaveCount(1);
});

// Runs without C1: seeds two saved markets (fixture ids) the way WatchStar stores them.
test("S5 My list shows saved markets with since-saved and unstars", async ({ page }) => {
  const snap = (ask: number, roi: number) => ({ ask, win_prob: 0.9, edge: 0.05, roi_pct: roi, question: "q", outcome: null, closes_at: 1795137300, saved_side: 0 });
  await page.addInitScript((rows) => {
    if (!localStorage.getItem("me:v1:watchlist")) localStorage.setItem("me:v1:watchlist", JSON.stringify(rows));
  }, [
    { id: "w1", market_id: "6417673", side_index: null, note: null, target_price: null, snapshot: snap(0.5, 40), created_at: "2026-11-16T10:00:00.000Z" },
    { id: "w2", market_id: "6841043", side_index: null, note: null, target_price: null, snapshot: snap(0.5, 40), created_at: "2026-11-16T11:00:00.000Z" },
  ]);
  await page.clock.setFixedTime(new Date("2026-11-16T23:58:00Z"));   // the fixture scan's own day, while both bets are open
  await page.goto("/watchlist");
  await expect(page.getByRole("heading", { name: "My list" })).toBeVisible();
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await expect(page.getByText(/^Since saved: price 50→/)).toHaveCount(2);
  await expect(page.getByRole("link", { name: /^(Colts|Texans) to beat (Colts|Texans)$/ })).toBeVisible();   // the card's words, not "Colts vs. Texans"

  await page.getByRole("button", { name: "Saved", exact: true }).first().click();
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("[data-row]")).toHaveCount(1);
});

test("S5 a saved bet that has closed shows no live numbers and no price alert", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("me:v1:watchlist", JSON.stringify([
    { id: "w1", market_id: "6841043", side_index: null, note: null, target_price: null, created_at: "2026-11-16T10:00:00.000Z",
      snapshot: { ask: 0.5, win_prob: 0.9, edge: 0.05, roi_pct: 40, question: "q", outcome: null, closes_at: 1795137300, saved_side: 0 } },
  ])));
  await page.clock.setFixedTime(new Date("2027-06-01T12:00:00Z"));
  await page.goto("/watchlist");
  const row = page.locator("[data-row]");
  await expect(row.getByTestId("closed-row")).toHaveText("This bet has closed, or its game has started. The price was 50% when you saved it.");
  await expect(row).not.toContainText("Chance to win");
  await expect(row).not.toContainText("Alert me at");
});

test("S5 My list: a saved bet can be logged as placed, and finished bets go with one tap (Dec 24)", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const snap = (closes_at: number) => ({ ask: 0.5, win_prob: 0.9, edge: 0.05, roi_pct: 40, question: "Colts vs. Texans", outcome: "Texans", closes_at, saved_side: 0 });
  await page.addInitScript((rows) => { if (!localStorage.getItem("me:v1:watchlist")) localStorage.setItem("me:v1:watchlist", JSON.stringify(rows)); }, [
    { id: "w1", market_id: "6417673", side_index: 0, note: null, target_price: null, snapshot: snap(1795137300), created_at: "2026-11-16T10:00:00.000Z" },
    { id: "w2", market_id: "gone-1", side_index: 0, note: null, target_price: null, snapshot: snap(1794000000), created_at: "2026-11-01T10:00:00.000Z" },
    { id: "w3", market_id: "gone-2", side_index: 0, note: null, target_price: null, snapshot: snap(1794000000), created_at: "2026-11-01T09:00:00.000Z" },
  ]);
  await page.clock.setFixedTime(new Date("2026-11-16T23:58:00Z"));
  await page.goto("/watchlist");
  await expect(page.locator("[data-row]")).toHaveCount(3);
  await expect(page.getByTestId("log-bet")).toHaveCount(1);   // not on the two that are over
  await page.getByTestId("log-bet").click();
  await expect(page.getByTestId("log-bet-done")).toContainText("Logged $100");
  page.on("dialog", (d) => void d.accept());
  await page.getByTestId("remove-over").click();   // "Remove finished bets · 2"
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await expect(page.getByTestId("remove-over")).toHaveCount(0);
  await page.goto("/bets");
  await expect(page.getByTestId("my-bet")).toHaveCount(1);
});

test("S5 My list asks once for each bet still on, and coming back within a minute asks for nothing (Dec 25)", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const snap = (closes_at: number) => ({ ask: 0.5, win_prob: 0.9, edge: 0.05, roi_pct: 40, question: "Colts vs. Texans", outcome: "Texans", closes_at, saved_side: 0 });
  await page.addInitScript((rows) => { if (!localStorage.getItem("me:v1:watchlist")) localStorage.setItem("me:v1:watchlist", JSON.stringify(rows)); }, [
    { id: "w1", market_id: "6417673", side_index: 0, note: null, target_price: null, snapshot: snap(1795137300), created_at: "2026-11-16T10:00:00.000Z" },
    { id: "w2", market_id: "6841043", side_index: 0, note: null, target_price: null, snapshot: snap(1795137300), created_at: "2026-11-16T09:00:00.000Z" },
    { id: "w3", market_id: "long-over", side_index: 0, note: null, target_price: null, snapshot: snap(1794000000), created_at: "2026-11-01T10:00:00.000Z" },
  ]);
  await page.clock.setFixedTime(new Date("2026-11-16T23:58:00Z"));
  const asked: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()), id = u.pathname.match(/^\/api\/markets\/(.+)$/)?.[1]; if (id) asked.push(...(id === "some" ? u.searchParams.get("ids")!.split(",") : [id])); });
  const priced = page.getByText(/^Since saved: price 50→/);
  await page.goto("/watchlist");
  await expect(priced).toHaveCount(2);
  await expect(page.getByTestId("closed-row")).toHaveCount(1);   // from what was saved, without asking
  expect(asked.sort()).toEqual(["6417673", "6841043"]);

  await page.locator('a[href="/bets"]:visible').first().click();
  await expect(page).toHaveURL(/\/bets$/);
  await page.getByRole("contentinfo").getByRole("link", { name: "My list" }).click();
  await expect(priced).toHaveCount(2);
  await page.getByRole("button", { name: "Saved", exact: true }).first().click();   // one bet fewer: the others are not asked for again
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await page.waitForTimeout(500);
  expect(asked).toHaveLength(2);
});

test("S5 My list on an iPhone: a bet's name has the card's width, not the strip beside its status (Dec 30)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("me:v1:watchlist", JSON.stringify([
    { id: "w1", market_id: "6841043", side_index: null, note: null, target_price: null, created_at: "2026-11-16T10:00:00.000Z",
      snapshot: { ask: 0.5, win_prob: 0.9, edge: 0.05, roi_pct: 40, question: "Perth Scorchers to beat Sydney Thunder", outcome: null, closes_at: 1795137300, saved_side: 0 } },
  ])));
  await page.clock.setFixedTime(new Date("2026-11-16T23:58:00Z"));
  await page.goto("/watchlist");
  const row = page.locator("[data-row]"), name = (await row.getByRole("link").first().locator("xpath=..").boundingBox())!, status = (await row.getByText(/^(Open|Active|Starting soon|Closes soon|Closed|Loading.*)$/).first().boundingBox())!;
  expect(name.width).toBeGreaterThan(240);
  expect(status.y).toBeGreaterThanOrEqual(name.y + 20);
});
