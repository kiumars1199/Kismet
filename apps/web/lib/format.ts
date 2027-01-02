// Shared number formatting and plain-language labels (docs/06 § Display language). Every lane uses these;
// never format a user-facing number another way. Missing values render "—".
import type { Side } from "@/lib/types";
import { gameCode, kalshiGameKey } from "@/lib/kalshiGame";
import { dateText, numberText } from "@/lib/intl";

const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);
export const DASH = "—";

/** 0.68 → "68%" (one decimal when not whole: 0.055 → "5.5%") */
export function price(p: number | null | undefined): string {
  if (!ok(p)) return DASH;
  // Q, Nov 20: no cents anywhere a user looks. A price reads as the market's chance: 0.68 → "68%", 0.004 → "0.4%".
  const c = p * 100;
  return `${Math.abs(c - Math.round(c)) < 0.05 ? Math.round(c) : c.toFixed(1)}%`;
}
/** A price as the multiplier bettors read (Q, Nov 20: "people know by multiplier, not by dollar or cent"):
 *  0.63 → "1.59x", 0.08 → "12.5x", 0.004 → "250x". What $1 returns if it wins, before the fee. */
export function odds(p: number | null | undefined): string {
  if (!ok(p) || p <= 0 || p >= 1) return DASH;
  const x = 1 / p;
  return `${x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1).replace(/\.0$/, "") : x.toFixed(2)}x`;
}
/** A fee or other per-share cost as a share of what you pay: fee 0.011 on a 0.70 ask → "1.6%". */
export function costPct(cost: number | null | undefined, ask: number | null | undefined): string {
  if (!ok(cost) || !ok(ask) || ask <= 0) return DASH;
  const v = (cost / ask) * 100;
  return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}%`;
}
/** A gap between two prices in percentage points: 0.05 → "5 points". */
export function points(d: number | null | undefined): string {
  if (!ok(d)) return DASH;
  const v = Math.abs(d) * 100;
  return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")} ${v === 1 ? "point" : "points"}`;
}
/** payout per $1 from the ask (docs/13 §3): 0.33 → "3.0x", 0.08 → "13x"; no ask → "—" */
export function pays(ask: number | null | undefined): string {
  if (!ok(ask) || ask <= 0) return DASH;
  const x = 1 / ask;
  return `${x >= 10 ? Math.round(x) : x.toFixed(1)}x`;
}
export const PAYS_HELP = "What $1 returns if this side wins: $1 ÷ price, before the fee.";
/** 0.79 → "79%". Never "100%" or "0%" for a share strictly between them (Dec 28: six 80% bets in the calculator had a "100%" chance that one hits):
 *  ">99%" and "<1%", the rule of lib/chance.ts chancePct. */
export function pct(p: number | null | undefined): string {
  if (!ok(p)) return DASH;
  return p < 1 && p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`;
}
/** estimated return from roi_pct: 33.2 → "+33%", 4.6 → "+4.6%", -2 → "−2%" */
export function ret(roiPct: number | null | undefined): string {
  if (!ok(roiPct)) return DASH;
  const a = Math.abs(roiPct);
  if (roiPct < 0 && a >= 99.5 && a < 100) return "about −100%";   // a loss of nearly everything, not all of it: "−100%" would say the stake is certainly gone
  const n = a >= 10 ? Math.round(a).toString() : a.toFixed(1).replace(/\.0$/, "");
  return `${roiPct < 0 ? "−" : "+"}${n}%`;
}
/** edge for Pro mode in percentage points: 0.051 → "+5.1 pts" */
export function edge(e: number | null | undefined): string {
  if (!ok(e)) return DASH;
  return `${e < 0 ? "−" : "+"}${Math.abs(e * 100).toFixed(1)} pts`;
}
/** Free tier (T-44): the API sends `ranges` instead of exact numbers. "+5–10%", "under 0%", "over +50%". */
type Band = [number | null, number | null];
const span = ([lo, hi]: Band, f: (x: number) => string, unit: string) =>
  lo === null ? `under ${f(hi ?? 0).replace(/^\+/, "")}` : hi === null ? `over ${f(lo)}` : `${f(lo).slice(0, -unit.length)}–${f(hi).replace(/^\+/, "")}`;
/** Estimated return for a side: exact, or its band on the Free tier. */
export function sideRet(s: Pick<Side, "roi_pct" | "ranges">): string {
  return s.ranges ? span(s.ranges.roi_pct, ret, "%") : ret(s.roi_pct);
}
/** Edge per share for a side: exact, or its band on the Free tier. */
export function sideEdge(s: Pick<Side, "edge" | "ranges">): string {
  return s.ranges ? span(s.ranges.edge, (e) => edge(e).replace(".0 pts", " pts"), " pts") : edge(s.edge);
}
/** "Past results: +$33 per $100 bet": exact, or its band on the Free tier ("+$5–$10"), so a band's low end never reads as exact. */
export function sideProfit(s: Pick<Side, "roi_pct" | "ranges">): string {
  if (!s.ranges) {
    const p = expectedProfit(s.roi_pct);
    return money(p === null ? null : Math.round(p), true);
  }
  const [lo, hi] = s.ranges.roi_pct;
  const f = (x: number) => money(x, true);
  return lo === null ? `under ${f(hi ?? 0).replace(/^\+/, "")}` : hi === null ? `over ${f(lo)}` : `${f(lo)}–${f(hi).replace(/^\+/, "")}`;
}
/** $1,234 (whole dollars ≥ $100, cents below) ; signed adds +/− */
export function money(usd: number | null | undefined, signed = false): string {
  if (!ok(usd)) return DASH;
  const a = Math.abs(usd);
  const s = a >= 100 ? numberText(Math.round(a)) : a.toFixed(2).replace(/\.00$/, "");
  return `${signed ? (usd < 0 ? "−" : "+") : usd < 0 ? "−" : ""}$${s}`;
}
/** Dollars to the cent, whole dollars without ".00": 144.7429 -> "$144.74", 100 -> "$100", 1234.5 -> "$1,234.50" (CLAUDE.md rule 6).
 *  For a line next to a to-the-cent figure (My bets: "$100 → $144.74 +$44.74"), where money()'s whole-dollar rounding over $100 would disagree with it. */
export function cash(usd: number | null | undefined): string {
  if (!ok(usd)) return DASH;
  const c = Math.round(Math.abs(usd) * 100) / 100;
  const s = numberText(c, { minimumFractionDigits: Number.isInteger(c) ? 0 : 2, maximumFractionDigits: 2 });
  return `${usd < 0 && c > 0 ? "−" : ""}$${s}`;
}
/** A plan price as listed (pricing, terms): 12 → "$12", 169.99 → "$169.99". Never rounded, unlike money(). */
export const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
/** An ISO timestamp in UTC for the admin pages: "Nov 18, 2026, 3:04 PM UTC". */
export const utcWhen = (iso: string) => dateText(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
/** average profit on a stake from roi_pct (past results, not a promise) */
export function expectedProfit(roiPct: number | null | undefined, stake = 100): number | null {
  return ok(roiPct) ? (roiPct / 100) * stake : null;
}

export type Chance = "Leans your way" | "Coin flip" | "Long shot";
/** chance label from win_prob: ≥55% Leans your way, 40–55% Coin flip, <40% Long shot. docs/19 P4: no
 *  "Likely to hit" bucket, it read as a promise. */
export function chance(winProb: number | null | undefined): Chance | null {
  if (!ok(winProb)) return null;
  return winProb >= 0.55 ? "Leans your way" : winProb >= 0.4 ? "Coin flip" : "Long shot";
}

/** docs/19 P4: what a stake pays back if this side wins, after the fee: shares = stake / (price + fee), $1 each. */
export function payoutIfWins(stake: number | null | undefined, s: Pick<Side, "ask" | "fee">): number | null {
  const cost = s.ask + (ok(s.fee) ? s.fee : 0);
  return ok(stake) && stake > 0 && ok(s.ask) && cost > 0 && cost < 1 ? stake / cost : null;
}
/** "$13", "$1,330", "$4.50": whole dollars from $10, cents below. */
export const payoutMoney = (usd: number | null) => money(usd !== null && usd >= 10 ? Math.round(usd) : usd);

/** docs/19 P4: a neutral confidence label from the sample behind the estimate (effective past bets, model_neff).
 *  ponytail: one cutoff at 100 (fixture: min 40, Q1 87, median 272); tune here if the engine's sample sizes move. */
export type RecordLabel = "Strong record" | "Thin record";
export const STRONG_RECORD_NEFF = 100;
export function recordLabel(neff: number | null | undefined): RecordLabel | null {
  return ok(neff) ? (neff >= STRONG_RECORD_NEFF ? "Strong record" : "Thin record") : null;
}
export const recordHelp = (neff: number) =>
  `About ${formatCount(neff)} similar past bets (effective sample) behind this estimate. More past bets means a firmer estimate, not a surer win.`;
/** "Bet Yes · pays 1.47x" */
export function betLine(s: Pick<Side, "outcome" | "ask">): string {
  return `Bet ${s.outcome} · pays ${odds(s.ask)}`;
}
/** "similar past bets returned": realistic_edge / (ask + fee), as roi % */
export function realisticReturn(s: Pick<Side, "realistic_edge" | "ask" | "fee">): number | null {
  return ok(s.realistic_edge) && s.ask + s.fee > 0 ? (s.realistic_edge / (s.ask + s.fee)) * 100 : null;
}
/** closes in: unix seconds → "45m", "19h", "3 days"; past → "closed". T-288: one rounding rule everywhere times
 *  appear (cards, drawer, market page, tables, CSV, alerts, MCP), and it is DOWN, like the closing strip's countdown:
 *  2h 40m 50s left reads "2h 40m", so the time left is never overstated. Under a minute reads "1m". Minutes show under 10 hours: a bare
 *  "2h" for 2h 55m read almost an hour off from Kalshi's start time (Muse, Dec 22). */
export function closesIn(closesAt: number | null | undefined, now = Date.now()): string {
  if (!ok(closesAt)) return DASH;
  const m = (closesAt * 1000 - now) / 60000;
  if (m <= 0) return "closed";
  if (m < 60) return `${Math.max(1, Math.floor(m))}m`;
  const h = Math.floor(m / 60);
  const min = Math.floor(m % 60);
  if (h < 10 && min) return `${h}h ${String(min).padStart(2, "0")}m`;   // written like countdown() below
  if (h < 48) return `${h}h`;
  const d = Math.floor(h / 24);
  return d < 730 ? `${d} days` : `${Math.floor(d / 365.25)} years`;   // "Closes in 26518 days" (Dec 24)
}
/** Is this bet's time the game's start? Kalshi keeps a game's bets open while it is played, so "closes" there disagreed with Kalshi (Dec 22). Sports only: an
 *  unrecognised series ("other") carries a guessed start that may be no game at all. So does an award or a title: "MVP: Brock Purdy to win" read
 *  "Starts Mar 14", the day Kalshi expects to settle it (Dec 30). Its ticker names no day and teams. */
export const timeIsStart = (m: { closes_at?: number | null; starts_at?: number | null; category?: string; kalshi_ticker?: string | null }): boolean =>
  m.category === "sports" && m.starts_at != null && m.starts_at === m.closes_at && (!m.kalshi_ticker || gameCode(kalshiGameKey(m)) !== null);
/** "closes in 45m" for an open market ("starts in 45m" when the time is the game's start), "Closed" / "Started" once it has passed. */
export function closesLine(closesAt: number | null | undefined, now = Date.now(), cap = false, start = false): string {
  if (ok(closesAt) && closesAt * 1000 <= now) return start ? "Started" : "Closed";
  const word = start ? "starts" : "closes";
  return `${cap ? word[0]!.toUpperCase() + word.slice(1) : word} in ${closesIn(closesAt, now)}`;
}
/** "12 min ago" from unix seconds */
export function ago(unixSec: number | null | undefined, now = Date.now()): string {
  if (!ok(unixSec)) return DASH;
  const m = Math.max(0, (now - unixSec * 1000) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${Math.round(m)} min ago`;
  const h = m / 60;
  return h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`;
}
/** "Price as of 12s ago" from a ms timestamp (live re-pricing, lib/reprice.ts) */
export function priceAsOf(atMs: number, now = Date.now()): string {
  const sec = Math.max(0, Math.round((now - atMs) / 1000));
  return `Price as of ${sec < 60 ? `${sec}s ago` : ago(atMs / 1000, now)}`;
}
/** tooltip text explaining estimated return (show once per page) */
export const RETURN_HELP =
  "If you made this kind of bet many times, this is the average profit per dollar, based on how similar past bets resolved. Any single bet can lose.";
/** model basis tooltip: "Model: NFL · totals · ~24 h · 812 eff. samples · 190 events" */
export function basis(m: { niche: string; market_type: string; horizon_h: number }, s: Pick<Side, "model_neff" | "model_events" | "model_level">): string {
  const lvl = { all: "all markets", cat: "category", niche: "niche", nmt: "niche + type" }[s.model_level] ?? s.model_level;
  return `Model: ${m.niche.toUpperCase()} · ${m.market_type} · ~${m.horizon_h} h · ${formatCount(s.model_neff)} eff. samples · ${formatCount(s.model_events)} events (${lvl} level)`;
}

/** docs/18 §4: counts of bets, markets, events. Under 10,000 exact with a comma (QA-A, Marc #6: "8.3K bets" read as
 *  vague next to an exact 8,323 elsewhere); above, ROUNDED DOWN to one decimal so a count is never overstated, with a
 *  trailing ".0" dropped: 999 → "999", 1,050 → "1,050", 9,666 → "9,666", 10,000 → "10K", 16,896 → "16.8K",
 *  778,152 → "778.1K", 1,000,000 → "1M", 1,234,567 → "1.2M". The exact number goes in the hover
 *  (<Count> in components/kit does both). */
export function formatCount(n: number | null | undefined): string {
  if (!ok(n)) return DASH;
  const a = Math.floor(Math.abs(n));
  const sign = n < 0 ? "−" : "";
  if (a < 10_000) return `${sign}${numberText(a)}`;
  const [d, u] = a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  const tenths = Math.floor(a / (d / 10));   // integer math: no 2.3 * 10 = 22.999… surprises
  return `${sign}${Math.floor(tenths / 10)}${tenths % 10 ? `.${tenths % 10}` : ""}${u}`;
}
/** "1 bet", "2 bets", "12.3K bets": a count with its noun in the right number (QA-A, Marc #6). `many` defaults to one + "s". */
export const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${Math.abs(n) === 1 ? one : many}`;
/** exact count for the hover: 9666 → "9,666" */
export const exactCount = (n: number | null | undefined) => (ok(n) ? numberText(Math.round(n)) : DASH);

/** docs/18 §6 / docs/19 P4 "wins about 1 in 7", "wins about 8–9 in 10". Under 35% as 1 in N (N = 1 ÷ p, rounded);
 *  from 35% in tenths: within a quarter of a whole tenth it's that tenth, else the two tenths around it (85% →
 *  "8–9 in 10", never a rounded-up "9"). From 92.5% "over 9 in 10", so it never reads as certain. */
export function winsAbout(p: number | null | undefined): string {
  if (!ok(p) || p <= 0) return DASH;
  if (p < 0.35) return `1 in ${Math.round(1 / p)}`;
  if (p >= 0.925) return "over 9 in 10";
  const t = Math.round(p * 1000) / 100;   // tenths, clean of float noise (0.85 * 10 = 8.5 exactly, 0.7 * 10 = 7.000…01)
  const lo = Math.floor(t), f = t - lo;
  if (f <= 0.25) return `${lo} in 10`;
  if (f >= 0.75) return `${lo + 1} in 10`;
  return `${lo}–${lo + 1} in 10`;
}
/** "wins about 7 in 10", "wins over 9 in 10" (it read "wins about over 9 in 10", Dec 24). `wins`: winsAbout's text. */
export const winsPhrase = (wins: string): string => (/^(over|under|less|more)\b/.test(wins) ? `wins ${wins}` : `wins about ${wins}`);
/** How a payout band (or combo size) did in the walk-forward test (docs/18 §2). Gate 2: always null. A backtest return, a
 *  gain (T-hon1) or a loss ("lost money in testing (−6.2%)"), is a backtest return claim, which is banned on every surface.
 *  Kept as a function so its callers (cards, combo tray, MCP) need no change; the live record is quoted instead. */
export function testedLine(_r: { flags?: number; combos?: number; win_rate?: number; roi_pct?: number } | null | undefined, _who = "Bets like this"): string | null {
  return null;
}
/** Under 25% chance the drawer says plainly what usually happens (docs/18 §6). */
export const LONG_SHOT_LINE = "Most of the time this loses. The edge means you're getting a better price than usual, not that it will hit.";

/** The estimated return every surface shows (card, "Why this bet?", drawer, table, landing): the one that follows from
 *  the win chance printed next to it (win chance × payout − stake, after the fee), so the numbers on a screen multiply
 *  out. #55/#20 (Mark, Nov 20): cards used to show what similar past bets returned instead, which disagreed with the
 *  win chance beside it and with the table (+28% vs +47%). That figure now has its own labelled line (pastReturnLine).
 *  Free-tier bands pass through unchanged. `realistic` stays in the shape for older callers and is always false. */
export function cardReturn(s: Pick<Side, "roi_pct" | "ranges" | "realistic_edge" | "ask" | "fee">): { roi: number | null; text: string; profit: string; realistic: boolean } {
  return { roi: ok(s.roi_pct) ? s.roi_pct : null, text: sideRet(s), profit: sideProfit(s), realistic: false };
}
/** "Similar past bets returned +28% on average", or null when unknown or on a Free band. Shown as its own line under the
 *  estimate, never in its place (#20: each figure says what it is). */
export function pastReturnLine(s: Pick<Side, "realistic_edge" | "ask" | "fee" | "ranges">): string | null {
  const real = s.ranges ? null : realisticReturn(s);
  return real === null ? null : `${ret(real)} on average`;
}
export const ESTIMATE_HELP = "Win chance × payout, minus the stake, at today's price after the fee. Per bet, on average; any single bet can lose.";
export const PAST_RETURN_HELP =
  "What past bets with a similar estimate actually returned, after the fee and the price you'd really pay. It is usually lower than the estimate above, because big estimates tend to run high.";

/** "Nov 28", or "Aug 1, 2099" when it is more than 300 days off, ahead or past (Dec 24: a bet that closes in 2099 said "Closes Aug 1"). Unix seconds. */
export const dayMonth = (at: number, now = Date.now(), timeZone?: string): string =>
  dateText(new Date(at * 1000), { month: "short", day: "numeric", timeZone, ...(Math.abs(at * 1000 - now) > 300 * 86400_000 ? { year: "numeric" as const } : {}) });

/** Game or close time, docs/17 fix 14: "Tue 2:45 PM" within 6 days either way, else "Nov 28" (dayMonth). In `timeZone` (the
 *  user's, components/clock.tsx), local when undefined. A narrow no-break space before AM/PM (newer ICU, Node or
 *  browser) becomes a plain space, so the server and the browser print the same bytes. */
export function gameTime(closesAt: number | null | undefined, now = Date.now(), timeZone?: string, named = false): string {
  if (!ok(closesAt)) return DASH;
  const d = new Date(closesAt * 1000);
  return (Math.abs(closesAt * 1000 - now) < 6 * 86400_000   // either way: a game of three weeks ago read "Started Sat 4:30 PM", as if it were last Saturday (Dec 28)
    ? dateText(d, { weekday: "short", hour: "numeric", minute: "2-digit", timeZone, ...(named ? { timeZoneName: "short" as const } : {}) }).replace(",", "")
    : dayMonth(closesAt, now, timeZone)).replace(/[\u202f\u00a0]/g, " ");
}

/** Live countdown for the closing-soon strip: "2h 05m", "14m", "closing". */
export function countdown(closesAt: number, now = Date.now()): string {
  const m = Math.floor((closesAt * 1000 - now) / 60000);
  if (m <= 0) return "closing";
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** The Free delay in words (owner, Nov 18): 0 → "live", 1 → "at least 1 minute", N → "at least N minutes". */
export const delayWords = (min: number) => (min <= 0 ? "live" : `at least ${min} minute${min === 1 ? "" : "s"}`);
/** "live", or "at least N minutes behind". */
export const behindWords = (min: number) => (min <= 0 ? "live" : `${delayWords(min)} behind`);

/** Polymarket names a game's second event "<game> - More Markets": drop the suffix wherever the event name is shown. */
export const cleanEventLine = (e: string): string => e.replace(/\s+-\s+more markets\s*$/i, "").trim() || e;

/** The small event line over a bet's title: the event's name, or nothing when the title already says it. "Colts vs. Texans" over
 *  "Colts vs. Texans", or over "Colts vs. Texans: 1H Moneyline", only repeats it. "Vikings vs. 49ers" over "Spread: 49ers (-14.5)" stays. */
export const eventLineOver = (event: string, title: string): string => {
  const e = cleanEventLine(event), t = title.toLowerCase();
  // both teams are in it, whatever stands between them: "Lakers to beat Hornets", "Hornets vs Lakers: 225 or more points"
  return e.trim().toLowerCase().split(/\s+vs\.?\s+/).every((x) => t.includes(x)) ? "" : e;
};

/** "Today's top 5", but "Today's top bet" when only one shows. */
export const todayHeading = (n: number) => (n === 1 ? "Today's top bet" : `Today's top ${n}`);
