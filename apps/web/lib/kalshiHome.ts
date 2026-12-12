// K1 (owner, Dec 5): Kalshi is Kismet's main platform. With KALSHI_DATA_PERMISSION=true the home "Most likely" list is made of Kalshi
// bets and each one sends the person to Kalshi. The pure, client-safe parts live here (no server code, no zod): what a Kalshi bet's id
// looks like, the wording, the chance line. The server builds the rows (lib/data/kalshi-home.ts). With the switch off none of this is
// used: no Kalshi row exists, no Kalshi word is printed.
import type { Market, Side } from "@/lib/types";
import { chancePct } from "@/lib/chance";
// kalshiChanceLine lives in lib/kalshiChance.ts: this module stays free of the taxonomy code, so the landing's Kalshi row stays light.

/** A Kalshi bet row is a Market with this id prefix ("kalshi:KXNFLGAME-26DEC00-X"); Polymarket ids never carry it. */
export const KALSHI_ID_PREFIX = "kalshi:";
export const isKalshiBet = (m: Pick<Market, "id">): boolean => m.id.startsWith(KALSHI_ID_PREFIX);
/** The Kalshi ticker behind a Kalshi bet row. */
export const kalshiTickerOf = (m: Pick<Market, "id">): string => m.id.slice(KALSHI_ID_PREFIX.length);

export const KALSHI_HEADLINE = "Which Kalshi bets are most likely to win?";
export const KALSHI_SENTENCE = "Placing a bet or two? Kismet lists the open Kalshi bets most likely to win at each payout, says where each chance comes from, and shows what $10 pays.";
export const KALSHI_LIST_LINE = "Open Kalshi bets, most likely winners first at each payout. Pick a payout range.";
export const KALSHI_CREDIT_URL = "https://kalshi.com";
/** Server only: does a bare home open on Kalshi bets? Yes unless KALSHI_HOME_DEFAULT=0 (the Kalshi / Polymarket switch is then still there; the e2e run
 *  that exercises the Polymarket home flows sets it, and asks for Kalshi with ven=kalshi). */
export const kalshiHomeDefault = (): boolean => process.env.KALSHI_HOME_DEFAULT !== "0";

/** Kalshi's ask (dollars) as a percent: whole when the ask is whole cents (0.52 -> "52%"), one decimal when Kalshi quotes sub-cent prices
 *  (0.525 -> "52.5%"). It is the ask exactly, never rounded to a neighbour. */
export function kalshiPct(ask: number): string {
  const cents = Math.round(ask * 10_000) / 100;
  const t = Number.isInteger(cents) ? `${cents}` : cents.toFixed(1);
  // never "100%" / "0%" for a price strictly between them (audit, Dec 12): a bet is never sure to win or lose
  if (ask > 0 && ask < 1 && (Number(t) >= 100 || Number(t) <= 0)) return ask >= 0.5 ? ">99.9%" : "<0.1%";
  return `${t}%`;
}


/** The chance on the simple card: the sharp-sportsbook chance when the bet is matched to one ("66%"), else Kalshi's own buy price. */
export function kalshiChancePct(s: Pick<Side, "ask" | "fair">): string {
  return s.fair && Number.isFinite(s.fair.prob) ? chancePct(s.fair.prob) : kalshiPct(s.ask);   // never "100%" / "0%" (chancePct: ">99%")
}

/** The plain title: "Juventus to beat Udinese" when the question is "A vs B" / "A at B" and the side is exactly A or B; else "Question: Outcome" as before
 *  (ties, totals, and sides whose name is not one of the two written in the question, e.g. a city for a team). */
export function kalshiTitle(question: string, outcome: string): string {
  const q = question.replace(/\s+/g, " ").trim(), o0 = outcome.replace(/\s+/g, " ").trim();
  // The No side of a Kalshi market is "Not <Yes label>" (kalshi-home.ts kalshiSide): read it as the opposite of the Yes label.
  const neg = /^not /i.test(o0), o = neg ? o0.slice(4) : o0;
  const ou = /^(over|under) (\d+(?:\.\d+)?)(?: ([a-z]+))?(?: scored)?$/i.exec(o);   // Kalshi soccer: "Over 3.5 goals scored"
  // A total: "Sacramento at Denver: Total Points" + "Over 225.5 points" -> "Sacramento at Denver: 226 or more points" (the Polymarket card's wording)
  const t = /^(.+?): ?total ([a-z]+)$/i.exec(q) ?? /^(.+?): ?([a-z]+?)s? total$/i.exec(q);   // "Total Points" or "Point Total" (college basketball)
  if (t && ou && !/^team$/i.test(t[2]!)) return `${t[1]}: ${overUnder(ou, (ou[3] ?? `${t[2]!}s`.replace(/ss$/, "s")).toLowerCase(), neg)}`;
  // A half's total: "Houston vs Alabama: 1st Half Total" + "Over 79.5 points" -> "Houston vs Alabama: 80 or more points in the 1st half"
  const ht = /^(.+?): ?(1st|2nd|first|second) half total$/i.exec(q);
  if (ht && ou) return `${ht[1]}: ${overUnder(ou, (ou[3] ?? "points").toLowerCase(), neg)} in the ${/^(1st|first)$/i.test(ht[2]!) ? "1st" : "2nd"} half`;
  // A half's winner (live Dec 10: "Ararat-Armenia vs Nijmegen: First Half Winner" + "Not Ararat-Armenia wins 1st Half") ->
  // "Ararat-Armenia vs Nijmegen: Ararat-Armenia not to win the 1st half"; a tie / draw -> "a draw in the 1st half"
  const hw = /^(.+?): ?(1st|2nd|first|second) half winner$/i.exec(q);
  if (hw && o && !/^(yes|no)$/i.test(o)) {
    const half = /^(1st|first)$/i.test(hw[2]!) ? "1st" : "2nd";
    const team = o.replace(/ (?:to )?wins? (?:the )?(?:1st|2nd|first|second) half$/i, "").trim();
    if (/^(tie|draw|tied)$/i.test(team)) return `${hw[1]}: ${neg ? "not a draw" : "a draw"} in the ${half} half`;
    return `${hw[1]}: ${team} ${neg ? "not to win" : "to win"} the ${half} half`;
  }
  // One team's total: "Houston vs Alabama: Team Total" + "Houston over 79.5 points" -> "Houston vs Alabama: Houston to score 80 or more points"
  // A half's team total (live Dec 10: "Chicago vs Orlando: 1st Half Team Total" + "Not Chicago over 61.5 points") ->
  // "Chicago vs Orlando: Chicago to score 61 or fewer points in the 1st half"
  const tt = /^(.+?): ?(?:(1st|2nd|first|second) half )?team total$/i.exec(q), tou = /^(.+?) (over|under) (\d+(?:\.\d+)?)(?: ([a-z]+))?(?: scored)?$/i.exec(o);
  if (tt && tou) {
    const inHalf = tt[2] ? ` in the ${/^(1st|first)$/i.test(tt[2]) ? "1st" : "2nd"} half` : "";
    const r = /^(over|under) (\d+(?:\.\d+)?)(?: ([a-z]+))?$/i.exec(`${tou[2]} ${tou[3]}${tou[4] ? ` ${tou[4]}` : ""}`)!;
    // a 0.5 line is "do they score at all": "Slovan Bratislava to score", not "1 or more goals" (or "no goals" for the other side)
    if (Number(tou[3]) === 0.5) return `${tt[1]}: ${tou[1]} ${(tou[2]!.toLowerCase() === "over") !== neg ? "to score" : "not to score"}${inHalf}`;
    return `${tt[1]}: ${tou[1]} to score ${overUnder(r, (tou[4] ?? "points").toLowerCase(), neg)}${inHalf}`;
  }
  // Both teams to score (live Dec 10: "Bielefeld vs Kaiserslautern: BTTS" + "Both Teams To Score"), the Polymarket card's wording:
  // "Bielefeld vs Kaiserslautern: both teams to score" / "… at least one team not to score"
  const btts = /^(.+?): ?(?:btts|both teams to score)$/i.exec(q);
  if (btts && /^(yes|no|btts|both teams to score)$/i.test(o)) {
    const yes = (o.toLowerCase() !== "no") !== neg;
    return `${btts[1]}: ${yes ? "both teams to score" : "at least one team not to score"}`;
  }
  // A player's numbers: "Nikola Jokic points" + "Over 28.5" -> "Nikola Jokic: 29 or more points"
  const stat = /^(.+?) (points|rebounds|assists|goals|shots|saves|strikeouts|hits|runs|yards|touchdowns|receptions|aces|games|sets)$/i.exec(q);
  if (stat && ou) return `${stat[1]}: ${overUnder(ou, (ou[3] ?? stat[2]!).toLowerCase(), neg)}`;
  // A spread: "Packers at Lions spread" + "Detroit -3.5" -> "Detroit to win by 4 or more"
  const sp = /^(.+?):? spread$/i.exec(q), line = /^(.+?) ([+-])(\d+(?:\.\d+)?)$/.exec(o);
  if (sp && line) {
    const team = line[1]!, x = Number(line[3]), give = line[2] === "-";
    const by = Number.isInteger(x) ? x + 1 : Math.ceil(x), within = Number.isInteger(x) ? x : Math.floor(x);
    if (give) return neg ? `${sp[1]}: ${team} not to win by ${by} or more` : `${sp[1]}: ${team} to win by ${by} or more`;
    return neg ? `${sp[1]}: ${team} to lose by ${by} or more` : `${sp[1]}: ${team} to win, or lose by ${within} or less`;
  }
  // A game is "A at B" / "A vs B" with a team (or tie) as the outcome. Not a question ("Bitcoin price today at 5pm EST?") and not a
  // number, price or range outcome ("Above $100,000"): those are no team "to win" anything (audit, Dec 12).
  const m = /^([^:?]+?) (?:vs\.?|at) ([^:?]+)$/i.exec(q);
  if (m && o && !/^(yes|no)$/i.test(o) && !/[\d$%]|^(above|below|over|under|between|more|less|at least|at most)\b/i.test(o)) {
    const [a, b] = [m[1]!, m[2]!];
    if (!neg && o.toLowerCase() === a.toLowerCase()) return `${a} to beat ${b}`;
    if (!neg && o.toLowerCase() === b.toLowerCase()) return `${b} to beat ${a}`;
    // a side named by its city ("Colts at Texans" + "Houston"), a tie, or the No side: still a plain sentence
    if (/^(tie|draw)$/i.test(o)) return neg ? `${q}: not a draw` : `${q}: a draw`;
    return neg ? `${q}: ${o} not to win` : `${q}: ${o} to win`;
  }
  return `${q}: ${o0}`;
}

/** "Over 28.5" in whole numbers ("29 or more points"); `neg` reads it as the opposite ("28 or fewer points"). */
function overUnder(ou: RegExpExecArray, unit: string, neg: boolean): string {
  const x = Number(ou[2]), half = !Number.isInteger(x);
  const over = (ou[1]!.toLowerCase() === "over") !== neg;
  if (over) return half ? `${Math.ceil(x)} or more ${unit}` : (neg ? `${x} or more ${unit}` : `more than ${x} ${unit}`);
  const n = Math.floor(x);
  return half ? (n === 0 ? `no ${unit}` : `${n} or fewer ${unit}`) : (neg ? `${x} or fewer ${unit}` : `fewer than ${x} ${unit}`);
}

/** THE Kalshi fee and payout rule (owner, Dec 6, checked against Kalshi's app): Kalshi shows the payout AFTER its taker fee.
 *  Fee per contract = 0.07 x P x (1 - P), unrounded (the general schedule; some series differ). Payout = 1 / (ask + fee):
 *  66c -> 1.48x, 91c -> $10 pays $10.92. Every Kalshi payout Kismet shows (card, detail, sort, ranges, combo legs) comes from here. */
export const kalshiFee = (ask: number): number => 0.07 * ask * (1 - ask);
/** Payout multiplier after the fee, 1 / (ask + fee). null without a usable price (ask in dollars, 0-1 exclusive). */
export function kalshiPays(ask: number | null | undefined): number | null {
  return ask == null || !(ask > 0 && ask < 1) ? null : 1 / (ask + kalshiFee(ask));
}
/** The payout Kalshi shows, after the fee, two decimals ("1.48x"). */
export const kalshiPaysText = (ask: number): string => kalshiMultText(kalshiPays(ask) ?? 0);
/** A Kalshi payout multiplier as Kalshi's card prints it: two decimals at any size ("20.83x"), never "1.00x" above 1. */
export const kalshiMultText = (x: number): string => {
  const r = Math.round(x * 100) / 100;
  // a 99.5c bet pays 1.0047x ($10 -> $10.05): never print "1.00x" for a payout above 1 (audit, Dec 12)
  if (!(r <= 1 && x > 1)) return `${r.toFixed(2)}x`;
  // the fewest decimals (3 or more) that still read above 1: 0.999 pays 1.00093 -> "1.0009x", never "1.000x" (review, Dec 12)
  for (let d = 3; d < 8; d++) { const t = (Math.floor(x * 10 ** d) / 10 ** d).toFixed(d); if (Number(t) > 1) return `${t}x`; }
  return ">1x";
};
/** What `stake` dollars pays if the bet wins, after the fee, as dollars ("$10.92" for $10 at 91c). */
export function kalshiStakePays(ask: number, stake: number): string {
  return `$${(Math.round(stake * (kalshiPays(ask) ?? 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Details line: Kalshi's fee per contract (the payout shown already includes it). Cents are the owner's wording for this one line. */
export function kalshiFeeLine(s: Pick<Side, "ask" | "xvenue">): string | null {
  const x = s.xvenue;
  if (!x || !(x.fee >= 0)) return null;
  const c = x.fee * 100;
  return `Kalshi fee: ${c < 0.5 ? "under 1" : `about ${Math.round(c)}`}¢ a contract, already in the payout above.`;
}

/** "Kalshi price 12 min old" when the quote on a row is older than 2 minutes (live quotes are seconds old; a crawled price is not). */
export const KALSHI_STALE_S = 120;
export function kalshiAgeNote(s: Pick<Side, "xvenue">, nowS: number): string | null {
  const at = s.xvenue?.at;
  if (at === undefined || nowS - at <= KALSHI_STALE_S) return null;
  const min = Math.floor((nowS - at) / 60);
  return `Kalshi price ${min >= 120 ? `${Math.floor(min / 60)} h` : `${min} min`} old`;
}
