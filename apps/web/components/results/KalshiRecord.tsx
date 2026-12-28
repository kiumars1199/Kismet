// Results: how Today's Kalshi bets did (Dec 24). One bet per game by a fixed rule (the most likely winner, pipeline/kalshi_record.py), its
// price written down before the start and never changed, graded by Kalshi's own result. Nothing here is a pick, and a loss shows like a win.
import { plainTeams } from "@/lib/kalshiTeams";
import { formatCount, pct, ret } from "@/lib/format";
import { dayText } from "@/lib/intl";
import { kalshiPct, kalshiTitle } from "@/lib/kalshiHome";
import type { KalshiRecordFile } from "@/lib/types";

/** Under this many games the two percentages can differ by luck alone, and the page says so. */
export const ENOUGH_GAMES = 200;

const Bar = ({ won, said }: { won: number; said: number }) => (
  <div aria-hidden="true" className="relative h-2.5 rounded-full bg-track">
    <div className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.round(won * 100)}%` }} />
    <div className="absolute -inset-y-1 w-[3px] bg-text" style={{ left: `${Math.round(said * 100)}%` }} />
  </div>
);

export function KalshiRecord({ file }: { file: KalshiRecordFile }) {
  const { all, bands, recent, meta } = file;
  if (!meta.since) return null;
  const since = dayText(new Date(meta.since * 1000).toISOString().slice(0, 10));
  return (
    <section aria-labelledby="kr-h" data-testid="kalshi-record" className="flex flex-col gap-3">
      {/* Dec 28: this read "Today's Kalshi games" (the page they are listed on) over the results of every game since December 24 */}
      <h2 id="kr-h" className="font-heading text-lg font-bold">Kalshi games so far</h2>
      <p className="-mt-1 text-[15px] leading-normal text-muted">
        For each Kalshi game we list, we write down the most likely winner and its price before the start. We never change it after. Then we check who won.
      </p>
      {all.n === 0 || all.won === null || all.said === null || all.ret === null ? (
        <p data-testid="kr-waiting" className="rounded-card border border-border bg-surface p-4 text-[15px] leading-normal text-muted">
          We started on {since}. {meta.waiting > 0 ? `${formatCount(meta.waiting)} ${meta.waiting === 1 ? "game is" : "games are"} written down. ` : ""}The first results show here once Kalshi settles them.
        </p>
      ) : (
        <>
          <div className="rounded-card border border-border bg-surface p-4">
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.08em] text-faint">Won</dt>
                <dd data-testid="kr-won" className="font-heading text-4xl font-extrabold text-accent">{pct(all.won)}</dd>
                <dd className="text-[13px] text-muted">of {formatCount(all.n)} {all.n === 1 ? "game" : "games"} since {since}</dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-[0.08em] text-faint">The price said</dt>
                <dd data-testid="kr-said" className="font-heading text-4xl font-extrabold">{pct(all.said)}</dd>
                <dd className="text-[13px] text-muted">on average</dd>
              </div>
            </dl>
            <p data-testid="kr-money" className="mt-3 border-t border-border pt-3 text-[14px] leading-snug text-muted">
              {all.n < ENOUGH_GAMES && "Too few games to judge yet: luck alone can move these numbers. "}
              Money: <strong className={all.ret < 0 ? "text-negative" : "text-text"}>{ret(all.ret * 100)}</strong> if you had bet the same amount on each one, after Kalshi&apos;s fee.
            </p>
          </div>
          {bands.map((b) => b.n > 0 && b.won !== null && b.said !== null && (
            <div key={b.lo} data-testid={`kr-band-${b.lo}`} className="flex flex-col gap-1.5">
              <div className="flex justify-between gap-3 text-sm">
                <span>{b.lo === 0 ? "Under 50% chance" : b.hi === 100 ? `${b.lo}% chance or more` : `${b.lo}–${b.hi}% chance`}</span>
                <span className="text-muted">won <strong className="text-text">{pct(b.won)}</strong> of {formatCount(b.n)}</span>
              </div>
              <Bar won={b.won} said={b.said} />
            </div>
          ))}
          <p className="text-[13px] text-faint">The line is what the price said; the bar is what happened.</p>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-accent-hover">See the latest games</summary>
            <ul className="divide-y divide-border">
              {recent.map((r) => (
                <li key={r.ticker} data-testid="kr-game" className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">{kalshiTitle(plainTeams(r.title, r.ticker), plainTeams(r.pick, r.ticker) || "Yes")}<span className="block text-xs text-muted">{kalshiPct(r.ask)} chance</span></span>
                  <span className={`flex-none font-semibold ${r.won ? "text-accent" : "text-muted"}`}>{r.won ? "Won" : "Lost"}</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      {meta.no_result > 0 && <p className="text-[13px] text-faint">{formatCount(meta.no_result)} {meta.no_result === 1 ? "game" : "games"} never got a result from Kalshi and {meta.no_result === 1 ? "is" : "are"} not counted.</p>}
    </section>
  );
}
