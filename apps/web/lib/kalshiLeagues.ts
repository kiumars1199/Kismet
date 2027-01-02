// What people call the league or sport of a Kalshi bet. A game's title is only its teams ("Miami vs LA Galaxy"), so "mls", "europa league", "fa cup",
// "wnba" and "ufc fights" found nothing (Dec 30). Read from the start of the ticker; the first that fits counts. Used by both searches.
const LEAGUES: [string, string][] = [
  ["MLS", "mls major league soccer"], ["LIGAMX", "liga mx mexican league"], ["SAUDIPL", "saudi pro league"], ["BRASILEIRO", "brasileirao brazilian league"], ["ARGPREMDIV", "argentine league"],
  ["UECL", "uefa conference league"], ["UEL", "uefa europa league"], ["UCL", "uefa champions league"], ["FACUP", "fa cup english"], ["EFLCUP", "efl carabao league cup english"], ["CARABAO", "efl carabao league cup english"],
  ["COPADELREY", "copa del rey spanish cup"], ["COPPAITALIA", "coppa italia italian cup"], ["DFBPOKAL", "dfb pokal german cup"], ["COUPEDEFRANCE", "coupe de france french cup"],
  ["EPL", "english premier league"], ["LALIGA", "la liga spanish league"], ["SERIEA", "serie a italian league"], ["SERIEB", "serie b italian league"], ["BUNDESLIGA", "bundesliga german league"], ["LIGUE", "ligue french league"],
  ["EREDIVISIE", "eredivisie dutch league"], ["LIGAPORTUGAL", "liga portugal portuguese league"], ["SUPERLIG", "super lig turkish league"], ["SCOTTISHPREM", "scottish premiership"],
  ["MENWORLDCUP", "fifa world cup"], ["WCGAME", "fifa world cup"], ["WCSPREAD", "fifa world cup"], ["WCTOTAL", "fifa world cup"],
  ["WNBA", "wnba womens women basketball hoops"], ["NCAAWB", "ncaa womens women college basketball hoops cbb"], ["NCAAMB", "ncaa mens college basketball hoops cbb"], ["NCAAB", "ncaa college basketball hoops cbb"],
  ["NCAAF", "ncaa college football cfb"], ["NBA", "basketball hoops"],
  ["UFC", "ufc mma fight fights night"], ["BOXING", "boxing fight fights night"], ["WWE", "wwe wrestling"],
  ["NASCAR", "nascar race racing"], ["F1", "f1 formula race racing"], ["INDYCAR", "indycar race racing"], ["PGA", "pga tour golf"], ["LIVTOUR", "liv tour golf"],
  ["CHESS", "chess"], ["RUGBYNRL", "rugby nrl"], ["RUGBY", "rugby"], ["NRL", "rugby nrl"], ["IPL", "ipl cricket"], ["T20", "t20 twenty20 cricket"], ["CRICKET", "cricket"],
];
const NONE: readonly string[] = [], seen = new Map<string, readonly string[]>();   // a few thousand series for 164,000 bets

export function leagueWords(ticker: string | null | undefined): readonly string[] {
  if (!ticker) return NONE;
  const series = ticker.split("-", 1)[0]!.toUpperCase().replace(/^KX/, "");
  let words = seen.get(series);
  if (!words) {
    const at = LEAGUES.find(([start]) => series.startsWith(start));
    seen.set(series, (words = at ? at[1].split(" ") : NONE));
  }
  return words;
}
