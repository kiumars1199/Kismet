// T-hon1, M2b: nothing validates (the engine failed closed: a backtest that validates nothing). Every surface answers plainly:
// no crash, no dead end, nothing called a pick or good value that didn't pass our checks, and no return claim. The home lists the open bets
// by chance, each with one plain chance line (the full banned-word sweep at 390/820/1440 is e2e-zero/honest-home.spec.ts).
// Data: e2e-zero/make-fixtures.mjs (all flags tier "edge", meta.tiers.best 0, a losing backtest, a small losing live record).
import { expect, test, type Page } from "@playwright/test";

const NO_PICKS = "No bet beats its price right now";
const CHANCE = /^(Sharp sportsbooks|Market price): \d{1,2}%$/;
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

test("home: says no bet beats its price, lists the open bets by chance with a plain chance line, no picks or parlays", async ({ page }) => {
  const errors = await open(page, "/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Most likely");
  await expect(page.getByText(`${NO_PICKS}. These are the most likely winners at each payout.`)).toBeVisible();
  const rows = page.getByTestId("bet-card");
  await expect(rows.first()).toBeVisible();
  await expect(rows.first().locator('[data-slot="chance-line"]')).toHaveText(CHANCE);
  await expect(page.locator('[data-slot="top"]')).toHaveCount(0);   // no TOP PICK badge
  await expect(page.getByTestId("card-value")).toHaveCount(0);       // no stars
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  await expect(page.getByTestId("parlay")).toHaveCount(0);   // no parlays built from non-picks
  // "Why this bet?" on a row's detail: the chance line and where it comes from, no value label
  await rows.first().locator("h3 a").click();
  const d = page.getByRole("dialog", { name: "Market details" });
  await expect(d.getByTestId("why-value")).toContainText(/Sharp sportsbooks: \d+%|Market price: \d+%/);
  await expect(d).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("a payout range on home: bets in that range, still no parlays from non-picks", async ({ page }) => {
  const errors = await open(page, "/?x0=1.5&x1=3");
  await expect(page.getByTestId("range-mid")).toHaveAttribute("aria-selected", "true");
  const rows = page.getByTestId("bet-card");
  await expect(rows.first()).toBeVisible();
  for (const t of await rows.locator('[data-slot="pays"]').allInnerTexts()) {
    const x = Number(t.replace("x", ""));
    expect(x).toBeGreaterThanOrEqual(1.5);
    expect(x).toBeLessThan(3);
  }
  await expect(page.getByTestId("parlay")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("combos: built from the honest list, with a chance and a payout, and never called good value", async ({ page }) => {
  const errors = await open(page, "/combos");
  // M4: real legs, the same bets the home lists; the full three-number and banned-word checks are e2e-zero/honest-combos.spec.ts
  const cards = page.getByTestId("combo-card");
  await expect(cards.first()).toBeVisible();
  await expect(page.getByTestId("combos-empty")).toHaveCount(0);
  await expect(cards.first().getByTestId("combo-plain")).toContainText(/win about \d+% of the time\. Pays \d+(\.\d)?x\./);
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("check: a verdict still works on a non-pick, and never says good value", async ({ page, request }) => {
  const all = await (await request.get("/api/markets?view=markets&page_size=1")).json();
  const id = all.rows[0].market.id;
  const errors = await open(page, `/check?m=${id}&side=0`);
  await expect(page.getByTestId("check-chance-line")).toBeVisible();
  // Gate 2: a non-pick is not rated: no FAIR pill, no score; the plain chance line instead (M2b)
  await expect(page.getByTestId("check-verdict")).toHaveText("NOT RATED");
  await expect(page.getByTestId("chk-score")).toHaveCount(0);
  await expect(page.getByTestId("check-chance-line")).toHaveText(CHANCE);
  await expect(page.getByTestId("check-page")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("alerts: opens with no picks to watch", async ({ page }) => {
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

test("/about: the hero says no bet beats its price, shows the most likely bet in each range, and claims no return", async ({ page }) => {
  const errors = await open(page, "/about");
  await expect(page.getByTestId("no-picks").first()).toContainText(NO_PICKS);
  await expect(page.locator("dl").first()).toContainText(/open (Kalshi )?bets listed\s*[1-9]/);   // Kalshi's with the switch on (these configs), Polymarket's with it off or no Kalshi data   // dt then dd in the DOM (flex-col-reverse shows the number on top)
  await expect(page.getByTestId("bet-card")).toHaveCount(3);   // the top of each payout range
  for (const l of await page.getByTestId("card-chance").allInnerTexts()) expect(l).toMatch(CHANCE);
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("pricing: says plainly that no bet beats its price right now", async ({ page }) => {
  const errors = await open(page, "/pricing");
  await expect(page.getByTestId("no-picks")).toContainText(NO_PICKS);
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

test("search on home while nothing validates: the open bets that match, most likely first, then the other markets (price only)", async ({ page, request }) => {
  const home = await (await request.get("/api/flags?x0=1.1&x1=1.5&s=win_prob.desc&bt=1&ps=1")).json();
  const word: string = home.rows[0].market.question.split(/\W+/).filter((x: string) => x.length > 4)[0];
  const errors = await open(page, `/?q=${encodeURIComponent(word)}`);
  await expect(page.getByTestId("search-best-h")).toHaveText(/^Open bets · [1-9]/);
  await expect(page.locator("article[data-row]").first().locator('[data-slot="chance-line"]')).toHaveText(CHANCE);
  await expect(page.locator("main")).not.toContainText(CLAIMS);
  expect(errors).toEqual([]);
});

test("a search with nothing open: says so, with Alert me and Check a bet", async ({ page }) => {
  const errors = await open(page, "/?q=zzqx-no-such-team");
  const box = page.getByTestId("search-no-best");
  await expect(box).toContainText("Nothing matches “zzqx-no-such-team” right now");
  await expect(box.getByRole("link", { name: "Alert me" })).toBeVisible();
  await expect(box.getByRole("link", { name: "Check a bet" })).toBeVisible();
  await expect(page.getByTestId("search-best-h")).toHaveText("Open bets · 0");
  expect(errors).toEqual([]);
});

test("a closest game's detail: chance and price only, no value, edge sentence or return", async ({ page, request }) => {
  const all = await (await request.get("/api/markets?view=markets&page_size=1")).json();
  const id = all.rows[0].market.id;
  const errors = await open(page, `/m/${id}`);
  await expect(page.getByTestId("hero-chance")).toBeVisible();
  await expect(page.getByTestId("gap-sentence")).toContainText("we don't rate bets");
  await expect(page.getByTestId("chance-line")).toHaveText(CHANCE);
  await expect(page.locator("main")).not.toContainText(/That gap is your edge|Great value|Good value/);
  await expect(page.getByTestId("why-value")).toContainText(/Sharp sportsbooks: \d+%|Market price: \d+%/);
  await expect(page.getByTestId("bet-return")).toHaveCount(0);
  expect(errors).toEqual([]);
});
