// /pricing is plain on a phone (Rule 3): the plans are in the first screen at 390x844, the test-result stats sit in a Details
// expand (still one tap away, with their basis), the Free plan says what "random" means, and the help line's links are tap-sized.
import { expect, test, type Page } from "@playwright/test";

const cls = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __cls: number };
  w.__cls = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
});

// UI v2 (docs/design/ui-v2/Plans): the cards run Pro (highlighted), Premium, Free, so the plan that has to start in the first screen
// is the first card, Pro; the Free card follows under Premium.
test("390x844: the plans start in the first screen; the stats are in a Details expand", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  const pro = page.locator('section[aria-labelledby="plan-pro"]');
  const box = (await pro.boundingBox())!;
  expect(box.y + 160, "the Pro plan's name, price and list start above the fold").toBeLessThan(844);
  await expect(page.getByTestId("price-period-pro")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("heading", { name: "Pro", exact: true }).first()).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("plans-sticky")).toHaveCount(0);   // the sticky bar never covers the cards on the first screen
  await expect(page.getByRole("link", { name: "See results" })).toBeVisible();
  // the stats are not printed above the plans: they sit in the closed Details
  const details = page.getByTestId("proof-details");
  await expect(details).not.toHaveAttribute("open", "");
  await expect(page.getByTestId("proof-live")).toBeHidden();
  await details.locator("summary").click();
  await expect(page.getByTestId("proof-live")).toBeVisible();
  await expect(page.getByTestId("proof-test")).toHaveCount(0);   // T-hon1: the live record only, never the backtest return
});

test("sticky bar: fixed to the screen once the cards scroll by, the chosen plan and period, the full disclaimer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  await expect(page.getByTestId("plans-sticky")).toHaveCount(0);
  await page.locator('section[aria-labelledby="plan-free"]').scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 600);
  const bar = page.getByTestId("plans-sticky");
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("Get Pro · $119.99/yr");
  await expect(bar).toContainText("Market analytics, not financial advice. Based on past results. 18+.");
  expect(await bar.evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  await expect(bar.getByRole("link", { name: /Get Pro/ })).toHaveAttribute("href", "/");   // demo: the same action as the card's own button
  await page.getByRole("radio", { name: "Monthly" }).click();   // scrolls the toggle (and the Pro card) back into view, so the bar steps aside
  await page.mouse.wheel(0, 2000);
  await expect(bar).toContainText("Get Pro · $11.99/mo");
  await page.locator('section[aria-labelledby="plan-premium"]').click({ position: { x: 20, y: 20 } });
  await page.getByRole("heading", { name: "Compare plans" }).scrollIntoViewIfNeeded();   // past the cards, above the footer
  await expect(bar).toContainText("Get Premium · $19.99/mo");
  // at the very bottom the bar steps aside: it sat over the footer's last links, which nothing could scroll clear (Dec 27)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(bar).toHaveCount(0);
  await expect(page.locator("footer").getByRole("link", { name: "Terms", exact: true })).toBeInViewport();
});

test("the Free plan says how the daily bets are picked", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.locator('section[aria-labelledby="plan-free"]')).toContainText("The top 3 bets in each payout range");
  await expect(page.getByRole("table")).toContainText("The top 3 bets in each payout range");
  await expect(page.locator("main")).not.toContainText("a day, chosen at random");
});

test("help line buttons are at least 44 x 44 px at 390; the comma sits against \"source\"", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  const links = page.getByTestId("helpline").first().getByRole("link");
  expect(await links.count()).toBeGreaterThanOrEqual(3);
  for (const l of await links.all()) {
    if (await l.evaluate((el) => el.hasAttribute("data-inline-link"))) continue;   // "source": inline in the sentence (WCAG 2.5.8); hit-tested in e2e-paid/launch-helpline-targets
    const b = (await l.boundingBox())!;
    expect(b.height, `${await l.innerText()} height`).toBeGreaterThanOrEqual(44);
    expect(b.width, `${await l.innerText()} width`).toBeGreaterThanOrEqual(44);
  }
  // the visible gap from the end of "source" to the comma is <= 1 px (it was 2.6 px on final), in every help line on the page
  const gaps = await page.getByTestId("helpline").evaluateAll((ps) => ps.map((p) => {
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    const chars: { n: Text; i: number }[] = [];
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) for (let i = 0; i < n.length; i++) chars.push({ n, i });
    const text = chars.map((c) => c.n.data[c.i]).join("");
    const k = text.indexOf("source,");
    const rect = (c: { n: Text; i: number }) => { const r = document.createRange(); r.setStart(c.n, c.i); r.setEnd(c.n, c.i + 1); return r.getBoundingClientRect(); };
    return k < 0 ? NaN : rect(chars[k + 6]!).left - rect(chars[k + 5]!).right;
  }));
  console.log("source-to-comma gap px:", gaps.map((g) => g.toFixed(2)).join(", "));
  expect(gaps.length).toBeGreaterThan(0);
  for (const g of gaps) { expect(Number.isNaN(g), "source, found").toBe(false); expect(g).toBeLessThanOrEqual(1); }
});

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`/pricing CLS under 0.1 at ${w}`, async ({ page }) => {
    await cls(page);
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/pricing");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_500);
    const v = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    console.log(`/pricing CLS at ${w}: ${v.toFixed(4)}`);
    expect(v).toBeLessThan(0.1);
  });
}

// T-wt1c (walk-through 1): one plain proof line stays visible above the plans, with a chevron that says it opens; no dead space under it;
// "See results" and the footer links are tap-sized.
test("390x844: a plain proof line with a chevron sits above the plans, no dead space, the first plan still in the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  const summary = page.getByTestId("proof-summary");
  await expect(summary).toBeVisible();
  expect(((await summary.innerText()).trim()).length).toBeGreaterThan(20);
  await expect(page.getByTestId("proof-chevron")).toBeVisible();
  const gap = await page.evaluate(() => {
    const d = document.querySelector('[data-testid="proof-details"]')!.getBoundingClientRect();
    const next = document.querySelector('[data-testid="proof-details"]')!.closest("header")!.nextElementSibling!.getBoundingClientRect();   // the plans block (its billing toggle is content, not dead space)
    return next.top - d.bottom;
  });
  console.log(`/pricing 390: gap between the proof line and the plans ${Math.round(gap)} px`);
  expect(gap).toBeLessThanOrEqual(40);
  await expect(page.getByTestId("price-period-pro")).toBeInViewport({ ratio: 1 });
  await page.getByTestId("proof-details").locator("summary").click();
  await expect(page.getByTestId("proof-live")).toBeVisible();
});

test("390x844: 'See results' on /pricing is at least 44x44", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  const b = (await page.getByRole("link", { name: "See results" }).boundingBox())!;
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(b.width).toBeGreaterThanOrEqual(44);
});

for (const [w, min] of [[390, 44], [1440, 24]] as const) {
  test(`footer links at ${w}px are at least ${min} px tall (and 24 wide)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/pricing");
    const sizes = await page.evaluate(() => [...document.querySelectorAll('footer nav[aria-label="Site"] a')].map((a) => { const r = a.getBoundingClientRect(); return { t: a.textContent, h: r.height, w: r.width }; }));
    expect(sizes.length).toBeGreaterThan(5);
    for (const s of sizes) { expect(s.h, `${s.t} height`).toBeGreaterThanOrEqual(min); expect(s.w, `${s.t} width`).toBeGreaterThanOrEqual(w === 390 ? 44 : 24); }
  });
}

// Dec 24: 160 px of padding kept for the sticky bar left an empty hole between the last plan card and "Compare plans" on a phone.
test("phone: no empty hole between the plan cards and Compare plans", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  const free = (await page.locator('section[aria-labelledby="plan-free"]').boundingBox())!;
  const compare = (await page.getByRole("heading", { name: "Compare plans" }).boundingBox())!;
  const gap = compare.y - (free.y + free.height);
  expect(gap, "space between the Free card and the Compare plans heading").toBeGreaterThan(16);
  expect(gap).toBeLessThan(72);
});
