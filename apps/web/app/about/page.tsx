// Landing at /about (T-28, F-20; moved from / by T-70, docs/13). Live counters and preview cards come from the store; tiles from backtest.json.
import { bestBetsCount } from "@/lib/data/counts";
import { can } from "@/lib/entitlements";
import { REFRESH_WORDS } from "@/lib/freshness";
import Link from "next/link";
import { Plans } from "@/components/pricing/Plans";
import { planBodies } from "@/components/pricing/plan-copy";
import { Faq } from "@/components/pricing/Faq";
import { ProofLine } from "@/components/results/ProofLine";
import { HIT_RATE_VS_PROFIT, SAME_FOR_EVERYONE, hitRateLive, liveBase, siteProof, withLiveHitRate } from "@/lib/proof";
import { planCtx } from "@/lib/billing/planCtx";
import { getSettings } from "@/lib/settings";
import { getMe } from "@/lib/auth/server";
import { HONEST_LINE, noPicks } from "@/lib/zeroPicks";
import { honestList } from "@/lib/data/honest";
import { freeView, gateMarket } from "@/lib/data/gate";
import { apply } from "@/lib/filters/apply";
import { FilterState } from "@/lib/filters/state";
import { BY_CHANCE, RANGES, chanceLine, rangePatch } from "@/lib/ice-home";
import type { Store } from "@/lib/data/store";
import { topOrStore } from "@/lib/data/top";
import { pendingLine } from "@/lib/data/respond";
import { PendingState } from "@/components/screener/States";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { venueCopy } from "@/lib/venueCopy";
import { RETURN_HELP, formatCount, pays } from "@/lib/format";
import { chancePct, pricePct } from "@/lib/chance";
import { betQuote } from "@/lib/betFigures";
import { BetCard } from "@/components/market/BetCard";
import { allRows, topByReturn } from "@/lib/topBets";
import { aboutKalshi } from "@/lib/aboutKalshi";
import { KalshiRowView } from "@/components/screener/KalshiRow";
import { ClosesLine } from "@/components/clock";
import { kalshiAgeNote, kalshiPaysText } from "@/lib/kalshiHome";
import { kalshiChanceLine } from "@/lib/kalshiChance";
import { sportLabel } from "@/lib/ice-home";

export const dynamic = "force-static";
/** Google sign-in is offered only once the owner has configured the provider (as on /login, components/auth/LoginForm.tsx). */
const GOOGLE = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";   // T-295: prerendered + revalidated (lib/static-routes.ts); signed in: app/signed-in/*
export const revalidate = 300;
export const metadata = { title: "How it works" };

const n = (x: number | undefined) => formatCount(x);   // docs/18 §4

const steps = (c: ReturnType<typeof venueCopy>): [string, string][] => [
  ["Read the price", `A Yes priced at 68% means the market gives it a 68% chance, and it pays about 1.47x. ${c.aboutRead}, ${REFRESH_WORDS}.`],
  ["Check the sportsbooks", "For sports we also look up what sharp sportsbooks, the ones pros watch, give the same bet, with their margin taken out. That is the chance we show when we have it. When we don't, it is the market's own price after fees."],
  ["Pick your payout", "Choose a payout range: 1.1–1.5x, 1.5–3x or 3x+. Inside it the most likely winner comes first, and every row says where its chance comes from. You decide what to do with it."],
];

const faqs = (c: ReturnType<typeof venueCopy>): { q: string; a: React.ReactNode; id?: string; open?: boolean }[] => [
  { q: "Where does the chance come from?", a: "From sharp sportsbooks when we can match the bet to their odds, with their margin taken out: the row says “Sharp sportsbooks”. When we can't, it is the market's own price after fees: the row says “Market price”. Either way it is a guide, not a promise." },
  { q: "Do these bets usually win?", a: HIT_RATE_VS_PROFIT },
  { q: "Is this betting advice?", a: `No. It's market analytics, based on how past markets settled. ${SAME_FOR_EVERYONE} Any single bet can lose.` },
  { q: "How do you track results?", a: <>Every bet we list is logged the moment we show it and graded when its market settles, at the asking price plus the fee. That live record is on <Link href="/results" className="text-accent-hover underline-offset-4 hover:underline">Results</Link>. Our earlier backtest used prices you couldn&apos;t actually get, so we don&apos;t quote it as a result.</> },
  { q: "Which markets do you cover?", a: c.aboutCover },
];

/** Kalshi counters and sample rows from the Free view of the scan (the landing's own); undefined: switch off, no Kalshi data, or any failure. */
const freeKalshi = () => topOrStore("free").then((s) => aboutKalshi(freeView(s))).catch(() => undefined);

export default async function Page() {
  const copy = venueCopy(kalshiDataEnabled());
  const me = await getMe();
  const tier = me.tier;   // landing preview: same tier shaping and Free delay as the API (docs/15)
  let store: Store;
  try {
    store = await topOrStore(tier);   // T-295: top.json (every best bet) when it can serve this tier, else the full store
  } catch (e) {
    return <div className="mx-auto w-full max-w-[720px] pt-4 md:pt-10"><PendingState line={pendingLine(e)} /></div>;
  }
  // T-291 #13: the top 3 by the return each card shows (the shared cardReturn), across every matching bet
  // M2b: while nothing validates, the top of each payout range by chance (the home's own list) takes the place of the picks
  const honest = honestList(store.meta);
  const ranges = honest ? RANGES.map((r) => apply(store, FilterState.parse({ view: "flags", ...rangePatch(r), sort: BY_CHANCE, group_by_event: false, page_size: 1 }))) : [];
  const top = honest
    ? ranges.flatMap((p) => p.rows.slice(0, 1)).map(({ market, side }) => { const m = gateMarket(market, tier); return { market: m, side: m.sides.find((x) => x.side_index === side.side_index) ?? m.best }; })
    : topByReturn(allRows(store, { view: "flags", verdicts: ["worth it"] }), 3, tier);
  const bestCount = honest ? ranges.reduce((a, p) => a + p.total, 0) : bestBetsCount(store, { free: !can(tier, "live_data") }).total;   // T-288 + QA-A #26: the one count, as this tier's list counts
  const settled = liveBase(store.ledgerSummary)?.graded;
  // K1: with the Kalshi switch on, the counters and preview cards are Kalshi's (the Free sample, like the landing); none loaded: the Polymarket ones above
  const k = kalshiDataEnabled() ? await freeKalshi() : undefined;
  const kRows = k?.rows ?? [];
  const none = noPicks(store.meta);   // the scan flagged no pick at all
  const now = Math.floor(Date.now() / 1000);
  const kcard = (r: (typeof kRows)[number]) => <KalshiRowView r={r} sport={sportLabel(r.market)} chance={kalshiChanceLine(r.market, r.side)} day={<ClosesLine at={r.market.closes_at} />} old={kalshiAgeNote(r.side, now)} />;

  return (
    <article className="mx-auto flex max-w-6xl flex-col gap-20 pb-8 md:gap-24">
      <section className="grid min-w-0 items-end gap-10 pt-4 md:pt-10 lg:grid-cols-[1.15fr_1fr]">
        <div className="flex w-full min-w-0 flex-col gap-6">
          <h1 className="font-heading text-[40px] font-extrabold leading-[1.05] tracking-[-0.02em] md:text-[56px]">See the most likely winners at every payout.</h1>
          <p className="max-w-xl text-[17px] leading-relaxed text-muted">
            {copy.aboutIntro} and lists the most likely winners at each payout, with where each chance comes from: sharp sportsbooks when we can match the bet, otherwise the market&apos;s own price.
          </p>
          {kRows[0] ? (
            <div data-testid="welcome-top" className="flex w-full min-w-0 max-w-md items-center gap-3.5 rounded-card border border-accent bg-surface p-4">
              <span className="font-heading text-[34px] font-extrabold leading-none text-accent">{kalshiPaysText(kRows[0].side.ask)}</span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[17px] font-bold">{kRows[0].market.question}</span>
                <span className="text-[13px] text-faint">{kalshiChanceLine(kRows[0].market, kRows[0].side)}</span>
              </span>
            </div>
          ) : top[0] && (
            <div data-testid="welcome-top" className="flex w-full min-w-0 max-w-md items-center gap-3.5 rounded-card border border-accent bg-surface p-4">
              <span className="font-heading text-[34px] font-extrabold leading-none text-accent">{honest ? betQuote(top[0].market, top[0].side).paysText : chancePct(top[0].side.win_prob)}</span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[17px] font-bold">{top[0].market.question}</span>
                <span className="text-[13px] text-faint">{honest ? chanceLine(top[0].market, top[0].side) : `price ${pricePct(top[0].side.ask)} · pays ${pays(top[0].side.ask)}`}</span>
              </span>
            </div>
          )}
          <div className="flex max-w-md flex-col gap-2.5">
            {/* The real Google OAuth start (app/api/auth/google), a plain form so this prerendered page ships no extra JS. The 18+ and
                Terms box is required by the browser and checked again by the server, like on /signup. Shown once Google is configured. */}
            {GOOGLE && (
              <form method="post" action="/api/auth/google" className="flex flex-col gap-2.5" data-testid="welcome-google">
                <input type="hidden" name="next" value="/onboarding" />
                <label className="flex min-h-11 items-center gap-3 text-[13px] text-muted">
                  <input type="checkbox" name="accept" required className="size-5 flex-none accent-accent" />
                  <span>I&apos;m 18 or older and agree to the <Link href="/terms" className="underline underline-offset-2">Terms</Link></span>
                </label>
                <button type="submit" className="flex min-h-[52px] w-full items-center justify-center rounded-button bg-accent px-6 text-base font-bold text-on-accent hover:bg-accent-hover">Continue with Google</button>
              </form>
            )}
            <Link href="/signup" className="flex min-h-[52px] items-center justify-center rounded-button border border-border bg-surface px-6 text-base font-semibold hover:border-accent-border">Continue with email</Link>
            <p className="text-center text-[13px] text-faint">18+ only. Market analytics, not financial advice.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Link href="/markets" prefetch={false} className="flex min-h-11 items-center rounded-button px-3 text-sm font-medium text-muted hover:text-text">Open screener</Link>
            <Link href="/" className="flex min-h-11 items-center rounded-button px-3 text-sm font-medium text-muted hover:text-text">See the list</Link>
          </div>
        </div>
        <dl className="grid min-w-0 grid-cols-3 gap-4 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <Counter label={k ? "Kalshi markets checked" : "markets checked"} value={n(k ? k.checked : store.meta.markets_scanned)} />
          <Counter label={k ? "open Kalshi bets listed" : honest ? "open bets listed" : "best bets right now"} value={n(k ? k.listed : bestCount)} accent />
          <Counter label="live bets settled" value={n(settled)} />
        </dl>
        {none && <p data-testid="no-picks" className="text-[15px] leading-relaxed text-soft lg:col-span-2"><strong className="text-text">{HONEST_LINE}</strong></p>}
      </section>

      <section aria-labelledby="how-h" className="flex flex-col gap-6">
        <h2 id="how-h" className="text-[28px] font-semibold tracking-[-0.01em]">How it works</h2>
        <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
          {steps(copy).map(([t, d], i) => (
            <li key={t} className="flex flex-col gap-2 border-t border-border pt-4">
              <span className="font-heading text-sm font-semibold text-accent">Step {i + 1}</span>
              <h3 className="text-lg font-semibold">{t}</h3>
              <p className="text-sm leading-relaxed text-soft">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="now-h" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="now-h" className="text-[28px] font-semibold tracking-[-0.01em]">{honest || k ? "Most likely right now" : "Best bets right now"}</h2>
            <p className="mt-1 text-sm text-muted" title={honest || k ? undefined : RETURN_HELP}>{kRows.length ? "The open Kalshi bets most likely to win. Live from the last scan." : honest ? "The most likely winner in each payout range. Live from the last scan." : "Top 3 by chance to win and payout, among bets with at least a 40% chance. Live from the last scan."}</p>
          </div>
          <Link href="/" className="flex min-h-11 items-center text-accent-hover hover:underline">{k ? `All ${n(k.listed)} open bets` : honest ? `All ${n(bestCount)} open bets` : `All ${n(bestCount)} best bets`}</Link>
        </div>
        {kRows.length ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {kRows.map((r) => <div key={`${r.market.id}:${r.side.side_index}`} className="flex flex-col">{kcard(r)}</div>)}
          </div>
        ) : top.length ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {top.map((r) => <BetCard key={r.market.id} r={{ market: r.market, side: r.side }} nonPick={honest} />)}
          </div>
        ) : (
          <p className="rounded-card border border-border bg-surface p-6 text-soft">{none ? HONEST_LINE : "No best bets in the last scan. The next scan may find some."}</p>
        )}
      </section>

      <section aria-labelledby="results-h" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="results-h" className="text-[28px] font-semibold tracking-[-0.01em]">How they&apos;ve done live</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">Every bet we&apos;ve listed, graded at the price you&apos;d really pay plus the fee. Past results, not a promise.</p>
          </div>
          <Link href="/results" className="flex min-h-11 items-center text-accent-hover hover:underline">Full results and limits</Link>
        </div>
        <ProofLine p={siteProof({ backtest: store.backtest, ledger: store.ledgerSummary, since: store.ledgerSince })} className="text-[15px] leading-relaxed text-soft" />
      </section>

      <section aria-labelledby="plans-h" className="flex flex-col gap-6">
        <h2 id="plans-h" className="text-[28px] font-semibold tracking-[-0.01em]">Plans</h2>
        <Plans bodies={planBodies((await getSettings()).free_delay_min)} ctx={await planCtx(me)} />
        <Link href="/pricing" className="flex min-h-11 w-fit items-center text-accent-hover hover:underline">Compare every feature</Link>
      </section>

      <section aria-labelledby="faq-h" className="flex flex-col gap-6">
        <h2 id="faq-h" className="text-[28px] font-semibold tracking-[-0.01em]">Questions</h2>
        <Faq items={withLiveHitRate(faqs(copy), hitRateLive(store.ledgerSummary))} />
      </section>
    </article>
  );
}

function Counter({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`font-heading text-[28px] font-bold leading-tight tracking-[-0.02em] md:text-[34px] ${accent ? "text-accent" : ""}`}>{value}</dd>
    </div>
  );
}

