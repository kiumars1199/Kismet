// Results (UI v2, docs/design/ui-v2/Results): one screen. Do our picks win? The live record only: every pick we showed, each once,
// graded when it closed, against the win chance we said, overall and per rating band. Nothing removed, no backtest number. The full
// record (weeks, categories, payouts, calibration, limits) is one tap away at /results/all.
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { KalshiRecord } from "@/components/results/KalshiRecord";
import { getKalshiRecord, getResults } from "@/lib/data/top";
import { liveBase, liveReturn } from "@/lib/proof";
import { loadLiveBands } from "@/lib/liveBands";
import { formatCount, pct, ret } from "@/lib/format";
import { saidVsWon } from "@/lib/saidVsWon";

export const metadata = { title: "Results", description: "Do Kismet's picks win? How the Kalshi games we list ended, and our Polymarket picks, each graded when it closed. Nothing removed.", alternates: { canonical: "/results" } };
export const dynamic = "force-static";   // T-295: prerendered + revalidated (lib/static-routes.ts); signed in: app/signed-in/*
export const revalidate = 300;

export default async function Page() {
  const [store, bands, games] = await Promise.all([getResults(), loadLiveBands(), getKalshiRecord()]);
  // picks won vs predicted: the live ledger alone (first flag per market and side), whatever the backtest says
  // Gate 2: the headline and the bands come from the same rows (lib/liveBands.ts: ledger.jsonl, each pick once), and every graded pick
  // is in a band, the 15+ one included, so the bands add up to the headline and no losing pick can sit out of sight.
  const first = liveBase(store.ledgerSummary);
  const all = bands?.all ?? null;
  const hero = all && all.bets > 0
    ? { won: all.won, said: all.predicted, n: all.bets }
    : first && first.graded > 0 && typeof first.avg_win_prob === "number" ? { won: first.wins / first.graded, said: first.avg_win_prob, n: first.graded } : null;
  // Audit, Dec 12: a win rate on short prices says nothing about money. The return on the same live record sits right under it, loss or not.
  const back = first && first.graded > 0 ? liveReturn(first) : null;
  const pickBands = (bands?.bands ?? []).map((b) => ({ name: b.key, n: b.bets, won: b.won, said: b.bets ? b.predicted : null }));
  // Dec 27: with no Polymarket pick graded yet, the page opened on "No pick has settled yet, so there is nothing to compare" and a second
  // empty section, and only then showed the record that has results (Today's Kalshi games). Pricing and How it works send visitors here
  // to see how bets did. While that is so, the record with results comes first; once picks are graded the page is in its old order.
  const kalshiFirst = !hero && !!games?.meta.since && games.all.n > 0 && games.all.won !== null;
  return (
    <article data-testid="picks-vs-predicted" aria-labelledby="pvp-h" className="mx-auto flex w-full max-w-[640px] flex-col gap-[18px] pb-8">
      <div>
        <h1 id="pvp-h" className="font-heading text-[28px] font-extrabold leading-tight">Do our picks win?</h1>
        {!kalshiFirst && <p className="mt-1.5 text-[15px] leading-normal text-muted">Our Polymarket picks since launch, each graded when it closed. Nothing removed.</p>}
        {/* Dec 24: "every pick we've shown" read as Today's Kalshi bets too: those have their own record below, or this line until it exists */}
        {!games?.meta.since && <p data-testid="results-scope" className="mt-1.5 text-[15px] leading-normal text-muted">Today&apos;s Kalshi bets are not in this record. They are listed by their chance to win, not picked by our model.</p>}
      </div>
      {kalshiFirst && <KalshiRecord file={games} />}
      {kalshiFirst && (
        <div data-testid="polymarket-picks-head" className="mt-2">
          <h2 className="font-heading text-lg font-bold">Our Polymarket picks</h2>
          <p className="mt-1 text-[15px] leading-normal text-muted">Each one graded when it closed. Nothing removed.</p>
        </div>
      )}
      {hero ? (
        <div className="rounded-card border border-border bg-surface p-4">
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.08em] text-faint">Picks won</dt>
              <dd data-testid="picks-won" className="font-heading text-4xl font-extrabold text-accent">{pct(hero.won)}</dd>
              <dd className="text-[13px] text-muted">of {formatCount(hero.n)} picks</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.08em] text-faint">We predicted</dt>
              <dd data-testid="picks-said" className="font-heading text-4xl font-extrabold">{pct(hero.said)}</dd>
              <dd className="text-[13px] text-muted">on average</dd>
            </div>
          </dl>
          {/* Dec 24: "close = honest model" left the comparison to the reader; the sentence says it, whichever way it falls */}
          <p data-testid="picks-verdict" className="mt-3 text-[14px] leading-snug text-text">{saidVsWon(hero.said, hero.won)}</p>
          {back !== null && (
            <p data-testid="picks-return" className="mt-3 border-t border-border pt-3 text-[14px] leading-snug text-muted">
              Money: <strong className={back < 0 ? "text-negative" : "text-text"}>{ret(back)}</strong> return on {formatCount(first!.graded)} settled picks,
              $1 a bet at the real price plus the fee. A likely bet pays little, so a high win rate can still lose money.
            </p>
          )}
        </div>
      ) : (
        <p data-testid="picks-caveat" className="rounded-card border border-border bg-surface p-4 text-[15px] leading-normal text-muted">
          No pick has settled yet, so there is nothing to compare. This fills in from the live record as picks close. We won&apos;t show a test
          result in its place.
        </p>
      )}
      <section aria-labelledby="bands-h" data-testid="bands" className="flex flex-col gap-3">
        <h2 id="bands-h" className="font-heading text-lg font-bold">Predicted vs actually won</h2>
        {/* audit, Dec 12: "pts" with no explanation */}
        <p className="-mt-1 text-[13px] text-muted">Gap: how many points our chance was above the price when the pick was listed. The closer the bar ends to the line, the better our chance was.</p>
        {pickBands.length ? (
          <>
            {pickBands.map((b) => (
              <div key={b.name} data-testid={`band-${b.name}`} className="flex flex-col gap-1.5">
                <div className="flex justify-between gap-3 text-sm">
                  <span>{b.name === "2-5" ? "Gap 2–5 points" : b.name === "15+" ? "Gap over 15 points" : b.name === "other" ? "Other gaps" : `Gap ${b.name.replace("-", "–")} points`}</span>
                  <span className="text-muted">{b.said === null ? "no picks settled yet" : <>said {pct(b.said)} · won <strong className="text-text">{pct(b.won)}</strong> of {formatCount(b.n)}</>}</span>
                </div>
                {b.said !== null && (
                  <div aria-hidden="true" className="relative h-2.5 rounded-full bg-track">
                    <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.round(b.won * 100)}%` }} />
                    <div className="absolute -inset-y-1 w-[3px] bg-text" style={{ left: `${Math.round(b.said * 100)}%` }} />
                  </div>
                )}
              </div>
            ))}
            <span className="text-[13px] text-faint">The line is what we said; the bar is what happened. Every graded pick is in one band, so the bands add up to the total above.</span>
          </>
        ) : (
          <p className="text-sm text-muted">No picks have been graded by rating yet. Each band fills in from the live record as its picks settle.</p>
        )}
      </section>
      <Link href="/results/all" data-testid="see-every-pick" className="flex min-h-12 items-center justify-center rounded-button border border-border bg-surface px-4 text-[15px] font-bold hover:border-accent-border">See every graded pick<LinkPending late /></Link>
      {games && !kalshiFirst && <KalshiRecord file={games} />}
    </article>
  );
}
