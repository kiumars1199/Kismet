// T-302 (docs/OVERHAUL.md §B, §G1, §G2) in UI v2 (docs/design/ui-v2 Main, A-Detail): the plain-language Best bets rows and page, in
// a real browser.
//
// Slot rule, as checked here: on a row, every visible text node sits inside an element carrying data-slot, and a row has at most
// 6 distinct slots (top, chance, caption, title, side, pays). The bet button, risk note, state note and "Why this bet?" are in the
// bet detail. A text node counts as visible when its element has a non-zero box and is not visibility:hidden.
import { expect, test, type Page } from "@playwright/test";
import { bannedHits, readableText } from "../lib/banned";
import { betsText } from "../lib/ice-home";
import { closeDetail, openMore, openRow, row } from "./ice";

type Probe = { id: string; venue: string; slots: string[]; loose: string[] };
const probe = (page: Page) =>
  page.locator("article[data-testid=bet-card]").evaluateAll((cards) =>
    cards.map((card) => {
      const slots = new Set<string>();
      const loose: string[] = [];
      const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const t = n.textContent?.trim();
        const el = n.parentElement!;
        if (!t) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
        if (el.closest("[data-testid=venue-button], [data-testid=risk-note], [data-testid=intl-only]")) continue;   // step 7: the card's bet button, risk note and international-only note sit outside the slots, as on the Kalshi card
        const slot = el.closest("[data-slot]");
        if (slot) slots.add(slot.getAttribute("data-slot")!);
        else loose.push(t);
      }
      return { id: card.getAttribute("data-market-id")!, venue: card.getAttribute("data-venue")!, slots: [...slots], loose };
    }));

test("every row: at most 6 slots, no loose text; the detail's 'Why this bet?' starts with the payout line", async ({ page }) => {
  for (const url of ["/", "/?us=0"]) {
    await page.goto(url);
    await expect(page.locator("article[data-testid=bet-card]").first()).toBeVisible();
    const cards: Probe[] = await probe(page);
    expect(cards.length, url).toBeGreaterThan(4);
    for (const c of cards) {
      expect(c.loose, `${url} ${c.id}`).toEqual([]);
      expect(c.slots.length, `${url} ${c.id}: ${c.slots}`).toBeLessThanOrEqual(6);
    }
  }
  const first = row(page).first();
  await expect(first.locator("[data-slot=pays]")).toHaveText(/^[\d.]+x$/);   // the row's payout (was card-money "Pays 1.4x")
  const d = await openRow(page, first);
  await expect(d.getByTestId("why")).toHaveAttribute("open", "");   // v2 A-Detail: Why is open in the detail
  const back = d.getByTestId("why-back");
  await expect(back.locator("p")).toHaveText(/^If it wins you get \$[\d,.]+ back \(\$10 \+ \$[\d,.]+\)$/);
  // the amount is the user's: typing $25 reprices the line
  await back.getByLabel(/If you bet/).fill("25");
  await expect(back.locator("p")).toHaveText(/^If it wins you get \$[\d,.]+ back \(\$25 \+ \$[\d,.]+\)$/);
  await expect(page.locator("main")).not.toContainText(/\bTo win\b/);
});

test("venue: a US quote gets 'Bet on Polymarket US' to its US link; us null gets no primary button (in the bet detail)", async ({ page, request }) => {
  const { rows } = await (await request.get("/api/flags?us=0&ps=200&g=0")).json();
  const us = new Map<string, { url: string } | null>(rows.map((r: { market: { id: string; us: { url: string } | null } }) => [r.market.id, r.market.us]));
  await page.goto("/?us=0&g=0&ps=50");
  await expect(row(page).first()).toBeVisible();
  const cards = await row(page).evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-market-id")!, venue: e.getAttribute("data-venue"), buttons: e.querySelectorAll("[data-testid=venue-button]").length })));
  let onUs = 0, off = 0;
  for (const c of cards) {   // step 7: the rows carry the venue kind; an international-only bet has no bet button, any other has at most one
    const q = us.get(c.id);
    expect(c.buttons, c.id).toBeLessThanOrEqual(1);
    if (c.venue === "intl-only") expect(c.buttons, c.id).toBe(0);
    if (q) { onUs++; expect(c.venue, c.id).toBe("us"); }
    else if (q === null) { off++; expect(c.venue, c.id).toBe("intl-only"); }
  }
  expect(onUs).toBeGreaterThan(0);
  expect(off).toBeGreaterThan(0);
  // the detail of a US-listed bet: one button, to its US link
  const usRow = row(page, "us").first();
  const usQuote = us.get((await usRow.getAttribute("data-market-id"))!)!;
  const dUs = await openRow(page, usRow);
  const buttons = await dUs.getByTestId("venue-button").evaluateAll((bs) => bs.map((b) => ({ href: b.getAttribute("href"), text: b.textContent?.trim() })));
  expect(buttons).toEqual([{ href: usQuote.url, text: expect.stringMatching(/^Bet .+ on Polymarket US$/) }]);   // v2: "Bet <side> on <venue>"
  for (const b of buttons) expect(b.href).not.toMatch(/^https:\/\/(www\.)?polymarket\.com/);
  await closeDetail(page);
  // the detail of an international-only bet: no button; the label; the international link inside "Why this bet?", with the warning
  const intl = await openRow(page, row(page, "intl-only").first());
  await expect(intl.getByTestId("venue-button")).toHaveCount(0);
  await expect(intl.getByTestId("intl-only")).toHaveText("International only, not on Polymarket US");
  await expect(intl.getByTestId("why")).toHaveAttribute("open", "");   // v2 A-Detail: Why is open in the detail
  await expect(intl.getByTestId("why-intl")).toContainText("Not available to US residents");
  await expect(intl.getByTestId("why-intl").getByRole("link", { name: "Open on international Polymarket" })).toHaveAttribute("href", /polymarket\.com/);
});

test("/ reads plainly: no banned words; Best bets with the three payout tabs", async ({ page, request }) => {
  for (const path of ["/"]) {
    const html = await (await request.get(path)).text();
    expect(bannedHits(readableText(html)), path).toEqual([]);
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
  await expect(page.getByRole("tab")).toHaveText([/^1\.1–1\.5x/, /^1\.5–3x/, /^3x\+/]);
  await expect(page.getByTestId("big-payouts")).toHaveCount(0);
  await expect(page.getByTestId("more-edge")).toHaveCount(0);
  // the filter sheet's words are not on the page until it opens
  expect(await page.locator("dialog[aria-label=Filters]").innerText()).not.toContain("Min price gap");
});

test("'On Polymarket US' is off by default (owner, Dec 1); turning it on narrows to US bets, and Apply keeps it off", async ({ page, request }) => {
  const q = "x0=1.1&x1=1.5&s=win_prob.desc&bt=1";   // the home's own query: tier best at the shown price (bt=1)
  const off = await (await request.get(`/api/flags?${q}`)).json();
  const on = await (await request.get(`/api/flags?us=1&${q}`)).json();
  expect(off.total).toBeGreaterThan(on.total);
  await page.goto("/");
  const tab = page.getByRole("tab", { name: /^1\.1–1\.5x/ });   // v2: the count is on the range tab (was in the h1)
  await expect(tab).toContainText(betsText(off.total));
  await expect(page.getByTestId("us-chip")).toHaveCount(0);   // Today: it is inside the one Filters sheet
  const sheet = await openFilters(page);
  const chip = sheet.getByTestId("us-chip");
  await expect(chip).toHaveText("On Polymarket US");
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await chip.click();
  await expect(page).toHaveURL(/[?&]us=1/);
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(tab).toContainText(betsText(on.total));
  for (const v of await page.locator("article[data-testid=bet-card]").evaluateAll((els) => els.map((e) => e.getAttribute("data-venue")))) expect(v).toBe("us");
});

// Mark's filter bar (Nov 20): Multiplier · Date apply together on Apply; the count and the one Sort sit under it. It is always open,
// under the payout tabs and sport chips and above the list (owner, Dec 4). The sport is the chips' alone (the "More" chip opens the
// rest; owner, Dec 5), so there is no Sport or topic dropdown.
const chipRow = (page: Page) => page.getByRole("group", { name: "Sport" });
const moreSport = async (page: Page, id: string) => {
  const more = page.getByTestId("chip-more");
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await page.getByTestId(`more-${id}`).click();
};
const openFilters = async (page: Page) => { await page.getByTestId("filters-button").click(); const sheet = page.getByRole("dialog", { name: "Filters" }); await expect(sheet).toBeVisible(); return sheet; };
test("filter bar: sport chip, multiplier and date land in the URL, and stay after a reload", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");   // hydrated: the selects' handlers are attached
  await expect(page.getByTestId("bar-apply")).toHaveCount(0);   // Today: no Apply button, every choice applies at once
  await expect(page.getByTestId("filters-button")).toHaveText("Filters");   // nothing on: no count
  await moreSport(page, "sports.soccer");
  await expect(page).toHaveURL(/t=sports\.soccer/);
  const bar = await openFilters(page);
  await expect(bar.getByTestId("bar-sport")).toHaveCount(0);   // one place for the sport: the chips
  await bar.getByTestId("bar-mult").selectOption("1.5-2");
  await expect(page).toHaveURL(/x0=1\.5/);
  await expect(page).toHaveURL(/x1=2/);
  await bar.getByTestId("bar-date").selectOption("week");
  await expect(page).toHaveURL(/ct=\d+/);
  await expect(page).toHaveURL(/t=sports\.soccer/);   // the sheet leaves the chosen sport alone
  await expect(bar.getByTestId("us-chip")).toHaveAttribute("aria-pressed", "false");   // owner, Dec 1: it never turns "On Polymarket US" on
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("filters-button")).toHaveText("Filters (2)");
  await expect(page.getByTestId("filters-clear")).toBeVisible();
  // the bar shows them, so no duplicate pills
  await expect(page.getByLabel("Applied filters").getByRole("link", { name: /Closes|Pays|Soccer/ })).toHaveCount(0);
  await page.reload();
  await expect(chipRow(page).getByRole("button", { name: "Soccer", pressed: true })).toBeVisible();
  const again = await openFilters(page);
  await expect(again.getByTestId("bar-mult")).toHaveValue("1.5-2");
  await expect(again.getByTestId("bar-date")).toHaveValue("week");
  await expect(page.getByTestId("bar-count")).toContainText(/\d+ bets?/);
});

test("filter bar: every sport and topic is reachable from the More chip, and dates can be picked as a range (Marc, Nov 22)", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("chip-more").click();
  for (const v of ["sports.tennis", "sports.cricket", "politics", "finance.stocks", "culture"]) await expect(page.getByTestId(`more-${v}`)).toBeVisible();
  const bar = await openFilters(page);
  await bar.getByTestId("bar-date").selectOption("custom");
  await bar.getByTestId("bar-from").fill("2026-11-20");
  await expect(page).toHaveURL(/cf=\d+/);
  await bar.getByTestId("bar-to").fill("2026-11-23");
  await expect(page).toHaveURL(/ct=\d+/);
  await page.reload();
  const again = await openFilters(page);
  await expect(again.getByTestId("bar-date")).toHaveValue("custom");
  await expect(again.getByTestId("bar-from")).toHaveValue("2026-11-20");
  await expect(again.getByTestId("bar-to")).toHaveValue("2026-11-23");
});

test("sort menu changes the order in the URL", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await openFilters(page);
  await page.getByTestId("bar-sort").selectOption("pays");
  await expect(page).toHaveURL(/pays/);
  // it is the only sort control (the second one above the list is gone, owner Dec 5)
  await expect(page.getByTestId("bar-sort")).toHaveValue("pays");
  await expect(page.getByTestId("ice-sort")).toHaveCount(0);
  await expect(page.getByLabel("Sort bets by")).toHaveCount(0);
});

test("a filter set outside the bar keeps its removable pill", async ({ page }) => {
  await page.goto("/?wp=0.6");
  await expect(page.getByRole("link", { name: /^Remove filter: Chance ≥ 60/ })).toBeVisible();
});

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`tap targets at ${w}px: chips and controls 44px, bet button 48px full width on phones`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await expect(page.locator("article[data-testid=bet-card]").first()).toBeVisible();
    const small = await page.evaluate(() => {
      const sel = [
        "[data-testid=filters-button]", "[data-testid=filters-clear]", "article[data-testid=bet-card]",   // the row's title link stretches over the whole row (::after), so the row is the target
        "[role=tab]", "[aria-label=Sport] button", "[aria-label='Applied filters'] a",
      ].join(",");
      return [...document.querySelectorAll<HTMLElement>(sel)]
        .map((e) => ({ t: (e.textContent ?? "").trim().slice(0, 40), h: e.getBoundingClientRect().height }))
        .filter((x) => x.h > 0 && x.h < 44);
    });
    expect(small).toEqual([]);
    // the bet button is in the bet detail now
    const d = await openRow(page, row(page, "us").first());
    const btn = await d.getByTestId("venue-button").boundingBox();
    if (w < 640) {
      const box = await d.boundingBox();
      expect(btn!.height).toBeGreaterThanOrEqual(48);
      expect(btn!.width).toBeGreaterThan(box!.width - 60);   // full width inside the detail's padding
    } else expect(btn!.height).toBeGreaterThanOrEqual(44);
  });
}

// QA-B (Marc #55): at 390×844 a row has at most 6 slots, no slot is wider than its row, and the page has no sideways scroll. The
// one return figure is in the bet detail: "Why this bet?" and the headline under "More numbers" say the same.
test("390×844: rows hold 6 slots and nothing overflows; one return figure in the detail", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of ["/", "/?us=0"]) {
    await page.goto(url);
    await expect(page.locator("article[data-testid=bet-card]").first()).toBeVisible();
    for (const c of await probe(page)) expect(c.slots.length, `${url} ${c.id}`).toBeLessThanOrEqual(6);
    const over = await page.evaluate(() => {
      const bad: string[] = [];
      if (document.documentElement.scrollWidth > window.innerWidth) bad.push(`page ${document.documentElement.scrollWidth}`);
      for (const card of document.querySelectorAll("article[data-testid=bet-card]")) {
        const cr = card.getBoundingClientRect();
        for (const el of card.querySelectorAll("[data-slot]")) {
          const r = el.getBoundingClientRect();
          if (r.width && (r.right > cr.right + 1 || r.left < cr.left - 1)) bad.push(`${card.getAttribute("data-market-id")} ${el.getAttribute("data-slot")}`);
        }
      }
      return bad;
    });
    expect(over, url).toEqual([]);
  }
  const d = await openRow(page, row(page).first());
  await expect(d.getByTestId("why")).toHaveAttribute("open", "");   // v2 A-Detail: Why is open in the detail
  const ret = (await d.getByTestId("why-return").innerText()).trim();
  await openMore(d);
  await expect(d.getByTestId("bet-return")).toHaveText(ret);
});

test("390x844: with one sort and one sport place, the first bet row sits higher on the first screen (owner, Dec 5)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const first = page.locator("article[data-testid=bet-card]").first();
  await expect(first).toBeVisible();
  const box = (await first.boundingBox())!;
  // guard, not a target: the fixture scan is old, so its stale-price banner is in this number (the row begins near 812 px with it)
  expect(box.y, "the first row begins higher on the first screen").toBeLessThan(830);
  await expect(page.getByTestId("bar-sort")).toHaveCount(0);   // Today: the sort is inside the Filters sheet
  await expect(page.getByTestId("ice-sort")).toHaveCount(0);
  await expect(page.getByTestId("bar-sport")).toHaveCount(0);
});

test("Closes today is still on, and still says so, after the page has been open a while (Dec 26)", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const bar = await openFilters(page);
  await bar.getByTestId("bar-date").selectOption("today");
  await expect(page).toHaveURL(/ct=\d+/);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("filters-button")).toHaveText("Filters (1)");
  // half an hour later: it used to be hours from the last scan, so it no longer matched and the count and Clear went away with the list still cut
  await page.clock.install({ time: Date.now() + Math.min(30 * 60_000, Math.max(0, new Date().setHours(23, 59, 0, 0) - Date.now())) });
  await page.reload();
  await expect(page.getByTestId("filters-button")).toHaveText("Filters (1)");
  await expect((await openFilters(page)).getByTestId("bar-date")).toHaveValue("today");
  await page.keyboard.press("Escape");
  await page.getByTestId("filters-clear").click();
  await expect(page).not.toHaveURL(/ct=/);
  await expect(page.getByTestId("filters-button")).toHaveText("Filters");
  // a saved view in hours is on the Date control too
  await page.goto("/?cw=6&x0=1.1&x1=1.5&s=win_prob.desc&bt=1");
  await expect(page.getByTestId("filters-button")).toHaveText("Filters (1)");
  await expect((await openFilters(page)).getByTestId("bar-date").locator("option:checked")).toHaveText("Next 6 hours");
});

// Dec 29: the two day boxes kept their days after "Reset" or "Closes within 6h" had taken that filter off, and a day in "To" alone cut nothing and said nothing.
test("the date boxes follow the filter: Reset and a number of hours empty them, and To alone means up to that day", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const bar = await openFilters(page);
  const sheet = page.getByRole("dialog", { name: "Filters" });
  const pick = async () => {
    await bar.getByTestId("bar-date").selectOption("custom");
    await bar.getByTestId("bar-from").fill("2026-11-20");
    await expect(page).toHaveURL(/[?&]cf=/);
  };
  await pick();
  await sheet.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page).not.toHaveURL(/[?&]cf=/);
  await expect(bar.getByTestId("bar-date")).toHaveValue("");
  await expect(bar.getByTestId("bar-dates")).toHaveCount(0);

  await pick();
  await sheet.getByRole("button", { name: "6h", exact: true }).click();
  await expect(bar.getByTestId("bar-date").locator("option:checked")).toHaveText("Next 6 hours");
  await expect(bar.getByTestId("bar-dates")).toHaveCount(0);

  await bar.getByTestId("bar-date").selectOption("custom");
  await expect(bar.getByTestId("bar-from")).toHaveValue("");   // opened again: not the old days
  await bar.getByTestId("bar-to").fill("2031-01-15");   // a day gone by is dropped from a link (lib/filters/url.ts)
  await expect(page).toHaveURL(/[?&]ct=/);
  await expect(bar.getByTestId("bar-to")).toHaveValue("2031-01-15");
  await expect(bar.getByTestId("bar-from")).toHaveValue("");
});
