// Pricing (T-28, F-20): tier cards, feature table (docs/01 § Tiers, in display language), FAQ.
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { venueCopy } from "@/lib/venueCopy";
import Link from "next/link";
import { Plans } from "@/components/pricing/Plans";
import { PricingClose } from "@/components/pricing/PricingClose";
import { planBodies } from "@/components/pricing/plan-copy";
import { Faq } from "@/components/pricing/Faq";
import { ProofLine } from "@/components/results/ProofLine";
import { getKalshiRecord, getResults } from "@/lib/data/top";
import { HIT_RATE_VS_PROFIT, kalshiGamesLine, sameForEveryone, hitRateLive, proofSummary, siteProof, withLiveHitRate } from "@/lib/proof";
import { planCtx } from "@/lib/billing/planCtx";
import { ACCOUNT_VIA_LOGIN } from "@/lib/auth/public-paths";
import { authEnabled } from "@/lib/auth/server";
import { MAX_LEGS } from "@/lib/combos";
import { getSettings } from "@/lib/settings";
import { tradingEnv } from "@/lib/trade/server";
import { behindWords, usd } from "@/lib/format";
import { SITE } from "@/lib/site";
import { FREE_BETS_EXPLAINED, FREE_BETS_LINE, quota } from "@/lib/entitlements";
import { CONNECTOR_NAME, connectorAllowance } from "@/lib/connector-plan";
import { HONEST_LINE, noPicks } from "@/lib/zeroPicks";
import { refundShort } from "@/lib/refund-short";

export const dynamic = "force-static";   // T-295: prerendered + revalidated (lib/static-routes.ts); signed in: app/signed-in/*
export const revalidate = 300;
export const metadata = { title: "Pricing", description: "Free, Pro and Premium plans for Kismet. Start free; paid plans include a 7-day trial and cancel any time.", alternates: { canonical: "/pricing" } };

const up = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const rows = (delay: number, freeRows: number): [string, string, string, string][] => [
  ["Bets in each payout range", FREE_BETS_LINE, "Every bet", "Every bet"],
  // audit, Dec 12: Kalshi prices are read live on every plan (lib/data/kalshi-live.ts); the Polymarket scan runs about every 15 minutes
  ["Prices", `Kalshi live · Polymarket ${behindWords(delay)}`, "Kalshi live · Polymarket every ~15 min", "Kalshi live · Polymarket every ~15 min"],
  ["All open bets", `Top ${freeRows} ${freeRows === 1 ? "row" : "rows"}`, "Unlimited", "Unlimited"],   // the site setting (free_rows), as the list itself cuts: "10" was typed in here
  ["Bet and parlay checker", `${quota("free", "checks_day")} check a day`, "Unlimited", "Unlimited"],
  ["Bets per parlay you check", `Up to ${quota("free", "combo_legs")}`, `Up to ${quota("pro", "combo_legs")}`, "Unlimited"],   // owner, Dec 1: no limit (a safety ceiling of 50, far above any real parlay)
  ["Parlay builder", "—", "—", `Up to ${MAX_LEGS} bets`],   // the builder's own limit: "Unlimited" above is the checker's
  ["Search Kalshi bets, and Kalshi links in the bet checker", "Yes", "Yes", "Yes"],
  ["Filters", "Topic, sport, price", "All", "All"],
  ["Saved views", "1", "25", "Unlimited"],
  ["Dashboards", "—", "3", "Unlimited"],
  ["My list", "10 bets", "Unlimited", "Unlimited"],
  ["Alerts", "—", "Email and phone, no limit", "Same as Pro"],
  ["Price check (order book, stake table)", "First share only", "Full", "Full"],
  ["My bets: profit and closing-price tracking", "—", "Yes", "Yes"],
  ["Results and win-chance charts", "Yes", "Yes", "Yes"],
  [CONNECTOR_NAME, "—", up(connectorAllowance("pro")), up(connectorAllowance("premium"))],   // #38/#58/#72: lib/connector-plan.ts
  ["CSV export", "—", "Yes", "Yes"],
];

// Jan 2: nothing on this page said the trial asks for a card. The home page says "No card needed" (of the Free plan), so the card form at
// checkout came as a surprise. Checkout collects one (app/api/stripe/checkout: Stripe's default for a subscription with a trial).
const TRIAL_ANSWER = "New to Pro or Premium? Your first 7 days are free, once per account. You add a card to start, and it is not charged during the trial. Cancel before the trial ends and you pay nothing. After that the plan renews monthly or yearly until you cancel.";
const pricingFaq = (delay: number): { q: string; a: React.ReactNode }[] => [
  // Dec 24: it said "Pro and Premium start with 7 days free" to everyone. The trial is once per account (Terms: "if you haven't had one
  // before"; the plan cards: "New here?"), so the answer now says so. "Before day 7" → "before it ends": the last day counts.
  { q: "What happens after the free trial?", a: TRIAL_ANSWER },
  // Through Log in (Jan 1), as the legal pages do: this page is the same for everyone, and pointed straight at /account a visitor who
  // was not signed in landed on "Create your free account". Log in passes anyone signed in straight on.
  { q: "Can I cancel any time?", a: <>Yes. Open your <Link href={authEnabled() ? ACCOUNT_VIA_LOGIN : "/account"} className="text-accent-hover underline underline-offset-4">account page</Link> and choose <strong>Manage billing or cancel</strong>. You keep your plan until the end of the period you paid for.</> },
  // Jan 2: the policy refunds a first payment asked for within 7 days, and Pricing never said so or linked it.
  { q: "Can I get a refund?", a: <>{refundShort(SITE.refundPolicy) ?? "It depends on when you ask."} The <Link href="/refunds" className="text-accent-hover underline underline-offset-4">refund policy</Link> has the details.</> },
  { q: "Do these bets usually win?", a: HIT_RATE_VS_PROFIT },
  { q: "Is this betting advice?", a: `No. Kismet is market analytics, based on how past markets settled. ${sameForEveryone(delay)} Any single bet can lose.` },
  { q: "Do you place bets for me?", a: tradingEnv()
    ? "No. Each bet links to Polymarket or Kalshi, where you decide and bet yourself. Paper trading on Kalshi's demo exchange (fake money) sends an order only after you confirm it, every time."
    : venueCopy(kalshiDataEnabled()).pricingPlace },
  { q: "Who can use it?", a: "Adults 18 and over, where prediction markets are legal for them." },
];

/** A plan's price for the period chosen in <Plans> above: yearly unless Monthly is on. Both are in the page; CSS shows one. */
function PeriodPrice({ yearly, monthly }: { yearly: number; monthly: number }) {
  return (
    <>
      {/* …and so does "Monthly" tapped before the code is running, which is only a mark in the address until then (Jan 2) */}
      <span data-price="yearly" className="group-has-[[data-period=monthly]]/pricing:hidden [html:has(#monthly:target)_&]:hidden">{usd(yearly)}/yr</span>
      <span data-price="monthly" className="hidden group-has-[[data-period=monthly]]/pricing:inline [html:has(#monthly:target)_&]:inline">{usd(monthly)}/mo</span>
    </>
  );
}

/** In the Compare plans table on the narrowest phones a column is narrower than "Polymarket" (Jan 2, 320 px): it was cut wherever it ran
 *  out of room, "Polymark" / "et", with no hyphen. Browsers do not hyphenate a name by themselves, so the one good place to break it is
 *  marked (a soft hyphen: invisible unless the word is broken there). */
const breakable = (text: string) => text.replaceAll("Polymarket", "Poly\u00ADmarket");

export default async function Page() {
  const [{ free_delay_min: delay, free_rows: freeRows }, ctx] = await Promise.all([getSettings(), planCtx()]);   // Free delay from site settings, the one place it is set
  const member = !ctx.demo && ctx.signedIn && ctx.tier !== "free";   // the same rule as hasPaidPlan in Plans.tsx (a client file: not callable here)
  // T-290: the test result never stands alone; no engine output yet → no line (the page still sells the plans)
  const [res, games] = await Promise.all([getResults().catch(() => null), getKalshiRecord()]);
  const proof = res ? siteProof({ backtest: res.backtest, ledger: res.ledgerSummary, since: res.ledgerSince }) : null;
  const faq = withLiveHitRate(pricingFaq(delay), hitRateLive(res?.ledgerSummary));
  // nothing settled yet: the live line itself ("starts with the first logged bet"), never the backtest
  const summary = proofSummary({ ledger: res?.ledgerSummary }) ?? proof?.live ?? null;
  // Jan 2: with no Polymarket bet settled yet this page said "Live record: starts with the first logged bet", one tap from a Results
  // page showing dozens of graded Kalshi games: it read as "no record". Those games are the record then, in Results' own words.
  const gamesLine = (proof?.settled ?? 0) === 0 ? kalshiGamesLine(games) : null;
  const none = noPicks(res?.meta);
  return (
    <article className="group/pricing relative mx-auto flex max-w-6xl flex-col gap-8 pb-8 md:gap-14">
      <header className="-mt-3 flex max-w-2xl flex-col gap-3 md:mt-0">{/* -mt-3 lifts the X row on a phone; wide screens have no such row (the X is in the corner) */}
        <PricingClose href={ctx.signedIn ? "/account" : "/"} />
        <h1 className="font-heading text-[30px] font-extrabold leading-tight tracking-[-0.02em]">See every bet</h1>
        <p className="text-[15px] leading-relaxed text-muted">
          {/* A paying member was told to "Upgrade for every bet" they already see (Dec 27). The plan is known here, on the server. */}
          Free shows {FREE_BETS_EXPLAINED}. {member
            ? <span data-testid="pricing-on-plan">You&apos;re on {ctx.tier === "premium" ? "Premium" : "Pro"}, so you see every bet in each range.</span>
            : "Upgrade for every bet in each range."} Results are free for everyone. <Link href="/results" className="inline-flex min-h-11 min-w-11 items-center text-accent-hover underline-offset-4 hover:underline -my-3">See results</Link>{/* -my-3 at every width (Jan 2): on a tablet the 44 px link pushed its line 10 px away from the one above */}
        </p>
        {/* Rule 3: plain by default. One plain proof line stays visible (it is also the Details' summary, with a chevron that says it opens);
            the full test numbers and their basis are one tap away, not above the plans */}
        {/* M2b: while nothing validates, say so and sell only what exists: the ranked bets, the checker, alerts and Results */}
        {none && (
          <p data-testid="no-picks" className="rounded-card border border-border bg-surface p-4 text-[15px] leading-relaxed text-soft">
            <strong className="text-text">{HONEST_LINE}</strong> Every plan lists the same bets; paid plans show more of them in each range, plus unlimited bet checks, parlays and alerts.
          </p>
        )}
        {/* T-hon1: the live record only (the backtest priced at mids nobody could buy) */}
        {proof && summary ? (
          <details data-testid="proof-details" className="group text-[15px] leading-relaxed text-soft">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 py-1 marker:content-none [&::-webkit-details-marker]:hidden">
              <span data-testid="proof-summary" className="min-w-0 flex-1">{gamesLine ?? summary}</span>
              <svg data-testid="proof-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="flex-none text-accent-hover transition-transform group-open:rotate-180"><path d="m6 9 6 6 6-6" /></svg>
              <span className="sr-only">Show the full live record</span>
            </summary>
            {/* the games are on Results; the line below is the other record, which has its own start */}
            {gamesLine && <p data-testid="proof-games" className="text-[15px] leading-relaxed text-soft"><Link href="/results" className="inline-flex min-h-11 items-center text-accent-hover underline-offset-4 hover:underline">See every game</Link><span className="block">Polymarket bets are a separate record:</span></p>}
            <ProofLine p={proof} className="pb-2 text-[15px] leading-relaxed text-soft" />
          </details>
        ) : null}
      </header>

      <Plans bodies={planBodies(delay)} ctx={ctx} sticky />

      <section aria-labelledby="compare-h" className="flex flex-col gap-4">
        <h2 id="compare-h" className="text-2xl font-semibold">Compare plans</h2>
        <div tabIndex={0} role="region" aria-label="Compare plans table" className="overflow-x-auto rounded-card border border-border bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          {/* Phones (Dec 24): the table fits the screen (.compare-fit in globals.css). It used to be 620 px wide inside a 400 px box, so
              Premium's column was off-screen and Pro's was cut in half, with nothing saying the table moved sideways. */}
          <table className="compare-fit w-full border-collapse text-sm sm:min-w-[620px]">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="sticky left-0 bg-surface px-4 py-3 font-medium">Feature</th>
                <th scope="col" className="px-4 py-3 font-medium">Free</th>
                {/* Dec 27: these read "$11.99/mo" whatever was chosen above, so with Yearly on (the default) the cards said "$119.99/yr · that's
                    $10/mo" and this table "$11.99/mo". The price here now follows the Monthly / Yearly choice (Plans' data-period), in CSS. */}
                <th scope="col" className="px-4 py-3 font-medium text-accent-softer">Pro · <PeriodPrice yearly={SITE.prices.pro_yearly} monthly={SITE.prices.pro_monthly} /></th>
                <th scope="col" className="px-4 py-3 font-medium">Premium · <PeriodPrice yearly={SITE.prices.premium_yearly} monthly={SITE.prices.premium_monthly} /></th>
              </tr>
            </thead>
            <tbody>
              {rows(delay, freeRows).map(([f, ...v]) => (
                <tr key={f} className="border-t border-border">
                  <th scope="row" className="sticky left-0 bg-surface px-4 py-2.5 text-left font-normal text-soft">{breakable(f)}</th>
                  {v.map((x, i) => <td key={i} className={`px-4 py-2.5 ${x === "—" ? "text-muted" : ""}`} title={x === "—" ? "not included" : undefined}>
                    {/* read aloud, a bare dash was "dash" or nothing, and the hover title is not reliably spoken (Dec 28, accessibility review) */}
                    {x === "—" ? <><span aria-hidden="true">—</span><span className="sr-only">Not included</span></> : breakable(x)}
                  </td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="faq-h" className="flex flex-col gap-4">
        <h2 id="faq-h" className="text-2xl font-semibold">Questions</h2>
        <Faq items={faq} />
      </section>
    </article>
  );
}
