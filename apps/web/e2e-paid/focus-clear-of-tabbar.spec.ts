// Moving with a keyboard (Tab), the focused control was scrolled only just into the screen, which on a phone is under the fixed tab
// bar (Dec 28, accessibility review): on Pricing "See everything in Premium" and the help-line buttons, on a checked bet the Price and
// Stake boxes, on Home the third card's links were focused where nobody could see them.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

/** Tab through the page; every control that takes focus inside the page (not the bar itself) ends up above the bar. */
async function tabThrough(page: Page, max: number) {
  const hidden: string[] = [];
  let seen = 0;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const r = await measure(page);
    if (!r || r.own) continue;
    seen++;
    if (r.bottom <= r.top + 1) continue;
    await page.waitForTimeout(500);   // a scroll still on its way
    const again = await measure(page);
    if (again && !again.own && again.bottom > again.top + 1) hidden.push(`${again.name} (bottom ${again.bottom}, bar at ${again.top})`);
  }
  return { hidden, seen };
}

function measure(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const bars = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Main"], [data-testid="onboarding-bar"], [data-testid="plans-sticky"]')].filter((b) => ["fixed", "sticky"].includes(getComputedStyle(b).position) && b.getClientRects().length);
      if (bars.some((b) => b.contains(el))) return { own: true, name: "", bottom: 0, top: 0 };
      const top = Math.min(innerHeight, ...bars.map((b) => b.getBoundingClientRect().top).filter((t) => t > innerHeight / 2));
      const box = el.getBoundingClientRect();
      // something taller than the screen (the plans table, which scrolls sideways) can't fit whole: its start has to be in view
      const edge = box.height > top - 80 ? box.top + 44 : box.bottom;
      return { own: false, name: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30), bottom: Math.round(edge), top: Math.round(top) };
  });
}

for (const [at, tabs] of [["/", 40], ["/pricing", 45], ["/signup", 30], ["/about", 30]] as const) {
  test(`${at}: nothing focused by Tab sits under the tab bar`, async ({ page }) => {
    await page.goto(at);
    await page.waitForLoadState("networkidle");
    const { hidden, seen } = await tabThrough(page, tabs);
    expect(seen).toBeGreaterThan(8);
    expect(hidden).toEqual([]);
  });
}

test("a checked bet: the Price and Stake boxes are clear of the bar when focused", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `focus-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1_500);   // the sections under the result arrive a moment later and lengthen the page
  const { hidden, seen } = await tabThrough(page, 40);
  expect(seen).toBeGreaterThan(8);
  expect(hidden).toEqual([]);
});
