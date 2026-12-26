// PLAN-dec3 M1 step 4: the signed-out production check at 390, 820 and 1440 px. Per page: no console errors or failed
// first-party requests, the footer disclaimer, "Bet only what you can afford to lose." under every bet button, no cents,
// no backtest return claims, no horizontal scroll, 44px tap targets on touch screens (390 phone, 820 tablet; a mouse at 1440
// gets the 24px WCAG 2.5.8 minimum, as the footer's md:pointer-coarse rule intends). Screenshots go to docs/screenshots/prod/<PROD_TAG>/.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { horizontalScroll, smallTargets } from "../e2e/iphone/iphone";

const TAG = process.env.PROD_TAG ?? "adhoc";   // name the run (m1, m8...) to keep its screenshots; adhoc is not committed
const SHOTS = path.resolve(__dirname, `../../../docs/screenshots/prod/${TAG}`);
const WIDTHS = [[390, 844, true], [820, 1180, true], [1440, 900, false]] as const;   // [width, height, touch]
const FOOTER = "Market analytics, not financial advice. Based on past results. 18+.";
const AFFORD = "Bet only what you can afford to lose.";
const CENTS = /\d\s?¢|\b\d+\s?cents?\b/i;
// a backtest *return* claim ("backtest returned +12%", "backtest ROI"); a record such as "won 68% in the backtest" is allowed (rule 3)
const BACKTEST_CLAIM = /\bbacktest(ed)?\b[^.]{0,60}?\b(returns?|returned|profits?|roi|[+-]\d+(\.\d+)?\s?%\s+(return|profit|gain))\b/i;

async function firstMarketPath(page: Page): Promise<string | null> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  const links = page.locator('a[href^="/m/"]');
  return (await links.count()) ? links.first().getAttribute("href") : null;
}

let market: string | null = null;
// PROD_MARKET=none skips the market page on purpose (the signed-out home has no /m/ links and no other source is reachable);
// otherwise a missing market page fails the run instead of passing without it
const SKIP_MARKET = process.env.PROD_MARKET === "none";
const pages = () => ["/", "/about", "/pricing", "/track-record", market ?? "", "/login", "/no-such-page-kismet"].filter(Boolean);

test.beforeAll(async ({ browser }) => {
  const p = await browser.newPage();
  market = SKIP_MARKET ? null : process.env.PROD_MARKET ?? (await firstMarketPath(p));
  await p.close();
});

for (const [w, h, touch] of WIDTHS) {
  test(`signed-out pages at ${w}px`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const ctx = await browser.newContext({ baseURL, viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    const host = new URL(baseURL!).host;
    if (!SKIP_MARKET) expect(market, "no /m/<id> found: set PROD_MARKET=<id>, or PROD_MARKET=none to skip it").toBeTruthy();
    const report: Record<string, Record<string, string[]>> = {};
    try {
    for (const url of pages()) {
      const errors: string[] = [], failed: string[] = [];
      page.removeAllListeners("console"); page.removeAllListeners("requestfailed"); page.removeAllListeners("response");
      page.on("console", (m) => { if (m.type() === "error" && !(url.startsWith("/no-such") && m.text().includes("404"))) errors.push(m.text().slice(0, 160)); });
      page.on("requestfailed", (r) => { if (new URL(r.url()).host === host) failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`); });
      page.on("response", (r) => { if (new URL(r.url()).host === host && r.status() >= 500) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
      const res = await page.goto(url, { waitUntil: "domcontentloaded" });
      const status = res?.status() ?? 0;
      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(800);
      const text = await page.locator("body").innerText();
      const problems: Record<string, string[]> = {
        status: url.startsWith("/no-such") ? (status === 404 ? [] : [`expected 404, got ${status}`]) : status < 400 ? [] : [`status ${status}`],
        console: errors, failed,
        footer: text.includes(FOOTER) ? [] : ["footer disclaimer missing"],
        cents: CENTS.test(text) ? [text.match(CENTS)![0]] : [],
        backtest: BACKTEST_CLAIM.test(text) ? [text.match(BACKTEST_CLAIM)![0]] : [],
        betButtons: await page.evaluate((afford) => {
          const out: string[] = [];
          for (const b of document.querySelectorAll<HTMLElement>("[data-testid=venue-button]")) {
            if (!b.getBoundingClientRect().height) continue;
            // the line sits right under its own button (VenueButton renders RiskNote next), so a neighbour's line can't mask a missing one
            if (!(b.nextElementSibling?.textContent ?? "").includes(afford)) out.push(`bet button "${b.textContent?.trim().slice(0, 30)}" without the afford line`);
          }
          return out;
        }, AFFORD),
        horizontalScroll: await horizontalScroll(page),
        smallTargets: touch ? await smallTargets(page) : await smallTargets(page, 24),
      };
      for (const k of Object.keys(problems)) if (!problems[k].length) delete problems[k];
      if (Object.keys(problems).length) report[url] = problems;
      mkdirSync(SHOTS, { recursive: true });
      const name = (url === "/" ? "home" : url.slice(1).replace(/[/?=&]/g, "_")) + `-${w}.png`;
      await page.screenshot({ path: path.join(SHOTS, name), fullPage: false });
    }
    } finally {
      await ctx.close();
    }
    console.log(`PROD ${w}px ${JSON.stringify(report, null, 1)}`);
    expect(report).toEqual({});
  });
}
