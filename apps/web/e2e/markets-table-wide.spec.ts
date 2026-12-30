// /markets table (follow-up to #77): it fits from 1280 px (so its header keeps sticking there), and below that, where it scrolls
// inside its own box, a right-edge fade says more columns are off to the right.
import { expect, test, type Page } from "@playwright/test";

const PRO = ["mid", "spread", "fee", "volume", "volume_24h", "liquidity", "evidence", "level", "type", "retention", "capacity", "verdict", "realistic"];
/** Turn Pro columns on the way the column chooser stores them (localStorage me.columns.v1). */
const withColumns = (page: Page, ids: string[]) => page.addInitScript((c) => { try { localStorage.setItem("me.columns.v1", JSON.stringify(Object.fromEntries(c.map((id) => [id, true])))); } catch {} }, ids);
const open = async (page: Page, w: number, h = 900) => {
  await page.setViewportSize({ width: w, height: h });
  await page.goto("/markets");
  await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
};

for (const w of [1280, 1366, 1440]) {
  test(`/markets at ${w}px: the table fits, the page does not scroll sideways`, async ({ page }) => {
    await open(page, w);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, box: document.querySelector("table")!.parentElement!.scrollWidth - document.querySelector("table")!.parentElement!.clientWidth }));
    console.log(`/markets ${w}px: scrollWidth ${m.sw}, innerWidth ${m.iw}, table box overflow ${m.box}`);
    expect(m.sw).toBe(m.iw);
    expect(m.box).toBeLessThanOrEqual(0);   // nothing to scroll inside the box either
  });
}

test("/markets at 1280px: the header still sticks under the top bar (64 px) after the page scrolls", async ({ page }) => {
  await open(page, 1280);
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(500);
  const top = await page.locator("table thead").evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.round(top)).toBe(64);
});

test("/markets at 768px: a right-edge fade shows before scrolling, is gone at the end, and costs no layout shift", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await open(page, 768);
  const fade = page.getByTestId("table-fade");
  await expect(fade).toHaveAttribute("data-on", "true");
  await expect(fade).toHaveCSS("opacity", "1");
  const box = page.locator("table").locator("xpath=..");
  await box.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect(fade).toHaveAttribute("data-on", "false");
  await expect(fade).toHaveCSS("opacity", "0");
  await box.evaluate((el) => { el.scrollLeft = 0; });
  await expect(fade).toHaveAttribute("data-on", "true");
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.1);
});

test("/markets at 1280px: default columns, no fade (nothing to scroll)", async ({ page }) => {
  await open(page, 1280);
  await expect(page.getByTestId("table-fade")).toHaveAttribute("data-on", "false");
  await expect(page.getByTestId("table-fade")).toHaveCSS("opacity", "0");
});

// Extra columns make the table wider than the box: the box must then scroll (overflow-x-auto at every width, xl included), the page
// must not, and the fade says there is more to the right at xl too. `data-on` must not flip-flop once the box scrolls.
for (const [label, cols, w] of [["all 21 columns", PRO, 1280], ["all 21 columns", PRO, 1440], ["six extra columns", ["mid", "spread", "fee", "volume", "volume_24h", "liquidity"], 1280]] as const) {
  test(`/markets with ${label} at ${w}px: the page does not scroll sideways, the box does, and the fade is on and stays on`, async ({ page }) => {
    await withColumns(page, [...cols]);
    await open(page, w);
    await expect(page.locator("table thead th", { hasText: (cols as readonly string[]).includes("realistic") ? "Realistic gap" : "Liquidity" }).first()).toBeAttached();   // the saved columns are applied after hydration
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => { const b = document.querySelector("table")!.parentElement!; return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, over: b.scrollWidth - b.clientWidth, ox: getComputedStyle(b).overflowX }; });
    console.log(`/markets ${label} ${w}px: scrollWidth ${m.sw}, innerWidth ${m.iw}, box overflow ${m.over}, overflow-x ${m.ox}`);
    expect(m.sw).toBe(m.iw);
    expect(m.over).toBeGreaterThan(0);
    expect(m.ox).toBe("auto");
    const fade = page.getByTestId("table-fade");
    await expect(fade).toBeVisible();
    for (let i = 0; i < 8; i++) { await expect(fade).toHaveAttribute("data-on", "true"); await page.waitForTimeout(250); }
  });
}

test("/markets default columns at 1280px: data-on stays false (no flip-flop) and the box is overflow-visible", async ({ page }) => {
  await open(page, 1280);
  const fade = page.getByTestId("table-fade");
  for (let i = 0; i < 8; i++) { await expect(fade).toHaveAttribute("data-on", "false"); await page.waitForTimeout(250); }
  expect(await page.evaluate(() => getComputedStyle(document.querySelector("table")!.parentElement!).overflowX)).toBe("visible");
});

test("/markets: an event group row says 'Denmark vs. Norway', not '... - More Markets'", async ({ page }) => {
  await open(page, 1440);
  const group = page.locator("table tbody tr a[href^='/event/']", { hasText: "Denmark vs. Norway" }).first();
  await expect(group).toBeVisible();
  expect(await page.locator("table tbody tr a[href^='/event/']").allInnerTexts()).not.toContainEqual(expect.stringMatching(/more markets/i));
});

test("/markets at 390px: the card list's event group header drops '- More Markets' too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/markets");
  const heads = page.locator("main li.font-heading");
  await expect(heads.first()).toBeVisible({ timeout: 30_000 });
  const texts = await heads.allInnerTexts();
  console.log(`/markets 390 group headers: ${JSON.stringify(texts)}`);
  expect(texts).toContain("Denmark vs. Norway");
  expect(texts.join("|")).not.toMatch(/more markets/i);
});

test("/check: the event line under a market's title drops '- More Markets'", async ({ page }) => {
  await page.goto("/check?m=6674492&side=0");
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("check-verdict-card").getByRole("heading", { name: /Denmark|Norway/ })).toBeVisible();
  expect(await page.locator("main").innerText()).not.toMatch(/more markets/i);
});

// The table is table-layout: fixed (every column but Market pinned), so its width does not depend on the font: it must leave 24 px
// (scrollbar and slack) in the box at 1280 and 1366.
for (const w of [1280, 1366]) {
  test(`/markets at ${w}px: the default columns' narrowest width leaves at least 24 px of room in the box`, async ({ page }) => {
    await open(page, w);
    const r = await page.evaluate(() => {
      const t = document.querySelector("table")!;
      const keep = t.style.width; t.style.width = "min-content"; const min = t.getBoundingClientRect().width; t.style.width = keep;
      return { box: t.parentElement!.clientWidth, min };
    });
    console.log(`/markets ${w}px: box ${r.box}, narrowest table ${Math.round(r.min)}, room ${Math.round(r.box - r.min)}`);
    expect(r.box - r.min).toBeGreaterThanOrEqual(24);   // a fixed table is as wide as its columns whatever the font: only scrollbar + slack needed (test/market-table-cols.test.ts)
  });
}

test("/markets with one extra column (Volume) at 1280px: it fits now (Bet and Topic wrap when squeezed), no scroll, header sticks", async ({ page }) => {
  await withColumns(page, ["volume"]);
  await open(page, 1280);
  await expect(page.locator("table thead th", { hasText: "Volume" }).first()).toBeAttached();
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => { const b = document.querySelector("table")!.parentElement!; return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, over: b.scrollWidth - b.clientWidth }; });
  expect(m.sw).toBe(m.iw);
  expect(m.over).toBeLessThanOrEqual(0);
  await expect(page.getByTestId("table-fade")).toHaveAttribute("data-on", "false");
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(500);
  expect(Math.round(await page.locator("table thead").evaluate((el) => el.getBoundingClientRect().top))).toBe(64);
});

// Bet cell and column widths (follow-ups to #81): the Market column used to take all the slack, so "Yes · 69% · pays 1.45x" wrapped on almost
// every row. Columns are now pinned (table-layout: fixed), so they never re-size as the virtualiser mounts rows, and nothing separates the
// two halves of the Bet cell: the muted "pays 1.47x" does. A wrap is a 10 px drop between the two halves.
const betCells = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="bet-cell"]')].map((c) => {
  const first = c.querySelector('[data-testid="bet-side"]')!.getBoundingClientRect();
  const pays = c.querySelector('[data-testid="bet-pays"]')!.getBoundingClientRect();
  return { wrapped: pays.top - first.top > 10, hasDot: !!c.querySelector('[data-testid="bet-dot"]') || /·\s*pays/.test((c as HTMLElement).innerText), row: (c.closest("tr") as HTMLElement).getBoundingClientRect().height };
}));
const cls = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __cls: number };
  w.__cls = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
});

for (const w of [1440, 1920]) {
  test(`/markets at ${w}px: Bet never wraps, rows stay one line, header sticks, no sideways scroll, CLS < 0.05`, async ({ page }) => {
    await cls(page);
    await open(page, w);
    await page.waitForTimeout(800);
    const cells = await betCells(page);
    expect(cells.length).toBeGreaterThan(5);
    console.log(`/markets ${w}px: ${cells.length} bet cells, wrapped ${cells.filter((c) => c.wrapped).length}, tallest row ${Math.max(...cells.map((c) => c.row))}`);
    expect(cells.filter((c) => c.wrapped)).toHaveLength(0);
    expect(Math.max(...cells.map((c) => c.row))).toBeLessThanOrEqual(58);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(500);
    expect(Math.round(await page.locator("table thead").evaluate((el) => el.getBoundingClientRect().top))).toBe(64);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.05);
  });
}

test("/markets at 1280px: no dot between the halves of Bet (so no line starts with one); no sideways scroll, CLS < 0.05", async ({ page }) => {
  await cls(page);
  await open(page, 1280);
  await page.waitForTimeout(800);
  const cells = await betCells(page);
  expect(cells.length).toBeGreaterThan(5);
  expect(cells.filter((c) => c.hasDot)).toHaveLength(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.05);
});

// The columns must not jump while the page scrolls (the virtualiser mounts and unmounts rows): widths within 1 px at scrollY 0, 300, 700.
const widths = (page: Page) => page.evaluate(() => [...document.querySelectorAll("table thead th")].map((h) => h.getBoundingClientRect().width));
for (const w of [1280, 1366, 1440]) {
  test(`/markets at ${w}px: column widths stay within 1 px as the page scrolls (0, 300, 700)`, async ({ page }) => {
    await open(page, w);
    await page.waitForTimeout(500);
    const at: number[][] = [await widths(page)];
    for (const y of [300, 700]) {
      await page.mouse.wheel(0, y === 300 ? 300 : 400);
      await page.waitForFunction((t) => Math.abs(window.scrollY - t) < 2, y, { timeout: 5_000 }).catch(() => {});
      await page.waitForTimeout(500);
      at.push(await widths(page));
    }
    console.log(`/markets ${w}px column widths at scrollY 0/300/700: ${at.map((a) => a.map(Math.round).join(",")).join(" | ")}`);
    for (const a of at.slice(1)) a.forEach((x, i) => expect(Math.abs(x - at[0]![i]!), `column ${i} at ${w}`).toBeLessThanOrEqual(1));
  });
}

// Market gets the room the fixed layout frees: >= 260 px at 1280 and >= 300 px at 1366, and its titles fit in two lines (no clipping) for the fixture rows.
for (const [w, min] of [[1280, 260], [1366, 300]] as const) {
  test(`/markets at ${w}px: Market is at least ${min} px and its titles fit in 2 lines`, async ({ page }) => {
    await open(page, w);
    const m = await page.evaluate(() => ({
      market: [...document.querySelectorAll("table thead th")].find((h) => h.textContent?.trim() === "Market")!.getBoundingClientRect().width,
      clipped: [...document.querySelectorAll("table tbody tr[data-row] td:nth-child(2) a")].filter((a) => a.scrollHeight > a.clientHeight + 1).map((a) => a.textContent),
      n: document.querySelectorAll("table tbody tr[data-row]").length,
    }));
    console.log(`/markets ${w}px: Market ${Math.round(m.market)} px, ${m.n} rows, clipped titles ${m.clipped.length}`);
    expect(m.market).toBeGreaterThanOrEqual(min);
    expect(m.clipped).toEqual([]);
  });
}

// Every column on (Pro, all 23): Market keeps its 140 px floor at every width (the box scrolls instead), its titles stay visible, and no
// column overlaps the next. The table's min-width has to follow the same per-breakpoint widths that render.
for (const w of [1280, 1366, 1440, 1920]) {
  test(`/markets with all columns at ${w}px: Market is at least 140 px, titles visible, no column overlaps`, async ({ page }) => {
    await withColumns(page, PRO);
    await open(page, w);
    await expect(page.locator("table thead th", { hasText: "Realistic gap" }).first()).toBeAttached();
    await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const th = [...document.querySelectorAll("table thead th")].map((h) => h.getBoundingClientRect());
      const market = [...document.querySelectorAll("table thead th")].findIndex((h) => h.textContent?.trim() === "Market");
      const titles = [...document.querySelectorAll("table tbody tr[data-row] td:nth-child(2) a")];
      return {
        count: th.length, market: th[market]!.width,
        overlaps: th.slice(1).map((r, i) => th[i]!.right - r.left).filter((o) => o > 1),
        hidden: titles.filter((a) => a.getBoundingClientRect().width < 100 || !(a.textContent ?? "").trim()).length, titles: titles.length,
      };
    });
    console.log(`/markets all columns ${w}px: ${m.count} columns, Market ${Math.round(m.market)} px, titles ${m.titles} (${m.hidden} hidden), overlaps ${m.overlaps.length}`);
    expect(m.count).toBe(23);
    expect(m.market).toBeGreaterThanOrEqual(140);
    expect(m.hidden).toBe(0);
    expect(m.overlaps).toEqual([]);
  });
}

// T-90b: (1) the title link clamps to 2 lines and is 44 px tall, so its line height must be 22 px: with leading-snug (19.25 px) a sliver of
// a third line showed under the clamp at 140 px Market. Only whole lines may be visible. (2) When the table box scrolls sideways (below xl,
// or with extra columns) it is the sticky header's scroll container, so the header must sit at the box top (top-0): top-16 left a 64 px
// blank band and covered the first row. With the default columns from 1280 px the header still sticks at 64 under the page's top bar.
for (const [label, cols, w] of [["all columns", PRO, 1440], ["default columns", [], 1440], ["all columns", PRO, 1280]] as const) {
  test(`/markets ${label} at ${w}px: only whole lines of a title show (22 px line height)`, async ({ page }) => {
    if (cols.length) await withColumns(page, [...cols]);
    await open(page, w);
    if (cols.length) await expect(page.locator("table thead th", { hasText: "Realistic gap" }).first()).toBeAttached();
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => [...document.querySelectorAll("table tbody tr[data-row] td:nth-child(2) a")].map((a) => {
      const lh = parseFloat(getComputedStyle(a).lineHeight);
      return { lh, lines: a.clientHeight / lh };
    }));
    expect(r.length).toBeGreaterThan(5);
    for (const x of r) { expect(x.lh).toBe(22); expect(Math.abs(x.lines - Math.round(x.lines))).toBeLessThan(0.05); }
  });
}

for (const [label, cols, w, scrolls] of [["all columns", PRO, 1440, true], ["default columns", [], 1100, true], ["default columns", [], 1440, false]] as const) {
  test(`/markets ${label} at ${w}px: the header ${scrolls ? "sits at the top of the scrolling box (no blank band over the first row)" : "sticks at 64 under the top bar"}`, async ({ page }) => {
    if (cols.length) await withColumns(page, [...cols]);
    await open(page, w);
    if (cols.length) await expect(page.locator("table thead th", { hasText: "Realistic gap" }).first()).toBeAttached();
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector("table")!.parentElement!).overflowX)).toBe(scrolls ? "auto" : "visible");
    const g = await page.evaluate(() => {
      const t = document.querySelector("table")!, head = t.querySelector("thead")!.getBoundingClientRect(), row = t.querySelector("tbody tr[data-row]")!.getBoundingClientRect();
      return { band: head.top - t.getBoundingClientRect().top, overlap: head.bottom - row.top };
    });
    console.log(`/markets ${label} ${w}px: header offset in table ${Math.round(g.band)}, header over first row ${Math.round(g.overlap)}`);
    expect(Math.round(g.band)).toBe(0);                 // at rest the header is the table's first row: no band
    expect(g.overlap).toBeLessThanOrEqual(1);           // and it doesn't cover the first row
    if (!scrolls) {
      await page.mouse.wheel(0, 700);
      await page.waitForTimeout(500);
      expect(Math.round(await page.locator("table thead").evaluate((el) => el.getBoundingClientRect().top))).toBe(64);
    }
  });
}

for (const w of [768, 1024, 1280]) {
  test(`/markets at ${w}px: every bet's name is whole, and the risk note stays off the topic (Dec 30)`, async ({ page }) => {
    await open(page, w);
    const bad = await page.locator("table tbody tr[data-row]").evaluateAll((rows) => rows.flatMap((tr) => {
      const name = tr.querySelector("td a[title]")!, note = tr.querySelector("[data-testid=row-risk-note]")!, cell = note.closest("td")!;
      return [...(name.scrollHeight > name.clientHeight + 2 ? [`cut: ${name.textContent}`] : []), ...(note.getBoundingClientRect().left < cell.getBoundingClientRect().left ? ["note over the topic"] : [])];
    }));
    expect(bad).toEqual([]);
  });
}

for (const w of [1024, 1440]) {
  test(`/markets at ${w}px with larger text: no heading runs into the next one (Dec 30)`, async ({ page }) => {
    await open(page, w);
    await page.evaluate(() => { document.documentElement.style.fontSize = "24px"; });
    const over = await page.locator("table thead th").evaluateAll((ths) => ths.flatMap((th) => {
      const r = document.createRange(); r.selectNodeContents(th);
      return !th.querySelector(".sr-only") && r.getBoundingClientRect().right > th.getBoundingClientRect().right + 1 ? [th.textContent] : [];
    }));
    expect(over).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  });
}
