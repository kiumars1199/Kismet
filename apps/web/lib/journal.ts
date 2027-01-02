// My bets math (docs/05 F-12). `price` and `fee` are per share (0–1), payout $1/share.
//   won  pnl =  shares × (1 − price − fee)
//   lost pnl = −shares × (price + fee)
//   void pnl = 0 (stake returned: Kalshi or a bet marked void by hand)
//   split pnl = shares × (0.5 − price − fee): a Polymarket 50/50 market redeems each share for $0.50
//   CLV = closing_price − price
import type { JournalEntry, Patch } from "@/lib/repo/types";
import { cell } from "@/lib/csv";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import { TAXONOMY } from "@/lib/taxonomy";
import { dateText } from "@/lib/intl";

export type Result = NonNullable<JournalEntry["result"]>;
type Bet = Pick<JournalEntry, "price" | "shares" | "fee">;

export const stake = (b: Bet) => b.shares * (b.price + b.fee);

/** `worth`: what each share paid back when nobody won ("split"): half on Polymarket, Kalshi's own figure on Kalshi. */
export function pnl(b: Bet, result: Result, worth = 0.5): number {
  if (result === "won") return b.shares * (1 - b.price - b.fee);
  if (result === "lost") return -b.shares * (b.price + b.fee);
  if (result === "split") return b.shares * (worth - b.price - b.fee);
  return 0;
}

/** What a settled "split" bet paid back per share, read from its saved profit, so an edit keeps it. */
export const splitWorth = (r: Bet & Pick<JournalEntry, "result" | "pnl_usd">): number =>
  r.result === "split" && r.pnl_usd !== null && r.shares > 0 ? r.pnl_usd / r.shares + r.price + r.fee : 0.5;

export const clv = (b: Pick<JournalEntry, "price" | "closing_price">): number | null =>
  b.closing_price == null ? null : b.closing_price - b.price;

/** estimated return at entry, roi % (model edge per share ÷ cost per share) */
export const entryReturn = (b: Pick<JournalEntry, "price" | "fee" | "model_edge">): number | null =>
  b.model_edge == null || b.price + b.fee <= 0 ? null : (b.model_edge / (b.price + b.fee)) * 100;

/** `yes_paid`: no winner, and what one share of side 0 paid (0-1; side 1 got the rest). Absent: half each. */
export interface Settlement { resolved: boolean; winner_side_index: 0 | 1 | null; closing_prices: [number | null, number | null]; yes_paid?: number }

/** A bet the person typed in (components/journal/AddBet.tsx: a parlay, or one Kismet doesn't list): no page, no market to ask, its result is marked by hand. */
export const OWN_BET_PREFIX = "own-";
/** A parlay kept at Kalshi's own price (components/combo/ComboTray.tsx): "kalshi-<ticker>", one market on Kalshi, which publishes its result. */
export const KALSHI_PARLAY_PREFIX = "kalshi-";
/** Does this bet have a page of its own? Not a typed one, nor a parlay ("combo-…", "kalshi-…": its title opened a page that can't exist, Dec 25). */
export const hasPage = (market_id: string): boolean => !/^(own|combo|kalshi)-/.test(market_id);
/** Kalshi's ticker for a bet Kalshi grades, one bet or a parlay; null for the others. */
export const kalshiGrades = (market_id: string): string | null =>
  [KALSHI_ID_PREFIX, KALSHI_PARLAY_PREFIX].filter((p) => market_id.startsWith(p)).map((p) => market_id.slice(p.length))[0] ?? null;
/** No site has a result for it: typed in by hand, or a parlay that was never one market anywhere ("combo-…"). */
export const byHand = (market_id: string): boolean => /^(own|combo)-/.test(market_id);

/** The price a share cost before the fee, from what it cost with it (what you bet ÷ what you get back). */
export function priceFrom(cost: number, fee: (price: number) => number): number {
  let lo = 0, hi = cost;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (mid + fee(mid) < cost) lo = mid; else hi = mid; }
  return hi;
}

/** Rows that still need a look: no result yet, or no closing price. Kalshi bets never get a closing price, so a graded one is done. */
export const needsSettling = (r: Pick<JournalEntry, "market_id" | "result" | "closing_price">): boolean =>
  !byHand(r.market_id) && (r.result === null || (r.closing_price === null && kalshiGrades(r.market_id) === null));

/** The market ids My bets asks /api/settle about: bets with no result first, then newest first (the daily job works from the oldest). At most 200, which is
 *  all it answers for; it refuses a list over 1,000, so a long history never got a result there (Dec 23). */
export const idsToSettle = (rows: JournalEntry[]): string[] =>
  [...new Set(rows.filter((r) => needsSettling(r) && r.market_id.length <= 100)
    .sort((a, b) => Number(a.result !== null) - Number(b.result !== null) || Date.parse(b.placed_at) - Date.parse(a.placed_at)).map((r) => r.market_id))].slice(0, 200);

/** Patch for a journal row from /api/settle, or null when nothing changes. */
export function settlePatch(e: JournalEntry, s: Settlement | undefined, now = new Date()): Patch<JournalEntry> | null {
  if (!s) return null;
  const closing = s.closing_prices[e.side_index] ?? null;
  const p: Patch<JournalEntry> = {};
  if (closing !== null && e.closing_price !== closing) p.closing_price = closing;
  if (s.resolved && e.result === null) {
    const result: Result = s.winner_side_index === null ? "split" : s.winner_side_index === e.side_index ? "won" : "lost";
    Object.assign(p, { result, pnl_usd: pnl(e, result, s.yes_paid === undefined ? 0.5 : e.side_index === 0 ? s.yes_paid : 1 - s.yes_paid), settled_at: now.toISOString() });
  }
  return Object.keys(p).length ? p : null;
}

export interface Summary {
  bets: number; open: number; settled: number; staked: number; pnl: number;
  roi: number | null; win_rate: number | null; avg_clv: number | null; avg_entry_return: number | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function summarize(rows: JournalEntry[]): Summary {
  const settled = rows.filter((r) => r.result !== null);
  const decided = settled.filter((r) => r.result !== "void" && r.result !== "split");
  const settledStake = settled.filter((r) => r.result !== "void").reduce((a, r) => a + stake(r), 0);
  const total = settled.reduce((a, r) => a + (r.pnl_usd ?? pnl(r, r.result!)), 0);
  return {
    bets: rows.length,
    open: rows.length - settled.length,
    settled: settled.length,
    staked: rows.reduce((a, r) => a + stake(r), 0),
    pnl: total,
    roi: settledStake > 0 ? (total / settledStake) * 100 : null,
    win_rate: decided.length ? decided.filter((r) => r.result === "won").length / decided.length : null,
    avg_clv: mean(rows.map(clv).filter((x): x is number => x !== null)),
    avg_entry_return: mean(rows.map(entryReturn).filter((x): x is number => x !== null)),
  };
}

/** Settled bets in date order with running realized and expected (model edge × shares) P&L. */
export function cumulative(rows: JournalEntry[]) {
  let real = 0, exp = 0;
  return rows
    .filter((r) => r.result !== null)
    .sort((a, b) => (a.settled_at ?? a.placed_at).localeCompare(b.settled_at ?? b.placed_at))
    .map((r, i) => {
      real += r.pnl_usd ?? pnl(r, r.result!);
      exp += r.result === "void" || r.result === "split" ? 0 : (r.model_edge ?? 0) * r.shares;
      return { n: i + 1, date: r.settled_at ?? r.placed_at, pnl: real, expected: exp };
    });
}

/** "Beat the closing price": you paid less than the price just before the market closed. null until the close is known. */
export const beatClose = (b: Pick<JournalEntry, "price" | "closing_price">): boolean | null =>
  b.closing_price == null ? null : b.closing_price > b.price;

const settledPnl = (r: JournalEntry) => r.pnl_usd ?? pnl(r, r.result!);

/** One label source for the tables and the chart: the taxonomy's name for a sport, topic or category. */
export function groupLabel(category: string | null, niche: string | null): string {
  const t = (id: string) => TAXONOMY[id]?.label;
  return (niche && category && t(`${category}.${niche}`)) || (category && t(category)) || (niche ?? category ?? "Other");
}

/**
 * Settled P&L grouped by sport (a sports bet by its sport, e.g. NFL; any other bet by its category), by category,
 * or by topic (niche, else category). Rows with neither go to "other", so the groups always add up to summarize().pnl.
 */
export function breakdown(rows: JournalEntry[], by: "category" | "topic" | "sport") {
  const m = new Map<string, { pnl: number; bets: number; label: string }>();
  for (const r of rows) {
    if (!r.result) continue;
    const useNiche = by === "topic" || (by === "sport" && r.category === "sports");
    const key = (useNiche ? r.niche ?? r.category : r.category) ?? "other";
    const g = m.get(key) ?? { pnl: 0, bets: 0, label: useNiche && r.niche ? groupLabel(r.category, r.niche) : groupLabel(r.category, null) };
    g.pnl += settledPnl(r);
    g.bets += 1;
    m.set(key, g);
  }
  return [...m].map(([key, g]) => ({ key, ...g })).sort((a, b) => b.pnl - a.pnl);
}

/** The name of the table made by breakdown(rows, "sport"): it read "Profit by sport" above Weather and Culture (Dec 31). */
export const splitTitle = (rows: JournalEntry[]) => (rows.every((r) => !r.result || r.category === "sports") ? "Profit by sport" : "Profit by kind of bet");

export const byTopic = (rows: JournalEntry[]) => breakdown(rows, "topic").map((g) => ({ topic: g.key, label: g.label, pnl: g.pnl }));

/** Date in the user's time zone: "Nov 16, 2026". */
export function day(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try { return dateText(d, { timeZone, month: "short", day: "numeric", year: "numeric" }); }
  catch { return dateText(d, { month: "short", day: "numeric", year: "numeric" }); }
}

// CSV: one row per bet, header = these columns.
const CSV_COLS = [
  "market_id", "side_index", "outcome", "question", "category", "niche", "price", "shares", "fee", "placed_at",
  "model_win_prob", "model_edge", "closing_price", "result", "settled_at", "pnl_usd", "note",
] as const;


export const toCsv = (rows: JournalEntry[]) =>
  [CSV_COLS.join(","), ...rows.map((r) => CSV_COLS.map((c) => cell(r[c])).join(","))].join("\n");

/** What separates the columns. Excel set to most European languages saves a CSV with semicolons, and "0,62" for 0.62: every bet in it was skipped
 *  (Dec 25). The column names hold none of the three, so the first line tells. */
function separator(text: string): "," | ";" | "\t" {
  const head = /^\s*[^\r\n]*/.exec(text)![0], n = (c: string) => head.split(c).length;
  return n(";") > n(",") ? ";" : n("\t") > n(",") ? "\t" : ",";
}

function parseCsvRows(text: string, sep: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(f); out.push(row); row = []; f = "";
    } else f += ch;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((c) => c.trim() !== ""));
}

export type JournalImport = Omit<JournalEntry, "id">;

type HeldBet = Pick<JournalEntry, "market_id" | "side_index" | "price" | "shares" | "placed_at">;
/** The same bet, also after the database rounded its numbers. With no date in the file, the date can't tell two apart. */
const betKey = (b: HeldBet, dated: boolean) => [b.market_id, b.side_index, b.price.toFixed(3), b.shares.toFixed(2), dated ? Math.floor(Date.parse(b.placed_at) / 1000) : ""].join("|");

/** Parse a CSV in the export format. Rows without market_id, side, price or shares are skipped.
 *  `have`: the bets already in My bets. Each one takes out one matching row of the file (`already`), so an import that stopped halfway can be run
 *  again, and a file imported twice adds nothing (Dec 23: both logged the same bets a second time). */
export function fromCsv(text: string, have: readonly HeldBet[] = []): { rows: JournalImport[]; skipped: number; already: number } {
  const sep = separator(text);
  const [head, ...body] = parseCsvRows(text, sep);
  if (!head) return { rows: [], skipped: 0, already: 0 };
  const left = [...have];
  const known = (b: HeldBet, dated: boolean) => {
    const i = left.findIndex((h) => h.market_id === b.market_id && betKey(h, dated) === betKey(b, dated));
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  };
  const idx = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
  const get = (r: string[], k: string) => {
    const v = r[idx[k] ?? -1]?.trim().replace(/^'(?=[=+\-@])/, "");   // undo the export's formula guard (lib/csv cell)
    return v === undefined || v === "" ? null : v;
  };
  const num = (r: string[], k: string) => { const v = get(r, k); const n = v === null ? NaN : Number(sep === "," ? v : v.replace(/^(-?\d*),(\d+)$/, "$1.$2")); return Number.isFinite(n) ? n : null; };
  // What the server takes (lib/repo/schemas.ts). One row outside it stopped the import, and importing again stopped at the same row (Dec 25): a long
  // text is cut, a chance that isn't one is left out, and a bet of an impossible size is skipped like any row that can't be read.
  const words = (r: string[], k: string, max: number) => get(r, k)?.slice(0, max) ?? null;
  const chance = (r: string[], k: string) => { const n = num(r, k); return n !== null && n >= 0 && n <= 1 ? n : null; };
  const amount = (r: string[], k: string) => { const n = num(r, k); return n !== null && Math.abs(n) <= 1e9 ? n : null; };
  const rows: JournalImport[] = [];
  let skipped = 0, already = 0;
  for (const r of body) {
    const market_id = get(r, "market_id"), side = num(r, "side_index"), price = num(r, "price"), shares = num(r, "shares");
    const result = get(r, "result");
    if (!market_id || (side !== 0 && side !== 1) || price === null || !(price > 0 && price < 1) || shares === null || shares <= 0 || shares > 1e9 || market_id.length > 100) { skipped++; continue; }
    const placed = get(r, "placed_at");
    const dated = !!placed && !Number.isNaN(Date.parse(placed));
    const settled = get(r, "settled_at");   // left out when it is no date: the database refused it, and the import stopped there
    const row: JournalImport = {
      market_id, side_index: side, outcome: words(r, "outcome", 200), question: words(r, "question", 500),
      category: words(r, "category", 40), niche: words(r, "niche", 40), price, shares, fee: chance(r, "fee") ?? 0,
      placed_at: dated ? new Date(placed).toISOString() : new Date().toISOString(),
      model_win_prob: chance(r, "model_win_prob"), model_edge: amount(r, "model_edge"), closing_price: chance(r, "closing_price"),
      result: result === "won" || result === "lost" || result === "void" || result === "split" ? result : null,
      settled_at: settled && !Number.isNaN(Date.parse(settled)) ? new Date(settled).toISOString() : null, pnl_usd: amount(r, "pnl_usd"), tags: [], note: words(r, "note", 2000),
    };
    if (known(row, dated)) already++; else rows.push(row);
  }
  return { rows, skipped, already };
}

// My bets page (UI v2): the user's own record in plain words. Never a model claim.
export interface SettledLine { won: number; lost: number; other: number; net: number }

/** "N won · N lost" counts and the net dollars of the settled bets (voids and splits count in `other`). */
export function settledLine(rows: JournalEntry[]): SettledLine {
  const done = rows.filter((r) => r.result !== null);
  return {
    won: done.filter((r) => r.result === "won").length,
    lost: done.filter((r) => r.result === "lost").length,
    other: done.filter((r) => r.result === "void" || r.result === "split").length,
    net: done.reduce((a, r) => a + (r.pnl_usd ?? pnl(r, r.result!)), 0),
  };
}

/** What a bet pays per $1 staked, after the fee, as it was when logged: 1 / (price + fee). null without a usable price. */
export const betPays = (b: Pick<JournalEntry, "price" | "fee">): number | null => (b.price > 0 && b.price + b.fee > 0 ? 1 / (b.price + b.fee) : null);

/** Open bets newest first, then settled bets by when they settled, newest first. */
export function splitBets(rows: JournalEntry[]): { open: JournalEntry[]; settled: JournalEntry[] } {
  const open = rows.filter((r) => r.result === null).sort((a, b) => b.placed_at.localeCompare(a.placed_at));
  const settled = rows.filter((r) => r.result !== null).sort((a, b) => (b.settled_at ?? b.placed_at).localeCompare(a.settled_at ?? a.placed_at));
  return { open, settled };
}
