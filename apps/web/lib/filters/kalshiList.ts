// The filters of All bets that Kalshi's own rows can be checked against. They used to be left on and ignored: "Pays 3x+" listed bets paying 1.25x (Dec 27).
import type { KalshiRow } from "@/lib/data/kalshi-index";
import { gameCode, kalshiGameKey } from "@/lib/kalshiGame";
import { kalshiPays } from "@/lib/kalshiHome";
import type { FilterState } from "./state";

const PRICE = ["price_min", "price_max", "pays_min", "pays_max", "win_prob_min", "win_prob_max"] as const;
const TIME = ["closes_within_h", "closes_after_h", "closes_from", "closes_to"] as const;
export type KalshiFilter = Partial<Pick<FilterState, (typeof PRICE)[number] | (typeof TIME)[number] | "exclude_categories">>;

/** AppliedPills' keys the Kalshi list answers to; any other filter stays in the link for the other lists, and is not named above this one. */
const PILLS = new Set(["pays", "wp", "wp1", "price", "cw", "ca", "cf", "fav"]);
export const kalshiPill = (key: string, f: Pick<FilterState, "win_prob_min">): boolean =>
  /^(?:categories|exclude_categories|topics):/.test(key) || (PILLS.has(key) && !(key === "wp" && f.win_prob_min === 0));   // no long shots are hidden here

/** The same filters by their names in a link (lib/filters/keys.ts), with the ones that only order or lay out a list. */
export const KALSHI_KEYS = ["q", "t", "c", "xc", "ven", "p0", "p1", "x0", "x1", "wp", "wp1", "cw", "ca", "cf", "ct", "fav", "pg", "ps", "s", "g", "view", "tz", "bt"] as const;

export const kalshiFiltered = (f: KalshiFilter): boolean =>
  !!f.exclude_categories?.length || TIME.some((k) => f[k] !== undefined) || PRICE.some((k) => f[k] !== undefined && !(k === "win_prob_min" && f[k] === 0));

export const NO_KALSHI_FILTERS = Object.fromEntries([...PRICE, ...TIME, "exclude_categories"].map((k) => [k, undefined])) as KalshiFilter;

/** The time a row says, and whether it is a game's start: Kalshi closes a game's bets days after it is played. An award or a title is no game: its
 *  day is when Kalshi expects to settle it, so it closes then ("MVP: Brock Purdy to win · Starts in 73 days", Dec 30). */
export function kalshiWhen(r: Pick<KalshiRow, "ticker" | "topic" | "closes_at" | "starts_at">): { at: number | null; start: boolean } {
  const early = r.starts_at !== null && (r.closes_at === null || r.starts_at < r.closes_at) && r.topic.startsWith("sports");
  return { at: early ? r.starts_at : r.closes_at, start: early && gameCode(kalshiGameKey({ kalshi_ticker: r.ticker })) !== null };
}

/** Does a row pass, on the figures it prints: Kalshi's price as the chance, and the payout after the fee to two decimals ("pays 1.50x" is in 1.5x and up)? */
export function kalshiKeeps(r: Pick<KalshiRow, "ticker" | "topic" | "ask_cents" | "closes_at" | "starts_at" | "fee_mult">, f: KalshiFilter, now: number): boolean {
  if (f.exclude_categories?.some((c) => r.topic === c || r.topic.startsWith(`${c}.`))) return false;
  if (PRICE.some((k) => f[k] !== undefined && !(k === "win_prob_min" && f[k] === 0))) {
    const ask = r.ask_cents === null ? null : r.ask_cents / 100, raw = kalshiPays(ask, r.fee_mult);
    if (ask === null || raw === null) return false;   // nobody is selling
    const pays = Math.round(raw * 100) / 100;
    if (ask < Math.max(f.price_min ?? 0, f.win_prob_min ?? 0) || ask > Math.min(f.price_max ?? 1, f.win_prob_max ?? 1)) return false;
    if (pays < (f.pays_min ?? 0) || (f.pays_max !== undefined && pays >= f.pays_max)) return false;
  }
  if (TIME.every((k) => f[k] === undefined)) return true;
  const { at } = kalshiWhen(r);
  return at !== null && at >= Math.max(f.closes_from ?? 0, f.closes_after_h === undefined ? 0 : now + f.closes_after_h * 3600)
    && at <= Math.min(f.closes_to ?? Infinity, f.closes_within_h === undefined ? Infinity : now + f.closes_within_h * 3600);
}
