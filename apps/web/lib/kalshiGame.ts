import type { Market, Period, Side } from "@/lib/types";

/** A Kalshi bet on a real game: its series is a game, spread or total market (KXNBAGAME, KXSERIEAGAME, KXNFLSPREAD...), not fantasy
 *  (KXNFLFFWEEK...), not esports (KXCS2GAME, KXLOLGAME...). Polymarket rows have no kalshi_ticker and are never "games" here. */
const ESPORTS = /CS2|CSGO|LOL|DOTA|VALORANT|ESPORT/;
export function isKalshiGame(m: Pick<Market, "kalshi_ticker" | "niche">): boolean {
  const series = (m.kalshi_ticker ?? "").split("-")[0]!.toUpperCase();
  return /^KX[A-Z0-9]+(GAME|SPREAD|TOTAL)$/.test(series) && !ESPORTS.test(series) && !/esport/i.test(m.niche ?? "");
}

/** A bet on who wins a game, match or fight, the whole of it: "Philadelphia to beat Sacramento". Not esports, not a draw, and not "Cagliari not to
 *  win" (soccer has three of those a game), unless the other team then wins (`twin`: the same bet as "Atlanta to win"). Kept per series: a list asks it for
 *  every bet it sorts, and a few thousand series make 164,000 bets. */
const winnerSeries = new Map<string, boolean>();
export function isKalshiWinner(m: Pick<Market, "kalshi_ticker" | "niche">, s: Pick<Side, "side_index" | "twin">): boolean {
  const t = m.kalshi_ticker;
  if (!t || (s.side_index !== 0 && !s.twin) || t.endsWith("-TIE")) return false;
  const cut = t.indexOf("-"), series = cut < 0 ? t : t.slice(0, cut);
  let is = winnerSeries.get(series);
  if (is === undefined) winnerSeries.set(series, (is = /(?:GAME|MATCH|FIGHT)$/i.test(series) && !ESPORTS.test(series.toUpperCase()) && !isPartOfGame({ kalshi_ticker: t })));
  return is && m.niche !== "esports";
}

type Tick = Pick<Market, "kalshi_ticker">;
const seriesOf = (m: Tick) => (m.kalshi_ticker ?? "").split("-")[0]!.toUpperCase();

/** One game, whatever event the bet sits in: the ticker tail ("26DEC06SACDEN" of "KXNBA1QTOTAL-26DEC06SACDEN-210"). A game's winner,
 *  spread, total and quarter/half events share it (engine match/kalshi.py share_kickoff and pipeline event_kickoffs use the same rule),
 *  while their event ids differ. undefined: not a Kalshi bet, or a ticker with no tail. */
export function kalshiGameKey(m: Tick): string | undefined {
  const tail = (m.kalshi_ticker ?? "").split("-")[1];
  return tail ? tail.toUpperCase() : undefined;
}

/** The day and teams in a ticker's tail ("26DEC08SACDEN", "26APR011905NYYBOS"), else null: "26DEC28" and "26DEC2817" (New York's high and Chicago's,
 *  Bitcoin at 5 pm and Ether at 5 pm) are a day or an hour that many bets share, not one game (Dec 28). */
export const gameCode = (tail: string | undefined): string | null => (tail && /^\d{2}[A-Z]{3}\d{2}\d*[A-Z][A-Z0-9]*$/i.test(tail) ? tail.toUpperCase() : null);

/** The game (or other event) a bet is on: the key for "one bet per game" lists. */
export const gameOf = (m: Pick<Market, "kalshi_ticker" | "event_id" | "id">): string => gameCode(kalshiGameKey(m)) ?? m.event_id ?? m.id;

/** Part of a game, not the whole game: quarter, half, period, inning, map, set. Read from the series (KXNBA1QTOTAL, KXNBA1HTOTAL,
 *  KXNHL2PSPREAD...) and from the title text, so either one is enough. */
const PART_SERIES = /[A-Z]\d(?:Q|H|P|INN|MAP|SET)(?=[A-Z])|QTR|QUARTER|HALF|PERIOD|INNING|F5/;
const PART_TITLE = /\b(?:1st|2nd|3rd|4th|first|second|third|fourth)\s+(?:quarter|half|period|inning|set|map)s?\b|\b(?:quarter|half|period|inning|set|map)\s*#?[1-9]\b|\b[1-4]Q\b|\b[12]H\b|\b(?:quarters?|half|halves|halftime|periods?|innings?|regulation)\b/i;
export function isPartOfGame(m: Tick & { question?: string }): boolean {
  return PART_SERIES.test(seriesOf(m)) || PART_TITLE.test(m.question ?? "");
}

/** 0 = a game winner, 1 = a full-game spread or total, 2 = anything else (fantasy, esports, props, Polymarket). */
export function kalshiGameRank(m: Pick<Market, "kalshi_ticker" | "niche">): 0 | 1 | 2 {
  if (!isKalshiGame(m)) return 2;
  return seriesOf(m).endsWith("GAME") ? 0 : 1;
}

/** Where a bet stands among the bets on its game in a search: 2 = who wins, 1 = the whole game's spread or total, 0 = the rest (players, one team's
 *  points, halves and quarters). */
export function kalshiSearchRank(m: Tick & { question?: string }): 0 | 1 | 2 {
  const kind = /(?:(GAME|MATCH|FIGHT)|(TEAM)?(?:SPREAD|TOTAL))$/.exec(seriesOf(m));
  return !kind || kind[2] || isPartOfGame(m) ? 0 : kind[1] ? 2 : 1;
}

/** The part of the game, which Kalshi names in the series code, often not in the title: KXNCAAF1QTOTAL, and at the end KXNFL1Q, the 1st quarter's winner
 *  (Dec 27: that counted as the full game). "H2H" is head to head (KXNBAH2HPTS), not a 2nd half.
 *  The letter before is matched, not looked behind at: an iPhone before iOS 16.4 can't read "(?<=", and All bets, a game's page and Live, whose code
 *  has this line, could not start there (e2e/older-iphones.spec.ts). */
const PART = /[A-GI-Z0-9]([1-4]Q(?!UAL)|[12]H(?!OME))(?=[A-Z]|$)/;
export const kalshiPeriod = (m: Pick<Market, "kalshi_ticker">): Period | undefined => PART.exec(seriesOf(m))?.[1] as Period | undefined;

/** The kinds of bet people name in a search ("chiefs to win", "lakers spread"). Every Kalshi bet's market_type is "yes/no", so those words found
 *  no Kalshi bet at all (Dec 26): its series and title say which it is. */
/** A ticker tail with a day and teams: "26DEC26CININD", "26DEC261630CININD". "26DEC26" alone is a day, not a game. */
const GAME_TAIL = /^\d{2}[A-Z]{3}\d{2}(?:\d{4})?[A-Z][A-Z0-9]{3,}$/;
const WIN_TITLE = /\b(?:wins?|winner|champions?)\b(?!\s+by\b)/i;
const SPREADS: Market["market_type"][] = ["yes/no", "spreads"], TOTALS: Market["market_type"][] = ["yes/no", "totals"], WINNER: Market["market_type"][] = ["yes/no", "moneyline"],
  PROPS: Market["market_type"][] = ["yes/no", "props"], YES_NO: Market["market_type"][] = ["yes/no"];
/** What the series alone says, kept per series (null: the title says it). A search for a kind of bet asks it of all 160,000 Kalshi bets, up to five times
 *  when it finds little, and working it out from the ticker each time was half of its time (Jan 1). */
const seriesTypes = new Map<string, Market["market_type"][] | null>();
function typesOfSeries(t: string): Market["market_type"][] | null {
  const cut = t.indexOf("-"), typed = cut < 0 ? t : t.slice(0, cut);
  let types = seriesTypes.get(typed);
  if (types === undefined) {
    const series = typed.toUpperCase();
    types = /SPREAD$/.test(series) ? SPREADS : /TOTAL$/.test(series) ? TOTALS
      : /(?:GAME|MATCH|FIGHT)$/.test(series) || (/(?:[1-4]Q|[12]H)$/.test(series) && kalshiPeriod({ kalshi_ticker: t })) || /^KX(?:SB|NBA|NHL|MLB)$/.test(series) ? WINNER : null;
    seriesTypes.set(typed, types);
  }
  return types;
}
export function kalshiBetTypes(m: Pick<Market, "kalshi_ticker" | "question">): readonly Market["market_type"][] {
  const types = typesOfSeries(m.kalshi_ticker ?? "");
  if (types) return types;
  if (WIN_TITLE.test(m.question)) return WINNER;
  // Dec 26: everything else counted as a prop, so "player props" listed "Will the Onion Futures Act be repealed?" first. A prop is a bet on a game.
  return GAME_TAIL.test(kalshiGameKey(m) ?? "") ? PROPS : YES_NO;
}
