// Dec 24: these pages had everything loaded, but a <Suspense> around it made the server send a grey placeholder first and the page itself in a
// late <template>. On a slow phone a game's bets came at 0.85 s instead of 0.30 s, and Check a bet jumped. The content is in the page as sent,
// before the footer, with nothing to swap in.
import { expect, test } from "@playwright/test";

const PAGES: [string, string, RegExp][] = [
  ["Check a bet", "/check", /id="check-q"/],
  ["Check a parlay", "/check/combo", /<input/],
  ["a game", "/event/1313371", /data-row/],
  ["a bet", "/m/6674492?side=0", /<h1/],
];
for (const [name, path, content] of PAGES) {
  test(`${name}: the content is in the first HTML, not swapped in later`, async ({ request }) => {
    const r = await request.get(path);
    expect(r.status()).toBe(200);
    const html = (await r.text()).replace(/<script[\s\S]*?<\/script>/g, (s) => (s.includes("$RC(") ? "SWAP" : ""));
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    expect(main).toMatch(content);
    expect(main).not.toContain('<template id="B:');
    expect(html).not.toContain("SWAP");
  });
}

test("440px: Check a bet doesn't move as it opens", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.addInitScript(() => {
    (window as never as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as never as { __cls: number }).__cls += (e as never as { value: number }).value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/check");
  await expect(page.locator("#check-q")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as never as { __cls: number }).__cls)).toBeLessThan(0.005);
});
