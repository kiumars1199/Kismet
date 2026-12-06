// Landing for signed-out visitors at / (docs/OVERHAUL.md §A, T-301; research docs/research/overhaul.md).
// Order: hero (headline, one sentence, one "Sign up free" button, one real bet card) → 3 steps → 3 more real bets →
// plans → 5-question FAQ → one link to /results. No performance numbers, counters, charts or jargon (§A, §E,
// R1-7, R1-8): lib/banned.ts guards the words, e2e-paid/overhaul-landing.spec.ts the rendered page.
// Server component that reads no cookies or headers (lane C renders / statically); the only client code is BetCard and
// the plan cards. Bets come through the Free gate, the same as a Free account's Best bets.
import Link from "next/link";
import { BetCard } from "@/components/market/BetCard";
import { KalshiRowView } from "@/components/screener/KalshiRow";
import { ClosesLine } from "@/components/clock";
import { kalshiListBody } from "@/lib/data/respond";
import { venueCopy } from "@/lib/venueCopy";
import { Plans } from "@/components/pricing/Plans";
import { planBodies } from "@/components/pricing/plan-copy";
import { Faq } from "@/components/pricing/Faq";
import { freeView, gateMarket } from "@/lib/data/gate";
import { listBody } from "@/lib/data/respond";
import { topOrStore } from "@/lib/data/top";
import { bestBetsQuery } from "@/lib/data/counts";
import { bannedHits } from "@/lib/banned";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { KALSHI_HEADLINE, KALSHI_SENTENCE, isKalshiBet, kalshiAgeNote } from "@/lib/kalshiHome";
import { behindWords } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { SITE } from "@/lib/site";
import { FREE_BEST_BETS_A_DAY, FREE_BETS_LINE, FREE_BETS_PHRASE } from "@/lib/entitlements";
import { honestList } from "@/lib/data/honest";
import { BY_CHANCE, sportLabel } from "@/lib/ice-home";
import { kalshiChanceLine } from "@/lib/kalshiChance";
import { planCtx } from "@/lib/billing/planCtx";
import type { ApiRow } from "@/lib/api";
import type { Store } from "@/lib/data/store";
import s from "./landing.module.css";

/** The chosen value proposition (docs/research/overhaul.md, R1-1, R1-2, R1-3). Alternatives: docs/overhaul-evidence/A/NOTES.md. */
export const HEADLINE = "Which Polymarket bets are most likely to win?";
export const SENTENCE = "Placing a bet or two? Kismet lists the open Polymarket bets most likely to win at each payout, says where each chance comes from, and shows what $10 pays.";
export const NO_RISK = `${FREE_BETS_LINE}, free. No card.`;
// The landing's title and description are strings in app/page.tsx generateMetadata (lane C owns that file).

/** One bet in the hero, three below the steps. */
export const LANDING_HERO = 1;
export const LANDING_MORE = 3;
export const LANDING_SAMPLE = "landing";   // the Free daily sample key: every visitor sees the same bets for the day

const SIGNUP = "/signup";
const H2 = "font-heading text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-[36px]";
const CTA = "inline-flex min-h-14 items-center justify-center rounded-input bg-accent px-8 text-[17px] font-semibold text-on-accent shadow-[0_8px_24px_-8px_rgba(140,203,255,0.45)] transition-colors hover:bg-accent-hover";
const LINK = "inline-flex min-h-11 items-center font-medium text-accent-hover underline-offset-4 hover:underline";

/** A Kalshi bet on a real game: its series is a game, spread or total market (KXNBAGAME, KXSERIEAGAME, KXNFLSPREAD...), not fantasy
 *  (KXNFLFFWEEK...), not esports (KXCS2GAME, KXLOLGAME...). Polymarket rows have no kalshi_ticker and are never "games" here. */
const ESPORTS = /CS2|CSGO|LOL|DOTA|VALORANT|ESPORT/;
export function isKalshiGame(m: Pick<ApiRow["market"], "kalshi_ticker" | "niche">): boolean {
  const series = (m.kalshi_ticker ?? "").split("-")[0]!.toUpperCase();
  return /^KX[A-Z0-9]+(GAME|SPREAD|TOTAL)$/.test(series) && !ESPORTS.test(series) && !/esport/i.test(m.niche ?? "");
}

/** Which of the Free sample's rows the landing shows, in order. The sample arrives in Best bets order; bets on
 *  Polymarket US come first (§G2: the site serves the US), one bet per game while there are enough games (then a
 *  second line of a game fills the gap), and never a title that would put a banned word or a big number on the page
 *  (e.g. "Spread: …" lines). */
export function landingBets(rows: ApiRow[], n = LANDING_HERO + LANDING_MORE): ApiRow[] {
  const all = rows.filter((r) => bannedHits(r.market.question, { counts: true }).length === 0);
  // Owner, Dec 6: real games (NBA, NFL, soccer, college...) come before fantasy, esports and other Kalshi bets; order is kept within each group
  const clean = [...all.filter((r) => isKalshiGame(r.market)), ...all.filter((r) => !isKalshiGame(r.market))];
  const ordered = [...clean.filter((r) => r.market.us?.url), ...clean.filter((r) => !r.market.us?.url)];
  const seen = new Set<string>();
  const first = ordered.filter((r) => {
    const game = r.market.event_id || r.market.id;
    return seen.has(game) ? false : (seen.add(game), true);
  });
  return [...first, ...ordered.filter((r) => !first.includes(r))].slice(0, n);
}

/** K1: the Free sample as Kalshi rows (the home list's own Kalshi rows, prices and after-fee payouts), `n` of them, through Free's gate. [] when there
 *  is no Kalshi data. `store` is the Free view (freeView). Shared with /about (lib/aboutKalshi.ts), so both pages show the same bets. */
export async function kalshiSampleRows(store: Store, n = LANDING_HERO + LANDING_MORE): Promise<ApiRow[]> {
  const kb = await kalshiListBody(store, bestBetsQuery({ page_size: FREE_BEST_BETS_A_DAY, strict_tier: true, sort: BY_CHANCE, venue: "kalshi" }), "free", LANDING_SAMPLE).catch(() => undefined);
  // the public page's payload carries Free's banded sides, like every other Free surface (price and payout come from the ask, which banding leaves alone)
  return kb ? landingBets(kb.rows as ApiRow[], n).map(({ market, side }) => { const m = gateMarket(market, "free"); return { market: m, side: m.sides.find((x) => x.side_index === side.side_index) ?? m.best }; }) : [];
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
    return { rows: page ? landingBets(page.rows as ApiRow[]) : [], honest: !!page?.honest };
  } catch {
    return { rows: [], honest: false };   // engine output not there yet: the page still explains the product, with no bet card
  }
}

export async function Landing() {
  const kalshiOn = kalshiDataEnabled();   // K1: Kalshi data on (the owner's switch): the hero names Kalshi, not Polymarket
  const [{ rows, honest }, settings] = await Promise.all([bets(kalshiOn), getSettings()]);
  const hero = rows.slice(0, LANDING_HERO);
  const more = rows.slice(LANDING_HERO);
  const delay = behindWords(settings.free_delay_min);
  // a Kalshi sample is a Kalshi row (its own "Bet on Kalshi" button, price and payout); Polymarket samples stay BetCards
  const wrap = kalshiOn ? "flex flex-col" : "flex";   // switch off: the markup is today's, byte for byte
  const card = (r: ApiRow) => (isKalshiBet(r.market) ? <KalshiRowView r={r} sport={sportLabel(r.market)} chance={kalshiChanceLine(r.market, r.side)} day={<ClosesLine at={r.market.closes_at} />} old={kalshiAgeNote(r.side, Math.floor(Date.now() / 1000))} /> : <BetCard r={r} nonPick={honest} />);

  return (
    <article className="mx-auto flex w-full max-w-6xl flex-col gap-20 pb-12 md:gap-28">
      {/* 1. First screen: what it is, who it's for, what to do next, and one real bet (R1-1, R1-3, R1-4) */}
      <section aria-labelledby="hero-h" data-testid="landing-hero"
        className={`${s.hero} grid items-center gap-8 pt-4 md:pt-12 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pt-20`}>
        <div className="flex max-w-2xl flex-col gap-5 md:gap-6">
          <h1 id="hero-h" className="font-heading text-[34px] font-bold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[44px] lg:text-[60px]">
            {kalshiOn ? KALSHI_HEADLINE : HEADLINE}
          </h1>
          <p className="max-w-[44ch] text-[17px] leading-snug text-soft md:text-[20px]">{kalshiOn ? KALSHI_SENTENCE : SENTENCE}</p>
          <div className="flex flex-col items-start gap-2.5">
            <Link href={SIGNUP} className={CTA} data-testid="landing-cta">Sign up free</Link>
            <p className="text-[15px] text-muted" data-testid="landing-no-risk">{NO_RISK}</p>
          </div>
        </div>
        {hero.length > 0 && (
          <div className="flex w-full max-w-md flex-col gap-2.5 lg:justify-self-end" data-testid="landing-hero-bet">
            <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-muted">One of today&apos;s bets</p>
            {hero.map((r) => <div key={key(r)} className={wrap}>{card(r)}</div>)}
          </div>
        )}
      </section>

      {/* 2. How it works, in everyday words (R1-2) */}
      <section aria-labelledby="steps-h" data-testid="landing-steps" className="flex flex-col gap-8">
        <h2 id="steps-h" className={H2}>How it works</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {steps(kalshiOn).map(([title, text], i) => (
            <li key={title} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5 shadow-sm md:p-6">
              <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-accent-bg font-heading text-[15px] font-bold text-accent-hover">{i + 1}</span>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="text-[15px] leading-relaxed text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 3. Three more real bets, readable signed out (R1-4) */}
      {more.length > 0 && (
        <section aria-labelledby="bets-h" data-testid="landing-bets" className="flex flex-col gap-8">
          <div className="flex max-w-2xl flex-col gap-3">
            <h2 id="bets-h" className={H2}>More of today&apos;s bets</h2>
            <p className="text-[17px] leading-relaxed text-soft">
              Free accounts see {FREE_BETS_PHRASE} like these. Any single bet can lose.
            </p>
          </div>
          <ul className="grid gap-4 md:grid-cols-3">
            {more.map((r) => <li key={key(r)} className={wrap}>{card(r)}</li>)}
          </ul>
        </section>
      )}

      {/* 4. Plans: the pricing page's own cards and buttons, prices unchanged (R1-6) */}
      <section id="plans" aria-labelledby="price-h" data-testid="landing-plans" className="flex scroll-mt-24 flex-col gap-8">
        <div className="flex flex-col gap-3">
          <h2 id="price-h" className={H2}>Start free. Upgrade if you want more.</h2>
          <p className="max-w-2xl text-[17px] leading-relaxed text-soft">
            Free shows {FREE_BETS_PHRASE}, {delay}. Pro and Premium show every bet in each range, live, and start with 7 days free. Cancel any time.
          </p>
        </div>
        <Plans bodies={planBodies(settings.free_delay_min)} ctx={await planCtx({ user: null, tier: "free" })} />  {/* only signed-out visitors get the landing (app/page.tsx) */}
        <Link href="/pricing#compare-h" className={`${LINK} w-fit`}>Compare every feature</Link>
      </section>

      {/* 5. FAQ: the five questions a casual bettor asks before signing up (R1-7: no promise of winnings) */}
      <section aria-labelledby="faq-h" data-testid="landing-faq" className="grid gap-8 lg:grid-cols-[1fr_1.6fr]">
        <h2 id="faq-h" className={H2}>Questions</h2>
        <Faq items={faq(delay, kalshiOn)} />
      </section>

      {/* 6. Results live on their own page, never here (§E) */}
      <p data-testid="landing-results" className="border-t border-border pt-10">
        <Link href="/results" className={`${LINK} text-[17px]`}>See how we track results</Link>
      </p>
    </article>
  );
}

const key = (r: ApiRow) => `${r.market.id}:${r.side.side_index}`;

export const steps = (kalshiOn = false): [string, string][] => [
  ["Sign up free", "Use Google or your email. It takes a minute and needs no card."],
  ["See today's bets", "Each bet shows its chance to win, where that chance comes from, and what $10 pays if it wins. Tap “Why this bet?” for the details."],
  venueCopy(kalshiOn).step,
];
export const STEPS = steps();

/** Five questions, plain answers (R1-7). */
export const faq = (delay: string, kalshiOn = false) => [
  { q: "Is it really free?", a: `Yes. A free account shows ${FREE_BETS_PHRASE}, ${delay}, with no card. Pro and Premium show every bet in each range, live, and start with 7 days free. Cancel any time.` },
  { q: "Does Kismet place bets for me?", a: venueCopy(kalshiOn).placeAnswer },
  { q: "What does “72%” mean?", a: "Out of 100 bets like this one, about 72 should win. It is the sharp sportsbooks' chance when we have it, otherwise the market's own price. It's a guide, not a promise." },
  { q: "Can I lose money?", a: "Yes. Any single bet can lose, including the likely ones, and past results don't promise future ones. Only bet what you can afford to lose." },
  { q: "Who can use it?", a: venueCopy(kalshiOn).whoAnswer(SITE.minAge, SITE.countries) },
];
