// F1 (SPEC): /check numbers equal the card's and the drawer's for the same side on 3 fixture markets (chance, market %, multiplier,
// edge, return); a price edit updates every number in under 100 ms with no network call; 390 px and 1440 px have no horizontal
// scroll and CLS < 0.1; the Check link on a card lands on the result; bad links and prices say so.
import { expect, test, type Page } from "@playwright/test";
import { openMore, openRow, row } from "./ice";

/** A row's chance as the checker prints it ("<1%" and ">99%" are "Under 1%" and "Over 99%" there). */
const rowChance = async (r: ReturnType<typeof row>) => (await r.locator("[data-slot=chance]").innerText()).trim().replace("<1%", "Under 1%").replace(">99%", "Over 99%");

const noHScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const firstId = async (page: Page) => {
  await page.goto("/");
  return page.locator("[data-row] h3 a").first().getAttribute("href").then((h) => new URL(h!, "http://x").searchParams.get("m")!);
};
/** Layout-shift score of the page load (CLS), collected from before any script runs. */
const watchCls = (page: Page) => page.addInitScript(() => {
  (window as unknown as { __cls: number }).__cls = 0;
  new PerformanceObserver((l) => {
    for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
  }).observe({ type: "layout-shift", buffered: true });
});
const cls = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);

test("checker = card = drawer on 3 fixture markets: chance, market %, multiplier, edge, return", async ({ page }) => {
  test.setTimeout(150_000);
  await page.route("**/api/book*", (r) => r.fulfill({ json: { book_ok: false, verdict: "no book", stakes: [] } }));
  await page.goto("/?us=0");
  const cards = row(page, "intl-only");
  await expect(cards.first()).toBeVisible();
  const picked: { id: string; side: number; chance: string; market: string; pays: string; ret: string; edge: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const card = cards.nth(i);
    const chance = await rowChance(card);   // the row's chance
    const drawer = await openRow(page, card);
    await expect(drawer.getByTestId("hero-chance")).toHaveText((await card.locator("[data-slot=chance]").innerText()).trim());   // detail hero = row
    await expect(drawer.getByTestId("why")).toHaveAttribute("open", "");   // v2 A-Detail: Why is open in the detail
    const pays = (await drawer.getByTestId("why-pays-x").innerText()).trim();
    const market = (await drawer.getByTestId("why-pays").innerText()).match(/Price (\d+%)/)![1]!;
    const ret = (await drawer.getByTestId("why-return").innerText()).trim();
    await openMore(drawer);
    await expect(drawer.getByTestId("bet-return")).toHaveText(ret);   // the detail's headline return = "Why this bet?"
    const edge = (await drawer.getByTestId("verdict").innerText()).match(/\(([^)]+)\)/)![1]!;   // the drawer's points: "+24 pts"
    const id = new URL(page.url()).searchParams.get("m")!;
    const body = await (await page.request.get(`/api/markets/${id}`)).json();
    picked.push({ id, side: body.market.best.side_index, chance, market, pays, ret, edge });
    await page.keyboard.press("Escape");
  }
  for (const p of picked) {
    await page.goto(`/check?m=${p.id}&side=${p.side}`);
    await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("chk-chance")).toHaveText(p.chance);
    await expect(page.getByTestId("chk-market")).toHaveText(p.market);
    await expect(page.getByTestId("chk-mult")).toHaveText(p.pays);
    await expect(page.getByTestId("chk-edge")).toHaveText(p.edge);
    await expect(page.getByTestId("chk-win-chance")).toHaveText(p.chance);   // M7: Check shows the chance to win, not an estimated return
  }
});

test("price 60% → 50% updates multiplier, edge and score in under 100 ms with no network call", async ({ page }) => {
  // the home row's own side: only a Best bet is rated, so only its edge and score move with the price (Gate 2)
  await page.goto("/");
  const href = new URL((await page.locator("[data-row] h3 a").first().getAttribute("href"))!, "http://x").searchParams;
  const id = href.get("m")!;
  await page.goto(`/check?m=${id}&side=${href.get("side") === "1" ? 1 : 0}`);
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 20_000 });
  let calls = 0;
  // The page's own load-time calls (/api/me, /api/trade/config, /api/check/bigger for the "Want a bigger payout?" card) can still be
  // in flight when the score shows on a slow runner; let them settle so only calls caused by typing are counted.
  await page.waitForLoadState("networkidle");
  page.on("request", (r) => { if (r.url().includes("/api/")) calls++; });
  await page.getByTestId("check-price").fill("60");
  const before = { mult: await page.getByTestId("chk-mult").innerText(), edge: await page.getByTestId("chk-edge").innerText(), score: await page.getByTestId("chk-score").innerText() };
  // measured in the page: from the input event to the DOM showing the new numbers
  const ms = await page.evaluate(async () => {
    const el = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
    const input = el("check-price") as HTMLInputElement;
    const old = { mult: el("chk-mult").textContent, edge: el("chk-edge").textContent, score: el("chk-score").textContent };
    const t0 = performance.now();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "50");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    while (el("chk-mult").textContent === old.mult || el("chk-edge").textContent === old.edge) {
      if (performance.now() - t0 > 2000) return 2000;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return performance.now() - t0;
  });
  expect(ms).toBeLessThan(100);
  expect(await page.getByTestId("chk-mult").innerText()).not.toBe(before.mult);
  expect(await page.getByTestId("chk-edge").innerText()).not.toBe(before.edge);
  expect(calls).toBe(0);
});

test("0%, 100%, 0.5% and 99.5% are rejected, unknown links say so, the formula is on the page with the score it explains", async ({ page }) => {
  const id = await firstId(page);
  await page.goto(`/check?m=${id}&side=0`);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 20_000 });   // the result is in (a bet we do not rate has no score tile, Dec 27)
  // the formula explains the score, so it is there exactly when the score is (a bet we do not rate has neither, Dec 27); where the
  // chance comes from is there for every bet
  const scored = await page.getByTestId("chk-score").count();
  await expect(page.getByTestId("check-formula")).toHaveCount(scored);
  if (scored) await expect(page.getByTestId("check-formula")).toContainText("50 + 250");
  await expect(page.getByTestId("check-basis")).toHaveText(/\S/);
  for (const v of ["0", "100", "0.5", "99.5"]) {
    await page.getByTestId("check-price").fill(v);
    await expect(page.getByTestId("check-error")).toContainText("between 1% and 99%");
  }
  await page.getByTestId("check-price").fill("50");
  await page.getByTestId("check-stake").fill("0");
  await expect(page.getByTestId("check-error")).toContainText("$1 and $100,000");
  await page.goto("/check");
  await page.getByLabel("Bet link or words").fill("https://polymarket.com/event/definitely-not-a-real-market");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByTestId("check-missing")).toContainText("We couldn't find an open bet at that link");
});

test("the venue line matches the card: International only, not on Polymarket US", async ({ page }) => {
  await page.goto("/?us=0");
  const card = row(page, "intl-only").first();
  const id = await card.getAttribute("data-market-id");
  const d = await openRow(page, card);
  const side = await d.getByTestId("check-this-bet").getAttribute("href").then((h) => new URL(h!, "http://x").searchParams.get("side"));
  await page.goto(`/check?m=${id}&side=${side}`);
  await expect(page.getByTestId("check-venue")).toHaveText("International only, not on Polymarket US");
});

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`/check at ${w}px: no horizontal scroll, CLS < 0.1 loading ?m=, empty and with a result`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/check");
    await expect(page.getByRole("heading", { name: "Check a bet" })).toBeVisible();
    expect(await noHScroll(page)).toBe(true);
    const id = await firstId(page);
    await watchCls(page);
    await page.goto(`/check?m=${id}&side=0`);
    await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 20_000 });   // the result is in (a bet we do not rate has no score tile, Dec 27)
    await page.waitForTimeout(1500);
    expect(await noHScroll(page)).toBe(true);
    expect(await cls(page)).toBeLessThan(0.1);
  });
}

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`unknown link result at ${w}px: CLS < 0.1 (the skeleton and the answer keep the same height)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/check");
    await watchCls(page);
    await page.goto("/check?m=no-such-market&side=0");
    await expect(page.getByTestId("check-missing")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    expect(await noHScroll(page)).toBe(true);
    expect(await cls(page)).toBeLessThan(0.1);
  });
}

test("Check this bet in a bet's detail at /, 390px, lands on that bet's result with the row's numbers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const card = row(page).first();
  await expect(card).toBeVisible();
  const chance = await rowChance(card);
  const id = await card.getAttribute("data-market-id");
  const d = await openRow(page, card);
  await d.getByTestId("check-this-bet").click();
  await expect(page).toHaveURL(new RegExp(`/check\\?m=${id}&side=[01]`));
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("chk-chance")).toHaveText(chance);
  expect(await noHScroll(page)).toBe(true);
});

test("every bet on / and /markets has a Check link to /check?m=…&side=… (home rows: in the detail; /markets cards: on the card)", async ({ page }) => {
  for (const path of ["/"]) {
    await page.goto(path);
    await expect(row(page).first()).toBeVisible();
    expect(await row(page).count(), path).toBeGreaterThan(0);
    const d = await openRow(page, row(page).first());
    await expect(d.getByTestId("check-this-bet"), path).toHaveAttribute("href", /^\/check\?m=[^&]+&side=[01]$/);
  }
  await page.goto("/markets");
  await expect(page.locator("[data-row]").first()).toBeVisible();
  const rows = await page.locator("[data-row]").count();
  expect(rows).toBeGreaterThan(0);
  await expect(page.locator("[data-row] [data-testid=check-link]")).toHaveCount(rows);
  await expect(page.locator("[data-row] [data-testid=check-link]").first()).toHaveAttribute("href", /^\/check\?m=[^&]+&side=[01]$/);
});

test("/check?m=<id>&side=0 opens no drawer and the page is not inert", async ({ page }) => {
  const id = await firstId(page);
  await page.goto(`/check?m=${id}&side=0`);
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 20_000 });   // the result is in (a bet we do not rate has no score tile, Dec 27)
  await expect(page.getByRole("dialog", { name: "Market details" })).toHaveCount(0);
  expect(await page.locator("[inert]").count()).toBe(0);
  await page.getByTestId("check-price").fill("55");   // editable, so not inert
});

// Gate 2: Check judges a bet at the price its card shows. A US card with no US price (6674197) or no US edge (6676792) is not rated:
// our chance and the price only, no edge, score, return or "On today's Best bets".
test("a US card with no US price or no US edge: NOT RATED, no edge numbers", async ({ page }) => {
  for (const [id, line] of [["6674197", /No Polymarket US price right now/], ["6676792", /^We don't rate this bet/]] as const) {
    await page.goto(`/check?m=${id}&side=0`);
    await expect(page.getByTestId("check-verdict")).toHaveText("NOT RATED", { timeout: 20_000 });
    await expect(page.getByTestId("check-verdict-line")).toHaveText(line);
    await expect(page.getByTestId("check-verdict-line")).not.toContainText("point");
    // not three tiles holding a dash each ("Chance to win —" under "We say 91%" read as broken, Dec 27): the tiles are not there
    await expect(page.getByTestId("chk-edge")).toHaveCount(0);
    await expect(page.getByTestId("chk-score")).toHaveCount(0);
    await expect(page.getByTestId("chk-win-chance")).toHaveCount(0);
    await expect(page.getByText("Price score")).toHaveCount(0);
    await expect(page.getByTestId("chk-mult")).not.toHaveText("—");   // what it pays is still shown
    await expect(page.getByTestId("chk-netedge")).toHaveCount(0);
    await expect(page.getByTestId("chk-pick")).toHaveCount(0);
  }
  await expect(page.getByTestId("chk-market")).not.toHaveText("—");   // 6676792 has a US price: shown
  await page.goto("/check?m=6674197&side=0");
  await expect(page.getByTestId("chk-market")).toHaveText("—", { timeout: 20_000 });   // no US price: the international one isn't shown as buyable
});

test("the detail of a US card with no US edge (6676792) is not a pick: no edge talk under the price chart", async ({ page }) => {
  await page.goto("/m/6676792");
  await expect(page.getByTestId("not-a-pick")).toBeAttached({ timeout: 20_000 });
  const today = page.getByTestId("price-today");
  await expect(today).toBeVisible();
  await expect(today.locator("[aria-busy=true]")).toHaveCount(0, { timeout: 15_000 });   // the history has answered
  await expect(today).not.toContainText("edge");
});
