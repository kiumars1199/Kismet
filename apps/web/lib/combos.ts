// Combo (parlay) math, docs/18 §5. Pure: shared by the combo tray (client), suggested combos (server) and tests.
// Legs must come from different events (by event id, never by title: two events can share a name and one game can
// sit in two events); same-event legs are correlated and the simple product is wrong. Suggested combos never pair
// them, the tray refuses them (legProblem), and combo() still reports any that slip in (an old saved tray).
// One chance everywhere (Marc #15, #74): the return, "wins about" and every leg's chance use the cautious chance.
import { gameCode } from "@/lib/kalshiGame";
import { winsPhrase } from "@/lib/format";
import { chancePct } from "@/lib/chance";
import { betQuote } from "@/lib/betFigures";
import { KALSHI_ID_PREFIX, kalshiFee, kalshiPct } from "@/lib/kalshiHome";
import { kalshiGapLine } from "@/lib/kalshiChance";
import type { Side, StoreMarket } from "@/lib/types";

export interface Leg {
  market_id: string; side_index: 0 | 1;
  question: string; outcome: string; event_id: string; event: string;
  url: string; kalshi_ticker?: string | null;
  niche?: string;       // the sport, for the bet's name ("goals", not "points"); legs saved before Dec 24 have none
  ask: number; fee: number;
  q: number;        // our win chance (win_prob)
  q_low: number;    // cautious win chance (win_prob_low)
  closes_at?: number;   // unix s; legs saved before Nov 21 have none
  p?: number;           // honest combos (M4): the chance the honest list shows for this leg (sharp fair chance, else the market's own after fees)
  basis?: "sharp" | "market";   // where `p` comes from (lib/ice-home chanceOf)
  v?: number;           // price version: LEG_V = priced through betQuote (T-wt3c); older saved legs keep the international ask and fee until re-quoted
  at?: number;          // when Kalshi was read for this price, unix s
  gap?: string;         // a Kalshi price nobody buys at: why it isn't called a chance (kalshiGapLine)
}
/** Legs written by legOf carry this. */
export const LEG_V = 2;
export const MIN_LEGS = 2;
/** Payout floors on the Combos page (docs/19 P5): 2x+, 3x+, 5x+, 10x+. */
export const COMBO_PAYS = [2, 3, 5, 10] as const;
export type ComboPays = (typeof COMBO_PAYS)[number];
export const MAX_LEGS = 6;

/** A leg is priced where its card prices it (betQuote: the US price and fee on a US card, else the international one): the same ask and
 *  fee the combo checker uses (lib/check/compute.ts baseOf), so the tray and the checker pay the same (T-wt3c). */
export const legOf = (m: Pick<StoreMarket, "id" | "question" | "event_id" | "event" | "url" | "kalshi_ticker"> & Partial<Pick<StoreMarket, "closes_at" | "us" | "best" | "niche" | "sides">>, s: Side): Leg => {
  const q = betQuote(m.best ? { us: m.us, best: m.best } : null, s);
  const gap = m.sides && m.id.startsWith(KALSHI_ID_PREFIX) ? kalshiGapLine({ sides: m.sides }, s) : null;
  return {
    market_id: m.id, side_index: s.side_index, question: m.question, outcome: s.outcome, event_id: m.event_id, event: m.event,
    url: m.url, kalshi_ticker: m.kalshi_ticker ?? null, ask: q.ask ?? s.ask, fee: q.fee ?? s.fee, q: s.win_prob, q_low: s.win_prob_low,
    ...(m.closes_at ? { closes_at: m.closes_at } : {}),
    ...(m.niche ? { niche: m.niche } : {}),
    ...(s.xvenue && m.id.startsWith(KALSHI_ID_PREFIX) ? { at: s.xvenue.at } : {}),
    ...(gap ? { gap } : {}),
    v: LEG_V,
  };
};

/** A saved leg priced again where its card prices it (betQuote), with the chances of now. Closing time, event and the rest stay as saved. */
export const requoteLeg = (old: Leg, m: Parameters<typeof legOf>[0], s: Side): Leg => {
  const fresh = legOf(m, s);
  const { gap: _was, ...rest } = old;    
  return { ...rest, ...(fresh.gap ? { gap: fresh.gap } : {}), ask: fresh.ask, fee: fresh.fee, q: fresh.q, q_low: fresh.q_low, ...(fresh.at === undefined ? {} : { at: fresh.at }), v: LEG_V };
};

/** The note after saved legs that closed (or whose date passed) left the tray. */
export const droppedNote = (n: number): string => (n <= 0 ? "" : n === 1 ? "One bet left your parlay because it closed." : `${n} bets left your parlay because they closed.`);

export interface Combo {
  legs: number;
  q: number;            // Q = Π q_i
  q_low: number;        // Q_low = Π q_low_i ("combo confidence")
  price: number;        // fair combo price Π (ask_i + fee_i): buying each leg and rolling the winnings over
  pays: number;         // 1 / price
  ret: number;          // Q_low / price − 1: the return at the cautious chance the card shows (> 0 exactly when has_edge)
  has_edge: boolean;    // Q_low still beats the price
  same_event: string[]; // event names that appear on more than one leg (product is wrong for these)
}

const prod = (xs: number[]) => xs.reduce((a, b) => a * b, 1);

/** The one payout rule for a combo (tray, suggested combos and the combo checker): every leg bought at its price plus fee and the
 *  winnings rolled into the next, so the combo's price is the product of (ask + fee) and it pays 1 / price. */
export const comboPrice = (legs: { ask: number; fee: number }[]): number => prod(legs.map((l) => l.ask + l.fee));

/** What a leg's result hangs on. Polymarket splits one game over several events ("Colts vs. Texans" and "Colts vs. Texans - Player Props"), each with its
 *  own id, and their addresses begin alike (/event/nfl-ind-hou-2026-11-20-player-props): the game, up to the day. Anything else: its event. By the id
 *  alone, "Colts to win" and a Colts touchdown went in one parlay with their chances multiplied (Dec 28). Kalshi splits a game too, into its winner,
 *  its spread, its total: the day and teams in the ticker, within its sport (two sports can have the same cities on one day). */
type Placed = Pick<Leg, "event_id"> & Partial<Pick<Leg, "url" | "niche">>;
const gameOfLeg = (l: Placed): string => {
  const code = kalshiGameCode(l.event_id);
  return code ? `k:${l.niche ?? ""}|${code}` : /\/event\/([^/?#]+?-\d{4}-\d{2}-\d{2})(?![^-/?#])/.exec(l.url ?? "")?.[1] ?? l.event_id;
};
/** The day and teams in a Kalshi event's ticker: "26DEC08SACDEN" of both "KXNBAGAME-26DEC08SACDEN" and "KXNBATOTAL-26DEC08SACDEN". null without teams:
 *  "KXBTC-26DEC28" and "KXHIGHNY-26DEC28" share a day, not a game. A player's bet has the player after the game ("KXNBAPTS-26DEC29HOULAL-LALLJAMES23"). */
export const kalshiGameCode = (event_id: string): string | null =>
  gameCode(/^kalshi:[^-]+-([^-]+)(?:-|$)/.exec(event_id)?.[1]);

export function combo(legs: (Pick<Leg, "ask" | "fee" | "q" | "q_low" | "event_id" | "event"> & Partial<Pick<Leg, "url" | "niche">>)[]): Combo {
  const q = prod(legs.map((l) => l.q));
  const q_low = prod(legs.map((l) => l.q_low));
  const price = comboPrice(legs);
  const ret = price > 0 ? q_low / price - 1 : 0;
  const seen = new Map<string, number>();
  for (const l of legs) seen.set(gameOfLeg(l), (seen.get(gameOfLeg(l)) ?? 0) + 1);
  const same_event = [...new Set(legs.filter((l) => seen.get(gameOfLeg(l))! > 1).map((l) => l.event))];
  return { legs: legs.length, q, q_low, price, pays: price > 0 ? 1 / price : 0, ret, has_edge: q_low > price, same_event };
}

type Chanced = Pick<Leg, "q_low"> & Partial<Pick<Leg, "ask" | "market_id">>;
const onKalshi = (l: Chanced) => !!l.market_id?.startsWith(KALSHI_ID_PREFIX);
/** A leg's chance as its own card says it. A Kalshi bet with no sportsbook line behind it has Kalshi's price, to the tenth: 96.5% on its card read
 *  "97% chance" in a parlay (Dec 27). */
export const legChance = (l: Chanced): string => (onKalshi(l) && l.ask !== undefined && l.q_low === l.ask ? kalshiPct(l.ask) : chancePct(l.q_low));
/** "66% chance", or "Kalshi price 40%" where that price isn't one. */
export const legChanceWords = (l: Chanced & Pick<Leg, "ask" | "gap">): string => (l.gap ? `Kalshi price ${kalshiPct(l.ask)}` : `${legChance(l)} chance`);
/** Where that chance comes from. The parlay said "our cautious estimate, a little under its single-bet card" of every bet, and a Kalshi bet's is the
 *  very chance on its card (Dec 27). */
export const legChanceFrom = (l: Chanced): string =>
  !onKalshi(l) ? "Chance: our cautious estimate for this bet, a little under its single-bet card, because small errors multiply in a parlay."
  : l.q_low === l.ask ? "Chance: Kalshi's own price for this bet. No sportsbook line was matched to it."
  : "Chance: what sharp sportsbooks give this bet, after taking out their margin.";
export const KALSHI_CHANCES = "Each chance is what sharp sportsbooks give that bet, or Kalshi's own price when none was matched: the same as on its card.";
/** Every bet is one of Kalshi's: none of the chances is our own estimate. */
export const allOnKalshi = (legs: Chanced[]): boolean => legs.every(onKalshi);

/** Nov 21 (Q on #8): the one line in a combo's Why that says how the legs' cautious chances make the combo's:
 *  "The combo wins only if every leg wins, so the legs' chances multiply: 80% × 70% ≈ 56%." */
export function multiplyLine(legs: Chanced[]): string | null {
  if (legs.length < MIN_LEGS) return null;
  const total = prod(legs.map((l) => l.q_low));
  return `The parlay wins only if every bet wins, so the bets' chances multiply: ${legs.map(legChance).join(" × ")} ≈ ${chancePct(total)}.`;
}

/** Kalshi combo (one contract that pays $1 if every leg wins): edge = Q − ask − fee(ask), fee per contract. */
export function kalshiComboEdge(q: number, askCents: number): { fee: number; edge: number; ret: number } {
  const ask = askCents / 100;
  const fee = kalshiFee(ask);
  return { fee, edge: q - ask - fee, ret: (q - ask - fee) / (ask + fee) };
}

const DAY = 86_400;
/** Closes within a day of `now` (unix s) and hasn't closed yet. */
export const closesWithinDay = (closesAt: number, now: number) => closesAt > now && closesAt - now <= DAY;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{1,2})(?:(?:st|nd|rd|th)?\s*[-–]\s*(\d{1,2}))?(?:st|nd|rd|th)?\b(?:,? (\d{4}))?/gi;
const ISO_RE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

/** The last calendar day a title names ("November 18", "Nov 17-23", "Dec 5, 2026", "on 2026-11-21"), as the unix
 *  time that day ends everywhere on Earth (UTC−12). A date without a year takes the year that puts it nearest
 *  `anchor`: the market's close time when known ("by June 30?" closing July 2027 is June 2027), else now.
 *  null when the title names no date. */
export function titleDateEnds(title: string, anchor: number): number | null {
  const ends: number[] = [];
  const end = (y: number, m: number, d: number) => Date.UTC(y, m, d + 1) / 1000 + 12 * 3600;
  for (const [, y, m, d] of title.matchAll(ISO_RE)) ends.push(end(+y!, +m! - 1, +d!));
  for (const [, mo, d1, d2, y] of title.matchAll(MONTH_RE)) {
    const m = MONTHS.indexOf(mo!.slice(0, 3).toLowerCase());
    const d = +(d2 ?? d1!);
    if (m < 0 || d < 1 || d > 31) continue;
    if (y) { ends.push(end(+y, m, d)); continue; }
    const yr = new Date(anchor * 1000).getUTCFullYear();
    ends.push([yr - 1, yr, yr + 1].map((c) => end(c, m, d)).sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor))[0]!);
  }
  return ends.length ? Math.max(...ends) : null;
}
/** Marc #42/#52: an open market whose title names a day that is over everywhere ("… on November 15?" on Nov 21). */
export const pastDated = (title: string, now: number, closesAt?: number): boolean => {
  const e = titleDateEnds(title, closesAt ?? now);
  return e !== null && e <= now;
};

/** Why a leg can't join these legs (null = it can). Same market again is a side switch, not a problem. */
export function legProblem(leg: Pick<Leg, "market_id" | "event_id" | "event" | "question" | "closes_at"> & Partial<Pick<Leg, "url" | "niche">>, legs: (Pick<Leg, "market_id" | "event_id"> & Partial<Pick<Leg, "url" | "niche">>)[], now: number): string | null {
  if (leg.closes_at !== undefined && leg.closes_at <= now) return "This market has closed, so it can't go in a parlay.";
  if (pastDated(`${leg.question} ${leg.event}`, now, leg.closes_at)) return "This market's date has passed, so it can't go in a parlay.";
  if (legs.some((l) => l.market_id !== leg.market_id && (l.event_id === leg.event_id || gameOfLeg(l) === gameOfLeg(leg))))
    return "Your parlay already has a bet from this event. Results in one event move together, so pick a different event. You can still check them together in the parlay checker.";
  return null;
}
/** A saved leg that can no longer be bet: closed, or its date has passed. */
export const legGone = (l: Pick<Leg, "closes_at" | "question" | "event">, now: number) =>
  (l.closes_at !== undefined && l.closes_at <= now) || pastDated(`${l.question} ${l.event}`, now, l.closes_at);

/** A combo payout as a multiplier, never cents: 5.4x, 12x. */
export const comboX = (p: number) => `${p >= 10 ? Math.round(p) : p.toFixed(1)}x`;
const x = comboX;
const words = ["", "One", "Two", "Three", "Four", "Five", "Six"];
/** Marc #65: the intro line built from the combos actually on screen, never a fixed "two or three":
 *  "Two-leg combos paying 2.1x to 4.5x", "Two- and three-leg combos paying 2.1x to 12x", "A two-leg combo paying 3.2x". */
export function rangeLine(combos: Pick<Combo, "legs" | "pays">[]): string | null {
  if (!combos.length) return null;
  const sizes = [...new Set(combos.map((c) => c.legs))].sort((a, b) => a - b).map((n) => words[n]?.toLowerCase() ?? String(n));
  const lo = Math.min(...combos.map((c) => c.pays)), hi = Math.max(...combos.map((c) => c.pays));
  const pay = x(lo) === x(hi) ? x(lo) : `${x(lo)} to ${x(hi)}`;
  if (combos.length === 1) return `A ${sizes[0]}-leg combo paying ${pay}`;
  const legs = sizes.length === 1 ? `${sizes[0]}-leg` : `${sizes.slice(0, -1).map((w) => `${w}-`).join(", ")} and ${sizes.at(-1)}-leg`;
  return `${legs[0]!.toUpperCase()}${legs.slice(1)} combos paying ${pay}`;
}

/** "Combo · 3 legs · pays 4.1x · wins about 1 in 3" */
export const comboLabel = (c: Pick<Combo, "legs" | "pays">, wins: string) =>
  `Parlay · ${c.legs} bets · pays ${c.pays >= 10 ? Math.round(c.pays) : c.pays.toFixed(1)}x · ${winsPhrase(wins)}`;
