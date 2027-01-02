// K1 (owner, Dec 5): Kalshi is Kismet's main platform. With KALSHI_DATA_PERMISSION=true the home "Most likely" list is made of Kalshi
// bets and each one sends the person to Kalshi. The pure, client-safe parts live here (no server code, no zod): what a Kalshi bet's id
// looks like, the wording, the chance line. The server builds the rows (lib/data/kalshi-home.ts). With the switch off none of this is
// used: no Kalshi row exists, no Kalshi word is printed.
import { KALSHI_ID_PREFIX, kalshiFee } from "@/lib/kalshiId";
import type { Market, Side } from "@/lib/types";
import { chancePct } from "@/lib/chance";
import { kalshiMultText } from "@/lib/mult";
import { numberText } from "@/lib/intl";
// kalshiChanceLine lives in lib/kalshiChance.ts: this module stays free of the taxonomy code, so the landing's Kalshi row stays light.

/** A Kalshi bet row is a Market with this id prefix ("kalshi:KXNFLGAME-26DEC00-X"); Polymarket ids never carry it. */
export { KALSHI_ID_PREFIX };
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

/** "Cut 25bps" -> "Cut 0.25% (25 bps)": bps is a trader's word, kept because Kalshi's own page lists the choice by it (Dec 26). */
const plainBps = (s: string): string => s.replace(/(^|\s)([<>]?) ?(\d{1,3})(\+?) ?bps\b/gi, (_, before: string, way: string, n: string, plus: string) =>
  `${before}${way === ">" ? "more than " : way ? "less than " : ""}${Number(n) / 100}%${plus && " or more"} (${way}${n}${plus} bps)`);

/** "CPI YoY in December" -> "Yearly inflation (CPI) in December": YoY is an economist's shorthand, CPI stays because Kalshi's page says it (Dec 30). */
const plainCpi = (s: string): string => s.replace(/^CPI YoY\b/i, "Yearly inflation (CPI)")
  .replace(/^Oscar Winner: ([^:]+)$/i, "$1 Oscar");   // "Oscar Winner: Best Picture: Dune: Part Three" (Dec 31)

/** Kalshi writes bitcoin's price "$50,000" and gold's "$3448": every price of a thousand dollars and up gets its comma (Dec 31). */
const commas = (s: string): string => s.replace(/\$(\d{4,})(?!\d|,)/g, (_, n: string) => `$${n.replace(/\B(?=(?:\d{3})+$)/g, ",")}`)
  .replace(/(\d\.99)99\b/g, "$1");   // the S&P's "7,500 to 7,524.9999"

/** The plain title: "Juventus to beat Udinese" when the question is "A vs B" / "A at B" and the side is exactly A or B; else "Question: Outcome" as before
 *  (ties, totals, and sides whose name is not one of the two written in the question, e.g. a city for a team). */
export function kalshiTitle(question: string, outcome: string): string {
  const q = plainCpi(plainBps(question.replace(/\s+/g, " ").trim())), o0 = commas(plainBps(outcome.replace(/\s+/g, " ").trim()));
  // The No side of a Kalshi market is "Not <Yes label>" (kalshi-home.ts kalshiSide): read it as the opposite of the Yes label.
  const neg = /^not /i.test(o0), o = neg ? o0.slice(4) : o0;
  const again = (q2: string, o2: string) => kalshiTitle(q2, neg ? `Not ${o2}` : o2);
  // Cup games (Dec 22): "Inter vs Lazio: Regulation Time Spread" + "Reg Time: Lazio wins by more than 2.5 goals"
  const rt = /^(.+?): ?regulation time (.+)$/i.exec(q);
  if (rt) return `${again(/^(moneyline|winner)$/i.test(rt[2]!) ? rt[1]! : `${rt[1]}: ${rt[2]}`, o.replace(/^reg(?:ulation)? time: ?/i, ""))} in regulation time`;
  // A half or quarter of any bet below: "...: 4th Quarter Spread", "...: First Half BTTS" + "1st Half: Both Teams To Score", "Over 3.5 1H goals scored"
  const per = /^(.+?): ?(1st|2nd|3rd|4th|first|second|third|fourth) (half|quarter) (total|spread|btts|both teams to score|team total|winner|touchdowns)$/i.exec(q);
  if (per) {
    const nth = ({ first: "1st", second: "2nd", third: "3rd", fourth: "4th" } as Record<string, string>)[per[2]!.toLowerCase()] ?? per[2]!.toLowerCase();
    const part = `${nth} ${per[3]!.toLowerCase()}`, kind = per[4]!.toLowerCase();
    const o2 = o.replace(/^(?:1st|2nd|3rd|4th) (?:half|quarter): ?/i, "").replace(/ (?:the )?[1-4][HQ]\b/gi, "").trim();
    if (kind === "winner") {
      const team = o2.replace(/ (?:(?:to )?wins? )?(?:the )?(?:1st|2nd|3rd|4th|first|second|third|fourth) (?:half|quarter)$/i, "").trim();
      if (/^(tie|draw|tied)$/i.test(team)) return `${per[1]}: ${neg ? "not a draw" : "a draw"} in the ${part}`;
      if (team && !/^(yes|no)$/i.test(team)) return `${per[1]}: ${team} ${neg ? "not to win" : "to win"} the ${part}`;
    } else return `${again(`${per[1]}: ${kind === "total" ? "Total Points" : kind}`, o2)} in the ${part}`;
  }
  const ou = /^(over|under) (\d+(?:\.\d+)?)(?: ([a-z]+))?(?: scored)?$/i.exec(o);   // Kalshi soccer: "Over 3.5 goals scored"
  // A total: "Sacramento at Denver: Total Points" + "Over 225.5 points" -> "Sacramento at Denver: 226 or more points" (the Polymarket card's wording)
  const t = /^(.+?): ?total ([a-z]+)$/i.exec(q) ?? /^(.+?): ?([a-z]+?)s? total$/i.exec(q);   // "Total Points" or "Point Total" (college basketball)
  if (t && ou && !/^team$/i.test(t[2]!)) return `${t[1]}: ${overUnder(ou, (ou[3] ?? `${t[2]!}s`.replace(/ss$/, "s")).toLowerCase(), neg)}`;
  // One team's total: "Houston vs Alabama: Team Total" + "Houston over 79.5 points" -> "Houston vs Alabama: Houston to score 80 or more points"
  // A half's team total (live Dec 10: "Chicago vs Orlando: 1st Half Team Total" + "Not Chicago over 61.5 points") ->
  // "Chicago vs Orlando: Chicago to score 61 or fewer points in the 1st half"
  const tt = /^(.+?): ?(?:(1st|2nd|first|second) half )?team total$/i.exec(q), tou = /^(.+?) (over|under) (\d+(?:\.\d+)?)(?: ([a-z]+))?(?: scored)?$/i.exec(o);
  if (tt && tou) {
    const inHalf = tt[2] ? ` in the ${/^(1st|first)$/i.test(tt[2]) ? "1st" : "2nd"} half` : "";
    const r = /^(over|under) (\d+(?:\.\d+)?)(?: ([a-z]+))?$/i.exec(`${tou[2]} ${tou[3]}${tou[4] ? ` ${tou[4]}` : ""}`)!;
    // a 0.5 line is "do they score at all": "Slovan Bratislava to score", not "1 or more goals" (or "no goals" for the other side)
    if (Number(tou[3]) === 0.5) return `${tt[1]}: ${tou[1]} ${(tou[2]!.toLowerCase() === "over") !== neg ? "to score" : "not to score"}${inHalf}`;
    // no unit in the label (hockey, Dec 28): none is guessed. lib/kalshiTeams.ts plainTeams adds "goals" where the ticker says hockey
    return `${tt[1]}: ${tou[1]} to score ${overUnder(r, (tou[4] ?? "").toLowerCase(), neg).trim()}${inHalf}`;
  }
  // Both teams to score (live Dec 10: "Bielefeld vs Kaiserslautern: BTTS" + "Both Teams To Score"), the Polymarket card's wording:
  // "Bielefeld vs Kaiserslautern: both teams to score" / "… at least one team not to score"
  const btts = /^(.+?): ?(?:btts|both teams to score( in every quarter)?)$/i.exec(q);
  if (btts && /^(yes|no|btts|both teams (?:to )?score(?: in every quarter)?)$/i.test(o)) {
    const yes = (o.toLowerCase() !== "no") !== neg;
    return `${btts[1]}: ${yes ? "both teams to score" : "at least one team not to score"}${(btts[2] ?? "").toLowerCase()}`;
  }
  // A player's numbers: "Nikola Jokic points" + "Over 28.5" -> "Nikola Jokic: 29 or more points"
  const stat = /^(.+?) (points|rebounds|assists|goals|shots|saves|strikeouts|hits|runs|yards|touchdowns|receptions|aces|games|sets)$/i.exec(q);
  if (stat && ou) return `${stat[1]}: ${overUnder(ou, (ou[3] ?? stat[2]!).toLowerCase(), neg)}`;
  const wins = seasonWins(q, o);   // Jan 2: "Pro Basketball: Boston Total Wins: 55+ wins"
  if (wins) return `${wins.team} to win ${neg ? `fewer than ${wins.n}` : `${wins.n} or more`} games in the regular season`;
  // A spread: "Packers at Lions spread" + "Detroit -3.5" -> "Detroit to win by 4 or more"
  const sp = /^(.+?):? spread$/i.exec(q), line = /^(.+?) ([+-])(\d+(?:\.\d+)?)$/.exec(o);
  if (sp && line) {
    const team = line[1]!, x = Number(line[3]), give = line[2] === "-";
    const by = Number.isInteger(x) ? x + 1 : Math.ceil(x), within = Number.isInteger(x) ? x : Math.floor(x);
    if (give) return neg ? `${sp[1]}: ${team} not to win by ${by} or more` : `${sp[1]}: ${team} to win by ${by} or more`;
    return neg ? `${sp[1]}: ${team} to lose by ${by} or more` : `${sp[1]}: ${team} to win, or lose by ${within} or less`;
  }
  // Kalshi's own spread wording (Dec 22): "Wyoming wins by over 7.5 points" -> "Wyoming to win by 8 or more points"; a margin: "wins by 7-14 points"
  const by = /^(.+?) wins? by (?:(?:over|more than) (\d+(?:\.\d+)?)|(\d+)-(\d+)|(\d+)\+)(?: ([a-z]+))?$/i.exec(o), bq = /^(.+?):? (?:spread|winning margin)$/i.exec(q);
  if (by && bq) return `${bq[1]}: ${by[1]} ${neg ? "not to win" : "to win"} by ${by[3] ? `${by[3]} to ${by[4]}` : `${by[2] ? Math.floor(Number(by[2])) + 1 : by[5]} or more`}${by[6] ? ` ${by[6].toLowerCase()}` : ""}`;
  // Player and team numbers (Dec 22): "Green Bay vs Chicago: Passing Yards" + "Jordan Love: 375+" -> "Green Bay vs Chicago: Jordan Love, 375 or more passing yards"
  const g = /^(.+? (?:vs\.?|at) .+?): ?(.+)$/i.exec(q), num = /^(.+?): (?:(\d+)\+|(over|under) (\d+(?:\.\d+)?))(?: [a-z]+)?$/i.exec(o), count = /^(\d+)\+ ([a-z]+)$/i.exec(o);
  if (g && num) {
    const what = g[2]!.replace(/^(?:team|player) /i, "").toLowerCase(), x = num[2] ? `Over ${Number(num[2]) - 0.5}` : `${num[3]} ${num[4]}`;
    // Fantasy points come in decimals: "over 7.2" is 7.3 and up, not "8 or more"
    if (what === "fantasy points") return `${g[1]}: ${num[1]}, ${num[2] ? (neg ? `fewer than ${num[2]}` : `${num[2]} or more`) : (num[3]!.toLowerCase() === "over") !== neg ? (neg ? `${num[4]} or more` : `over ${num[4]}`) : neg ? `${num[4]} or fewer` : `under ${num[4]}`} fantasy points`;
    const long = what.startsWith("longest "), n = overUnder(/^(over|under) (\d+(?:\.\d+)?)$/i.exec(x)!, long ? "yards" : what, neg);
    return `${g[1]}: ${num[1]}, ${long ? `${what} of ` : ""}${n}`;
  }
  if (g && count) {
    const n = overUnder(/^(over) (\S+)$/i.exec(`Over ${Number(count[1]) - 0.5}`)!, count[2]!.toLowerCase(), neg);
    if (/^both teams to score$/i.test(g[2]!)) return `${g[1]}: ${neg ? "not both teams" : "both teams"} to score ${count[1]} or more ${count[2]!.toLowerCase()}`;
    if (/^total /i.test(g[2]!)) return `${g[1]}: ${n}`;
  }
  const first = g && /^(?:1st|first) (?:(.+) )?touchdown$/i.exec(g[2]!);
  if (first && !/^(yes|no|none|neither)\b/i.test(o)) return `${g[1]}: ${o} ${neg ? "not to score" : "to score"} ${first[1] ? `${first[1]}'s` : "the"} first touchdown`;
  if (g && /^go the distance$/i.test(g[2]!)) return `${g[1]}: ${neg ? "not to go the distance" : "goes the distance"}`;
  if (g && /^game to end in a tie$|^tie$/i.test(o)) return `${g[1]}: ${neg ? "not a tie" : "a tie"}`;
  if (g && g[2]!.toLowerCase() === o.toLowerCase()) return `${g[1]}: ${neg ? "no " : ""}${o}`;
  const wm = /^(.+?) by (\d+) to (\d+)$/i.exec(o), wq = /^(.+?): ?winning margin$/i.exec(q);
  if (wm && wq) return `${wq[1]}: ${wm[1]} ${neg ? "not to win" : "to win"} by ${wm[2]} to ${wm[3]}`;
  const adv = /^(.+?) advances$/i.exec(o);
  if (adv) return `${q}: ${adv[1]} ${neg ? "not to advance" : "to advance"}`;
  const ot = /^(.+?): ?overtime$/i.exec(q);
  if (ot && /overtime/i.test(o)) return `${ot[1]}: ${neg ? "no overtime" : "goes to overtime"}`;
  const td = /^(.+?): ?first team to score a (?:td|touchdown)$/i.exec(q);
  if (td && !/^(yes|no|none|neither)\b/i.test(o)) return `${td[1]}: ${o} ${neg ? "not to score" : "to score"} the first touchdown`;
  if (td && /^(no|neither) team$/i.test(o)) return `${td[1]}: ${neg ? "at least one team" : "no team"} to score a touchdown`;
  const map = /^(.+?): ?(map|game|set) (\d+) winner$/i.exec(q);
  if (map && !/^(yes|no|tie|draw)$/i.test(o)) return `${map[1]}: ${o} ${neg ? "not to win" : "to win"} ${map[2]!.toLowerCase()} ${map[3]}`;
  // A game is "A at B" / "A vs B" with a team (or tie) as the outcome. Not a question ("Bitcoin price today at 5pm EST?") and not a
  // number, price or range outcome ("Above $100,000"): those are no team "to win" anything (audit, Dec 12).
  const m = /^([^:?]+?) (?:vs\.?|at) ([^:?]+)$/i.exec(q);
  const named = !!m && [m[1], m[2]].some((x) => x!.toLowerCase() === o.toLowerCase());   // a club may have a number in its name ("Vigevano 1955")
  if (m && o && !/^(yes|no)$/i.test(o) && (named || !/[\d$%]|^(above|below|over|under|between|more|less|at least|at most)\b/i.test(o))) {
    const [a, b] = [m[1]!, m[2]!];
    if (!neg && o.toLowerCase() === a.toLowerCase()) return `${a} to beat ${b}`;
    if (!neg && o.toLowerCase() === b.toLowerCase()) return `${b} to beat ${a}`;
    // a side named by its city ("Colts at Texans" + "Houston"), a tie, or the No side: still a plain sentence
    if (/^(tie|draw)$/i.test(o)) return neg ? `${q}: not a draw` : `${q}: a draw`;
    return neg ? `${q}: ${o} not to win` : `${q}: ${o} to win`;
  }
  // Names read off 318 live series (Dec 24): a race, rain, a song's chart place, gas prices, and a question that already holds its answer.
  const race = /^(.+?): ?race to (\d+) points$/i.exec(q);
  if (race && !/^(yes|no|neither|tie)$/i.test(o)) return `${race[1]}: ${o} ${neg ? "not first" : "first"} to ${race[2]} points`;
  const wet = /^where will it (rain|snow) (.+)\?$/i.exec(q);
  if (wet && !/^(yes|no|none|nowhere)$/i.test(o)) return `${neg ? `No ${wet[1]!.toLowerCase()}` : wet[1]!.toLowerCase() === "rain" ? "Rain" : "Snow"} in ${o} ${wet[2]}`;
  if (/^any (rain|snow)$/i.test(o) && /^(rain|snow) in [^:?]+$/i.test(q)) return neg ? `No ${q[0]!.toLowerCase()}${q.slice(1)}` : q;
  const chart = /^(#\d+|top \d+) on the (.+?) for the week of (.+)\?$/i.exec(q);
  if (chart && !/^(yes|no)$/i.test(o)) return `“${o}” ${neg ? "not to be" : "to be"} ${chart[1]![0] === "#" ? "" : "in the "}${chart[1]!.toLowerCase()} on the ${chart[2]}, week of ${chart[3]}`;
  const fuel = /\b(?:gas|diesel) prices?\b/i.test(q) ? /^(above|below) (\d+\.\d{2}\d*?)0*$/i.exec(o) : null;
  if (fuel) return again(q, `${fuel[1]} $${fuel[2]}`);
  // The answer repeats the question: "Harry Kane to sign with a Pro Football team before 2030?" + the same words, or "Super Ballon d'Or awarded before 2030" + "Super Ballon d'Or awarded"
  if (saysAgain(q, o)) return `${q.replace(/\?$/, "")}? ${neg ? "No" : "Yes"}`;
  if (/^(?!(?:who|which|what|when|where|how)\b).+\?$/i.test(q) && /^(before|by) \S/i.test(o) && q.toLowerCase().includes(` ${o.toLowerCase()}`)) return `${q} ${neg ? "No" : "Yes"}`;   // "… before 2050? Not before 2050"
  // Names read off 316 live series (Dec 24): who, which party, an election's winner, a question that already holds its answer, two things at once.
  const named2 = !/^(yes|no|none|no one|nobody|neither|tie|draw|other|another|someone else|anyone else|field)\b|^[\d$]|^(above|below|over|under|between|before|after|by|at least|at most|more than|less than)\b/i.test(o);
  if (named2) {
    // only verbs whose subject is the answer: "Who will Trump nominate?" asks for the object, and stays a question
    const who = /^(?:who|which (?:country|countries|party|parties|teams?|person|company|companies)) will ((?:be|become|win|host|lead|leave|replace|succeed|advance|join|have|make|finish|control|play|perform|star|headline|start|run) [^?:]+)(?:: ([^?:]+))?\?$/i.exec(q);
    if (who) return `${o} ${neg ? "not to" : "to"} ${who[1]}${who[2] ? ` (${who[2]})` : ""}`;
    const pope = /^who will (the next [^?:]+) be\?$/i.exec(q);
    if (pope) return `${o} ${neg ? "not to be" : "to be"} ${pope[1]}`;
    const won = /^(?!who |which |will |what )([^?×]+) winner(?:\?(?: \(([^)]+)\))?)?$/i.exec(q);   // with or without the "?": "Pro Basketball MVP Winner: not Luka Doncic" (Dec 30)
    if (won) return `${won[1]}${won[2] && !/^party$/i.test(won[2]) ? ` (${won[2]})` : ""}: ${o} ${neg ? "not to win" : "to win"}`;
    // "Will Elon Musk visit Mars in his lifetime?" + "Mars": the answer is yes or no. Not where the question offers a choice ("Ramp or Brex").
    const will = /(?:^|: )will ([^?:]+)\?$/i.exec(q);
    if (will && !/ or |\/|,| vs\.? /i.test(will[1]!) && ` ${will[1]!.toLowerCase()} `.includes(` ${o.toLowerCase()} `)) return `${q} ${neg ? "No" : "Yes"}`;
  }
  const two = neg && / × /.test(q) ? /^((?:democrat|republican)[a-z]*), (.+)$/i.exec(o) : null;   // No wins unless both happen: "not Democrat, 1.9% or below" read as two answers
  if (two) return `${q}: not both ${two[1]} and ${two[2]}`;
  const end = neg ? opposite(o) : o0;
  if (namesNumber(q, end)) return `${numberName(q)}: ${end.charAt(0).toUpperCase()}${end.slice(1)}`;
  return q.endsWith("?") ? `${q} ${end.charAt(0).toUpperCase()}${end.slice(1)}` : `${q}: ${end}`;
}

/** Kalshi ends the name of a number with a question mark ("BTC price on Dec 29, 2026 at 5pm EST?"), so a card read "…at 5pm EST? $47,000 or above" (Dec 29).
 *  Only where the answer is a number and the words before it ask nothing: "What will gas cost? $3.10" stays a question. */
const namesNumber = (q: string, end: string): boolean =>
  /^[^?]+\?$/.test(q) && /^(?:not |above |below |over |under |between |at least |at most |less than |more than |fewer than )*[-$€£]?\d/i.test(end)
  && !/\b(?:who|which|what|when|where|how|will|is|are|was|does|do|did|can|could|has|have|should)\b/i.test(q);
const numberName = (q: string): string => q.replace(/\?$/, "").replace(/^BTC (?=price)/, "Bitcoin ").replace(/^ETH (?=price)/, "Ethereum ")
  .replace(/^Jobs numbers (?=in\b)/, "Jobs added ");   // "Jobs numbers in Dec 2026: Above 100,000" never said a hundred thousand of what (Dec 31)
/** What a bet is about, without its answer, in the words its title uses: the path above the title on its page. */
export const kalshiAbout = (question: string, outcome: string): string => (namesNumber(question.trim(), outcome.replace(/^not /i, "")) ? numberName(question.trim()) : plainCpi(question.trim()));

/** One side's own words, for a button beside the title: a team stays as Kalshi names it ("Houston" / "Not Houston"); anything else is the title without
 *  the game ("Wyoming not to win by 8 or more points", never "Not Wyoming wins by over 7.5 points"). */
export function kalshiSideText(question: string, outcome: string): string {
  const q = plainCpi(question.replace(/\s+/g, " ").trim()), t = kalshiTitle(question, outcome);
  const wins = seasonWins(q, outcome.replace(/^not /i, ""));
  if (wins) return /^not /i.test(outcome) ? `Fewer than ${wins.n} wins` : `${wins.n} or more wins`;
  if (/^(yes|no)$/i.test(outcome.trim())) return outcome;
  if (!q.endsWith("?") && t.startsWith(`${q}? `)) return t.slice(q.length + 2);   // the answer said the question again: "Yes" / "No"
  if (q.endsWith("?") && t.startsWith(`${numberName(q)}: `)) return t.slice(numberName(q).length + 2);
  // the title ends in the plain answer: "29 or more points" and "No cut of 0.25% (25 bps)", never "Over 28.5" and "Not Cut 25 bps" (Dec 29)
  const end = !q.includes(": ") && t.startsWith(`${q}: `) ? t.slice(q.length + 2) : "";
  const said = end && !/ to win$/.test(end) ? end : null;
  const rest = said ?? (q.endsWith("?") ? (t.startsWith(q) ? t.slice(q.length + 1) : outcome) : / advances$|^(?:not )?(?:above|below) \S| or (?:above|below|higher|lower)$|^(?:not )?[\d,]+\+ \D|^(?:not )?(?:over|under) \d/i.test(outcome) || q.includes(": ") ? t.replace(/^[^:]*: /, "") : outcome);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** A team's wins in a season: "Pro Football: Kansas City Total Wins" + "11+ wins". */
function seasonWins(q: string, o: string): { team: string; n: string } | undefined {
  const team = /^([^:]+: [^:]+?) total wins$/i.exec(q)?.[1], n = /^(\d+)\+ wins$/i.exec(o.trim())?.[1];
  return team && n ? { team, n } : undefined;
}

/** The answer is the question said again: four words or more, starting alike, every one of them in the question in the same order. A question that
 *  offers a choice ("Ramp or Brex") or names a game is never read this way. */
function saysAgain(q: string, o: string): boolean {
  const words = (t: string): string[] => t.toLowerCase().replace(/['’]/g, "").match(/[\p{L}\p{N}.]+/gu) ?? [];
  const a = words(o), b = words(q);
  if (a.length < 4 || a[0] !== b[0] || b.includes("or") || b.includes("vs") || /^(?:who|which|what|when|where|how)$/.test(b[0]!)) return false;
  let i = 0;
  for (const w of b) if (w === a[i]) i++;
  return i === a.length;
}

/** The No side of a number or a date, said plainly: "Above $93.99" -> "$93.99 or below", "Before Jan 1" -> "not before Jan 1". */
function opposite(o: string): string {
  if (/^(yes|no)$/i.test(o)) return o.toLowerCase() === "yes" ? "No" : "Yes";   // "Government shutdown: not Yes" (Dec 24)
  // the number may carry its unit ("Above 750T tokens", "21 mph or higher"), never a date or a place ("Above $5 on Friday")
  const amount = String.raw`\$?\d\S*(?: (?!(?:on|by|in|at|for|before|after|and|or)\b)\S+){0,2}`;
  const x = /^(above|below) (\S+(?: (?:thousand|million|billion|trillion))?)$/i.exec(o) ?? new RegExp(`^(above|below) (${amount})$`, "i").exec(o);
  const y = /^(\S+) or (above|below)$/i.exec(o) ?? new RegExp(`^(${amount}) or (above|higher|below|lower)$`, "i").exec(o);
  if (x) return `${x[2]} or ${x[1]!.toLowerCase() === "above" ? "below" : "above"}`;
  if (y) return `${/^(above|higher)$/i.test(y[2]!) ? "below" : "above"} ${y[1]}`;
  const least = /^at (least|most) (\$?\d.*)$/i.exec(o);   // "Not at least $100"
  if (least) return `${least[1]!.toLowerCase() === "least" ? "less" : "more"} than ${least[2]}`;
  const plus = /^([\d,]+)\+ (\D+)$/.exec(o);
  if (plus) return plus[1] === "1" ? `no ${plus[2]}` : `fewer than ${plus[1]} ${plus[2]}`;
  // A rate decision: "Not Cut 25bps", "Not Fed maintains rate" (Dec 27)
  const rate = /^(cut|hike) ((?:more than |less than )?\d.*\bbps\).*)$/i.exec(o), keeps = /^(.+?) maintains (?:the |its )?(?:interest )?rates?$/i.exec(o);
  if (rate) return `no ${rate[1]!.toLowerCase()} of ${rate[2]}`;
  if (keeps) return `${keeps[1]} changes its rate`;
  const ends = /^(fight|game|match) ends (.+)$/i.exec(o);
  if (ends) return `${ends[1]!.toLowerCase()} doesn't end ${ends[2]}`;
  const none = /^(?:no|neither) (.+)$/i.exec(o), to = /^(.+?) to ((?:win|be|end|score|finish|play|fight|make|reach|lose) .+)$/.exec(o);
  if (none) return `at least one ${none[1]!.toLowerCase()}`;
  if (to) return `${to[1]} not to ${to[2]}`;
  return `not ${/^(game|fight|small|large|both|agreement|before|after|by|out|above|below|over|under|more|less|between|at)\b/i.test(o) ? o[0]!.toLowerCase() + o.slice(1) : o}`;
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
 *  Fee per contract = 0.07 x P x (1 - P), unrounded, times the series' own multiplier (`mult`, Market.fee_mult; nearly always 1, 0 where Kalshi charges no fee). Payout = 1 / (ask + fee):
 *  66c -> 1.48x, 91c -> $10 pays $10.92. Every Kalshi payout Kismet shows (card, detail, sort, ranges, combo legs) comes from here. */
export { kalshiFee };
/** Payout multiplier after the fee, 1 / (ask + fee). null without a usable price (ask in dollars, 0-1 exclusive). */
export function kalshiPays(ask: number | null | undefined, mult?: number): number | null {
  return ask == null || !(ask > 0 && ask < 1) ? null : 1 / (ask + kalshiFee(ask, mult));
}
/** The payout Kalshi shows, after the fee, two decimals ("1.48x"). */
export const kalshiPaysText = (ask: number, mult?: number): string => kalshiMultText(kalshiPays(ask, mult) ?? 0);
export { kalshiMultText };
/** What `stake` dollars pays if the bet wins, after the fee, as dollars ("$10.92" for $10 at 91c). */
export function kalshiStakePays(ask: number, stake: number, mult?: number): string {
  return `$${numberText(Math.round(stake * (kalshiPays(ask, mult) ?? 0) * 100) / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Details line: Kalshi's fee per contract (the payout shown already includes it). Cents are the owner's wording for this one line. */
export function kalshiFeeLine(s: Pick<Side, "ask" | "xvenue">): string | null {
  const x = s.xvenue;
  if (!x || !(x.fee >= 0)) return null;
  if (x.fee === 0) return "Kalshi fee: none on this bet.";
  const c = x.fee * 100;
  return `Kalshi fee: ${c < 0.5 ? "under 1" : `about ${Math.round(c)}`}¢ a contract, already in the payout above.`;
}

/** When less than `stake` dollars of this side is on sale at its price, the rest of the bet fills at a worse one and pays less than "$10 -> $X"
 *  says (Dec 26: 10 of 68 sides of later NFL games). null when there is enough, or when Kalshi didn't say. */
export function kalshiThinLine(s: Pick<Side, "xvenue">, stake: number): string | null {
  const x = s.xvenue;
  if (!x || x.size === undefined) return null;
  const usd = x.size * (x.ask + x.fee);
  if (usd >= stake) return null;
  return `${usd < 1 ? "Less than $1" : `Only about $${Math.floor(usd)}`} of this bet is on sale at this price right now. The rest may cost more and pay less.`;
}

/** A quote's age in the words the rest of the app uses ("12 min", "5 h", "23 days": lib/format.ts ago()), never "544 h". */
export const ageWords = (ageS: number): string => {
  const min = Math.floor(ageS / 60);
  return min < 120 ? `${min} min` : min < 48 * 60 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} days`;
};
/** "Kalshi price 12 min old" when the quote on a row is older than 2 minutes (live quotes are seconds old; a crawled price is not). */
export const KALSHI_STALE_S = 120;
export function kalshiAgeNote(s: Pick<Side, "xvenue">, nowS: number): string | null {
  const at = s.xvenue?.at;
  if (at === undefined || nowS - at <= KALSHI_STALE_S) return null;
  const min = Math.floor((nowS - at) / 60);
  return `Kalshi price ${ageWords(min * 60)} old`;
}
