// Dec 23: on the Parlay page a tap on + Add far down the list changed a chance and payout nobody could see, and on iPhone (no scroll anchoring in
// Safari) the list jumped under the finger as the box above it grew.
import { expect, test, type Page } from "@playwright/test";

/** The fixture scan is days old and the page judges "closed" by the browser's clock. */
async function openParlay(page: Page) {
  const { meta } = await (await page.request.get("/api/meta")).json();
  await page.clock.setFixedTime(new Date((meta.scanned_at + 60) * 1000));
  await page.goto("/combos");
  await expect(page.getByTestId("parlay-bet").nth(5)).toBeVisible();
}
const card = (page: Page, i: number) => page.getByTestId("parlay-bet").nth(i);
const add = (page: Page, i: number) => card(page, i).getByTestId("parlay-add");

test("the parlay's chance and payout stay in view down the list, and a tap goes back up to the box", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await openParlay(page);
  const bar = page.getByTestId("parlay-bar");
  await add(page, 0).click();
  await expect(add(page, 0)).toHaveAttribute("aria-pressed", "true");
  await expect(bar).toHaveCount(0);   // the box itself is on screen
  await card(page, 5).scrollIntoViewIfNeeded();
  await expect(bar).toContainText("Your parlay · 1 bet");
  await expect(bar).toContainText("Add one more bet");
  for (let i = 4; i < 10 && !(await bar.innerText()).includes("2 bets"); i++) await add(page, i).click();   // one bet a game: some can't be added
  await expect(bar).toContainText("Your parlay · 2 bets");
  const total = (await page.getByTestId("parlay-totals").innerText()).replace(/\s+/g, " ").trim();
  await expect(bar).toContainText(total);   // the box's own line
  await bar.click();
  await expect(page.getByTestId("parlay-totals")).toBeInViewport();
  await expect(bar).toHaveCount(0);
});

test("without scroll anchoring (iPhone Safari) the tapped bet stays under the finger", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.addInitScript(() => {
    const real = CSS.supports.bind(CSS) as (...a: string[]) => boolean;
    CSS.supports = ((...a: string[]) => (a[0] === "overflow-anchor" ? false : real(...a))) as typeof CSS.supports;
  });
  await openParlay(page);
  await page.addStyleTag({ content: "* { overflow-anchor: none !important }" });
  await card(page, 5).scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  let moved = 0;
  for (let i = 6; i < 9; i++) {
    const before = (await card(page, i).boundingBox())!.y;
    await add(page, i).dispatchEvent("click");   // no scrolling into view first
    await page.waitForTimeout(100);
    moved = Math.max(moved, Math.abs((await card(page, i).boundingBox())!.y - before));
  }
  await expect(page.getByTestId("parlay-leg").first()).toBeAttached();
  expect(moved).toBeLessThanOrEqual(2);
});

for (const width of [440, 820, 1440]) {
  test(`at the bottom of the page the bar covers neither the footer nor the tabs at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 956 });
    await openParlay(page);
    await add(page, 0).click();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = page.getByTestId("parlay-bar");
    await expect(bar).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));   // the bar brings its own room
    await expect(page.locator("body > footer")).toBeInViewport();
    const [top, text, tabs] = await page.evaluate(() => {
      const f = document.querySelector("body > footer")!;
      const t = [...document.querySelectorAll("nav")].map((n) => n.getBoundingClientRect()).find((r) => r.height > 0 && r.bottom >= innerHeight - 1);
      const range = document.createRange(); range.selectNodeContents(f);
      return [document.querySelector('[data-testid="parlay-bar"]')!.getBoundingClientRect().top, range.getBoundingClientRect().bottom, t?.top ?? innerHeight];
    });
    const box = (await bar.boundingBox())!;
    expect(text).toBeLessThanOrEqual(top);
    expect(box.y + box.height).toBeLessThanOrEqual(tabs);
  });
}
