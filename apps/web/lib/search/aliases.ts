// Search aliases (docs/13 § Aliases). Plain data: add a row to extend. Keys are lowercase phrases matched as
// whole words, longest first. Team and city names that appear in the data need no alias (the index has them).
import { TAXONOMY } from "@/lib/taxonomy";

/** Phrase → the words it stands for in market text. */
export const TEXT_ALIASES: Record<string, string> = {
  barca: "barcelona",
  "man u": "manchester united", "man utd": "manchester united", "man united": "manchester united",
  "man city": "manchester city",
  "la coruna": "la coruna",   // kept whole: "la" is Los Angeles, and it listed the Lakers (Dec 29)
  "table tennis": "table tennis",   // kept whole: its own sport, not tennis (Dec 29)
  psg: "paris saint-germain",
  // Jan 2, kept whole: "texas tech" was Texas and the topic Tech, and found nothing in Check a bet
  ...Object.fromEntries(["texas", "georgia", "virginia", "louisiana", "tennessee"].map((t) => [`${t} tech`, `${t} tech`])),
  "golden state": "warriors", "golden state warriors": "warriors", "golden state valkyries": "valkyries",   // the games say "Warriors": "golden state" began with "Rockets to beat Warriors"
  real: "real madrid", "real madrid": "real madrid",
  "real gdp": "gdp",   // Dec 30: Kalshi's own title, "US real GDP growth in Q4 2026?", was read as Real Madrid and found nothing on Today
  nyc: "new york", "new york city": "new york",
  la: "los angeles",
  sf: "san francisco",
  btts: "both teams to score",
  "exact score": "exact score", "exact scores": "exact score", "correct score": "exact score", "correct scores": "exact score",   // kept whole: "score" was dropped, and it began with exact margins (Jan 2)
  "europa league": "europa league", "europa conference league": "conference league", "conference league": "conference league",   // kept whole: "league" is League of Legends, and it listed Counter-Strike's Europa (Jan 2)
  gasoline: "gas", "gasoline price": "gas price", "gasoline prices": "gas prices",   // Kalshi: "US gas prices this week" (Dec 30)
  // Dec 26: how fans write a team; each found nothing. "ny" and "kc" alone are left as typed (a state, KC Concepcion).
  ...Object.fromEntries(["giants", "jets", "knicks", "rangers", "islanders", "mets", "yankees"].map((t) => [`ny ${t}`, `new york ${t}`])),
  "kc chiefs": "kansas city chiefs", "kc royals": "kansas city royals",
  // Dec 31: these found nothing on either site. "indy", "canes" and others Kalshi's bets are found by already are in lib/kalshiTeams.ts. Kept whole: Aaron Nola
  nola: "new orleans", "aaron nola": "aaron nola", bmore: "baltimore", cincy: "cincinnati", minny: "minnesota", zona: "arizona",
  gmen: "new york giants", "g men": "new york giants", "g-men": "new york giants", "da bears": "chicago bears",
  philly: "philadelphia", okc: "oklahoma city", superbowl: "super bowl",
  // Jan 1, as scoreboards write them: each found nothing of Polymarket's. Not one that two teams share ("lac") or that starts other names ("sas", "lak")
  nyk: "new york knicks", lal: "los angeles lakers", bkn: "brooklyn nets", phx: "phoenix suns", nop: "new orleans pelicans", nyg: "new york giants", nyj: "new york jets",
  nyr: "new york rangers", nyi: "new york islanders", njd: "new jersey devils", cgy: "calgary", cbj: "columbus blue jackets", mtl: "montreal", nsh: "nashville", sjs: "san jose sharks",
  tbl: "tampa bay lightning", wpg: "winnipeg", wsh: "washington",
  "super bowl": "super bowl", "pro bowl": "pro bowl",   // kept whole: "bowl game" is college football below, "super bowl game" isn't
  goalscorer: "goal", goalscorers: "goal",   // Kalshi: "Edmonton at Dallas: Goals"
  // Dec 27: each found nothing. The titles say the index, the company, and "GTA 6".
  spy: "s&p 500", spx: "s&p 500", qqq: "nasdaq", ndx: "nasdaq", tsla: "tesla", nvda: "nvidia", aapl: "apple", "gta vi": "gta 6", "grand theft auto": "gta", "grand theft auto 6": "gta 6", "grand theft auto vi": "gta 6", "release date": "release", "release dates": "release",
  scotus: "supreme court", gop: "republican", dems: "democrat",   // Dec 31
  // Dec 28: "academy awards", "gold price" and "crude oil" found none of the bets that say Oscars, "Gold Up or Down" and "WTI Oil"
  "academy awards": "oscar", "academy award": "oscar",   // "oscar" also finds Kalshi's KXOSCAR tickers
  ...Object.fromEntries(["gold", "silver", "oil"].flatMap((w) => [[`${w} price`, w], [`${w} prices`, w]])),
  "house of representatives": "house",
  crude: "oil", "crude oil": "oil", "crude oil price": "oil", "crude oil prices": "oil",
  pts: "points", yds: "yards",   // "lebron pts", "mahomes pass yds" (Dec 26): titles write them out
};

/** "spurs" is San Antonio when the search is about the NBA. On its own it stays "spurs", which finds both teams (lib/kalshiTeams.ts). */
export const CONTEXT_ALIASES: Record<string, { default: string; byTopic: Record<string, string> }> = {
  spurs: { default: "spurs", byTopic: { "sports.nba": "san antonio" } },
};

/** Phrase → taxonomy id. Taxonomy labels and slugs ("nfl", "college football", "bitcoin") are added below. */
export const TOPIC_ALIASES: Record<string, string> = {
  epl: "sports.soccer.premier-league", prem: "sports.soccer.premier-league",
  ucl: "sports.soccer.ucl", champions: "sports.soccer.ucl",
  // December's college games (Dec 26): "bowl games" listed cities that may host a Super Bowl (also lib/search/spelling.ts BOWLS)
  ...Object.fromEntries(["bowl game", "bowl games", "bowl season", "bowls", "college bowl", "college bowls", "college bowl game", "college bowl games"].map((w) => [w, "sports.cfb"])),
  ncaaf: "sports.cfb", "college basketball": "sports.ncaab", "march madness": "sports.ncaab",
  // one league by its two names: only that one, not the other league "football" stands for too (COLLEGE_TOO)
  "nfl football": "sports.nfl", "football nfl": "sports.nfl", "pro football": "sports.nfl", "nba basketball": "sports.nba", "basketball nba": "sports.nba", "pro basketball": "sports.nba",
  "ncaa football": "sports.cfb", "cfb football": "sports.cfb", "ncaa basketball": "sports.ncaab", "ncaab basketball": "sports.ncaab",
  football: "sports.nfl", basketball: "sports.nba", hockey: "sports.nhl", baseball: "sports.mlb",
  goals: "sports.soccer", futbol: "sports.soccer",
  btc: "crypto.bitcoin", eth: "crypto.ethereum", sol: "crypto.solana",
  temp: "weather", temps: "weather", temperature: "weather", weather: "weather", forecast: "weather",
  rain: "weather.precipitation", snow: "weather.precipitation",
  ufc: "sports.ufc", mma: "sports.ufc",
  f1: "sports.f1", "formula 1": "sports.f1", "formula one": "sports.f1",
  cs: "sports.esports.counter-strike-2", cs2: "sports.esports.counter-strike-2", "counter strike": "sports.esports.counter-strike-2",
  "counter-strike": "sports.esports.counter-strike-2",
  lol: "sports.esports.league-of-legends", league: "sports.esports.league-of-legends",
  dota: "sports.esports.dota-2", dota2: "sports.esports.dota-2",
  fed: "finance.fed", fomc: "finance.fed", "federal reserve": "finance.fed",   // Dec 30: only "fed" was known, the other two found no bet
  stocks: "finance.stocks", stock: "finance.stocks", "stock price": "finance.stocks", "stock prices": "finance.stocks", "share price": "finance.stocks", "share prices": "finance.stocks",
};

/** The college game goes by the same word: "football tonight" found nothing on a Tuesday with three bowl games (Dec 29). "nfl" and "nba" stay the pros. */
export const COLLEGE_TOO: Record<string, string> = { football: "sports.cfb", basketball: "sports.ncaab" };

// Labels and slugs from the taxonomy, so a new topic is searchable without touching this file.
// Two-letter labels ("US") and "other" are skipped; an explicit alias above always wins.
for (const [id, node] of Object.entries(TAXONOMY)) {
  const slug = id.split(".").at(-1)!.replace(/-/g, " ");
  for (const k of [node.label.toLowerCase().replace(/ & /g, " and "), node.label.toLowerCase().split(" & ")[0]!, slug]) {
    if (k.length < 3 && k !== "ai") continue;
    // "hurricanes" is Carolina's team first, and hid its games (Dec 29); as a word it still finds the storms too
    if (k === "other" || k === "hurricanes" || k in TOPIC_ALIASES) continue;
    TOPIC_ALIASES[k] = id;
  }
}
