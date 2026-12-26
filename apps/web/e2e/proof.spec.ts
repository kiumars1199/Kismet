// T-290 / T-hon1: the proof line is the live record, with its basis on hover. The backtest return is not quoted beside
// it: it bought at mid prices nobody could get (Results keeps the backtest, under its caveat).
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openMore, openRow } from "./ice";

const SCAN_S: number = JSON.parse(readFileSync("test/fixtures/flags.json", "utf8")).meta.scanned_at;   // the fixtures are one old scan: the legs close against the browser clock

// UI v2: the one-screen /results has no proof line; the full record behind "See every graded pick" carries it
for (const path of ["/results/all", "/pricing"]) {   // Dec 7: /about is the plain explainer, no proof line
  test(`${path}: the live record, no test return`, async ({ page }) => {
    await page.goto(path);
    if (path === "/pricing") await page.getByTestId("proof-details").locator("summary").click();
    const line = page.getByTestId("proof-line");
    await expect(line.getByTestId("proof-live")).toContainText(/^Live/);
    await expect(line.getByTestId("proof-test")).toHaveCount(0);
    await expect(line).toHaveAttribute("title", /^Live: every bet is logged/);
    if (path === "/results/all") await expect(page.getByTestId("backtest-caveat")).toHaveText("Our backtest used prices you couldn't actually get; the live record below is the real one.");
  });
}

// Marc #4/#48: FAQ answers agree with each other and with the account page.
test("FAQ: cancel names the account button and links to it; no 'same numbers'; hit rate vs profit agree", async ({ page }) => {
  await page.goto("/pricing");
  const cancel = page.locator("details", { hasText: "Can I cancel any time?" });
  await cancel.locator("summary").click();
  await expect(cancel).toContainText("Manage billing or cancel");
  await expect(cancel.getByRole("link", { name: "account page" })).toHaveAttribute("href", "/account");
  for (const path of ["/pricing", "/about", "/terms", "/disclaimer", "/"]) {
    const html = await (await page.request.get(path)).text();
    expect(html, path).not.toMatch(/Everyone sees the same numbers/);
    expect(html, path).not.toMatch(/should cover the losses/);
  }
});

// T-302: Best bets has no stat tiles now (plain page, docs/OVERHAUL.md §B); the test return never shows there without
// the live record, and the page links to the full record.
test("Best bets: no test return without its live record; one link to the track record", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("avg return in testing")).toHaveCount(0);
  await page.getByRole("link", { name: "See how we track results" }).click();
  await expect(page).toHaveURL(/\/results$/);
});

test("drawer: the backtest caveat, then the live record", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-row] h3 a").first().click();
  const drawer = page.getByRole("dialog", { name: "Market details" });
  await openMore(drawer);   // v2 A-Detail: the category record sits under "More numbers"
  await expect(drawer.getByTestId("tested-line")).toContainText("Our backtest used prices you couldn't actually get");
  await expect(drawer.getByTestId("drawer-live")).toContainText(/^Live/);
});

test("group records with no live counterpart say so: lower-confidence band and combos", async ({ page }) => {
  await page.goto("/?x0=10&us=0");
  const d = await openRow(page, page.locator("[data-tier=edge]").filter({ hasText: "Harbor City" }).first());
  await expect(d.getByTestId("why")).toHaveAttribute("open", "");   // v2 A-Detail: Why is open in the detail
  await expect(d.getByTestId("why").getByTestId("band-record")).toHaveCount(0);   // review round 2 (Dec 2): the tested-band line is gone (return claims are banned)
  await expect(d.getByTestId("why").getByTestId("band-live")).toHaveCount(0);   // M2b: a bet that isn't a pick shows its chance line, not our record or estimate
  // the Parlay page's Details (one tap, once a bet is picked) say there is no live record for combos
  await page.clock.setFixedTime(SCAN_S * 1000);
  await page.goto("/combos");
  await page.evaluate(() => localStorage.removeItem("me-combo-v1"));
  await page.reload();
  await page.getByTestId("parlay-add").first().click();
  await page.getByTestId("parlay-details").locator("summary").click();
  await expect(page.getByText("No live record for parlays yet: the live record tracks single bets only.").first()).toBeVisible();
});

// T-95e review: Escape on the proof help closes the help, not the drawer behind it.
for (const { w, h } of [{ w: 390, h: 844 }, { w: 1440, h: 900 }]) {
  test(`drawer at ${w}px: Enter opens the track-record help, Escape closes only the help`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await page.locator("[data-row] h3 a").first().click();
    const drawer = page.getByRole("dialog", { name: "Market details" });
    await openMore(drawer);   // v2 A-Detail: the record sits under "More numbers"
    const live = drawer.getByTestId("proof-live");
    await expect(live).toBeVisible();
    expect((await live.boundingBox())!.height, "the Live record trigger is a 44 px target in the detail too").toBeGreaterThanOrEqual(44);
    await live.focus();
    await page.keyboard.press("Enter");
    await expect(drawer.getByTestId("proof-help")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer.getByTestId("proof-help")).toBeHidden();
    await expect(drawer).toBeVisible();   // the drawer stays open
    await expect(live).toBeFocused();
    await page.keyboard.press("Escape");   // with the help closed, Escape closes the drawer as before
    await expect(drawer).toHaveCount(0);
  });
}
