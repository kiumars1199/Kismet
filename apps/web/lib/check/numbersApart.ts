import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";

/** Two answers about one number that no number fits: "Over 50.5 points" with "Over 45.5 points" not to happen, or a high of 46° to 47° with one of 50° to 51°.
 *  The parlay checker multiplied their chances and showed a payout, and such a parlay can only lose (Jan 2). */
type Leg = { marketId: string; side: 0 | 1; event: string; outcome?: string };
type Fits = (x: number) => boolean;

const NUM = String.raw`([-−]?)\$?(\d[\d,]*(?:\.\d+)?)(?:°[FC]?|%)?([kmbt](?![a-z])| (?:thousand|million|billion|trillion)\b)?`, REST = "(?: [^0-9]*)?$";
const MORE = new RegExp(`^(?:.+ wins by )?(above|over|more than|at least) ${NUM}${REST}`, "i"), LESS = new RegExp(`^(below|under|fewer than|less than|at most) ${NUM}${REST}`, "i");
const OR = new RegExp(`^${NUM}(?: [a-z]+)? or (above|more|higher|below|less|fewer|lower)${REST}`, "i"), RANGE = new RegExp(`^${NUM} (?:to|-) ${NUM}${REST}`, "i"), PLUS = new RegExp(`^(?:[^:]+: )?${NUM}\\+${REST}`, "i");
const SIZE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
const value = (minus: string, digits: string, size?: string) => (minus ? -1 : 1) * Number(digits.replace(/,/g, "")) * (size ? SIZE[size.trim()[0]!.toLowerCase()]! : 1);

/** The numbers an answer stands for, with its bounds. undefined = it isn't about a number. */
function read(label: string): { fits: Fits; at: number[] } | undefined {
  let m = MORE.exec(label) ?? LESS.exec(label);
  if (m) {
    const n = value(m[2]!, m[3]!, m[4]), w = m[1]!.toLowerCase();
    return { at: [n], fits: w === "at least" ? (x) => x >= n : w === "at most" ? (x) => x <= n : /^(?:above|over|more than)$/.test(w) ? (x) => x > n : (x) => x < n };
  }
  if ((m = RANGE.exec(label))) {
    const a = value(m[1]!, m[2]!, m[3]), b = value(m[4]!, m[5]!, m[6]);
    return a <= b ? { at: [a, b], fits: (x) => x >= a && x <= b } : undefined;
  }
  if ((m = OR.exec(label))) {
    const n = value(m[1]!, m[2]!, m[3]);
    return { at: [n], fits: /^(?:above|more|higher)$/i.test(m[4]!) ? (x) => x >= n : (x) => x <= n };
  }
  if ((m = PLUS.exec(label))) {
    const n = value(m[1]!, m[2]!, m[3]);
    return { at: [n], fits: (x) => x >= n };
  }
  return undefined;
}

/** The number asked about: the ticker without its line. "KXNBASPREAD-26DEC22HOULAL-HOU5" and "-HOU28" are both by how many Houston wins. */
const numberOf = (marketId: string) => marketId.replace(/(?:-[TB]?-?)?\d+(?:\.\d+)?$/, "");
/** "What price will Bitcoin hit?": it can go above one and below another. */
const PATH = /\b(?:hits?|reach(?:es)?|touch(?:es)?|get to|how (?:high|low))\b/i;

/** The event two or more of these legs leave no number for, else null. Whole numbers aren't assumed, so a parlay is never called lost when unsure. */
export function numbersApart(legs: readonly Leg[]): string | null {
  const by = new Map<string, { event: string; at: number[]; fits: Fits[] }>();
  for (const l of legs) {
    if (!l.outcome || !l.marketId.startsWith(KALSHI_ID_PREFIX) || PATH.test(l.event)) continue;
    const is = read(l.outcome.trim().replace(/^not /i, ""));
    if (!is) continue;
    const key = `${numberOf(l.marketId)}|${l.event}`, had = by.get(key) ?? { event: l.event, at: [], fits: [] };
    had.at.push(...is.at);
    had.fits.push(l.side === 0 ? is.fits : (x) => !is.fits(x));
    by.set(key, had);
  }
  for (const { event, at, fits } of by.values()) {
    if (fits.length < 2) continue;
    const s = [...at].sort((a, b) => a - b);   // each bound, between each two, and past both ends: no other number can answer differently
    const tries = [s[0]! - 1, ...s.flatMap((x, i) => (i ? [(s[i - 1]! + x) / 2, x] : [x])), s[s.length - 1]! + 1];
    if (!tries.some((x) => fits.every((f) => f(x)))) return event;
  }
  return null;
}
