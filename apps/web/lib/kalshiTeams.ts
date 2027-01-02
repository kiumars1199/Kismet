// Kalshi names US teams by city ("Denver", "Los Angeles L"), never by nickname, so a search for "lakers" or "chiefs" found no Kalshi bet
// (Dec 24). The nickname comes from the league and the team code in the ticker, and is only added to the searchable text: names shown on the
// site stay Kalshi's own, but for a city with two teams (plainTeams below). A code that isn't here adds nothing.
import { polySchoolWords } from "@/lib/collegeTeams";
import { SEASON_WORD } from "@/lib/search/spelling";
import { SMALL_SPORTS } from "@/lib/smallSports";

const TEAMS: Record<string, Record<string, string>> = {
  NBA: {
    ATL: "hawks", BKN: "nets", BOS: "celtics", CHA: "hornets", CHI: "bulls", CLE: "cavaliers cavs", DAL: "mavericks mavs", DEN: "nuggets nugs",
    DET: "pistons", GSW: "warriors dubs", HOU: "rockets", IND: "pacers indy", LAC: "clippers clips", LAL: "lakers", MEM: "grizzlies", MIA: "heat", MIL: "bucks",
    MIN: "timberwolves wolves twolves", NOP: "pelicans pels", NYK: "knicks", OKC: "thunder", ORL: "magic", PHI: "76ers sixers", PHX: "suns",
    POR: "trail blazers", SAC: "kings", SAS: "spurs", TOR: "raptors", UTA: "jazz", WAS: "wizards",
  },
  NFL: {
    ARI: "cardinals cards", ATL: "falcons", BAL: "ravens", BUF: "bills", CAR: "panthers", CHI: "bears", CIN: "bengals", CLE: "browns", DAL: "cowboys",
    DEN: "broncos", DET: "lions", GB: "packers", HOU: "texans", IND: "colts indy", JAC: "jaguars jags jax", KC: "chiefs", LAC: "chargers bolts", LA: "rams", LAR: "rams",
    LV: "raiders", MIA: "dolphins phins", MIN: "vikings vikes", NE: "patriots pats", NO: "saints", NYG: "giants", NYJ: "jets", PHI: "eagles",
    PIT: "steelers", SEA: "seahawks", SF: "49ers niners", TB: "buccaneers bucs", TEN: "titans", WAS: "commanders commies",
  },
  NHL: {
    ANA: "ducks", BOS: "bruins", BUF: "sabres", CAR: "hurricanes canes", CBJ: "blue jackets", CGY: "flames", CHI: "blackhawks", COL: "avalanche avs",
    DAL: "stars", DET: "red wings", EDM: "oilers", FLA: "panthers", LA: "kings", MIN: "wild", MTL: "canadiens habs", NJ: "devils",
    NSH: "predators preds", NYI: "islanders isles", NYR: "rangers", OTT: "senators sens", PHI: "flyers", PIT: "penguins pens", SEA: "kraken",
    SJ: "sharks", STL: "blues", TB: "lightning bolts", TOR: "maple leafs", UTA: "mammoth", VAN: "canucks nucks", VGK: "golden knights", WPG: "jets",
    WSH: "capitals caps",
  },
  MLB: {
    ARI: "diamondbacks dbacks", AZ: "diamondbacks dbacks", ATH: "athletics", ATL: "braves", BAL: "orioles", BOS: "red sox", CHC: "cubs", CIN: "reds", CLE: "guardians",
    COL: "rockies", CWS: "white sox", DET: "tigers", HOU: "astros", KC: "royals", LAA: "angels", LAD: "dodgers", MIA: "marlins", MIL: "brewers",
    MIN: "twins", NYM: "mets", NYY: "yankees yanks", PHI: "phillies", PIT: "pirates", SD: "padres", SEA: "mariners", SF: "giants",
    STL: "cardinals cards", TB: "rays", TEX: "rangers", TOR: "blue jays", WSH: "nationals nats",
  },
};
export const KALSHI_TEAMS: Readonly<typeof TEAMS> = TEAMS;

const NONE: string[] = [];

/** Teams people type by their letters, as a scoreboard has them: "kc vs den", "gsw", "lal ml" found nothing in Check a bet and the Parlay search (Dec 27).
 *  Not the ones that start the city's name ("den" finds Denver) or are a word ("no", "was"). */
const LETTERS = new Set("BKN GSW LAC LAL NOP NYK OKC PHX SAS GB KC LAR LV NYG NYJ TB CBJ CGY MTL NJ NSH NYI NYR SJ STL VGK WPG WSH CHC CWS LAA LAD NYM NYY SD".split(" "));
const namesOf = (league: string, code: string): string[] => {
  const names = TEAMS[league]![code]?.split(" ") ?? NONE;
  return names.length && LETTERS.has(code) ? [...names, code.toLowerCase()] : names;
};

/** The bets on a team's wins in a season: "KXNFLWINS-27KC-11", "Pro Football: Kansas City Total Wins", "11+ wins". The team's letters follow the year. */
export const SEASON_WINS_SERIES = /^KX(?:NFL|NBA|NHL|MLB|NCAAF|NCAAMB|NCAAWB|WNBA)WINS$/;

const LEAGUE = /^KX(NBA|NFL|NHL|MLB)/;
/** "26DEC25DENGSW" and, with a start time, "26APR011905NYYBOS": what is left is the two codes. */
const GAME_TAIL = /^\d{2}[A-Z]{3}\d{2}(?:\d{4})?([A-Z]{4,6})$/;

/** Fans of two teams type "spurs": a bet that names Tottenham answers to it as well as San Antonio's. So do Wolverhampton
 *  and Minnesota to "wolves". */
const CLUB_WORDS: [RegExp, string][] = [
  [/\btottenham\b/i, "spurs"], [/\bwolverhampton\b/i, "wolves"],
  // "inter milan" is typed for Kalshi's "Inter vs Sassuolo", and must not find AC Milan, which is "Milan" there (lib/search/spelling.ts EUROPE)
  [/\bInter(?:nazionale)?\b(?! (?:Miami|Club|Turku|Bratislava|de ))/, "intermilan"], [/\bathletic club\b/i, "bilbao"], [/\bm[oö]nchengladbach\b/i, "gladbach"],
  [/\b(?:nc|north carolina) (?:state\b|st\.)(?! (?:senate|house|legislature|supreme|court|government)\b)/i, "nc wolfpack"],   // "nc state" is looked for by these words: Polymarket writes "NC State"
];
const CLUBS = /tottenham|wolverhampton|\binter(?:nazionale)?\b|athletic club|nchengladbach|\b(?:nc|north carolina) st/i;   // one look for the many titles with none
export const spursToo = (text: string): string[] => {
  const team = CLUBS.exec(text);
  if (!team) return NONE;
  const out: string[] = [];
  for (const [is, word] of CLUB_WORDS) if (is.test(text)) out.push(word);
  return out;
};

/** Polymarket writes a team's name out ("76ers vs. Nets"), so what fans type for it found nothing there (Dec 28: "sixers", "bucs", "mavs"). Name as
 *  written, then the short ones. Left out: a name that is mostly another word in other bets ("senators"), and one the index finds already ("blazers"). */
const SHORT_NAMES: Record<string, string[]> = {
  "76ers": ["sixers"], cavaliers: ["cavs"], clippers: ["clips"], grizzlies: ["grizz"], mavericks: ["mavs"], nuggets: ["nugs"], pelicans: ["pels"],
  raptors: ["raps"], timberwolves: ["wolves", "twolves"], warriors: ["dubs"],
  "49ers": ["niners"], buccaneers: ["bucs"], chargers: ["bolts"], commanders: ["commies"], dolphins: ["phins"], jaguars: ["jags"], patriots: ["pats"], vikings: ["vikes"],
  avalanche: ["avs"], canadiens: ["habs"], canucks: ["nucks"], capitals: ["caps"], "golden knights": ["vgk"], islanders: ["isles"], lightning: ["bolts"],
  penguins: ["pens"], predators: ["preds"], "carolina hurricanes": ["canes"], "ottawa senators": ["sens"],
  gonzaga: ["zags"], "alabama crimson tide": ["bama"],
  diamondbacks: ["dbacks"], yankees: ["yanks"],
};
const SHORT_NAME = new RegExp(`\\b(?:${Object.keys(SHORT_NAMES).join("|")})\\b`, "gi");
/** The short names of every team a Polymarket bet names, "spurs" for Tottenham included. */
export function shortNames(text: string): string[] {
  const teams = text.match(SHORT_NAME);
  return teams ? [...new Set([...teams.flatMap((t) => SHORT_NAMES[t.toLowerCase()]!), ...spursToo(text)])] : spursToo(text);
}

/** The city of a team Polymarket names by its nickname alone ("Chiefs vs. Chargers"): "kansas city chiefs", "boston celtics" and "golden state warriors" missed
 *  their games there (Dec 31). By league: "Panthers" and "Kings" are two teams. Hockey's names are written in full, and
 *  "golden state warriors" is searched for as "warriors" (lib/search/spelling.ts): with it here, "gold price" listed their games. */
const CITIES: Record<string, Record<string, string>> = {
  nba: {
    hawks: "atlanta", nets: "brooklyn", celtics: "boston", hornets: "charlotte", bulls: "chicago", cavaliers: "cleveland", mavericks: "dallas", nuggets: "denver", pistons: "detroit",
    rockets: "houston", pacers: "indiana indy", clippers: "los angeles", lakers: "los angeles", grizzlies: "memphis", heat: "miami", bucks: "milwaukee",
    timberwolves: "minnesota", pelicans: "new orleans", knicks: "new york", thunder: "oklahoma city", magic: "orlando", "76ers": "philadelphia", suns: "phoenix", "trail blazers": "portland",
    kings: "sacramento", spurs: "san antonio", raptors: "toronto", jazz: "utah", wizards: "washington", warriors: "gsw",
  },
  nfl: {
    cardinals: "arizona", falcons: "atlanta", ravens: "baltimore", bills: "buffalo", panthers: "carolina", bears: "chicago", bengals: "cincinnati", browns: "cleveland", cowboys: "dallas",
    broncos: "denver", lions: "detroit", packers: "green bay", texans: "houston", colts: "indianapolis indy", jaguars: "jacksonville jax", chiefs: "kansas city", chargers: "los angeles", rams: "los angeles lar",
    raiders: "las vegas", dolphins: "miami", vikings: "minnesota", patriots: "new england", saints: "new orleans", giants: "new york", jets: "new york", eagles: "philadelphia",
    steelers: "pittsburgh", seahawks: "seattle", "49ers": "san francisco", buccaneers: "tampa bay", titans: "tennessee", commanders: "washington",
  },
  mlb: {
    diamondbacks: "arizona", braves: "atlanta", orioles: "baltimore", "red sox": "boston", cubs: "chicago", "white sox": "chicago", reds: "cincinnati", guardians: "cleveland", rockies: "colorado",
    tigers: "detroit", astros: "houston", royals: "kansas city", angels: "los angeles", dodgers: "los angeles", marlins: "miami", brewers: "milwaukee", twins: "minnesota", mets: "new york",
    yankees: "new york", phillies: "philadelphia", pirates: "pittsburgh", padres: "san diego", mariners: "seattle", giants: "san francisco", cardinals: "st louis", rays: "tampa bay",
    rangers: "texas", "blue jays": "toronto", nationals: "washington",
  },
};
const CITY_OF = Object.fromEntries(Object.entries(CITIES).map(([league, teams]) => [league, new RegExp(`\\b(?:${Object.keys(teams).join("|")})\\b`, "gi")]));
/** A team's letters on a scoreboard: "kc -3.5", "gb packers" and "tb" found none of Polymarket's bets, and "phi ml" began with a tennis player called Philipp (Jan 2).
 *  Left out: letters that are a word, or most often mean something else ("car", "min", "no", "la"). */
const WORDS = new Set("CAR SEA VAN TEN PIT WAS MIN IND NO LA COL MIL POR AZ ATH".split(" "));
const TWO_WORDS = /^(?:trail blazers|blue jackets|red wings|maple leafs|golden knights|red sox|white sox|blue jays)$/;
const CODES: Record<string, Record<string, string>> = Object.fromEntries(Object.entries(TEAMS).map(([league, teams]) => [league.toLowerCase(),
  Object.fromEntries(Object.entries(teams).filter(([code]) => !WORDS.has(code)).map(([code, names]) => [TWO_WORDS.test(names) ? names : names.split(" ")[0]!, code.toLowerCase()]))]));
const CODE_WORDS = new Set(Object.values(CODES).flatMap((t) => Object.values(t)));
const CODE_OF = Object.fromEntries(Object.entries(CODES).map(([league, teams]) => [league, new RegExp(`\\b(?:${Object.keys(teams).join("|")})\\b`, "gi")]));
/** Those cities and letters, for a Polymarket bet of that league. */
export function teamCities(niche: string, text: string): string[] {
  const schools = polySchoolWords({ niche, event: text });   // "uga" in Check a bet is Georgia to win, not the team they play (Jan 2)
  if (schools.length) return schools;
  const named = (is: RegExp | undefined, of: Record<string, string> | undefined) => (is && text.match(is) ? text.match(is)!.map((t) => of![t.toLowerCase()]!) : NONE);
  const found = [...named(CITY_OF[niche], CITIES[niche]), ...named(CODE_OF[niche], CODES[niche])];
  return found.length ? [...new Set(found)] : NONE;
}

const WITH_CITY = Object.values(CITIES).flatMap((teams) => Object.entries(teams).flatMap(([team, cities]) => ["los angeles", "new york", ...cities.split(" ").filter((c) => c.length > 3), cities].map((c) => `${c} ${team}`)));
const CITY_TEAM = new RegExp(`\\b(?:${[...new Set(WITH_CITY)].sort((a, b) => b.length - a.length).join("|")})\\b`, "gi"), TEAM_ENDS = new RegExp(`\\b(?:${[...new Set(Object.values(CITIES).flatMap((t) => Object.keys(t)))].sort((a, b) => b.length - a.length).join("|")})$`, "i");
/** "toronto maple leafs senators" -> "maple leafs senators": a team's own city, dropped where the nickname follows it (Jan 2). */
export const withoutCities = (q: string): string => q.replace(CITY_TEAM, (x) => TEAM_ENDS.exec(x)?.[0] ?? x);
/** Nicknames of two words. */
export const TWO_WORD_TEAMS = [...new Set(Object.values(CITIES).flatMap((t) => Object.keys(t)))].filter((t) => t.includes(" "));

/** A city with two teams: Kalshi tells them apart by a letter, "Los Angeles L". */
const SHARED: Record<string, Record<string, string>> = {
  NBA: { "Los Angeles L": "Lakers", "Los Angeles C": "Clippers" },
  NFL: { "Los Angeles R": "Rams", "Los Angeles C": "Chargers", "New York G": "Giants", "New York J": "Jets" },
  NHL: { "New York R": "Rangers", "New York I": "Islanders" },
  MLB: { "Los Angeles D": "Dodgers", "Los Angeles A": "Angels", "New York Y": "Yankees", "New York M": "Mets", "Chicago C": "Cubs", "Chicago WS": "White Sox" },
};
/** One hockey team's total is only "Florida over 5.5" on Kalshi (other sports name the unit), and the front page read "Florida to score 5 or fewer
 *  points" (Dec 28). */
const UNIT: Record<string, string> = { NHL: "goals", MLB: "runs" };
const withUnit = (text: string, league: string, ticker: string) =>
  UNIT[league] && ticker.includes("TEAMTOTAL-") && /\b(?:over|under) \d+(?:\.\d+)?$/i.test(text) ? `${text} ${UNIT[league]}` : text;

/** "Philadelphia vs Los Angeles L" as people say it: "Philadelphia vs Los Angeles Lakers" (Dec 25: the front page showed the letter). The city stays,
 *  so the bet is still easy to find on Kalshi. Every text of a bet goes through here (kalshi-index.ts), so its title and its sides keep matching. */
export function plainTeams(text: string, ticker: string): string {
  if (ticker.startsWith("KXNFLMVP-") && /^MVP\b/.test(text)) return `NFL ${text}`;   // Kalshi writes "MVP Winner?", and basketball's is open too (Dec 30)
  const league = LEAGUE.exec(ticker)?.[1] ?? (ticker.startsWith("KXSB-") ? "NFL" : undefined);   // the Super Bowl: "Pro Football Champion: Los Angeles R" (Dec 30)
  if (!league || !text) return text;
  return withUnit(text, league, ticker).replace(/\b(Los Angeles|New York|Chicago) ([A-Z]{1,2})\b/g, (all, city: string) => {
    const team = SHARED[league]![all];
    return team ? `${city} ${team}` : all;
  });
}

/** What fans call a league's title, which Kalshi's own wording may leave out ("Pro Football Champion"). */
const TITLES: Record<string, string[]> = { KXSB: ["super", "bowl"], KXNBA: ["finals"], KXNHL: ["stanley", "cup"], KXMLB: ["world", "series"],
  KXNFLSBMVP: ["super", "bowl"], KXNFLSBMVPPOS: ["super", "bowl"], KXNFLSBMVPQB: ["super", "bowl"], KXNFLSBMVPDEF: ["super", "bowl"], KXSBHOST: ["super", "bowl"], KXSUPERBOWLWHITEHOUSE: ["super", "bowl"],
  // "National Football Conference Champion", "American Football Conference West Winner"
  ...Object.fromEntries(["AFC", "NFC"].flatMap((c) => ["CHAMP", "EAST", "NORTH", "SOUTH", "WEST"].map((x) => [`KXNFL${c}${x}`, [c.toLowerCase()]]))),
  KXMLBWSMVP: ["world", "series"], KXMLBAL: ["alcs"], KXMLBNL: ["nlcs"], KXMLBALCSMVP: ["alcs"], KXMLBNLCSMVP: ["nlcs"],
  KXNCAAF: ["college", "football", "national", "championship", "playoff", "natty", "cfp"],
};

const sportSeen = new Map<string, string[]>();   // a few thousand series for 164,000 bets
const sportOf = (series: string): string[] => {
  let words = sportSeen.get(series);
  if (!words) sportSeen.set(series, (words = SMALL_SPORTS.find(([is]) => is.test(series))?.[1] ?? NONE));
  return words;
};

/** Every team's names, so a search with none of them ("nba", "points") doesn't work out the teams of each of its thousands of bets. */
const TEAM_WORDS = new Set(Object.entries(TEAMS).flatMap(([league, teams]) => Object.keys(teams).flatMap((code) => namesOf(league, code))));
/** Is a word of this search the nickname of a team in this NBA, NFL, NHL or MLB bet? "kings" and "thunder" began with cricket (Canterbury Kings, Sydney
 *  Thunder) and "wild" with college Wildcats, before the team most people here mean (Dec 29). */
export const nicknamed = (ticker: string | null | undefined, words: readonly string[]): boolean =>
  !!ticker && words.some((w) => TEAM_WORDS.has(w)) && (LEAGUE.test(ticker) || ticker.startsWith("KXSB-")) && kalshiNicknames(ticker).some((n) => words.includes(n));

/** Search words for the teams of a Kalshi bet: both teams of any bet on a game (the winner, a half, a player's points: "chiefs passing yards" found
 *  none until Dec 26, "kansas city passing yards" did), or the one team a season bet is on. */
export function kalshiNicknames(ticker: string | null | undefined): string[] {
  if (!ticker) return NONE;
  const [series = "", tail = "", side = ""] = ticker.toUpperCase().split("-");
  const league = LEAGUE.exec(series)?.[1] ?? (series === "KXSB" ? "NFL" : undefined);
  if (SEASON_WINS_SERIES.test(series)) return [SEASON_WORD, ...(league ? namesOf(league, tail.replace(/^\d{2}/, "")) : NONE)];
  const title = TITLES[series];
  if (!league) return title ?? sportOf(series);
  const names = (code: string) => namesOf(league, code);
  if (title) return [...title, ...names(side)];
  const codes = GAME_TAIL.exec(tail)?.[1];
  if (codes) {
    for (let i = 2; i <= 3; i++) {
      const a = names(codes.slice(0, i)), b = names(codes.slice(i));
      if (a.length && b.length) return [...a, ...b];
    }
    return NONE;
  }
  return names(side).length ? names(side) : names(tail);   // "KXNFLWINS-KC-..." names its team first
}

const PRO = new Set(["nba", "nfl", "nhl", "mlb"]);
/** The same for a Polymarket game, told by its teams' names: "49ers" and "panthers" began a parlay with Charlotte's and Georgia State's college games, "sixers"
 *  with cricket's Sydney Sixers, and "niners" with a signing (Jan 2). */
export const gameNicknamed = (m: { niche: string; event: string | null }, words: readonly string[]): boolean => {
  if (!PRO.has(m.niche) || !m.event || !words.some((w) => TEAM_WORDS.has(w) || CODE_WORDS.has(w))) return false;
  const teams = m.event.split(":")[0]!.toLowerCase().split(/ (?:vs\.?|at|@) /);
  return teams.length === 2 && teams.some((t) => words.some((w) => t === w || t.endsWith(` ${w}`)) || shortNames(t).some((n) => words.includes(n)) || Object.entries(CODES[m.niche]!).some(([name, code]) => words.includes(code) && (t === name || t.endsWith(` ${name}`))));
};
