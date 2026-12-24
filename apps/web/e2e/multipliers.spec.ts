// docs/18 (Lane C): the long-shot fixture (id 9900010: Yes at 10¢, wins 14%, +4 pts, tier "edge"), the 10x+ chip,
// and the combo leg rules (Marc #15, #42, #65, #74).
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// The fixtures are one old scan (DATA_CLOCK=scan on the server). The combo tray checks legs against the browser's
// clock (closed or past-dated legs can't be added), so these tests set the browser to the scan's time.
const SCAN_S: number = JSON.parse(readFileSync("test/fixtures/flags.json", "utf8")).meta.scanned_at;
const atScan = (page: Page) => page.clock.setFixedTime(SCAN_S * 1000);

// Gate 2: the home lists only Best bets, judged at the price each row shows, in every range: a payout filter no longer widens it to the
// lower-confidence tier. The long shot (lower confidence, not on Polymarket US) is never a Best bets row; at 10x+ it shows among the
// closest games, called "not a best bet", with no value rating.
test("long shot: never a Best bets row; at 10x+ it is one of the closest games, not rated", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main [data-tier=edge]").filter({ hasText: "Harbor City" })).toHaveCount(0);
  await page.goto("/?x0=10&us=0");
  await expect(page.getByTestId("bets-list").locator("[data-tier=edge]")).toHaveCount(0);
  const card = page.getByTestId("closest").locator("article[data-tier=edge]").filter({ hasText: "Harbor City" }).first();
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("data-venue", "intl-only");
  await expect(card.getByTestId("card-chance")).toHaveText(/^(Sharp sportsbooks|Market price): \d+%$/);
  await card.getByText("Why this bet?").click();
  await expect(card.getByTestId("why-value")).toContainText(/Sharp sportsbooks: \d+%|Market price: \d+%/);
  await expect(card.getByTestId("why").getByTestId("band-record")).toHaveCount(0);   // review round 2 (Dec 2): the tested-band line is gone (return claims are banned)
});

test("drawer: long-shot line under 25% chance", async ({ page }) => {
  await page.goto("/?m=9900010");
  const drawer = page.getByRole("dialog", { name: "Market details" });
  await expect(drawer.getByTestId("long-shot-line")).toContainText("Most of the time this loses.");
});

test("combo #15: a second leg from the same event (by event id) is refused", async ({ page }) => {
  await atScan(page);
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("me-combo-v1"));
  // two markets of event 1313371 ("Denmark vs. Norway - More Markets"), different questions
  await page.goto("/?m=6674492");
  let drawer = page.getByRole("dialog", { name: "Market details" });
  const add = drawer.getByRole("button", { name: "Add to parlay" });
  await expect(add.getByTestId("beta-badge")).toHaveCount(0);   // live since Nov 21: no Beta tag
  await add.click();
  await expect(drawer.getByRole("button", { name: "In parlay ✓" })).toBeVisible();
  await page.goto("/?m=6674493");
  drawer = page.getByRole("dialog", { name: "Market details" });
  await drawer.getByRole("button", { name: "Add to parlay" }).click();
  await expect(drawer.getByRole("alert")).toContainText("already has a bet from this event");
  await expect(drawer.getByRole("button", { name: "Add to parlay" })).toBeVisible();

  const tray = page.getByTestId("combo-tray");
  await expect(tray).toBeVisible();
  await expect(tray.getByTestId("beta-badge")).toHaveCount(0);
  await expect(tray.getByText("Your parlay · 1 bet")).toBeVisible();
  await expect(tray.getByTestId("same-event")).toHaveCount(0);

  // Persisted locally: survives a reload; Clear empties it.
  await page.goto("/");
  await expect(page.getByTestId("combo-tray")).toBeVisible();
  await page.getByRole("button", { name: "Expand parlay" }).click();
  await page.getByRole("button", { name: "Clear parlay" }).click();
  await expect(page.getByTestId("combo-tray")).toHaveCount(0);
});

// Overhaul step 5: the Parlay page. "Your parlay" box on top (empty = one line), today's bets as simple cards with one + Add / Added ✓ toggle,
// totals in plain words, and the combo checker's own numbers for the same legs.
test("parlay page: add two bets, totals match the checker, remove, big checker buttons on top", async ({ page }) => {
  await atScan(page);
  await page.goto("/combos");
  await page.evaluate(() => localStorage.removeItem("me-combo-v1"));
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Parlay" })).toBeVisible();
  await expect(page.getByText("Pick 2 or more bets. They all have to win.")).toBeVisible();
  await expect(page.getByTestId("beta-banner")).toHaveCount(0);
  await expect(page.locator("header")).toHaveCount(1);
  // empty: one line, and no combo tray over the page
  await expect(page.getByTestId("parlay-empty")).toHaveText("Search for a team above, or tap + Add on any bet below.");
  const adds = page.getByTestId("parlay-add");
  expect(await adds.count()).toBeGreaterThanOrEqual(2);
  for (const b of await adds.all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByText("Bet only what you can afford to lose.").first()).toBeVisible();

  await adds.nth(0).click();
  await expect(adds.nth(0)).toHaveText("Added ✓");
  await expect(page.getByTestId("parlay-one-more")).toBeVisible();
  await adds.nth(1).click();
  await expect(page.getByTestId("parlay-leg")).toHaveCount(2);
  await expect(page.getByTestId("combo-tray")).toHaveCount(0);   // the page has its own box
  const totals = page.getByTestId("parlay-totals");
  await expect(totals).toHaveText(/^\d+% chance all win · pays \d+\.\d{2}x$/);
  await expect(page.getByTestId("parlay-stake")).toHaveText(/^\$10 → \$[\d,]+\.\d{2}$/);
  for (const l of await page.getByTestId("parlay-leg").all()) {
    await expect(l).toContainText(/\d+% chance/);
    // Dec 23: how to place it was hidden inside Details; each bet now opens where it is sold
    const open = l.getByTestId("parlay-open");
    await expect(open).toHaveText(/^Open .+ on (Kalshi|Polymarket)$/);
    await expect(open).toHaveAttribute("href", /^https:\/\/([a-z]+\.)?(kalshi|polymarket)\.com\//);
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const line = await totals.innerText();
  const chance = line.match(/^(\d+)%/)![1]!;
  const pays = Number(line.match(/pays (\d+\.\d{2})x/)![1]);

  // the same legs in the combo checker show the same chance and payout
  const ids = await page.evaluate(() => (JSON.parse(localStorage.getItem("me-combo-v1")!).state.legs as { market_id: string; side_index: number }[]).map((l) => `${l.market_id}:${l.side_index}`));
  expect(ids).toHaveLength(2);
  await page.goto(`/check/combo?legs=${encodeURIComponent(ids.join(","))}`);
  const check = page.getByTestId("combo-check-btn");
  await expect(check.or(page.getByTestId("combo-chance"))).toBeVisible({ timeout: 30_000 });
  if (await check.isVisible()) await check.click();
  await expect(page.getByTestId("combo-chance")).toHaveText(`${chance}%`, { timeout: 30_000 });
  expect(Math.abs(Number((await page.getByTestId("combo-mult").innerText()).replace("x", "")) - pays)).toBeLessThan(0.06);

  // back on the page the picks are kept; the basis is one tap away; × takes a bet out
  await page.goto("/combos");
  await expect(page.getByTestId("parlay-leg")).toHaveCount(2);
  const details = page.getByTestId("parlay-details");
  await expect(details).not.toHaveAttribute("open", "");
  await details.locator("summary").click();
  await expect(details).toContainText(/the bets' chances multiply: \d+% × \d+% ≈ \d+%/);
  await page.getByTestId("parlay-leg").first().getByRole("button", { name: /^Remove / }).click();
  await expect(page.getByTestId("parlay-leg")).toHaveCount(1);
  await expect(page.getByTestId("parlay-totals")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // the checkers: two big buttons above the parlay (Marc, Dec 24: they were small links at the very bottom)
  const checks = page.getByTestId("parlay-checks");
  await expect(checks.getByRole("link", { name: "Check a bet" })).toHaveAttribute("href", "/check");
  await expect(checks.getByRole("link", { name: "Check a parlay" })).toHaveAttribute("href", "/check/combo");
  const [boxBox, linkBox] = await Promise.all([page.getByTestId("parlay-box").boundingBox(), checks.boundingBox()]);
  expect(linkBox!.y).toBeLessThan(boxBox!.y);
  expect(linkBox!.height).toBeGreaterThanOrEqual(56);
});

test("parlay page: sport chips narrow Today's bets to one sport, All sports brings them back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/combos");
  const chips = page.getByTestId("parlay-sports");
  await expect(chips.getByRole("button", { name: "All sports" })).toHaveAttribute("aria-pressed", "true");
  const all = await page.getByTestId("parlay-bet").count();
  const first = chips.getByRole("button").nth(1);
  const sport = (await first.innerText()).trim();
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  const some = await page.getByTestId("parlay-bet").count();
  expect(some).toBeGreaterThan(0);
  expect(some).toBeLessThan(all);
  for (const card of await page.getByTestId("parlay-bet").all()) await expect(card).toContainText(`${sport} · `);
  for (const b of await chips.getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await chips.getByRole("button", { name: "All sports" }).click();
  await expect(page.getByTestId("parlay-bet")).toHaveCount(all);
});

test("combo #42: a saved leg that has closed leaves the tray, with a note", async ({ page }) => {
  await atScan(page);
  // seeded before the app loads: written after goto, the tray's own save during hydration could overwrite it
  await page.addInitScript((closed) => localStorage.setItem("me-combo-v1", JSON.stringify({ state: { legs: [{
    market_id: "x1", side_index: 0, question: "Old game", outcome: "Yes", event_id: "ex", event: "Old game",
    url: "https://polymarket.com/event/x", ask: 0.5, fee: 0.01, q: 0.6, q_low: 0.55, closes_at: closed,
  }] }, version: 0 })), SCAN_S - 3600);
  await page.goto("/");
  await expect(page.getByTestId("combo-dropped")).toContainText("One bet left your parlay because it closed.");   // T-wt3e: the note says how many and why; the tray is empty
  await expect(page.getByTestId("combo-tray")).toHaveCount(0);
});
