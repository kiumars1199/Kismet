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
import { NO_PICKS_LINE, NO_PICKS_TITLE, noPicks } from "@/lib/zeroPicks";
import type { Store } from "@/lib/data/store";
import { topOrStore } from "@/lib/data/top";
import { pendingLine } from "@/lib/data/respond";
import { PendingState } from "@/components/screener/States";
import { RETURN_HELP, formatCount, pays } from "@/lib/format";
import { chancePct, pricePct } from "@/lib/chance";
import { BetCard } from "@/components/market/BetCard";
import { RETURN_HELP_ONE } from "@/lib/betFigures";
import { allRows, topByReturn } from "@/lib/topBets";

export const dynamic = "force-static";
/** Google sign-in is offered only once the owner has configured the provider (as on /login, components/auth/LoginForm.tsx). */
const GOOGLE = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";   // T-295: prerendered + revalidated (lib/static-routes.ts); signed in: app/signed-in/*
export const revalidate = 300;
export const metadata = { title: "How it works" };

const n = (x: number | undefined) => formatCount(x);   // docs/18 §4

const STEPS: [string, string][] = [
  ["Read the price", `A Yes priced at 68% means the market gives it a 68% chance, and it pays about 1.47x. We check every open Polymarket market, ${REFRESH_WORDS}.`],
  ["Check the history", "How often did bets like this one win? Same sport or topic, same kind of bet, same time before close, across thousands of settled markets."],
  ["Show the gap", "When bets like it won more often than the price says, after the fee and what you'd really pay, it's a best bet. You decide what to do with it."],
];

const FAQ: { q: string; a: React.ReactNode; id?: string; open?: boolean }[] = [
  { q: "What is estimated return?", a: <>{RETURN_HELP_ONE} Example: a 90% chance at a 1.39x payout is 0.90 × 1.39 − 1 ≈ +25%, about +$2.50 per $10 bet on average. It is not a promise: any single bet can lose.</> },
  { id: "returns", open: true, q: "Why do I see more than one return number?", a: <>
    A bet shows one return on its card: the <strong>estimated return</strong> at today&apos;s price, after the fee. The same figure appears in &ldquo;Why this bet?&rdquo;, the details and the table.
    {" "}&ldquo;Why this bet?&rdquo; adds the <strong>live record so far</strong>: every best bet since launch, all payouts together, graded at the price you&apos;d really pay.
    {" "}The estimate and the live record answer different questions, so they can differ, and so far the live record has come in below the estimates. Both are past results, not a promise. </> },
  { q: "Do best bets usually win?", a: HIT_RATE_VS_PROFIT },
  { q: "Is this betting advice?", a: `No. It's market analytics, based on how past markets settled. ${SAME_FOR_EVERYONE} Any single bet can lose.` },
  { q: "How do you track results?", a: <>Every best bet is logged the moment we show it and graded when its market settles, at the asking price plus the fee. That live record, split by how highly we rated each bet, is on <Link href="/track-record" className="text-accent-hover underline-offset-4 hover:underline">Results</Link>. Our earlier backtest used prices you couldn&apos;t actually get, so we don&apos;t quote it as a result.</> },
  { q: "Which markets do you cover?", a: "Polymarket today. Kalshi later, once we have their permission to use the data." },
];

export default async function Page() {
  const me = await getMe();
  const tier = me.tier;   // landing preview: same tier shaping and Free delay as the API (docs/15)
  let store: Store;
  try {
    store = await topOrStore(tier);   // T-295: top.json (every best bet) when it can serve this tier, else the full store
  } catch (e) {
    return <div className="mx-auto w-full max-w-[720px] pt-4 md:pt-10"><PendingState line={pendingLine(e)} /></div>;
  }
  // T-291 #13: the top 3 by the return each card shows (the shared cardReturn), across every matching bet
  const top = topByReturn(allRows(store, { view: "flags", verdicts: ["worth it"] }), 3, tier);
  const bestCount = bestBetsCount(store, { free: !can(tier, "live_data") }).total;   // T-288 + QA-A #26: the one count, as this tier's list counts
  const settled = liveBase(store.ledgerSummary)?.graded;
  const none = noPicks(store.meta);   // T-hon1: the scan flagged no Best bet at all

  return (
    <article className="mx-auto flex max-w-6xl flex-col gap-20 pb-8 md:gap-24">
      <section className="grid min-w-0 items-end gap-10 pt-4 md:pt-10 lg:grid-cols-[1.15fr_1fr]">
        <div className="flex w-full min-w-0 flex-col gap-6">
          <h1 className="font-heading text-[40px] font-extrabold leading-[1.05] tracking-[-0.02em] md:text-[56px]">Find the bets the market got wrong.</h1>
          <p className="max-w-xl text-[17px] leading-relaxed text-muted">
            Kismet checks thousands of Polymarket and Kalshi bets and shows the ones priced below their real chance of winning, only when they pass our checks.
          </p>
          {top[0] && (
            <div data-testid="welcome-top" className="flex w-full min-w-0 max-w-md items-center gap-3.5 rounded-card border border-accent bg-surface p-4">
              <span className="font-heading text-[34px] font-extrabold leading-none text-accent">{chancePct(top[0].side.win_prob)}</span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[17px] font-bold">{top[0].market.question}</span>
                <span className="text-[13px] text-faint">price {pricePct(top[0].side.ask)} · pays {pays(top[0].side.ask)}</span>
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
            <Link href="/" className="flex min-h-11 items-center rounded-button px-3 text-sm font-medium text-muted hover:text-text">See best bets</Link>
          </div>
        </div>
        <dl className="grid min-w-0 grid-cols-3 gap-4 border-t border-border pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <Counter label="markets checked" value={n(store.meta.markets_scanned)} />
          <Counter label="best bets right now" value={n(bestCount)} accent />
          <Counter label="live bets settled" value={n(settled)} />
        </dl>
        {none && <p data-testid="no-picks" className="text-[15px] leading-relaxed text-soft lg:col-span-2"><strong className="text-text">{NO_PICKS_TITLE}.</strong> {NO_PICKS_LINE}</p>}
      </section>

      <section aria-labelledby="how-h" className="flex flex-col gap-6">
        <h2 id="how-h" className="text-[28px] font-semibold tracking-[-0.01em]">How it works</h2>
        <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
          {STEPS.map(([t, d], i) => (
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
            <h2 id="now-h" className="text-[28px] font-semibold tracking-[-0.01em]">Best bets right now</h2>
            <p className="mt-1 text-sm text-muted" title={RETURN_HELP}>Top 3 by estimated return, among bets with at least a 40% chance. Live from the last scan.</p>
          </div>
          <Link href="/" className="flex min-h-11 items-center text-accent-hover hover:underline">All {n(bestCount)} best bets</Link>
        </div>
        {top.length ? (
          <div className="grid gap-3.5 md:grid-cols-3">
            {top.map((r) => <BetCard key={r.market.id} r={{ market: r.market, side: r.side }} />)}
          </div>
        ) : (
          <p className="rounded-card border border-border bg-surface p-6 text-soft">{none ? `${NO_PICKS_TITLE}. ${NO_PICKS_LINE}` : "No best bets in the last scan. The next scan may find some."}</p>
        )}
      </section>

      <section aria-labelledby="results-h" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="results-h" className="text-[28px] font-semibold tracking-[-0.01em]">How they&apos;ve done live</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">Every best bet we&apos;ve shown, graded at the price you&apos;d really pay plus the fee. Past results, not a promise.</p>
          </div>
          <Link href="/track-record" className="flex min-h-11 items-center text-accent-hover hover:underline">Full results and limits</Link>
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
        <Faq items={withLiveHitRate(FAQ, hitRateLive(store.ledgerSummary))} />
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

