// F2 (SPEC): add legs (here by ?m= deep links; "from cards" is added once BetCard has "Add to combo"), see the combined numbers,
// drop the suggested weakest leg with one tap, and see the same-event warning. Fixture data.
import { expect, test, type Page } from "@playwright/test";

type Row = { market: { id: string; event_id: string }; side: { side_index: number } };
async function rows(page: Page): Promise<Row[]> {
  return (await (await page.request.get("/api/markets?limit=60&sort=edge")).json()).rows as Row[];
}
/** Adds one leg the way a card link would: the page reads ?m= and &side= (pushState keeps the legs already added). */
async function addByUrl(page: Page, r: Row) {
  const before = await page.getByTestId("combo-leg").count();
  await page.evaluate(([m, s]) => window.history.pushState(null, "", `/check/combo?m=${m}&side=${s}`), [r.market.id, String(r.side.side_index)]);
  await expect(page.getByTestId("combo-leg")).toHaveCount(before + 1, { timeout: 20_000 });
}

test("3 legs: combined numbers, drop the weakest with one tap, numbers update", async ({ page }) => {
  test.setTimeout(120_000);
  const all = await rows(page);
  const distinct = all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i).slice(0, 3);
  expect(distinct.length).toBe(3);
  await page.goto("/check/combo");
  await expect(page.getByTestId("combo-msg")).toContainText("Add at least two");
  await addByUrl(page, distinct[0]!);
  // a new ?m= is a new page segment, so the checker can render once more while the old copy goes: wait for the one that is left
  await expect(page.getByTestId("combo-msg")).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByTestId("combo-msg")).toContainText("Add at least one more leg");
  await addByUrl(page, distinct[1]!);
  await addByUrl(page, distinct[2]!);
  await expect(page.getByTestId("combo-mult")).toHaveCount(0);   // nothing is scored until the tap
  await page.getByTestId("combo-check-btn").click();
  await expect(page.getByTestId("combo-mult")).toBeVisible();
  const before = { chance: await page.getByTestId("combo-chance").innerText(), mult: await page.getByTestId("combo-mult").innerText() };
  await expect(page.getByTestId("combo-formula")).toContainText("independent");
  await expect(page.getByTestId("combo-same-event")).toHaveCount(0);
  // basis one tap away: each leg's basis, the smallest sample, how pays is computed
  await page.getByTestId("combo-why").locator("summary").click();
  await expect(page.getByTestId("combo-why-pays")).toContainText("×");
  await expect(page.getByTestId("combo-why-sample")).toContainText("similar past bets");
  await expect(page.getByTestId("combo-why-leg")).toHaveCount(3);
  await expect(page.getByTestId("combo-why-leg").first()).toContainText(/similar past bets in/);
  const drop = page.getByTestId("combo-drop");
  if (await drop.count()) {
    await drop.getByRole("button", { name: "Drop that leg" }).click();
    await expect(page.getByTestId("combo-leg")).toHaveCount(2);
    await expect(page.getByTestId("combo-mult")).not.toHaveText(before.mult);
  } else {
    // no leg is worth dropping on this data: removing one by hand still updates the numbers
    await page.getByRole("button", { name: /^Remove / }).first().click();
    await expect(page.getByTestId("combo-leg")).toHaveCount(2);
    await expect(page.getByTestId("combo-chance")).not.toHaveText(before.chance);
  }
});

test("a 2nd leg from the same event shows the same-event warning; a duplicate is refused", async ({ page }) => {
  const all = await rows(page);
  const byEvent = new Map<string, Row[]>();
  for (const r of all) byEvent.set(r.market.event_id, [...(byEvent.get(r.market.event_id) ?? []), r]);
  const pair = [...byEvent.values()].find((l) => new Set(l.map((r) => r.market.id)).size >= 2);
  test.skip(!pair, "fixture has no event with two markets in the list");
  const [a, b] = [...new Map(pair!.map((r) => [r.market.id, r])).values()];
  await page.goto("/check/combo");
  await addByUrl(page, a!);
  await addByUrl(page, b!);
  await page.getByTestId("combo-check-btn").click();
  await expect(page.getByTestId("combo-same-event")).toContainText("move together");
  // wait for the score to land first: a URL change while "Scoring your combo…" is in flight re-renders the page with a second checker
  // still on screen, and the old one's note matched too (Dec 8, #253 CI: two combo-note elements)
  await expect(page.getByTestId("combo-note")).not.toHaveText(/Scoring your combo|Looking it up/, { timeout: 30_000 });
  await page.evaluate(([m, s]) => window.history.pushState(null, "", `/check/combo?m=${m}&side=${s}&x=1`), [a!.market.id, String(a!.side.side_index)]);
  await expect(page.getByTestId("combo-note")).toContainText("already in your combo");
  await expect(page.getByTestId("combo-leg")).toHaveCount(2);
});

test("/check/combo at 390px: no horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/check/combo");
  await expect(page.getByRole("heading", { name: "Combo checker" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

// F2 review: legs that arrive after a lookup slower than 500 ms (so not "after input") must not shift the page: CLS < 0.1 at 390.
test("legs arriving after a slow lookup keep CLS < 0.1 at 390 and 1440", async ({ page }) => {
  test.setTimeout(120_000);
  const all = await rows(page);
  const distinct = all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i).slice(0, 2);
  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/check/leg", async (route) => { await new Promise((r) => setTimeout(r, 800)); await route.continue(); });
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/check/combo");
    await expect(page.getByRole("heading", { name: "Combo checker" })).toBeVisible();
    for (const r of distinct) await addByUrl(page, r);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls), `CLS at ${w}`).toBeLessThan(0.1);
    await page.unroute("**/api/check/leg");
    await page.evaluate(() => sessionStorage.clear());   // T-wt3: legs are kept per tab; the next size starts empty
  }
});
