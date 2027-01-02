// F2: the combo checker's math. Pure. Combined chance = product of the legs' chances; multiplier = product of each leg's
// multiplier after fee (= lib/combos.ts combo().pays for the same legs); net edge = combined chance − 1/multiplier, the same
// meaning as F1's net_edge; score = F1's formula with n = the smallest leg sample. The chance assumes the legs are
// independent, which same-event legs are not (flagged).
import { comboPrice } from "@/lib/combos";
import { chancePct, pricePct } from "@/lib/chance";
import { paysAfterFee } from "./pays";
import type { CheckBase } from "./compute";
import { cleanEventLine } from "@/lib/format";
import { score } from "./score";
import { KALSHI_ID_PREFIX, kalshiPct } from "@/lib/kalshiHome";
import { kalshiMultText } from "@/lib/mult";
import { quota, type Tier } from "@/lib/entitlements";

export const MIN_COMBO_LEGS = 2;
/** The hard ceiling on any combo (URL, tab storage, request body): far above any real parlay. Plans allow fewer (comboLegsFor). */
export const MAX_COMBO_LEGS = 50;

/** Legs per combo on a plan (owner, Dec 1): Free 3, Pro 4, Premium no limit (the ceiling above). */
export const comboLegsFor = (tier: Tier): number => Math.min(quota(tier, "combo_legs"), MAX_COMBO_LEGS);

/** One line on what the plan allows, for the page and the server's refusal. */
export function legLimitText(tier: Tier): string {
  if (tier === "premium") return "Premium has no limit.";
  return `${tier === "pro" ? "Pro" : "Free"} checks parlays of up to ${comboLegsFor(tier)} bets. ${tier === "free" ? `Pro: up to ${comboLegsFor("pro")}. ` : ""}Premium: no limit.`;
}

/** Legs from one event move together, so the combined chance (a product) is likely off and a score on it would mislead: no score. */
export const NOT_SCORED_SAME_EVENT = "Not scored: bets from the same event";

export interface ComboLeg {
  key: string;            // market id + side, for duplicates
  marketId: string;
  side: 0 | 1;
  question: string;
  outcome: string;
  eventId: string;
  game?: string;          // the game, when Polymarket splits it over several events ("Colts vs. Texans", "... - Player Props"), each with its own id
  event: string;
  base: CheckBase;
}

export interface ComboNumbers { legs: number; chance: number; multiplier: number; edge: number; score: number | null }
export interface ComboCheck {
  error: "too_few" | "no_model" | null;
  noModel: string | null;       // the first leg without a model chance
  numbers: ComboNumbers | null;
  sameEvent: string[];          // names of the events (or games) that more than one leg is from
  scoreNote: string | null;     // why there is no score (same-event legs), else null
  drop: { index: number; numbers: ComboNumbers } | null;   // the leg whose removal raises the score most
}


function numbersOf(legs: ComboLeg[]): ComboNumbers | null {
  if (legs.some((l) => l.base.winProb === null)) return null;
  const chance = legs.reduce((a, l) => a * l.base.winProb!, 1);
  const multiplier = 1 / comboPrice(legs.map((l) => l.base));   // the tray's payout rule (lib/combos.ts)
  const edge = chance - 1 / multiplier;
  const n = legs.some((l) => l.base.n === null) ? null : Math.min(...legs.map((l) => l.base.n ?? 0));   // null: a Kalshi price, no past bets behind it
  return { legs: legs.length, chance, multiplier, edge, score: sameEvents(legs).length ? null : score(edge, n) };
}

type Placed = Pick<ComboLeg, "eventId" | "game" | "event">;
const gameName = (a: string, b: string): string => {
  const short = a.length <= b.length ? a : b, game = short.split(": ")[0]!;   // Kalshi's "Boston vs Utah: Points" and "Boston vs Utah: Spread": neither is the game's own (Jan 2)
  return game !== short && a.startsWith(`${game}: `) && b.startsWith(`${game}: `) ? game : short;
};
/** Legs by game, else by event. By the event's id alone, "Colts to win" and a Colts touchdown (two events, one game) were scored together, their
 *  chances multiplied (Dec 28). `event`: the shortest of their names, the game's own ("Colts vs. Texans", not "... - Player Props"). */
function byGame<T extends Placed>(legs: T[]): { event: string; legs: T[] }[] {
  const by = new Map<string, { event: string; legs: T[] }>();
  for (const l of legs) {
    const key = l.game ?? l.eventId, e = by.get(key);
    if (!e) { by.set(key, { event: l.event, legs: [l] }); continue; }
    e.legs.push(l);
    if (l.event !== e.event) e.event = gameName(e.event, l.event);
  }
  return [...by.values()].filter((e) => e.legs.length > 1);
}

export function sameEvents(legs: Placed[]): string[] {
  return [...new Set(byGame(legs).map((e) => e.event))];
}

type AdviceLeg = Placed & Partial<Pick<ComboLeg, "key" | "question" | "outcome" | "base">>;

/** Of two legs from one event, the one whose removal leaves the better combo (the checkCombo "weakest leg" rule: higher score, then
 *  higher edge). Null when the legs are not scored yet, or when it makes no difference. Only the combo's own legs are used. */
function weakerOfPair(legs: AdviceLeg[], pair: AdviceLeg[]): AdviceLeg | null {
  if (legs.some((l) => !l.base || l.base.winProb === null || l.base.n === null)) return null;
  const full = legs as ComboLeg[];
  const rest = (gone: AdviceLeg) => numbersOf(full.filter((l) => l !== gone))!;
  const [a, b] = pair.map(rest);
  const sa = a!.score ?? -1, sb = b!.score ?? -1;
  if (sa !== sb) return sa > sb ? pair[0]! : pair[1]!;
  if (Math.abs(a!.edge - b!.edge) < 1e-12) return null;
  return a!.edge > b!.edge ? pair[0]! : pair[1]!;
}

/** With no score for same-event legs, say which leg to drop: 'Drop one of the two Denmark vs. Norway bets. "Q" (Yes) is the weaker one.'
 *  (one line per event; the weaker leg is named once the legs are scored, and left out when they are equal or not scored yet). */
export function sameEventAdvice(legs: AdviceLeg[]): string[] {
  return byGame(legs).map((e) => {
    const event = cleanEventLine(e.event).replace(/\?$/, "");   // "the two Fed decision in Jan 2027? bets"
    if (e.legs.length !== 2) return `Keep one of the ${e.legs.length} ${event} bets and drop the rest.`;
    const weak = weakerOfPair(legs, e.legs);
    return `Drop one of the two ${event} bets.${weak?.question ? ` "${weak.question}" (${weak.outcome}) is the weaker one.` : ""}`;
  });
}

export function checkCombo(legs: ComboLeg[]): ComboCheck {
  const sameEvent = sameEvents(legs);
  const blocked = legs.find((l) => l.base.winProb === null);
  if (legs.length < MIN_COMBO_LEGS) return { error: "too_few", noModel: blocked?.question ?? null, numbers: null, sameEvent, scoreNote: null, drop: null };
  if (blocked) return { error: "no_model", noModel: blocked.question, numbers: null, sameEvent, scoreNote: null, drop: null };
  const numbers = numbersOf(legs)!;
  let drop: ComboCheck["drop"] = null;
  if (legs.length > MIN_COMBO_LEGS) {
    legs.forEach((_, i) => {
      const n = numbersOf(legs.filter((__, j) => j !== i))!;
      if (!drop || (n.score ?? -1) > (drop.numbers.score ?? -1) || ((n.score ?? -1) === (drop.numbers.score ?? -1) && n.edge > drop.numbers.edge)) drop = { index: i, numbers: n };
    });
  }
  return { error: null, noModel: null, numbers, sameEvent, scoreNote: sameEvent.length ? NOT_SCORED_SAME_EVENT : null, drop };
}

/** Adds a leg: refused when it's already there (same market, either side) or the combo is full (`max`: the plan's legs). */
export function addLeg(legs: ComboLeg[], leg: ComboLeg, max = MAX_COMBO_LEGS): { legs: ComboLeg[]; refused: "duplicate" | "full" | null } {
  if (legs.some((l) => l.marketId === leg.marketId)) return { legs, refused: "duplicate" };
  if (legs.length >= Math.min(max, MAX_COMBO_LEGS)) return { legs, refused: "full" };
  return { legs: [...legs, leg], refused: null };
}

/** A leg's line under its title: the price you pay, and once scored the chance and payout. The chance is the cautious one (the tray's
 *  one chance, docs/18 §5), and says so: the card and drawer show the central estimate for a single bet. */
export function legLine(l: { outcome: string; price: number; marketId?: string }, b?: CheckBase): string {
  if (l.marketId?.startsWith(KALSHI_ID_PREFIX)) {   // its title names the side; the chance is that price, unless sportsbooks gave one
    const at = `Kalshi price ${kalshiPct(l.price)}`;
    if (!b) return at;
    if (b.gap) return `${at} · pays ${kalshiMultText(1 / (b.ask + b.fee))}`;
    return `${b.winProb === null || b.winProb === b.ask ? `${kalshiPct(b.ask)} chance` : `${at} · ${chancePct(b.winProb)} chance`} · pays ${kalshiMultText(1 / (b.ask + b.fee))}`;
  }
  const head = `Bet ${l.outcome} at ${pricePct(l.price)}`;
  if (!b) return head;
  return `${head} · ${b.winProb === null ? "No model chance" : `${chancePct(b.winProb)} chance (cautious)`} · pays ${paysAfterFee(1 / (b.ask + b.fee))}`;
}
