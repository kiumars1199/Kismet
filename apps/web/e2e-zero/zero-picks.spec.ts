// T-hon1: zero Best bets (the engine failed closed: a backtest that validates nothing). Every surface answers plainly:
// no crash, no dead end, nothing called a pick or good value that didn't pass our checks, and no return claim.
// Data: e2e-zero/make-fixtures.mjs (all flags tier "edge", meta.tiers.best 0, a losing backtest, a small losing live record).
import { expect, test, type Page } from "@playwright/test";

const NO_PICKS = "No bet passes our checks right now";
const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";
/** Copy that would claim value or a return the zero state can't back. */
const CLAIMS = /good value|great value|fair value|13\.9%|\+\d+(\.\d+)?% (roi|return)|beat(s)? the market/i;

async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const res = await page.goto(path);
  expect(res?.status(), `${path} answers`).toBeLessThan(400);
  await expect(page.getByText(DISCLAIMER).first()).toBeVisible();
  return errors;
}

test("the API agrees: no Best bet, the scan still has markets", async ({ request }) => {
  const meta = await (await request.get("/api/meta")).json();
  expect(meta.meta.tiers.best).toBe(0);
  const flags = await (await request.get("/api/markets?view=flags")).json();
  expect(flags.total).toBe(0);
  const all = await (await request.get("/api/markets?view=markets")).json();
  expect(all.total).toBeGreaterThan(0);
});

test("home (Best bets): says no bet passes, shows the closest games without calling them picks", async ({ page }) => {
  const errors = await open(page, "/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(NO_PICKS);
  await expect(page.locator("main")).not.toContainText(/No bet with these filters/);
  const closest = page.getByTestId("closest");
  await expect(closest).toBeVisible();
  await expect(closest).toContainText("none is a best bet or a pick");
  await expect(closest.getByTestId("bet-card").first()).toBeVisible();
  await expect(closest.getByTestId("card-value")).toHaveCount(0);   // no stars on a bet that didn't pass
  await expect(closest).not.toContainText(CLAIMS);
  await expect(page.getByTestId("parlay")).toHaveCount(0);   // no parlays built from non-picks
  // a way out, in the empty state itself: All markets (no "Reset filters" that leads to another empty list)
  const empty = page.getByTestId("empty-state");
  await expect(empty.getByRole("link", { name: "Look in All markets" })).toHaveAttribute("href", "/markets");
  await expect(empty.getByRole("button")).toHaveCount(0);
  // "Why this bet?" on a closest game: no value label
  const card = closest.getByTestId("bet-card").first();
  await card.getByText("Why this bet?").click();
  await expect(card.getByTestId("why-value")).toContainText("Not a best bet");
  await expect(card).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("a payout range on home: still no parlays from non-picks", async ({ page }) => {
  const errors = await open(page, "/?pays_min=2&pays_max=3");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(NO_PICKS);
  await expect(page.getByTestId("closest").or(page.getByTestId("closest-none"))).toBeVisible();
  await expect(page.getByTestId("parlay")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("combos: none built, and the page says so", async ({ page }) => {
  const errors = await open(page, "/combos");
  // Gate 2: every plan gets the honest answer (No combos today, Alert me, Check a combo); an upsell may follow it
  const empty = page.getByTestId("combos-empty");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText("No combos today");
  await expect(empty.getByRole("link", { name: /Alert me/ })).toBeVisible();
  await expect(page.getByTestId("combo-card")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("check: a verdict still works on a non-pick, and never says good value", async ({ page, request }) => {
  const all = await (await request.get("/api/markets?view=markets&page_size=1")).json();
  const id = all.rows[0].market.id;
  const errors = await open(page, `/check?m=${id}&side=0`);
  await expect(page.getByTestId("chk-score")).toBeVisible();
  // Gate 2: a non-pick is not rated: no FAIR pill over a high score
  await expect(page.getByTestId("check-verdict")).toHaveText("NOT RATED");
  await expect(page.getByTestId("chk-score")).toHaveText("—");
  await expect(page.getByTestId("check-page")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("alerts: opens with no Best bets to watch", async ({ page }) => {
  const errors = await open(page, "/alerts");
  await expect(page.getByRole("button", { name: "New alert" }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("onboarding: sport counts are open markets, not picks", async ({ page }) => {
  const errors = await open(page, "/onboarding");
  const picker = page.getByTestId("topics-picker");
  await expect(picker).toBeVisible();
  await expect(picker).toContainText(/\d+ open/);
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("/about: the hero says no bet passes, counts zero best bets, and claims no return", async ({ page }) => {
  const errors = await open(page, "/about");
  await expect(page.getByTestId("no-picks").first()).toContainText(NO_PICKS);
  await expect(page.locator("dl").first()).toContainText(/best bets right now\s*0(?!\d)/);   // dt then dd in the DOM (flex-col-reverse shows the number on top)
  await expect(page.getByTestId("bet-card")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("pricing: says plainly that no bet currently passes our checks", async ({ page }) => {
  const errors = await open(page, "/pricing");
  await expect(page.getByTestId("no-picks")).toContainText("No bet currently passes our checks");
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("Results: the live record by rating band, the backtest only with its caveat", async ({ page }) => {
  const errors = await open(page, "/results/all");   // UI v2: the one-screen /results has no backtest; the full record keeps it, under its caveat
  await expect(page.getByTestId("backtest-caveat")).toHaveText("Our backtest used prices you couldn't actually get; the live record below is the real one.");
  const bands = page.getByTestId("section-bands");
  await expect(bands).toBeVisible();
  for (const b of ["2–5 pts", "5–10 pts", "10–15 pts", "15+ pts"]) await expect(bands).toContainText(b);
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("search on home with zero picks: says so plainly, other markets with no edge, Alert me and Check a bet", async ({ page, request }) => {
  const all = await (await request.get("/api/markets?view=markets&page_size=1")).json();
  const word: string = all.rows[0].market.question.split(/\W+/).filter((x: string) => x.length > 4)[0];
  const errors = await open(page, `/?q=${encodeURIComponent(word)}`);
  const box = page.getByTestId("search-no-best");
  await expect(box).toContainText("No bet passes our checks today");
  await expect(box.getByRole("link", { name: "Alert me" })).toBeVisible();
  await expect(box.getByRole("link", { name: "Check a bet" })).toBeVisible();
  await expect(page.getByTestId("search-best-h")).toHaveText("Best bets · 0");
  await expect(page.locator("article[data-row]")).toHaveCount(0);
  await expect(page.getByTestId("other-markets")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("a closest game's detail: chance and price only, no value, edge sentence or return", async ({ page, request }) => {
  const all = await (await request.get("/api/markets?view=markets&page_size=1")).json();
  const id = all.rows[0].market.id;
  const errors = await open(page, `/m/${id}`);
  await expect(page.getByTestId("hero-chance")).toBeVisible();
  await expect(page.getByTestId("gap-sentence")).toContainText("Not a best bet");
  await expect(page.locator("main")).not.toContainText(/That gap is your edge|Great value|Good value/);
  await expect(page.getByTestId("why-value")).toContainText("Not a best bet");
  await expect(page.getByTestId("bet-return")).toHaveCount(0);
  expect(errors).toEqual([]);
});
