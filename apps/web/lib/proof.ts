// T-290 (outside tester, Nov 20): wherever the backtest return appears, the live record sits next to it, in one line,
// with every figure computed from backtest.json and ledger_summary.json (never typed in). Pure: server pages, the
// drawer, the MCP text and llms.txt all call proofLine, so they can't drift apart.
// T-296 (OVERHAUL §G3, docs/research/live-vs-backtest.md): the test span comes from the weeks that actually had best
// bets (folds[]), not folds × days ("1 year" when 87% of bets sat in the last 2 weeks); the live record counts each
// bet once (`first`); and "enough to compare" is judged on settled events, counted only where the ledger records
// them reliably (the Polymarket US record: rows logged before it have no event id).
import { exactCount, pct, ret } from "@/lib/format";
import { chosenResult } from "@/lib/data/model";
import type { BacktestFile, BacktestRecord, LedgerStats, LedgerSummary } from "@/lib/types";
import { dateText } from "@/lib/intl";

const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** T-hon1 (docs/launch/decisions.md, Dec 1): said wherever backtest figures still appear. */
export const BACKTEST_CAVEAT = "Our backtest used prices you couldn't actually get; the live record is the real one.";
/** Model audit (#164, docs/03 "Dec 1"): a backtest run under the new rule carries `tradable.of` (it scored only rows a
 *  bettor could have bought, charged their spread). A run without it, including an `even_weeks` run the store serves
 *  as the backtest, is the old rule (book mids, before the leak fix): its returns are never a headline, only figures
 *  behind BACKTEST_CAVEAT. Truthy check, like engine/scan.py. */
export const oldRule = (b: Pick<BacktestFile, "tradable"> | null | undefined): boolean => !b?.tradable?.of;
/** backtest.json's top-level run fields (typed loosely in BacktestFile). */
type Span = { [k: string]: unknown };

/** The t-statistic a result needs before we call it different from zero; the same bar Results uses (paysRead). */
export const JUDGE_T = 2;
/** Fewest test events behind a threshold; under this the test itself is too thin to say what "enough" means. */
const MIN_TEST = 30;

/**
 * Settled live EVENTS needed to tell a return the size of the test's from zero.
 *
 * A mean return μ over n independent units has t = μ ÷ (σ / √n), so t grows with √n. Bets on one game or one day's
 * weather win or lose together, so the independent unit is the event (the test's t-stat is event-clustered too).
 * The test reached t_test over e_test events; keeping μ and σ, the events that reach t = JUDGE_T are
 *     e = e_test × (JUDGE_T ÷ t_test)²
 * e.g. 1,394 test events at t = 18.5 → 17 events. Rounded up. null when the test made no money, has no t-stat or
 * has under MIN_TEST events: then there is no positive result for the live record to confirm.
 */
export function eventsNeeded(r: Pick<BacktestRecord, "events" | "roi_pct" | "t_stat"> | null | undefined): number | null {
  if (!r || !ok(r.events) || r.events < MIN_TEST || !ok(r.roi_pct) || r.roi_pct <= 0 || !ok(r.t_stat) || r.t_stat <= 0) return null;
  // round on the exact value: 75 × (2 ÷ 2.5)² is 48.00000000000001 in floats, which Math.ceil alone turns into 49
  return Math.max(1, Math.ceil(r.events * (JUDGE_T / r.t_stat) ** 2 - 1e-9));
}

/**
 * Live return in % of money staked, the same definition as the backtest's roi_pct (total profit ÷ total cost).
 * The grader logs one $1 share per bet with pnl = (won ? 1 : 0) − ask − fee (engine/ledger.py), so over the
 * settled bets Σcost = wins − Σpnl, and Σpnl = avg_pnl × graded. null with nothing settled.
 */
export function liveReturn(l: Pick<LedgerStats, "graded" | "wins" | "avg_pnl"> | null | undefined): number | null {
  if (!l || !l.graded || !ok(l.avg_pnl)) return null;
  const pnl = l.avg_pnl * l.graded;
  const cost = l.wins - pnl;
  return cost > 0 ? (pnl / cost) * 100 : null;
}

/** The live record counted the honest way: each bet once (`first`, re-flags at a lower price dropped) when the
 *  summary has it, else the raw rows (summaries written before `first` existed). */
export const liveBase = (l: LedgerSummary | null | undefined): LedgerStats | null => (l ? (l.first ?? l) : null);

/** Settled events the ledger counts reliably: the US record's only. engine/ledger.summarize groups by `event_id`,
 *  which rows logged before the US venue shipped don't have, so elsewhere each old market counts as its own event
 *  (Nov 20: 739 "events" for 742 bets, really ~208 games and city-days), and stays inflated as new rows arrive. */
export function usEvents(l: LedgerSummary | null | undefined): number | null {
  const u = l?.us;
  return u?.graded && ok(u.events) ? u.events : null;
}

const DAY = { month: "short", day: "numeric", timeZone: "UTC" } as const;
/** "Nov 17" (UTC, so server and browser agree). */
export const sinceDay = (unix: number) => dateText(new Date(unix * 1000), DAY);

/** Where the test's bets really fall: the first and last week that had any, and the share in the last two weeks. */
export interface TestWeeks { first: number | null; last: number | null; weeks: number; withBets: number; total: number; lastTwoShare: number | null }
export function testWeeks(b: Span | null | undefined): TestWeeks {
  const r = b && (b as BacktestFile).results ? chosenResult(b as BacktestFile) : undefined;
  const folds = (r?.folds ?? []) as (BacktestRecord & { start: number })[];
  const days = ok(b?.test_days) ? (b!.test_days as number) : 7;
  const has = folds.filter((f) => (f.flags ?? 0) > 0);
  const total = folds.reduce((s, f) => s + (f.flags ?? 0), 0);
  const lastTwo = folds.slice(-2).reduce((s, f) => s + (f.flags ?? 0), 0);
  return {
    first: has.length ? has[0].start : null,
    last: has.length ? has.at(-1)!.start + days * 86400 - 1 : null,
    weeks: folds.length, withBets: has.length, total,
    lastTwoShare: total ? lastTwo / total : null,
  };
}

/** The test's real span in words, with how many of its weeks had bets and how concentrated they are (Marc #36/#35:
 *  never "52 weeks" alone): "past markets from Aug 29 to Nov 14 (bets in 6 of 52 weeks, 95% in the last 2)" (years
 *  named when it crosses New Year). null when no week had a bet. */
export function testSpan(b: Span | null | undefined): string | null {
  const w = testWeeks(b);
  if (w.first === null || w.last === null) return null;
  const y = (t: number) => new Date(t * 1000).getUTCFullYear();
  const day = (t: number) => (y(w.first!) === y(w.last!) ? sinceDay(t) : `${sinceDay(t)}, ${y(t)}`);
  const two = w.lastTwoShare !== null && w.weeks > 2 ? `, ${pct(w.lastTwoShare)} in the last 2` : "";
  return `past markets from ${day(w.first)} to ${day(w.last)} (bets in ${w.withBets} of ${w.weeks} weeks${two})`;
}

/** Nov 21 (Q on #6): the method note when the site leads with the even-weeks run (store: headlineBacktest). Says how
 *  its history was drawn and what the production-history run, densest in its last weeks, gave. null otherwise. */
export function evenNote(b: BacktestFile | null | undefined): string | null {
  const c = b?.concentrated;
  if (!b || !c) return null;
  const per = (b as { sample?: { per_window?: number } }).sample?.per_window;
  const head = `This test replays past markets sampled evenly across the year${per ? ` (up to ${exactCount(per)} games or events per topic each month)` : ""}, so no few weeks dominate it.`;
  const t = chosenResult(c)?.taker;
  if (!t || !t.flags || !ok(t.roi_pct)) return head;
  const w = testWeeks(c);
  const two = w.lastTwoShare !== null && w.weeks > 2 ? `, where ${pct(w.lastTwoShare)} of the bets fall in the last 2 weeks` : "";
  return `${head} On the price history our live model trains on${two}, the same test gives ${ret(t.roi_pct)} per bet over ${exactCount(t.flags)} bets.`;
}

export interface Proof {
  test: null;               // T-hon1: the test's return is no longer quoted (it priced at mids nobody could buy)
  live: string;             // "Live since Nov 17: 5,320 settled bets; we gave them 85% on average, 75% won, a return of −3.9%; …"
  line: string;             // the live sentence
  help: string;             // the basis, for the hover
  needs: null;              // T-hon1: no "events needed to confirm the test"
  settled: number;
  liveRoi: number | null;
  enough: boolean;
}

/** #3 (Mark, Nov 20); T-hon1: when the win chances shown live ran above how often those bets actually won (by 3+
 *  points, 50+ settled bets), say so in one sentence. */
export function calibration(l: Pick<LedgerStats, "graded" | "wins" | "avg_win_prob"> | null | undefined): string | null {
  if (!l || !ok(l.avg_win_prob) || !l.graded || l.graded < 50) return null;
  const won = l.wins / l.graded;
  if (l.avg_win_prob - won < 0.03) return null;
  return ` Our win chances have run high: bets we gave ${Math.round(l.avg_win_prob * 100)}% won ${Math.round(won * 100)}% of the time.`;
}

/**
 * The proof line. T-hon1 (docs/launch/decisions.md, Dec 1): the live record is the only claim. The walk-forward test
 * scored book mids nobody could buy, so its return is never quoted here; `test` stays null (callers that showed it
 * now show nothing) and `needs`/`enough` (how many live events it would take to confirm the test) are gone with it.
 * `live` the ledger totals (each bet once where available); `us` the Polymarket US record; `since` the first logged
 * bet (unix s).
 */
export function proofLine(o: {
  record?: BacktestRecord | null | undefined;
  backtest?: Span | null | undefined;
  live: LedgerStats | null | undefined;
  us?: LedgerStats | null;
  since: number | null | undefined;
  updatedAt?: number | null;
  who?: string;
}): Proof {
  const l = o.live;
  const settled = l?.graded ?? 0;
  const roi = liveReturn(l);
  const u = o.us?.graded ? o.us : null;
  const head = o.since ? `Live since ${sinceDay(o.since)}` : "Live so far";
  const bets = (n: number) => `${exactCount(n)} settled bet${n === 1 ? "" : "s"}`;
  let live: string;
  if (!l) live = "Live record: starts with the first logged bet.";
  else if (!settled) live = `${head}: ${exactCount(l.entries)} logged, none settled yet.`;
  else {
    const won = `${pct(l.wins / settled)} won`;
    const said = ok(l.avg_win_prob) ? `we gave them ${pct(l.avg_win_prob)} on average, ` : "";
    live = `${head}: ${bets(settled)}; ${said}${won}, a return of ${ret(roi)}${u ? `; on Polymarket US ${bets(u.graded)}, ${ret(liveReturn(u))}` : ""}.`;
    live += calibration(l) ?? "";
  }
  const help = [
    "Live: every bet is logged when it is shown and graded when its market settles; return = total profit ÷ total staked, one $1 share per bet at the asking price plus the fee, each bet counted once.",
    l && o.updatedAt ? `Updated ${sinceDay(o.updatedAt)}.` : null,
  ].filter(Boolean).join(" ");
  return { test: null, live, line: live, help, needs: null, settled, liveRoi: roi, enough: false };
}

/** The site-wide line: the chosen backtest result's taker record beside the live record (each bet once) and the
 *  Polymarket US record. */
export function siteProof(o: { backtest: BacktestFile | null | undefined; ledger: LedgerSummary | null | undefined; since: number | null | undefined }): Proof {
  return proofLine({
    record: o.backtest ? chosenResult(o.backtest)?.taker : null,
    backtest: o.backtest, live: liveBase(o.ledger), us: o.ledger?.us ?? null, since: o.since, updatedAt: o.ledger?.updated_at, who: "bets",
  });
}

/** T-290: test records with no live counterpart (payout bands, combos) say so instead of
 *  borrowing the live record, which would mislead: the ledger logs single bets only. */
export const noLiveRecord = (group: string) => `No live record for ${group} yet: the live record tracks single bets only.`;
/** The payout-band notes: the ledger is not split by payout, so its one line lives on Results, not beside each band. */
export const LIVE_NOT_BY_BAND = "No live record by payout band yet: the live record covers bets as a whole.";

/** T-290 / Marc #4 (Nov 20): hit rate is not profit. The one answer to "do bets win / can I lose", used by every
 *  FAQ. It must agree with a live record that wins most bets and still loses money, so it says both. */
export const HIT_RATE_VS_PROFIT =
  "Most do, because most bets pay less than 1.5x. But winning often isn't profit: at those payouts one loss undoes several wins, so a record can win most of its bets and still lose money. Judge them by the return, which Results shows with how many bets it covers. Any single bet can lose.";

/** The live facts behind HIT_RATE_VS_PROFIT: "Live so far: 78% of 1,155 settled bets won, and together they
 *  returned −1.3%." null with nothing settled. */
export function hitRateLive(l: LedgerSummary | null | undefined): string | null {
  const b = liveBase(l);
  if (!b || !b.graded) return null;
  return `Live so far: ${pct(b.wins / b.graded)} of ${exactCount(b.graded)} settled bet${b.graded === 1 ? "" : "s"} won, and together they returned ${ret(liveReturn(b))}.`;
}

/** What a return means, in words: "…and overall they made 9.5% on what was staked" / "…but overall they lost 4.2% of what was staked". */
const oneDec = (x: number) => String(Number(x.toFixed(1)));   // 9.5 -> "9.5", 100 -> "100" (never "100.0")
const staked = (won: string, roi: number): string =>
  Math.abs(roi) < 0.05 ? `${won}, and overall they about broke even`
    : roi > 0 ? `${won}, and overall they made ${oneDec(roi)}% on what was staked`
      : `${won}, but overall they lost ${oneDec(-roi)}% of what was staked`;

/** Settled bets before the plain summary quotes a win rate and a return. */
export const LIVE_MIN = 30;
/** The one plain line above the pricing plans (T-wt1c; T-hon1: the live record only, never the test). null with
 *  nothing settled. */
export function proofSummary(o: { backtest?: BacktestFile | null | undefined; ledger: LedgerSummary | null | undefined }): string | null {
  const b = liveBase(o.ledger);
  const roi = liveReturn(b);
  if (!b || !b.graded || roi === null) return null;
  // a handful of settled bets (every one may have won) says nothing yet: no win rate or return on it
  if (b.graded < LIVE_MIN) return `Live so far: ${exactCount(b.graded)} settled bet${b.graded === 1 ? "" : "s"}, too few to judge yet.`;
  return `Live so far: ${staked(`${pct(b.wins / b.graded)} of ${exactCount(b.graded)} settled bets won`, roi)}.`;
}

/** FAQ items with the live facts appended to the hit-rate answer, so "most win" and "lost money" sit in one answer. */
export function withLiveHitRate<T extends { a: unknown }>(items: T[], live: string | null): T[] {
  return live ? items.map((x) => (x.a === HIT_RATE_VS_PROFIT ? { ...x, a: `${HIT_RATE_VS_PROFIT} ${live}` } : x)) : items;
}

/** Marc #48: the bets are the same for everyone (no personal picks, CLAUDE.md rule 4), but the numbers are not: Free
 *  sees ranges, fewer bets and a delay. Pricing's "is this advice?" answer uses sameForEveryone() below. */
export const SAME_FOR_EVERYONE =
  "The bets are picked the same way for everyone, never from your own bets. Free shows fewer of them, a little later.";
/** The same answer on a page that also says what Free's prices are (Pricing, Jan 1). "A little later" stood beside "Kalshi live" in the
 *  table on the same page, and stayed when the Free delay was set to none. Only Polymarket's prices come later on Free, and only then. */
export const sameForEveryone = (freeDelayMin: number): string =>
  `The bets are picked the same way for everyone, never from your own bets. Free shows fewer of them${freeDelayMin > 0 ? ", with Polymarket prices a little later" : ""}.`;

/** Under this many games the two percentages can differ by luck alone (the same number Results uses: components/results/KalshiRecord.tsx). */
export const ENOUGH_KALSHI_GAMES = 200;
/** The Kalshi games record in one line, in the words of the Results page ("Won 72% of 64 games since Nov 9 · The price said 67%"), for a
 *  page that has no other live record to show. Null until a game has been graded. A description of what happened, never a forecast. */
export function kalshiGamesLine(f: { all: { n: number; won: number | null; said: number | null; ret: number | null }; meta: { since: number | null } } | null | undefined): string | null {
  // the same rule as Results (KalshiRecord.tsx): nothing until all three figures exist. The win share never stands without the money
  // result beside it (review, Jan 2): a record can win more often than the price said and still lose money.
  if (!f || !f.meta.since || !f.all.n || f.all.won === null || f.all.said === null || f.all.ret === null) return null;
  const n = f.all.n;
  return `Kalshi games since ${sinceDay(f.meta.since)}: ${pct(f.all.won)} of ${exactCount(n)} won; the price said ${pct(f.all.said)}. Return ${ret(f.all.ret * 100)} after the fee.${n < ENOUGH_KALSHI_GAMES ? " Too few games to judge yet." : ""}`;
}
