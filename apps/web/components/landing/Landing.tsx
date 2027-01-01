// Landing for signed-out visitors at / (docs/OVERHAUL.md §A; owner, Dec 7: one short front page, docs/launch/decisions.md).
// ONE short page, about two phone screens before the footer: headline + one sentence + ONE button ("See today's bets, free" → /signup),
// 3 real bets (the Free daily sample: one per game, whole games first, never a quarter or half), "How it works" in 3 one-line steps,
// one price line with a link to /pricing (the plan cards live there), and 3 collapsed questions. No counters, results or return
// numbers, no long paragraphs: lib/banned.ts guards the words, e2e-paid/overhaul-landing.spec.ts the rendered page. /about is the explainer.
// Server component that reads no cookies or headers (lane C renders / statically); the only client code is the Polymarket BetCard (PolyCard, its own chunk)
// fallback. Bets come through the Free gate, the same as a Free account's Best bets.
import Link from "next/link";
import { DeletedNotice } from "@/components/landing/DeletedNotice";
import { PolyCard } from "@/components/landing/PolyCard";
// The page's three links (Dec 27): on a slow connection a tap on the one button showed nothing until the next page had loaded, 8 s in a
// test at 4 s a request. With this inside the link, the next page's shape is up 150 ms after the tap; a page already fetched never shows it.
import { LinkPending } from "@/components/shell/LinkPending";
import { KalshiRowView } from "@/components/screener/KalshiRow";
import { ClosesLine } from "@/components/clock";
import { gameOf as gameOfMarket, isKalshiGame, isPartOfGame, kalshiGameRank } from "@/lib/kalshiGame";
import { kalshiListBody } from "@/lib/data/respond";
import { venueCopy } from "@/lib/venueCopy";
import { Faq } from "@/components/pricing/Faq";
import { freeView, gateMarket } from "@/lib/data/gate";
import { listBody } from "@/lib/data/respond";
import { topOrStore } from "@/lib/data/top";
import { nowFor } from "@/lib/filters/apply";   // the data's own clock (DATA_CLOCK=scan on fixtures), same as the closed-market filter
import { bestBetsQuery } from "@/lib/data/counts";
import { bannedHits } from "@/lib/banned";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { isKalshiBet, kalshiAgeNote } from "@/lib/kalshiHome";
import { behindWords, timeIsStart } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { FREE_BEST_BETS_A_DAY, FREE_BETS_EXPLAINED, FREE_BETS_PHRASE } from "@/lib/entitlements";
import { honestList } from "@/lib/data/honest";
import { BY_CHANCE, sportLabel } from "@/lib/ice-home";
import type { ApiRow } from "@/lib/api";
import type { FilterState } from "@/lib/filters/state";
import type { Store } from "@/lib/data/store";
import s from "./landing.module.css";

export const HEADLINE = "Today's bets most likely to win";
/** What Kismet does, for someone who has never heard of the venue (owner, Dec 23: "so a baby knows what we do"). The venue is said first, in
 *  plain words: the sentence used to open with "Kalshi bets" and only explain Kalshi two sections down, in "How it works". */
export const sentence = (kalshiOn: boolean) => `${kalshiOn ? "Kalshi is a US site" : "Polymarket is a site"} where you bet on sports and events. Kismet shows which of its bets are most likely to win, and what $10 pays.`;
export const SENTENCE = sentence(false);
export const NO_RISK = "Free. No card needed.";
export const CTA_TEXT = "See today's bets, free";
/** Under the sample bets: the way to the bet checker, which a visitor can use without an account. The link is the page's own name. */
export const CHECK_LEAD = "Already have a bet in mind?";
export const CHECK_LINK = "Check a bet";
// The landing's title and description are strings in app/page.tsx (lane C owns that file).

/** Real bets on the page: three, no more. */
export const LANDING_BETS = 3;
export const LANDING_SAMPLE = "landing";   // the Free daily sample key: every visitor sees the same bets for the day
/** A sample bet must stay open at least this long (audit, Dec 12): the page is prerendered and can be served for a while after it was
 *  built, so a bet closing in minutes would show as "Closed" next to a Bet button. 2 h covers the cache plus a visitor reading. */
export const LANDING_MIN_OPEN_S = 2 * 60 * 60;

const SIGNUP = "/signup";
const H2 = "font-heading text-[22px] font-semibold leading-tight tracking-[-0.01em] md:text-[28px]";
const CTA = "inline-flex min-h-14 w-full items-center justify-center rounded-input bg-accent px-8 text-[17px] font-semibold text-on-accent shadow-[0_8px_24px_-8px_rgba(140,203,255,0.45)] transition-colors hover:bg-accent-hover sm:w-auto";
const LINK = "inline-flex min-h-11 items-center font-medium text-accent-hover underline-offset-4 hover:underline";

export { isKalshiGame };

const gameOf = (r: ApiRow) => gameOfMarket(r.market);
/** A title with no banned word or big number ("Spread: …"): the only bets this page shows. */
const showable = (m: { question: string }) => bannedHits(m.question, { counts: true }).length === 0;

/** Which of the Free sample's rows the landing shows, in order (owner, Dec 7). The sample arrives in Best bets order. Kept in that order within
 *  each group:
 *   1. whole games before partial ones: a quarter, half, period, inning, map or set bet (KXNBA1QTOTAL, "1st Half Total"...) is shown only
 *      when nothing else is left to fill the page;
 *   2. Kalshi game winners (series ending GAME), then full-game spreads and totals, then anything else (fantasy, esports, props);
 *   3. Polymarket US before the rest (§G2: the site serves the US);
 *   4. one bet per game: a Kalshi game is its ticker tail ("26DEC06SACDEN", shared by the winner, spread, total and quarter events of one
 *      game, whose event ids all differ); Polymarket's is its event id. A second line of a game only fills a gap when there are not
 *      enough games; and never a title that would put a banned word or a big number on the page (e.g. "Spread: …" lines);
 *   5. never a bet that closes within LANDING_MIN_OPEN_S. */
export function landingBets(rows: ApiRow[], n = LANDING_BETS, nowS = Math.floor(Date.now() / 1000)): ApiRow[] {
  const openLong = (r: ApiRow) => { const c = r.market.closes_at; return typeof c !== "number" || !Number.isFinite(c) || c - nowS >= LANDING_MIN_OPEN_S; };
  const clean = rows.filter((r) => openLong(r) && showable(r.market));
  const rank = (r: ApiRow) => kalshiGameRank(r.market);
  const whole = [...clean.filter((r) => !isPartOfGame(r.market))];
  const part = clean.filter((r) => isPartOfGame(r.market));
  const order = (xs: ApiRow[]) => {
    const byRank = [0, 1, 2].flatMap((k) => xs.filter((r) => rank(r) === k));
    return [...byRank.filter((r) => r.market.us?.url), ...byRank.filter((r) => !r.market.us?.url)];
  };
  const seen = new Set<string>();
  const firsts = (xs: ApiRow[]) => xs.filter((r) => (seen.has(gameOf(r)) ? false : (seen.add(gameOf(r)), true)));
  const w = order(whole), p = order(part);
  const first = [...firsts(w), ...firsts(p)];
  // enough games: one each; short of games: whole-game second lines come before any partial one
  const pick = [...first.filter((r) => !isPartOfGame(r.market)), ...w.filter((r) => !first.includes(r)), ...first.filter((r) => isPartOfGame(r.market)), ...p.filter((r) => !first.includes(r))];
  return pick.slice(0, n);
}

/** K1: the Free sample as Kalshi rows (the home list's own Kalshi rows, prices and after-fee payouts), `n` of them, through Free's gate. [] when there
 *  is no Kalshi data. `store` is the Free view (freeView). */
export async function kalshiSampleRows(store: Store, n = LANDING_BETS): Promise<ApiRow[]> {
  const nowS = Math.floor(nowFor(store));
  let found: ApiRow[] = [];
  const all: ApiRow[] = [];   // a second line of a game waits until every step has been asked for another game
  for (const step of SAMPLE_STEPS) {
    if (!step.win_prob_min && found.length >= n) break;   // three likely bets, even two of one game: never a long shot under "most likely to win"
    const kb = await kalshiListBody(store, bestBetsQuery({ page_size: FREE_BEST_BETS_A_DAY, strict_tier: true, sort: BY_CHANCE, venue: "kalshi", ...step }), "free", LANDING_SAMPLE, undefined, undefined, false, showable).catch(() => undefined);
    if (!kb) break;
    all.push(...landingBets(kb.rows as ApiRow[], kb.rows.length, nowS));
    found = fillSample([], all, n);
    if (new Set(found.map(gameOf)).size >= n) break;
  }
  // the public page's payload carries Free's banded sides, like every other Free surface (price and payout come from the ask, which banding leaves alone)
  return found.map(({ market, side }) => { const m = gateMarket(market, "free"); return { market: m, side: m.sides.find((x) => x.side_index === side.side_index) ?? m.best }; });
}

/** The leagues a casual US bettor knows (Marc, Dec 26: the three samples were Chinese, Korean and Japanese basketball): NFL, NBA, NHL and college
 *  football and basketball, as taxonomy ids. */
export const FAMILIAR_LEAGUES = ["sports.nfl", "sports.nba", "sports.nhl", "sports.cfb", "sports.ncaab"];

/** The samples to ask for, in order, until the page has its bets (audit, Dec 22: the page said "Today's bets most likely to win" over one 32%
 *  bet closing in 3 days). The likeliest bets are often games about to end, so bets closing soon are left out BEFORE Free's top 3 of each range
 *  are taken, not after. First: whole games that close within a day and are more likely than not to win; then any day; then a little less likely (Dec 24: the likeliest
 *  bets sit on their payout range's edge, 90% pays 1.10x, so a point of live movement drops them, and a 32% bet was shown); then parts of a game (Dec 23: the
 *  likeliest quarters and halves took every place, so two of the three bets were one game's); then, only without three likely bets, whatever is open.
 *  3 h, not LANDING_MIN_OPEN_S's 2: hours_to_close is as old as the scan.
 *  Before all of those, FAMILIAR_LEAGUES: today's games, then the two days after (never a season-long bet), asked for apart from today's so today's
 *  can't take their places. Other leagues only fill the places these leave. Each step costs a pass over every Kalshi bet: keep them few. */
export const SAMPLE_STEPS: Partial<FilterState>[] = [
  { topics: FAMILIAR_LEAGUES, closes_after_h: 3, closes_within_h: 24, win_prob_min: 0.5, periods: ["full"] },
  { topics: FAMILIAR_LEAGUES, closes_after_h: 24, closes_within_h: 72, win_prob_min: 0.5, periods: ["full"] },
  { closes_after_h: 3, closes_within_h: 24, win_prob_min: 0.5, periods: ["full"] },
  { closes_after_h: 3, win_prob_min: 0.5, periods: ["full"] },
  { closes_after_h: 3, win_prob_min: 0.5, win_prob_max: 0.8, periods: ["full"] },
  { closes_after_h: 3, win_prob_min: 0.5, win_prob_max: 0.6, periods: ["full"] },
  { closes_after_h: 3, win_prob_min: 0.5 },
  { closes_after_h: 3 },
];

/** `have`, then rows of `more` until there are `n`: another game first, a second line of a game already shown only when games run out. */
export function fillSample(have: ApiRow[], more: ApiRow[], n: number): ApiRow[] {
  const ids = new Set<string>(), games = new Set<string>();
  const first: ApiRow[] = [], second: ApiRow[] = [];
  for (const r of [...have, ...more]) {
    if (ids.has(r.market.id)) continue;
    ids.add(r.market.id);
    (games.has(gameOf(r)) ? second : first).push(r);
    games.add(gameOf(r));
  }
  return [...first, ...second].slice(0, n);
}

async function bets(kalshiOn: boolean): Promise<{ rows: ApiRow[]; honest: boolean }> {
  try {
    // A signed-out visitor is Free: the same delayed store, Best bets query, daily sample and gate as a Free account.
    const store = freeView(await topOrStore("free"));   // T-295: top.json when it can serve Free, else the full store
    if (kalshiOn) {
      const kr = await kalshiSampleRows(store);   // K1: the samples are Kalshi bets; none loaded: the Polymarket samples below
      if (kr.length) return { rows: kr, honest: true };
    }
    // M2b: while nothing validates the Free sample is the top 3 of each payout range (strict_tier: the home's own query), most likely first
    const patch = honestList(store.meta) ? { strict_tier: true, sort: BY_CHANCE } : {};
    const page = await listBody(store, bestBetsQuery({ page_size: FREE_BEST_BETS_A_DAY, ...patch }), "free", LANDING_SAMPLE);
    return { rows: page ? landingBets(page.rows as ApiRow[], LANDING_BETS, Math.floor(nowFor(store))) : [], honest: !!page?.honest };
  } catch {
    return { rows: [], honest: false };   // engine output not there yet: the page still explains the product, with no bet card
  }
}

export async function Landing() {
  const kalshiOn = kalshiDataEnabled();   // K1: Kalshi data on (the owner's switch): the page names Kalshi, not Polymarket
  const [{ rows, honest }, settings] = await Promise.all([bets(kalshiOn), getSettings()]);
  const delay = behindWords(settings.free_delay_min);
  // a Kalshi sample is a Kalshi row (its own "Bet on Kalshi" button, price and payout); Polymarket samples stay BetCards
  const card = (r: ApiRow) => (isKalshiBet(r.market) ? <KalshiRowView r={r} sport={sportLabel(r.market)} day={<ClosesLine at={r.market.closes_at} start={timeIsStart(r.market)} />} old={kalshiAgeNote(r.side, Math.floor(Date.now() / 1000))} hideWhenClosed={process.env.DATA_CLOCK !== "scan"} /> : <PolyCard r={r} nonPick={honest} />);

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-9 pb-10 md:gap-12">
      <DeletedNotice />{/* only after deleting an account (/?deleted=1); takes no room otherwise */}
      {/* 1. What it is and the one thing to do next */}
      <section aria-labelledby="hero-h" data-testid="landing-hero" className={`${s.hero} flex max-w-2xl flex-col gap-3.5 pt-2 md:pt-10`}>
        <h1 id="hero-h" className="font-heading text-[32px] font-bold leading-[1.08] tracking-[-0.03em] text-balance sm:text-[44px]">{HEADLINE}</h1>
        <p className="max-w-[44ch] text-[17px] leading-snug text-soft md:text-[20px]">{sentence(kalshiOn)}</p>
        <div className="flex flex-col items-stretch gap-2 pt-1.5 sm:items-start">
          <Link href={SIGNUP} prefetch={true} className={CTA} data-testid="landing-cta">{CTA_TEXT}<LinkPending late /></Link>
          <p className="text-center text-[14px] text-muted sm:text-left" data-testid="landing-no-risk">{NO_RISK}</p>
        </div>
      </section>

      {/* 2. Three real bets, readable signed out */}
      {rows.length > 0 && (
        <section aria-labelledby="bets-h" data-testid="landing-bets" className="flex flex-col gap-3">
          <h2 id="bets-h" className={H2}>A few of today&apos;s bets</h2>
          {/* One column on every screen (Dec 27). On a wide screen these were three columns about 245 px each: the bet button took half a
              card, and "63% chance · pays 1.55x / $10 → $15.47" broke into five short lines beside it. A row each, as on Today. */}
          <ul className="grid grid-cols-1 gap-3">
            {rows.map((r) => <li key={key(r)} className="flex min-w-0 flex-col">{card(r)}</li>)}
          </ul>
        </section>
      )}

      {/* Dec 24: Check a bet works signed out, and nothing on this page led to it (only the footer did). One line, under the bets. */}
      <p data-testid="landing-check" className="-mt-3 flex flex-wrap items-center gap-x-1.5 text-[15px] text-muted">
        {CHECK_LEAD} <Link href="/check" className={LINK}>{CHECK_LINK}<LinkPending late /></Link>
      </p>

      {/* 3. How it works: three lines */}
      <section aria-labelledby="steps-h" data-testid="landing-steps" className="flex flex-col gap-3">
        <h2 id="steps-h" className={H2}>How it works</h2>
        <ol className="flex flex-col gap-2.5">
          {steps(kalshiOn).map((text, i) => (
            <li key={text} className="flex items-start gap-3 text-[16px] leading-snug text-soft">
              <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full bg-accent-bg font-heading text-[14px] font-bold text-accent-hover">{i + 1}</span>
              <span className="pt-0.5">{text}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* 4. Price: one line and a link; the plan cards are on /pricing */}
      <section aria-labelledby="price-h" data-testid="landing-price" className="flex flex-col gap-1 rounded-card border border-border bg-surface px-4 py-3.5">
        <h2 id="price-h" className="sr-only">Price</h2>
        <p className="text-[16px] leading-snug text-soft"><strong className="font-semibold text-text">Free:</strong> {FREE_BETS_EXPLAINED}. <strong className="font-semibold text-text">Pro:</strong> {proLine(kalshiOn)}</p>
        <Link href="/pricing" className={`${LINK} w-fit`}>See plans<LinkPending late /></Link>
      </section>

      {/* 5. Three short questions (no promise of winnings) */}
      <section aria-labelledby="faq-h" data-testid="landing-faq" className="flex flex-col gap-3">
        <h2 id="faq-h" className={H2}>Questions</h2>
        <Faq items={faq(delay, kalshiOn)} />
      </section>
    </article>
  );
}

const key = (r: ApiRow) => `${r.market.id}:${r.side.side_index}`;

/** "How it works" in three short steps: what we do, where the chance comes from, who places the bet (Marc, Dec 23: "they need to
 *  understand what we do"). */
export const steps = (kalshiOn = false): string[] => [
  `We check the open bets on ${kalshiOn ? "Kalshi" : "Polymarket"}, so you don't have to.`,   // what the venue is: the sentence under the headline
  `You see each bet's chance to win and what $10 pays. The chance comes from the sportsbooks pros watch, or ${kalshiOn ? "Kalshi" : "Polymarket"}'s own price.`,
  `Like one? Bet on ${kalshiOn ? "Kalshi" : "Polymarket"}. Kismet never places bets for you.`,
];
export const STEPS = steps();

/** Three questions, plain answers (R1-7). */
/** What Pro adds, on the price line. With Kalshi, Free's prices are live too, so "live" is not the difference: every bet is. */
export const proLine = (kalshiOn: boolean) => (kalshiOn ? "every bet, 7 days free." : "every bet, live, 7 days free.");
export const faq = (delay: string, kalshiOn = false) => [
  // Kalshi: Free sees the same live Kalshi prices as Pro (decisions.md K2; the plan cards say "Kalshi prices live"). This answer said Free
  // was "at least 15 minutes behind" and that Pro adds "live", which is only true of Polymarket (Dec 24). Kalshi off: the old words, unchanged.
  { q: "Is it really free?", a: kalshiOn
    ? `Yes. A free account shows ${FREE_BETS_PHRASE}, with live Kalshi prices and no card. Pro and Premium show every bet in each range and start with 7 days free. Cancel any time.`
    : `Yes. A free account shows ${FREE_BETS_PHRASE}, ${delay}, with no card. Pro and Premium show every bet in each range, live, and start with 7 days free. Cancel any time.` },
  { q: "Does Kismet place bets for me?", a: venueCopy(kalshiOn).placeAnswer },
  { q: "Can I lose money?", a: "Yes. Any single bet can lose, including the likely ones, and past results don't promise future ones. Only bet what you can afford to lose." },
];
