// docs/OVERHAUL.md §A (T-301), shortened Dec 7 (owner: one short front page): the signed-out landing. Signed-out / exists only with
// DEMO_MODE=false, so this runs in the paid config (in-app Supabase/Stripe mock). Checks: no banned word or big count in the server HTML or
// the hydrated page (title + meta included); sections in order; ONE primary button and the first real bet in the first screen at 390×844
// and 1440×900; 3 one-line steps, a price line with a link (no plan cards), 3 collapsed questions; no quarter/half bets; page length.
// LANDING_SHOTS=1 also writes the first-screen and full-page screenshots to docs/overhaul-evidence/A/.
import { expect, test, type Page } from "./fixtures";
import { bannedHits, readableText } from "../lib/banned";

const SIZES = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const ORDER = ["landing-hero", "landing-cta", "landing-bets", "landing-steps", "landing-price", "landing-faq"];
const CARD = '[data-testid="bet-card"], [data-row]';   // the bet card's wrapper
const PART = /\b(1st|2nd|3rd|4th)\s+(quarter|half|period)|\b(quarter|half|period|inning|regulation)\b/i;   // never on the front page while anything else exists

test("server HTML of / has no banned word or count above 3 digits", async ({ request }) => {
  const html = await (await request.get("/")).text();
  expect(html).toContain('data-testid="landing-hero"');
  expect(bannedHits(readableText(html), { counts: true })).toEqual([]);
});

/** What a visitor reads after hydration: page text + title + every description meta. */
async function domText(page: Page, scope = "body", skip?: string): Promise<string> {
  return page.evaluate(([scope, skip]) => {
    const root = document.querySelector(scope)!.cloneNode(true) as HTMLElement;
    if (skip) root.querySelectorAll(skip).forEach((n) => n.remove());
    const live = document.querySelector(scope) as HTMLElement;
    const text = skip ? (document.body.appendChild(root), root.innerText) : live.innerText;
    if (skip) root.remove();
    // the same metas lib/banned readableText reads (og:image:width etc. are not text a visitor reads)
    const metas = [...document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"], meta[property="og:title"], meta[name="twitter:title"]')]
      .map((m) => m.getAttribute("content") ?? "");
    return [document.title, ...metas, text].join("\n");
  }, [scope, skip ?? ""] as const);
}

for (const size of SIZES) {
  test(`landing at ${size.width}×${size.height}: words, order, first screen, length`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today's bets most likely to win");
    await expect(page.getByTestId("landing-hero")).toContainText("Kalshi is a US site where you bet on sports and events. Kismet shows which of its bets are most likely to win, and what $10 pays.");   // the paid run has Kalshi data on
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "no sideways scroll").toBeLessThanOrEqual(0);
    // §A: no stats table and no chart anywhere on the landing
    await expect(page.locator("main").locator("table, [role=table], [role=grid], .recharts-wrapper, canvas, svg[aria-label*=chart i]")).toHaveCount(0);

    // Banned words: the whole hydrated page, and (so a card regression is told apart) the page without bet cards.
    expect(bannedHits(await domText(page, "main", CARD), { counts: true }), "landing's own text").toEqual([]);
    expect.soft(bannedHits(await domText(page), { counts: true }), "whole page").toEqual([]);   // soft: the checks below still run

    // Order: headline, button, bets → 3 steps → price line → 3 questions.
    const ys: number[] = [];
    for (const id of ORDER) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, id).not.toBeNull();
      ys.push(box!.y);
    }
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    await expect(page.getByTestId("landing-steps").locator("ol > li")).toHaveCount(3);
    await expect(page.getByTestId("landing-faq").locator("details")).toHaveCount(3);
    await expect(page.getByTestId("landing-faq").locator("details[open]")).toHaveCount(0);   // collapsed
    const cards = page.getByTestId("landing-bets").locator(CARD);
    expect(await cards.count(), "1 to 3 real bets").toBeGreaterThanOrEqual(1);
    expect(await cards.count(), "1 to 3 real bets").toBeLessThanOrEqual(3);
    for (const t of await cards.locator("[data-slot=title]").allInnerTexts()) expect(t, "no quarter/half/period bet on the front page").not.toMatch(PART);
    await expect(cards.first().getByTestId("venue-button")).toHaveText("Bet on Kalshi");
    const price = page.getByTestId("landing-price");
    await expect(price).toContainText("Free: the top 3 bets in each payout range (safer, middle and big payouts). Pro: every bet, 7 days free.");
    await expect(price.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
    await expect(page.getByRole("link", { name: "Start trial" })).toHaveCount(0);   // the plan cards live on /pricing
    await expect(page.getByTestId("landing-cta")).toHaveText("See today's bets, free");
    await expect(page.getByTestId("landing-cta")).toHaveAttribute("href", "/signup");

    // First screen: exactly one primary button in the page body (cards' own bet buttons aside), and it's the sign-up one.
    // The header's and the phone tab bar's "Sign up" are the shell's, not the page's.
    const primaries = await page.locator("main").evaluate((main, card) => {
      const out: string[] = [];
      for (const el of main.querySelectorAll<HTMLElement>("a, button")) {
        if (el.closest(card)) continue;
        const r = el.getBoundingClientRect();
        if (r.width && r.top < innerHeight && r.bottom > 0 && /(^|\s)bg-accent(\s|$)/.test(el.className)) out.push(el.innerText.trim());
      }
      return out;
    }, CARD);
    expect(primaries).toEqual(["See today's bets, free"]);
    await expect(page.getByTestId("landing-no-risk")).toHaveText("Free. No card needed.");
    const cta = (await page.getByTestId("landing-cta").boundingBox())!;
    expect(cta.height).toBeGreaterThanOrEqual(48);   // R2-8: bigger than the 44 px minimum

    // The first real bet starts within the first screen (above the phone's tab bar).
    const first = (await cards.first().boundingBox())!;
    const bar = await page.locator("nav.fixed").first().boundingBox();
    const fold = bar && size.width < 1024 ? bar.y : size.height;
    expect(first.y + 40, "first bet starts within the first screen").toBeLessThan(fold);

    // Short: the page body (header to FAQ) is at most about 2 phone screens on a phone.
    if (size.width < 500) {
      const faq = (await page.getByTestId("landing-faq").boundingBox())!;
      expect(faq.y + faq.height, "landing content ends within ~2 phone screens").toBeLessThanOrEqual(2 * size.height + 80);
    }

    if (process.env.LANDING_SHOTS) {
      const dir = "../../docs/overhaul-evidence/A";
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: `${dir}/home-${size.width}x${size.height}.png` });
      await page.screenshot({ path: `${dir}/home-${size.width}x${size.height}-full.png`, fullPage: true });
    }
  });
}
