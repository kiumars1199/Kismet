// T-wt3 (walk-through 3): the combo checker has a way in for everyone, and its copy and layout are tidy. Fixture data, demo server.
import { expect, test, type Page } from "@playwright/test";
import { asFree } from "./as-free";

type Row = { market: { id: string; event_id: string }; side: { side_index: number } };
const rows = async (page: Page): Promise<Row[]> => (await (await page.request.get("/api/markets?limit=60&sort=edge")).json()).rows as Row[];
const distinctEvents = (all: Row[], n: number) => all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i).slice(0, n);
const addByUrl = async (page: Page, r: Row) => {
  const before = await page.getByTestId("combo-leg").count();
  await page.goto(`/check/combo?m=${encodeURIComponent(r.market.id)}&side=${r.side.side_index}`);
  await expect(page.getByTestId("combo-leg")).toHaveCount(before + 1, { timeout: 20_000 });
};
const SIZES = [["390", { width: 390, height: 844 }], ["1440", { width: 1440, height: 900 }]] as const;

for (const [name, size] of SIZES) {
  test(`/check has a "Check a parlay" link to /check/combo at ${name}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/check");
    const link = page.locator("main").getByRole("link", { name: "Check a parlay" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/check/combo");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(/\/check\/combo$/);
    await expect(page.getByRole("heading", { name: "Parlay checker" })).toBeVisible();
  });

  test(`the drawer and /m have "Add to parlay checker" (opens /check/combo with the leg) at ${name}px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.locator("[data-row] h3 a").first().click();
    const dialog = page.getByRole("dialog", { name: "Market details" });
    const link = dialog.getByRole("link", { name: "Add to parlay checker" });
    await expect(link).toBeVisible();
    const href = (await link.getAttribute("href"))!;
    expect(href).toMatch(/^\/check\/combo\?m=[^&]+&side=[01]$/);
    const id = new URL(href, "http://x").searchParams.get("m")!;
    await link.click();
    await expect(page).toHaveURL(/\/check\/combo\?(m|legs)=/);
    await expect(page.getByTestId("combo-leg")).toHaveCount(1, { timeout: 20_000 });
    await page.goto(`/m/${id}`);
    await expect(page.getByRole("link", { name: "Add to parlay checker" })).toHaveAttribute("href", href);
  });
}

test("legs already chosen are kept when another bet is added from its drawer or page", async ({ page }) => {
  const [a, b] = distinctEvents(await rows(page), 2);
  await page.goto(`/check/combo?m=${a!.market.id}&side=${a!.side.side_index}`);
  await expect(page.getByTestId("combo-leg")).toHaveCount(1, { timeout: 20_000 });
  await page.goto(`/m/${b!.market.id}`);
  await page.getByRole("link", { name: "Add to parlay checker" }).click();
  await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 20_000 });
  await page.reload();
  await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 20_000 });   // survives a reload in the same tab
});

test("same-event legs: no score ('—'), the formula line says why, chance and pays stay", async ({ page }) => {
  await asFree(page);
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
  await expect(page.getByTestId("combo-score")).toHaveText("—");
  await expect(page.getByTestId("combo-formula")).toContainText("Not scored: bets from the same event");
  await expect(page.getByTestId("combo-chance")).not.toHaveText("—");
  await expect(page.getByTestId("combo-mult")).not.toHaveText("—");
  // the event name in the warning is the clean one
  expect(await page.getByTestId("combo-same-event").innerText()).not.toMatch(/more markets/i);
});

test("different events still get a score", async ({ page }) => {
  await asFree(page);
  const [a, b] = distinctEvents(await rows(page), 2);
  await page.goto("/check/combo");
  await addByUrl(page, a!);
  await addByUrl(page, b!);
  await page.getByTestId("combo-check-btn").click();
  await expect(page.getByTestId("combo-score")).toHaveText(/^\d+$/);
  await expect(page.getByTestId("combo-formula")).not.toContainText("Not scored");
});

test("Why these numbers?: each leg's basis is the drawer's plain wording, not the model code", async ({ page }) => {
  await asFree(page);
  const [a, b] = distinctEvents(await rows(page), 2);
  await page.goto("/check/combo");
  await addByUrl(page, a!);
  await addByUrl(page, b!);
  await page.getByTestId("combo-check-btn").click();
  await page.getByTestId("combo-why").locator("summary").click();
  const legs = page.getByTestId("combo-why-leg");
  await expect(legs).toHaveCount(2);
  for (const t of await legs.allInnerTexts()) {
    expect(t).toMatch(/(about \d+|over a thousand) similar past bets in /);
    expect(t).not.toMatch(/eff\. samples|Model:|level\)/);
  }
});

test("search hits are a dropdown over the page: the legs and the result below do not move", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/check/combo");
  const legs = page.getByTestId("combo-legs");
  await expect(legs).toHaveCount(1, { timeout: 20_000 });   // one checker on the page (boundingBox() does not wait; the empty list is 0px tall, so not "visible")
  await expect(page.locator("[data-combo-pending]")).toHaveCount(0, { timeout: 20_000 });   // this tab's legs are in: the region has its final place
  const top = () => legs.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);   // boundingBox() is null for a 0px-tall (empty) list
  const before = await top();
  await page.getByLabel("Add a bet by link or words").fill("Denmark");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const hits = page.getByTestId("combo-hits");
  await expect(hits).toBeVisible({ timeout: 20_000 });
  expect(await hits.evaluate((el) => getComputedStyle(el).position)).toBe("absolute");
  expect(await top()).toBe(before);
  await page.keyboard.press("Escape");
  await expect(hits).toHaveCount(0);
});

// Review of #89: the empty state is compact (no big empty box for 0 or 1 legs), the tall result slot is held from the 1st leg on
// by the region around legs and result (so the page below never moves), and adding the 2nd leg and scoring each shift under 0.02.
for (const [name, size] of SIZES) {
  test(`the empty parlay checker is compact, and the 2nd leg and the scoring each shift the page < 0.02 at ${name}px`, async ({ page }) => {
    await asFree(page);
    await page.setViewportSize(size);
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    });
    const cls = () => page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    const legs = distinctEvents(await rows(page), 2);
    await page.goto("/check/combo");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/check/combo");
    await expect(page.getByTestId("combo-msg")).toBeVisible();
    const empty = await page.evaluate(() => ({ result: document.querySelector("section[aria-label='Parlay result']")!.getBoundingClientRect().height, legs: document.querySelector("[data-testid=combo-legs]")!.getBoundingClientRect().height }));
    console.log(`empty state at ${name}px: result ${empty.result}px, legs list ${empty.legs}px`);
    expect(empty.result).toBeLessThan(200);
    expect(empty.legs).toBeLessThan(20);
    await addByUrl(page, legs[0]!);
    await page.waitForTimeout(600);
    const afterFirst = await cls();
    await addByUrl(page, legs[1]!);
    await page.waitForTimeout(800);
    const second = (await cls()) - afterFirst;
    await page.getByTestId("combo-check-btn").click();
    await expect(page.getByTestId("combo-score")).toBeVisible();
    await page.waitForTimeout(800);
    const scoring = (await cls()) - afterFirst - second;
    console.log(`combo CLS at ${name}px: 2nd leg ${second.toFixed(4)}, scoring ${scoring.toFixed(4)}`);
    expect(second).toBeLessThan(0.02);
    expect(scoring).toBeLessThan(0.02);
  });
}

test("on Premium the tray button says 'Add to parlay' and the checker link stays beside it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("[data-row] h3 a").first().click();
  const dialog = page.getByRole("dialog", { name: "Market details" });
  await expect(dialog.getByRole("button", { name: /^Add to parlay/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /combo/i })).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "Add to parlay checker" })).toBeVisible();
});

// Dec 8: 3 tabs, Today · Parlay · My bets, in the top bar from 1024 px; the current one in Ice. Check a bet is no tab.
test("the desktop nav is the 3 tabs at 1440px; Today is current on /, Parlay on /combos", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  const order = (await nav.getByRole("link").allInnerTexts()).map((t) => t.trim());
  expect(order).toEqual(["Today", "Parlay", "My bets"]);
  await expect(nav.getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Parlay" }).click();
  await expect(page).toHaveURL(/\/combos$/);
  const current = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Parlay" });
  await expect(current).toHaveAttribute("aria-current", "page");
  await expect.poll(() => current.evaluate((a) => getComputedStyle(a).color)).toBe("rgb(140, 203, 255)");   // Ice (after the colour transition)
  await expect(page.getByTestId("parlay-checks").getByRole("link", { name: /Check a bet/ })).toHaveAttribute("href", "/check");
  await expect(page.getByTestId("parlay-checks").getByRole("link", { name: /Check a parlay/ })).toHaveAttribute("href", "/check/combo");
});

// Review of #92 (T-89c): the first leg (a ?m= link, or legs kept from this tab) must not move the page: the legs list holds its height
// from the first paint when the server already knows a leg is coming, not after hydration. Each step < 0.02 at 390 and 1440,
// five fresh runs each, so one borderline run cannot pass.
const watchCls = () => {
  const w = window as unknown as { __cls: number };
  w.__cls = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
};
for (const [name, size] of SIZES) {
  test(`first leg, 2nd leg and scoring each shift the page < 0.02 at ${name}px (5 fresh runs)`, async ({ browser, page: seed }) => {
    test.setTimeout(240_000);
    const [a, b] = distinctEvents(await rows(seed), 2);
    const worst = { first: 0, second: 0, scoring: 0 };
    for (let run = 0; run < 5; run++) {
      const ctx = await browser.newContext({ viewport: size, baseURL: test.info().project.use.baseURL });
      const page = await ctx.newPage();
      await asFree(page);
      await page.route("**/api/check/leg", async (r) => { await new Promise((ok) => setTimeout(ok, 700)); await r.continue(); });   // a slow lookup
      await page.addInitScript(watchCls);
      const cls = () => page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      await page.goto(`/check/combo?m=${a!.market.id}&side=${a!.side.side_index}`);
      await expect(page.getByTestId("combo-leg")).toHaveCount(1, { timeout: 20_000 });
      await page.waitForTimeout(700);
      const first = await cls();
      await page.goto(`/check/combo?m=${b!.market.id}&side=${b!.side.side_index}`);   // the 1st leg comes back from this tab, the 2nd from the link
      await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 20_000 });
      await page.waitForTimeout(700);
      const second = await cls();   // a fresh page load: its own total
      const before = second;
      await page.getByTestId("combo-check-btn").click();
      await expect(page.getByTestId("combo-score")).toBeVisible();
      await page.waitForTimeout(700);
      const scoring = (await cls()) - before;
      worst.first = Math.max(worst.first, first); worst.second = Math.max(worst.second, second); worst.scoring = Math.max(worst.scoring, scoring);
      await ctx.close();
    }
    console.log(`T-89c CLS at ${name}px, worst of 5: first leg ${worst.first.toFixed(4)}, 2nd leg ${worst.second.toFixed(4)}, scoring ${worst.scoring.toFixed(4)}`);
    expect(worst.first).toBeLessThan(0.02);
    expect(worst.second).toBeLessThan(0.02);
    expect(worst.scoring).toBeLessThan(0.02);
  });
}

test("the bets rule ('2 bets or more') is said once on /check/combo (not in the subtitle or the empty card as well)", async ({ page }) => {
  await page.goto("/check/combo");
  await expect(page.getByTestId("combo-msg")).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text.match(/2 bets or more/g) ?? []).toHaveLength(1);
  expect(text).not.toMatch(/2 to 10/);   // the old flat 10-leg cap is gone: legs depend on the plan (Free 3, Pro 4, Premium no limit)
});

test("the phone tab bar is the 3 tabs; on /check/combo none is current (the footer has 'Check a parlay')", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/check/combo");
  const bar = page.getByRole("navigation", { name: "Main" });
  expect((await bar.getByRole("link").allInnerTexts()).map((t) => t.trim())).toEqual(["Today", "Parlay", "My bets"]);
  await expect(bar.locator("[aria-current=page]")).toHaveCount(0);
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Check a parlay" })).toHaveAttribute("href", "/check/combo");
});

// Review of #96: legs live in this tab's sessionStorage. A second tab opened after the first built legs starts clean: no reserved
// blank space for legs it does not have, and it does not disturb the first tab's legs.
for (const [name, size] of SIZES) {
  test(`a new tab on /check/combo is the clean empty state while another tab holds legs, at ${name}px`, async ({ context, page }) => {
    await page.setViewportSize(size);
    const [a, b] = distinctEvents(await rows(page), 2);
    await page.goto(`/check/combo?m=${a!.market.id}&side=${a!.side.side_index}`);
    await expect(page.getByTestId("combo-leg")).toHaveCount(1, { timeout: 20_000 });
    await page.goto(`/check/combo?m=${b!.market.id}&side=${b!.side.side_index}`);
    await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 20_000 });
    const second = await context.newPage();
    await second.setViewportSize(size);
    await second.goto("/check/combo");
    await expect(second.getByTestId("combo-msg")).toBeVisible();
    const m = await second.evaluate(() => ({ legs: document.querySelector("[data-testid=combo-legs]")!.getBoundingClientRect().height, result: document.querySelector("section[aria-label='Parlay result']")!.getBoundingClientRect().height }));
    console.log(`new tab at ${name}px: legs list ${m.legs}px, result ${m.result}px`);
    expect(m.legs).toBeLessThan(20);
    expect(m.result).toBeLessThan(200);
    expect(await second.getByTestId("combo-leg").count()).toBe(0);
    await second.close();
    await page.reload();   // the first tab still has its two legs
    await expect(page.getByTestId("combo-leg")).toHaveCount(2, { timeout: 20_000 });
  });
}
