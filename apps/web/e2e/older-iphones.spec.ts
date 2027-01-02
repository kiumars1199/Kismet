// An iPhone before iOS 16.4 can't read a "look behind" in a pattern, "(?<=" or "(?<!": the whole file with one in it fails, and the page with it.
// All bets, a game's page and Live had one (Dec 28), so they could not start there. No code sent to the browser may hold one.
// lib/ files that only the server runs may.
import { expect, test } from "@playwright/test";

const LOOK_BEHIND = /\(\?<[=!]/;

test("no page sends a pattern that older iPhones can't read", async ({ page }) => {
  const bad = new Set<string>();
  const reads: Promise<void>[] = [];
  let files = 0;
  let at = "";
  page.on("response", (r) => {
    if (!r.url().includes("/_next/static/") || !r.url().includes(".js")) return;
    const where = at;
    reads.push(r.text().then((code) => { files++; if (LOOK_BEHIND.test(code)) bad.add(where); }, () => {}));   // no body: the page was left first
  });
  for (at of ["/", "/markets", "/live", "/combos", "/check", "/check/combo", "/watchlist", "/bets", "/alerts", "/dashboards", "/tools", "/event/1313371"]) {
    await page.goto(at);
    await page.waitForLoadState("networkidle");
  }
  await Promise.all(reads);
  expect(files).toBeGreaterThan(20);
  expect([...bad]).toEqual([]);
});
