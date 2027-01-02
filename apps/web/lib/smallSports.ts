// Kalshi's sports that have no topic of their own on Kismet (the engine files them under "sports.other"): the series says which sport it is.
// Measured against Kalshi's own list of sports series on Dec 29. Sent to the browser with every bet card, so keep it short.

const LEAGUES = "ABA2?|ACB|BBL|BBSERIE[AB]2?|BBWSERIEA|BCL|BSL|CBA|EUROBASKET|EUROCUP|EUROLEAGUE|FIBA[A-Z]*|JBLEAGUE|KBL|LKL|LNBELITE2?|LNBP|NBB|NBL|PBA|SBL";
/** [series, the words fans search it by, its name on a bet]. Titles name only the two sides ("Luke Littler vs Cor Dekker"), so "darts" offered
 *  football draws and a card said only "Sports". No words: the search finds these another way. No name: not a sport by itself. */
export const SMALL_SPORTS: [RegExp, string[], string?][] = [
  [/DARTS/, ["darts"], "Darts"], [/^KXSERIEA/, ["serie", "a"]],
  [/RUGBY|SIXNATIONS|UNIONNATIONS|FRA14|EPCR|^KX(?:URC|MLR|NRLCHAMP|SLRCHAMP|PREM(?:MATCH|CHAMP)?$)/, ["rugby"], "Rugby"],
  [/TABLETENNIS|ITTF|LIGAPRO|^KXW?TT(?:MATCH|STAR|ELITE)/, ["table", "tennis", "ping", "pong"], "Table tennis"],
  [/^KX(?:NCAA[A-Z]*?)?LAX|^KX(?:NLL|PLL|WLL|W?GLG)/, ["lacrosse"], "Lacrosse"],   // not LAX anywhere: KXHIGHLAX is the weather in Los Angeles
  [/VOLLEYBALL|NCAAWV|^KX(?:FIVB|LOVB)/, ["volleyball"], "Volleyball"],
  [/WNBA/, [], "WNBA"], [new RegExp(`^KX(?:${LEAGUES})(?:GAME|SPREAD|TOTAL)$`), [], "Basketball"],
  [/^KX(?:CFL|UFL)(?:GAME|SPREAD|TOTAL|CHAMP)$/, [], "Football"],
  [/NASCAR/, [], "NASCAR"], [/^KXINDY/, [], "IndyCar"], [/^KXMOTOGP/, [], "MotoGP"], [/CHESS/, [], "Chess"], [/SQUASH/, [], "Squash"],
];

/** "Darts", "Rugby": the sport of a Kalshi bet Kismet has no topic for, or undefined when its series doesn't say. */
export function smallSport(ticker: string | null | undefined): string | undefined {
  const series = ticker?.toUpperCase().split("-")[0];
  return series ? SMALL_SPORTS.find(([is, , name]) => name && is.test(series))?.[2] : undefined;
}
