// Status (T-29, F-24): when each part of the data was last refreshed, and what it holds.
import { zonedTime } from "@/lib/zone";
import { requestZone } from "@/lib/zone-server";
import { cache, Suspense } from "react";
import { getMe } from "@/lib/auth/server";
import { can, type Tier } from "@/lib/entitlements";
import { pendingLine } from "@/lib/data/respond";
import { getStoreFor } from "@/lib/data/store";
import { bestBetsCount, settledCount } from "@/lib/data/counts";
import { Count } from "@/components/kit";
import { PendingState } from "@/components/screener/States";
import { DASH, delayWords, formatCount } from "@/lib/format";
import { REFRESH_WORDS, freshness, scanLate } from "@/lib/freshness";
import { Ago } from "@/components/clock";
import { delayMin } from "@/lib/settings-core";
import { ScanStamp } from "@/lib/scanClock";
import { getKalshiHomeStore, kalshiHomeOn } from "@/lib/data/kalshi-home";
import { kalshiKeyProblem } from "@/lib/kalshiAuth";
import { CHECK_TTL_S, parlayPrices } from "@/lib/kalshiParlayCheck";
import { freeView } from "@/lib/data/gate";
import { sharedFlag } from "@/lib/data/shared-page";

export const metadata = { title: "Status", description: "When Kismet data last refreshed.", alternates: { canonical: "/status" } };
export const dynamic = "force-dynamic";

const n = (x: number | null | undefined) => formatCount(x);   // docs/18 §4
/** In the visitor's zone (T-288), else UTC; always named. */
const when = (unix: unknown, zone: string | null) =>
  typeof unix === "number" ? zonedTime(unix, zone, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }, "UTC") : DASH;
const VERDICT_LABEL: Record<string, string> = { "worth it": "Good price", thin: "Only just a good price" };

/** What this page prints from the bet data, small and the same for everyone on the plan. */
async function summaryOf(tier: Tier) {
  const s = await getStoreFor(tier);
  const { meta, model, backtest, ledgerSummary: l } = s;
  return {
    scanned_at: meta.scanned_at, markets_scanned: meta.markets_scanned, platform: meta.platform,
    fitted_at: model.fitted_at ?? null, ran_at: backtest.ran_at ?? null, live_at: l?.updated_at ?? null, events: s.byEvent.size,
    // T-288: the same count as Best bets and the landing (lib/data/counts.ts): open best-tier bets that pass the price
    // check, at the default chance floor. Its price-check sections below add up to it. (meta.flags counted both tiers.)
    // QA-A #26/#57: counted the way this tier's Best bets list counts (Free widens past US when it holds under 10).
    best: bestBetsCount(s, { free: !can(tier, "live_data") }),
    // QA-A #49/#63: each bet once, the same base as /results (was every logged row: "1.9K settled" vs "1,155")
    rec: settledCount(l),
  };
}
type Summary = Awaited<ReturnType<typeof summaryOf>>;
/** Dec 23: a fresh server loaded all the bet data (4-8 s) before this page could show a word; every server shares the summary instead. A shared
 *  one left from a quiet spell can be old (it is refreshed after it is served), and this is the page about how fresh the data is: past
 *  SUMMARY_MAX_S since it was worked out, work it out again. Meanwhile (about 4 s on a fresh server) the page shows the last known counts,
 *  and says it is checking the last scan instead of giving an old time. */
const SUMMARY_MAX_S = 180;
async function summaryFor(tier: Tier): Promise<{ d: Summary; old: boolean }> {
  const hit = await sharedFlag(`status:${tier}`, async () => ({ at: Date.now(), d: await summaryOf(tier) }));
  return { d: hit.d, old: Date.now() - hit.at > SUMMARY_MAX_S * 1000 };
}

export default async function Page() {
  // RT3-07: the scan this tier is served (Free / signed-out: the delayed copy), like /api/meta: its time and counts.
  const [me, zone] = await Promise.all([getMe(), requestZone()]);
  const { tier } = me;
  const kalshi = await kalshiHomeOn(me);   // shared flag: cheap; the count itself streams in (KalshiCount)
  const pending = (e: unknown) => <div className="mx-auto w-full max-w-[720px] pt-4 md:pt-10"><PendingState line={pendingLine(e)} /></div>;
  let known: { d: Summary; old: boolean };
  try {
    known = await summaryFor(tier);
  } catch (e) {
    return pending(e);
  }
  const view = { tier, zone, kalshi };
  if (!known.old) return <StatusView d={known.d} {...view} />;
  const Fresh = async () => {
    let d: Summary;
    try {
      d = await summaryOf(tier);
    } catch (e) {
      return pending(e);
    }
    return <StatusView d={d} {...view} />;
  };
  return <Suspense fallback={<StatusView d={known.d} {...view} checking />}><Fresh /></Suspense>;
}

/** The page itself. `checking`: `d` is the last known summary and the new one is on its way: no freshness claim and no scan time until it lands. */
function StatusView({ d, tier, zone, kalshi, checking = false }: { d: Summary; tier: Tier; zone: string | null; kalshi: boolean; checking?: boolean }) {
  const delay = delayMin(tier);
  const { best, rec } = d;
  const level = freshness(d.scanned_at);
  const late = scanLate(d.scanned_at, delay);   // QA-A #2: "current" only while the scan is as new as the cadence allows
  const times: [string, unknown, string][] = [
    ["Prices last checked", checking ? "checking" : d.scanned_at, "Every price, chance and bet"],
    ["Chances last updated", d.fitted_at, "Learned from bets that already finished"],
    ["Last test on past bets", d.ran_at, "How our chances would have done before"],
    ["Results last updated", d.live_at, "Won or lost, once a bet is decided"],
  ];

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-10 pb-8">
      {!checking && <ScanStamp at={d.scanned_at} />}
      <header className="flex flex-col gap-3">
        <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">Status</h1>
        <p className={`flex items-baseline gap-2 text-[15px] ${checking || level === "fresh" ? "text-soft" : level === "amber" ? "text-accent-soft" : "text-text"}`}>
          <span className={`size-2 flex-none rounded-full ${checking ? "border border-faint bg-transparent" : level === "fresh" ? "bg-accent" : level === "amber" ? "border border-accent bg-transparent" : "border border-faint bg-transparent"}`} aria-hidden="true" />
          <span>{/* one flex item: loose text around <Ago> became three side-by-side columns on a phone */}
            {checking ? "Checking the last scan…" : level !== "fresh"
            ? <>Data may be stale. Last scan <Ago at={d.scanned_at} />; prices normally refresh {REFRESH_WORDS}.</>
            : late
              ? <>Last scan <Ago at={d.scanned_at} />. Scans normally run {REFRESH_WORDS}, so the next one is late.</>
              : <>Data is current. Last scan <Ago at={d.scanned_at} />. Scans run {REFRESH_WORDS}.</>}
          </span>
        </p>
        {delay > 0 && <p className="text-sm text-muted">On the Free plan and when signed out, you see each scan {delayWords(delay)} after it runs: the scan above is the one you see. Paid plans see the newest scan.</p>}
      </header>

      <section aria-labelledby="times-h" className="flex flex-col gap-3">
        <h2 id="times-h" className="text-xl font-semibold">Last updated</h2>
        <ul className="overflow-hidden rounded-card border border-border bg-surface">
          {times.map(([label, t, what]) => (
            <li key={label} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-border px-4 py-3 first:border-t-0 md:px-5">
              <span><span className="font-medium">{label}</span><span className="block text-xs text-muted">{what}</span></span>
              <span className="tabular-nums text-soft" title={typeof t === "number" || t === "checking" ? undefined : "not available"}>
                {t === "checking" ? "Checking…" : when(t, zone)}{typeof t === "number" && <span className="text-muted"> · <Ago at={t} /></span>}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="counts-h" className="flex flex-col gap-3">
        <h2 id="counts-h" className="text-xl font-semibold">What we look at</h2>
        <dl className={`grid grid-cols-2 gap-px overflow-hidden rounded-card border border-border bg-border [&>:last-child:nth-child(odd)]:col-span-2 md:[&>:last-child:nth-child(odd)]:col-span-1 ${kalshi ? "md:grid-cols-5" : "md:grid-cols-4"}`}>
          {/* audit, Dec 12: Kalshi is the main venue, so its bets are counted here too (they read "0 bets" and "Polymarket" before) */}
          {kalshi && <Suspense fallback={<Stat label="Kalshi bets" value={DASH} testId="status-kalshi" />}><KalshiCount tier={tier} /></Suspense>}
          <Stat label={kalshi ? "Polymarket bets" : "Open bets"} value={n(d.markets_scanned)} />
          <Stat label={kalshi ? "Polymarket picks today" : "Picks today"} value={<Count n={best.total} />} testId="status-best-bets" sub={best.total ? "passed every check" : "none passed every check"} />
          <Stat label={kalshi ? "Polymarket games and events" : "Games and events"} value={n(d.events)} />
          <Stat label={kalshi ? "Polymarket picks so far" : "Picks so far"} value={rec ? n(rec.logged) : DASH} testId="status-record"
            sub={rec ? `${n(rec.settled)} decided · ${n(rec.won)} won · ${n(rec.lost)} lost${rec.void ? ` · ${n(rec.void)} void` : ""}` : "None yet"} />
        </dl>
      </section>

      {/* Dec 24: with no pick today this was a table of three zeros */}
      {best.total > 0 && <section aria-labelledby="checks-h" className="flex flex-col gap-3">
        <h2 id="checks-h" className="text-xl font-semibold">{kalshi ? "Polymarket picks today, by price" : "Picks today, by price"}</h2>
        <ul className="overflow-hidden rounded-card border border-border bg-surface" data-testid="status-sections">
          {Object.entries(best.sections).map(([v, c]) => (
            <li key={v} className="flex justify-between border-t border-border px-4 py-3 first:border-t-0 md:px-5">
              <span>{VERDICT_LABEL[v] ?? v}</span><span className="tabular-nums text-soft" data-section={v}><Count n={c} /></span>
            </li>
          ))}
          <li className="flex justify-between border-t border-border px-4 py-3 font-medium md:px-5">
            <span>All picks</span><span className="tabular-nums"><Count n={best.total} /></span>
          </li>
        </ul>
      </section>}

      <section aria-labelledby="source-h" className="flex flex-col gap-2 text-sm text-soft">
        <h2 id="source-h" className="text-xl font-semibold text-text">Where prices come from</h2>
        <p>
          Prices come straight from {kalshi ? "Kalshi and Polymarket" : d.platform === "polymarket" ? "Polymarket" : "Kalshi"}.
        </p>
        {kalshi && <Suspense fallback={null}><ParlayPricesLine tier={tier} /></Suspense>}
      </section>
    </article>
  );
}

/** The Kalshi bets Kismet lists (a Free visitor passes the Free view, so the build lands in the Free lane: kalshi-home.ts lanes), and how many carry a sharp-sportsbook chance. Streams in: a fresh server builds the Kalshi bets first. */
const kalshiCount = cache(async (tier: Tier) => {   // once per request: the page can draw it twice (checking, then fresh)
  const exact = can(tier, "exact_edge");
  // Dec 22: a fresh server built the whole Kalshi list (8-10 s) for these two numbers: every server shares them
  return sharedFlag(`kalshi-count:${exact}`, async () => {
    const s = await getStoreFor(tier);
    const k = await getKalshiHomeStore(exact ? s : freeView(s));
    if (!k) throw new Error("no Kalshi data");   // never kept
    return { total: k.markets.length, matched: k.markets.filter((m) => m.sides.some((x) => x.fair)).length };
  }).catch(() => null);
});
// the key's state is in the name, so a fixed key is checked at once, not when the old answer runs out
const parlayCheck = cache((tier: Tier) => sharedFlag(`parlay-prices:${kalshiKeyProblem() ?? "key"}`, () => parlayPrices(async () => {
  const s = await getStoreFor(tier);
  return (await getKalshiHomeStore(can(tier, "exact_edge") ? s : freeView(s)))?.markets ?? [];
}), CHECK_TTL_S).catch(() => null));
const PARLAY_LINE = { on: "Kalshi's own price for the whole parlay.", estimate: "estimated from each bet's Kalshi price.", unknown: "couldn't be checked just now." };
async function ParlayPricesLine({ tier }: { tier: Tier }) {
  const p = await parlayCheck(tier);
  return p && <p data-testid="status-parlay" data-why={p.why}>Parlay prices: {PARLAY_LINE[p.state]}</p>;
}
async function KalshiCount({ tier }: { tier: Tier }) {
  const ks = await kalshiCount(tier);
  const { total, matched } = ks ?? { total: 0, matched: 0 };
  return <Stat label="Kalshi bets" value={ks ? n(total) : DASH} testId="status-kalshi"
    sub={ks ? `${n(matched)} with a sportsbook chance` : "Kalshi data loading"} />;
}

function Stat({ label, value, sub, testId }: { label: string; value: React.ReactNode; sub?: string; testId?: string }) {
  return (
    <div className="flex flex-col gap-1 bg-surface p-4 md:p-5" data-testid={testId}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-heading text-2xl font-bold tabular-nums">{value}</dd>
      {sub && <dd className="text-xs text-muted">{sub}</dd>}
    </div>
  );
}
