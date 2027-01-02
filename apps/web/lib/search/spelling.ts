// How people type a name against how Kalshi and Polymarket write it (Dec 26): "jamarr chase" for Ja'Marr Chase, "cj stroud" for C.J. Stroud,
// "saint louis" for St. Louis, "atletico" for Atlético. Pure and small: both search indexes read it (lib/search/index.ts, lib/data/kalshi-index.ts).
import { BOWL_NAMES } from "./bowls";

/** QA-A #47: letters NFKD leaves whole, spelled out, so "Bodø" is "bodo" (not "bod", which prefix-matched "The Body"). */
const FOLD: Record<string, string> = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "đ": "d", "ð": "d", "ł": "l", "þ": "th", "ı": "i" };
/** Lower case, without accents. */
export const fold = (s: string): string => {
  const l = s.toLowerCase();
  return /[^\x00-\x7f]/.test(l) ? l.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[øæœßđðłþı]/g, (c) => FOLD[c]!) : l;
};

const INITIALS = /\b[a-z](?:\.[a-z])+\b\.?/g;
/** "c.j. stroud" → "cj stroud". Lower case in, lower case out. */
export const joinInitials = (s: string): string => (s.includes(".") ? s.replace(INITIALS, (x) => x.replace(/\./g, "")) : s);

/** "S&P", "A&M", "R&B" as one word, so a search isn't for anything with an s and a p: "s&p" listed James Madison and Ayanna Pressley (Dec 26).
 *  The noughts keep it a word no title has, which a typo can't reach either ("r&b" is not Randy). */
const PAIR = /\b([a-z])\s?(?:&|\band\b)\s?([a-z])(?=\b|\d)(\d*)/g;
const pairWord = (a: string, b: string): string => `${a}0and0${b}`;
/** Pairs typed without the "&". */
const PLAIN_PAIR = /\b(?:sp ?500|snp(?: ?500)?|spx)\b|\b(?:texas a ?m|tamu)\b/g;

/** Kalshi's own titles say "S&P price range on Dec 31": "s&p 500" found only the bets with a 500 in their numbers, "7,500 to 7,524" (Dec 31). */
const SP500 = /\bs ?(?:&|and) ?p ?500\b(?![.,]\d)/g;

const SLIP = /(^|\s)(?:(o)\s?(?=\d)|u\s?(?=\d+\.\d))/g;
/** "pitt panthers", "duke blue devils": the school's name is enough, and its nickname is a pro team's too, so no college bet has it (lib/collegeTeams.ts). */
const COLLEGE = /\b(pitt(?:sburgh)?|duke|baylor|auburn|lsu|clemson|memphis|missouri|mizzou|louisville|oregon|boston college|penn state|ucla|miami|cal|texas tech|georgia tech|virginia|usf) (?:panthers|(?:blue )?devils|(?:golden )?bears|tigers|cardinals|ducks|eagles|(?:nittany )?lions|bruins|(?:hurri)?canes|(?:red )?raiders|(?:yellow )?jackets|cavaliers|cavs|bulls)\b/g;
/** A nickname that is no part of the name Kalshi writes (Dec 29: "fighting irish", "gunners" and "mvg" found nothing, "red devils" the Red Wings and New
 *  Jersey, in a week with games of all of them). Not one another team has too ("eagles" for Crystal Palace), nor one people type for something else. */
export const KNOWN_AS: Record<string, string> = {
  "fighting irish": "notre dame", "nittany lions": "penn state", "scarlet knights": "rutgers", "sun devils": "arizona state", "yellow jackets": "georgia tech",
  "red raiders": "texas tech", "blue devils": "duke", "mean green": "north texas",
  "red devils": "manchester united", gunners: "arsenal", toffees: "everton", hammers: "west ham", toon: "newcastle", magpies: "newcastle", bvb: "dortmund",
  mvg: "michael van gerwen", "fairleigh dickinson": "fdu", "long island university": "liu",
  // Players (Dec 30): "wemby", "sga" and "jsn" found nothing, with their MVP bets open. Not "joker" (Jokic, and Djokovic), "bron" (the Broncos too) or "kat".
  wemby: "wembanyama", sga: "gilgeous", "greek freak": "giannis antetokounmpo", "ant edwards": "anthony edwards", spida: "donovan mitchell", kd: "kevin durant",
  lbj: "lebron james", jsn: "smith-njigba", cmc: "christian mccaffrey", arsb: "amon-ra st. brown", ovi: "ovechkin", cr7: "cristiano ronaldo", kdb: "kevin de bruyne", "paddy the baddy": "pimblett", "paddy baddy": "pimblett",
};
/** With the team's own name before it, that name is enough: "notre dame fighting irish". */
const NICKNAME = new RegExp(`\\b(?:${Object.entries(KNOWN_AS).map(([nick, name]) => `(?:${name} )?${nick}`).join("|")})\\b`, "g");
const byName = (typed: string): string => KNOWN_AS[typed] ?? Object.values(KNOWN_AS).find((name) => typed.startsWith(name))!;
/** An English club's full name: Kalshi writes "Tottenham", "Newcastle", "Brighton", and "tottenham hotspur", "arsenal fc" and "leeds utd" found nothing
 *  (Dec 29). Only what follows the name is left out, so a title that has it in full is found as before. */
const CLUB = /\b(?:afc )?(arsenal|aston villa|blackburn|bournemouth|brentford|brighton|burnley|cardiff|chelsea|coventry|crystal palace|everton|fulham|hull|ipswich|leeds|leicester|liverpool|manchester (?:city|united|utd)|middlesbrough|newcastle|norwich|nottingham forest|sheffield (?:united|utd|wednesday)|southampton|stoke|sunderland|swansea|tottenham|watford|west brom|west ham|wolverhampton)(?: (?:fc|afc|hotspurs?|united|utd|city|town|(?:(?:and|&) )?hove albion|albion|wanderers))+\b/g;
const FOREST = /\bnott(?:s|m|'m)?\.? forest\b/g, AFC = /\bafc (?=bournemouth\b)/g;
/** Europe's clubs by their full name: Kalshi writes "Dortmund", "Leverkusen", "Vallecano", "Milan" for AC Milan and "Inter" (Dec 29: "borussia dortmund"
 *  and "ac milan" found nothing, "fc barcelona" Köln's games, "atletico madrid" Real's). What stands around the name is left out. */
const AROUND = new RegExp("\\b(?:(?:fc|cf|ac|as|ssc|ss|acf|rb|vfb|vfl|sc|tsg|fsv|rcd|rc|ca|losc|olympique(?: de)?|borussia|bayer|eintracht|werder|hellas|deportivo|04|05) )*"
  + "(barcelona|sevilla|valencia|villarreal|osasuna|espanyol|mallorca|girona|alaves|celta|real (?:madrid|betis|sociedad)|roma|napoli|lazio|milan|fiorentina|lecce|monza|verona|juventus|bologna|genoa|torino|udinese|venezia|parma|"
  + "dortmund|leverkusen|frankfurt|leipzig|bremen|mainz|schalke|stuttgart|freiburg|hoffenheim|augsburg|wolfsburg|koln|bayern|marseille|lyon|monaco|lille|lens)(?: (?:fc|cf|04|05|munich|munchen|calcio))*\\b", "g");
/** Names with none of Kalshi's words in them, or with another club's: "inter milan" was Milan's games too. "intermilan" is lib/kalshiTeams.ts's word for it. */
const EUROPE: [RegExp, string][] = [
  [/\b(?:fc )?(?:inter(?:nazionale)? milano?|internazionale)\b/g, "intermilan"], [/\bathletic (?:club(?: (?:de )?bilbao)?|bilbao)\b/g, "bilbao"], [/\batletico (?:de )?madrid\b/g, "atletico"],
  [/\brayo(?: vallecano)?\b/g, "vallecano"], [/\bracing (?:de )?santander\b/g, "santander"], [/\bcelta de vigo\b/g, "celta"], [/\b(?:borussia )?m(?:o|oe)nchengladbach\b|\bborussia gladbach\b/g, "gladbach"],
  [/\b(?:hamburger sv|hsv)\b/g, "hamburg"], [/\b(?:1\.? ?)?(?:fc )?(?:cologne|koln)\b/g, "koln"], [/\bwerder(?! bremen)\b/g, "bremen"],
];
const europe = (q: string): string => {
  const plain = fold(q), name = EUROPE.reduce((s, [is, to]) => s.replace(is, to), plain).replace(AROUND, "$1");
  return name === plain ? q : name;
};
/** NC State is "NC St." in basketball and "North Carolina St." in football; both have the nickname (lib/collegeTeams.ts), and Polymarket's titles get it in lib/kalshiTeams.ts. The state itself is not the team. */
const NC_STATE = /\b(?:nc|n\.c\.|north carolina) (?:state|st\b\.?)(?: wolfpack)?(?=\s|$)(?! (?:(?:sen|leg|sup|cour|gov)[a-z]*|house|petersburg)\b)/g;
/** "world darts championship", "pdc darts": Kalshi's matches name only the two players, and the sport is all we know of them (lib/kalshiTeams.ts). */
const DARTS = /\b(?:(?:pdc )?world darts(?: championships?)?|darts world championships?|pdc(?: world championships?| darts)?)\b/g;
/** "bowl games", "college bowls", "unc bowl game": college football in December and January. No game's title says "bowl", so these listed cities that may
 *  host a Super Bowl, or nothing. The Super Bowl and the Pro Bowl are their own. */
const BOWLS = /(?<!\b(?:super|pro) ?)\b(?:(?:college )?bowl (?:games?|season)|college bowls?|bowls)\b/g;
/** One bowl by its name (Dec 31: "rose bowl" and "cotton bowl game" found nothing). Kalshi's games are named by their teams alone, so the college games are what there is. */
const ONE_BOWL = new RegExp(`\\b${BOWL_NAMES}\\b`, "g");
/** "nfc championship", "afc title game": Kalshi writes "National Football Conference Champion". */
const CONFERENCE = /\b([an]fc) (?:championships?|title)(?: game)?\b/g;
/** "chiefs win total", "chiefs season wins", "chiefs over 10.5 wins": the bets on a team's wins in a season, not its next game or that game's total (Dec 27). */
const SEASON_WINS = /\bhow many wins(?: (?:will|do|does|for))?\b|\b(?:season )?win totals?\b|\b(?:total|(?:regular )?season) wins\b|\bwins (?:this|in the) season\b/gi, SO_MANY_WINS = /\b((?:over|under|at least|o|u) ?\d{1,3}(?:\.\d)?|\d{1,3}(?:\.\d|\+))\s+wins\b/gi;
/** "arsenal to win the premier league", "premier league winner", "who will win the epl": the bet on the league, "English Premier League Winner?". Its games came first (Dec 31). */
const LEAGUES = "epl|(?:english )?premier league|la liga|bundesliga|serie a|ligue 1|eredivisie|mls";
const WIN_LEAGUE = new RegExp(`(?:\\b(?:who|will|to|can) (?:will )?)?\\bwin(?:s|ning)? the (?:(${LEAGUES})|league)(?: title)?\\b(?! (?:games?|match|matches)\\b)`, "gi"), LEAGUE_WINNERS = new RegExp(`\\b(${LEAGUES}) winners?\\b`, "gi");
/** Such a search with the one word all those bets have (lib/kalshiTeams.ts), and any other as it was. */
export const seasonWins = (q: string): string => q.replace(SEASON_WINS, SEASON_WORD).replace(SO_MANY_WINS, `$1 ${SEASON_WORD}`);
/** See WIN_LEAGUE. Every other search as it was. */
export const leagueTitle = (q: string): string => q.replace(WIN_LEAGUE, (_, league?: string) => (league ? `${league} title` : "title")).replace(LEAGUE_WINNERS, "$1 title");
/** Meant whole, not as the beginning of a longer word: "uk election" listed Ukraine's (Dec 26), "serie a" Netflix's "Limited Series" (Dec 31). */
export const WHOLE: ReadonlySet<string> = new Set(["uk", "us", "eu", "un", "ai", "serie"]);
export const SEASON_WORD = "seasonwins";
/** "3,506" typed: Kalshi writes gold "Above $3506" and Bitcoin "$47,000 or above", which is found as 47000 too (numbers below). Split at its comma it found no
 *  gold bet at that price (Dec 30). */
const COMMAS = /(?<![\d.])(\d{1,3}),(?=\d{3}(?:\D|$))/g;
/** "nfc west champion", "eastern conference title": Kalshi names those "... Winner?", and "nba champion" is not to list them (Dec 30). */
const PART_OF_LEAGUE = /\b(conference|division|(?:[an]fc|[an]l) (?:east|west|north|south|central)) (?:champions?|title)\b/g;
const LEAGUE_CHAMPION = /\b(epl|premier league|la liga|bundesliga|serie a|ligue 1|eredivisie|mls|ncaaf) champion(?:s|ship)?\b/g;
/** "ukraine war", "will us attack iran": no title says it that way ("Russia x Ukraine ceasefire", "Will the U.S. invade Iran"), so both found nothing (Dec 31). The country is what is asked about. */
const LANDS = "ukraine|russia|iran|israel|gaza|taiwan|venezuela|china";
const WAR = new RegExp(`\\b(?:(?:go(?:es|ing)? to )?war (?:(?:in|with|on|between) )?|(?:attack|bomb)(?:s|ed|ing)? )(?=(?:the )?(?:${LANDS})\\b)|\\b(${LANDS}) war\\b(?! crimes?)`, "g");
/** All bets found one bet for "us football": "us" is in the ticker of Kirk Cousins' MVP bet (Jan 2). */
const US_FOOTBALL = /\b(?:usa?|u\.s\.(?:a\.)?) football\b/g;
/** "how many tweets", "how many points will curry score": the thing counted is the search (Dec 31). */
const HOW_MANY = /\bhow many (?:times )?(?=\S)/g;
/** Common misspellings too far from the word for the typo help. Each found nothing (Dec 31). */
const MISSPELLED: Record<string, string> = {
  mavriks: "mavericks", mavricks: "mavericks", gaints: "giants", gaint: "giants", cavilers: "cavaliers",
  "49rs": "49ers", "forty niners": "49ers", "76rs": "76ers", comander: "commanders", comanders: "commanders", "jackson dart": "jaxson dart", "jaxon dart": "jaxson dart",
};
const MISSPELT = new RegExp(`\\b(?:${Object.keys(MISSPELLED).join("|")})\\b`, "g");
/** The coming Super Bowl by its number or year ("super bowl lxi", "superbowl 2027"): the title says neither, so these found nothing (Dec 31). The game is in
 *  February, and from March on the next year's is meant. Another year's stays as typed. */
const SUPER_BOWL = /\bsuper ?bowl (lx[ivx]*|\d{2}|20\d\d)(?= |$)/g;
const thisBowl = (w: string, n: string): string => {
  const now = new Date(), year = now.getUTCFullYear() + (now.getUTCMonth() > 1 ? 1 : 0), no = year - 1966;
  const roman = `lx${["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"][no - 60]}`;   // to 2035
  return n === `${year}` || n === `${no}` || n === roman ? "super bowl" : w;
};
/** "gold futures", "s&p futures": the price of it, not a season (SEASON_LONG). */
const PRICE_FUTURES = /\b(gold|silver|copper|oil|crude|wti|brent|(?:natural )?gas|corn|wheat|bitcoin|btc|ethereum|eth|crypto|stocks?|stock market|s ?(?:&|and) ?p(?: ?500)?|spx|nasdaq(?:[ -]?100)?|dow(?: jones)?) futures?\b/g;
/** A search as titles write it: "gas prices" as "gas price", which finds both (it found only titles that say "prices", Dec 27), and "eggs" as "egg"; initials joined, "s&p" as one word, and a bet slip's "o47.5", "u 47.5" as "over 47.5", "under 47.5" ("England U21" is a team). Lower case in and out. */
export const asSearched = (q: string): string => europe(joinInitials(seasonWins(leagueTitle(q.replace(COMMAS, "$1").replace(PRICE_FUTURES, "$1"))))).replace(MISSPELT, (w) => MISSPELLED[w]!).replace(SUPER_BOWL, thisBowl).replace(WAR, "$1").replace(HOW_MANY, "").replace(US_FOOTBALL, "football").replace(/\bprices\b/g, "price").replace(/\b(egg|tariff|earthquake|temperature|oscar|grammy|emmy)s\b/g, "$1").replace(CONFERENCE, "$1 champion").replace(PART_OF_LEAGUE, "$1 winner").replace(LEAGUE_CHAMPION, "$1 title").replace(NC_STATE, "nc wolfpack").replace(FOREST, "nottingham forest").replace(AFC, "").replace(CLUB, "$1").replace(/\butd\b/g, "united").replace(/\btrial blazers?\b/g, "trail blazers").replace(/\bgolden state warriors\b/g, "warriors").replace(NICKNAME, byName).replace(DARTS, "darts").replace(COLLEGE, "$1").replace(ONE_BOWL, "college football").replace(BOWLS, "college football").replace(PLAIN_PAIR, (w) => (w[0] === "s" ? "s&p" : "texas a&m")).replace(SP500, "s&p").replace(PAIR, (_, a: string, b: string, n: string) => `${pairWord(a, b)} ${n}`).replace(SLIP, (_, gap: string, over?: string) => `${gap}${over ? "over" : "under"} `);

const SAINTS = "louis|john|joseph|mary|peter|paul|francis|thomas|bonaventure|cloud|kitts|lucia|gallen|pauli|etienne|patrick|gilloise|helens";
const ST = new RegExp(`\\bst\\.? (?=(?:${SAINTS})\\b)`), SAINT = new RegExp(`\\bsaint[ -](?=(?:${SAINTS})\\b)`);
/** "Ohio St.", "Jackson St": State, after a team's name. Not a saint: "at St. Olaf" follows no name, "Mount St. Mary" is in the list above. */
const STATE = new RegExp(`(?:^|[^a-z0-9])(?!(?:at|vs?|the|and|or|to|will|beat|beats|over|mount|not)\\b)[a-z]+[.)]? st\\b(?!\\.? (?:${SAINTS})\\b)`);
const NONE: string[] = [];
/** A place or team a title writes short, in capitals. The search writes it out in the words typed (aliases.ts: "nyc" → "new york"), so without
 *  this "nyc temperature" missed "Highest temperature in NYC". */
const SHORT: Record<string, string[]> = {
  NYC: ["new", "york"], NY: ["new", "york"], LA: ["los", "angeles"], SF: ["san", "francisco"], OKC: ["oklahoma", "city"], PSG: ["paris", "saint", "germain"],
  Champion: ["championship", "title"],   // "lakers championship", "chiefs title": Kalshi writes "Pro Basketball Champion" (found nothing, Dec 27)
  "Man Utd": ["manchester", "united"], "Man United": ["manchester", "united"], "Man City": ["manchester", "city"],
};
// not the "National Football Conference Champion": it would be a "national championship". ("nfc championship" is read in CONFERENCE above.)
const SHORTS = new RegExp(`\\b(?:${Object.keys(SHORT).join("|").replace("Champion", "(?<!Football Conference )Champion")})\\b`, "g");
/** "epl champion", "la liga title" and "ncaaf title" found nothing (Dec 30): Kalshi writes "English Premier League Winner?". Not an award, an election or a game. */
const LEAGUE_WINNER = /\b(?:League|Liga|Bundesliga|Serie A|Ligue 1|Eredivisie|MLS|Championship|Cup|Open)\b®?(?: Finals?| (?:Men|Women)['’]?s| Singles)* Winner\b/i;
/** "100,000" as "100000" and "100k"; "100k" as "100000". */
const THOUSANDS = /\d{1,3}(?:,\d{3})+(?:\.\d+)?/g, K = /\b(\d+)k\b/g;
function numbers(s: string): string[] {
  const out: string[] = [];
  for (const x of s.match(THOUSANDS) ?? NONE) {
    const n = x.replace(/,/g, "");
    out.push(n);
    if (n.endsWith("000")) out.push(`${n.slice(0, -3)}k`);
    if (n.endsWith("000000")) out.push(`${n.slice(0, -6)}m`);
  }
  for (const [, n] of s.matchAll(K)) out.push(`${n}000`);
  return out;
}
/** Kalshi writes a player's line as "25+ points", where a sportsbook says over 24.5. The other side of either kind of line is the under.
 *  Not the end of a longer number: "GPT (6.3+)" was a 3+, and "over 2.5" began with it (Dec 31). */
const LINE = /(?<![\d.,])(\d{1,4})\+/g, TOTAL = /(?<!\bby )\bover \d/;
const THREES = /\bthrees\b|\bthree[ -]pointers?\b|\b3[ -]?pointers?\b|\b3pt\b/;
/** "Cincinnati vs Indianapolis: 1st Touchdown", typed "first touchdown". */
const NTH: Record<string, string> = { "1st": "first", "2nd": "second", "3rd": "third", "4th": "fourth", first: "1st", second: "2nd", third: "3rd", fourth: "4th" };
const NTHS = /\b(?:1st|2nd|3rd|4th|first|second|third|fourth)\b/g;
/** Box-score letters for a player's numbers: "lebron pra", "mahomes ints", "mcdavid sog", "judge hr" and "curry 3pm" found nothing (Dec 27). */
const STATS: Record<string, string[]> = {
  assist: ["dimes"], steal: ["stl"], block: ["blk"], "double double": ["dd"], "triple double": ["td3"], interception: ["ints", "picks"], "anytime touchdown": ["atd"],
  "shots on goal": ["sog"], "home run": ["hr", "hrs"], strikeout: ["ks"],
};
const STAT = /\b(?:assist|steal|block|(?:double|triple)[ -]double|interception|anytime touchdown|shots on goal|home run|strikeout)(?=s?\b)/g;
const SUM = /\b(points\W+(?:and )?)?rebounds\b(\W+(?:and )?assists\b)?/;   // "Points + Rebounds + Assists"
const MAYBE = /° or (?:above|below)|\babove -?\$?\d{1,3}(?![\d,])|\brotten tomatoes\b|\bocasio\b|\brobert f\.? kennedy\b|\bnext presidential election\b|\bu\.s\. presidential election\b|\bprice up\b|\bgdp\b|\bjobs numbers\b|\bunemployment\b|\b(?:steal|block|(?:double|triple)[ -]double|interception|shots on goal|home run|strikeout)s?\b|mrbeast|\dbps\b|\d\+? bps\b|maintains? rate|\bno change\b|\btie$|\breceptions?\b|\brebounds?\b|\bko\b|\bcfp\b|college football playoff|[a-z]&[a-z]|['’ʼ]|[a-z]\.[a-z]|\bst\b|\bsaint\b|\d,\d{3}|\dk\b|\btouchdowns?\b|\btds?\b|\bbitcoin\b|\d\+|\bover \d|\bthrees\b|pointers?\b|\b3pt\b|\bassists\b|\b(?:1st|2nd|3rd|4th|first|second|third|fourth)\b/i;   // most titles have none of these: one quick look for them
/** "fed decision january", "cpi december" found nothing (Dec 27): the titles say "in Jan 2027". On its own: many titles have a date, and need nothing else. */
const MONTH = /\b(?:Jan|Feb|Mar|Apr|Ju[nl]|Aug|Sept?|Oct|Nov|Dec)\b/;
const MONTHS: Record<string, string[]> = { Jan: ["january"], Feb: ["february"], Mar: ["march"], Apr: ["april"], Jun: ["june"], Jul: ["july"], Aug: ["august"], Sep: ["september"], Sept: ["september"], Oct: ["october"], Nov: ["november"], Dec: ["december"] };
/** A bet on a whole season, not on a game: every betting app calls these "futures", and no title does. "nfl futures" listed the week's games on Today, and nothing anywhere else (Jan 1). */
const SEASON_LONG = /\bchampion(?:ship)?\b|\bMVP\b|\b(?:player|coach|rookie|manager) of the year\b|\bplayoff qualifiers\b|\bwin totals?\b|\bdivision winner\b|\bconference winner\b|\bwin the (?:20\d\d )?(?:super bowl|nba finals|stanley cup|world series)\b/i, ONE_GAME = / vs\.? | at /i;
/** "AFC Championship Winner": "bills conference" and "conference champion" found nothing (Jan 1). */
const AFC_NFC = /\b[AN]FC Championship\b/;
/** The words of a title as people may type them instead, for the index to hold beside the title's own. */
export function alsoTyped(title: string): string[] {
  const typed = asTyped(title), season = (SEASON_LONG.test(title) || LEAGUE_WINNER.test(title)) && !ONE_GAME.test(title);
  return season ? [...typed, "future", "futures", "outright", "outrights", ...(AFC_NFC.test(title) ? ["conference"] : NONE)] : typed;
}
function asTyped(title: string): string[] {
  if (LEAGUE_WINNER.test(title) && !/ vs\.? | at /i.test(title)) return ["title", ...typedInstead(title)];   // not "champion(ship)", which begins with "champions": "champions league" would list every league
  return typedInstead(title);
}
function typedInstead(title: string): string[] {
  const short = title.match(SHORTS), month = MONTHS[MONTH.exec(title)?.[0] ?? ""] ?? NONE;
  if (!short && !MAYBE.test(title)) return month;
  const s = fold(title);
  const out = (s.match(/[a-z0-9]+(?:['’ʼ][a-z0-9]+)+/g) ?? NONE).map((w) => w.replace(/['’ʼ]/g, ""));
  for (const w of s.match(INITIALS) ?? NONE) out.push(joinInitials(w));
  for (const [, a, b, n] of s.matchAll(PAIR)) out.push(pairWord(a!, b!), ...(n ? [n] : NONE));
  if (ST.test(s)) out.push("saint");
  if (SAINT.test(s)) out.push("st");
  if (STATE.test(s)) out.push("state");
  if (/\btouchdowns?\b/.test(s)) out.push("td", "tds");
  else if (/\btds?\b/.test(s)) out.push("touchdown", "touchdowns");
  if (/\bbitcoin\b/.test(s)) out.push("btc");
  const lines = [...s.matchAll(LINE)].filter(([, n]) => +n! > 0).map(([, n]) => `${+n! - 1}.5`);
  if (lines.length) out.push("over", "under", ...lines);
  else if (TOTAL.test(s)) out.push("under");
  if (/° or above/.test(s)) out.push("over"); else if (/° or below/.test(s)) out.push("under");   // "miami over 80" (Dec 31)
  // Jan 1: "gas over 3", "inflation over 3" and "beekeeper over 50" found nothing in Check a bet: the titles say "Above". "Under" is that bet's No. A price in thousands is found by its number (lib/check/typed-price.ts)
  else if (/\babove -?\$?\d{1,3}(?![\d,])/.test(s)) out.push("over", "under", "below");
  if (/\brotten tomatoes\b/.test(s)) out.push("tomatometer", "rt", "movie", "movies", "film", "films", "critic", "critics", "review", "reviews", "rating", "ratings", "scores");   // Jan 1: none found one
  if (THREES.test(s)) out.push("threes", "three", "3s", "3pt", "3pm", "3", "pointers", "made");
  if (/\bassists\b/.test(s)) out.push("ast");
  for (const w of s.match(STAT) ?? NONE) out.push(...STATS[w.replace("-", " ")]!);
  const sum = s.includes("rebounds") ? SUM.exec(s) : null;
  if (sum?.[1] || sum?.[2]) out.push(sum[1] && sum[2] ? "pra" : sum[1] ? "pr" : "ra");
  // Dec 26: a fan's word for each; "arsenal draw" found nothing, because Kalshi calls it a tie
  if (/\btie$/.test(s)) out.push("draw", "draws");
  if (/\breceptions?\b/.test(s)) out.push("catches", "rec");
  if (/\brebounds?\b/.test(s)) out.push("boards", "rebs");
  if (/\bko\b/.test(s)) out.push("knockout");
  if (/\bcfp\b/.test(s)) out.push("college", "football", "playoff"); else if (/college football playoff/.test(s)) out.push("cfp");
  if (/\bpassing touchdowns\b/.test(s)) out.push("passes"); else if (/\bpassing yards\b/.test(s)) out.push("pass");
  // Dec 26: "fed cut 25 bps", and a half-point cut is Kalshi's "Cut >25bps"
  for (const [, more, n] of s.matchAll(/(>?) ?(\d+)\+? ?bps\b/g)) out.push(...(more ? ["50bps", "75bps", "100bps"] : [`${n}bps`]));
  if (/\bmaintains? rate|\bno change\b/.test(s)) out.push("hold", "holds", "pause", "pauses", "maintain", "keep", "keeps", "steady", "rates");
  // Dec 31: headlines' initials for two politicians, whom Kalshi writes out: "aoc" found nothing on Today
  if (/\bocasio\b/.test(s)) out.push("aoc");
  if (/\brobert f\.? kennedy\b/.test(s)) out.push("rfk");
  // Dec 30: the monthly jobs report, "Jobs numbers in Dec 2026?" at Kalshi: "nonfarm payrolls", "nfp" and "job growth" found nothing
  if (/\bjobs numbers\b/.test(s)) out.push("payroll", "payrolls", "nonfarm", "non", "farm", "nfp", "job", "growth", "added", "gains", "employment", "report", "labor", "market", "economy");
  else if (/\bunemployment\b/.test(s)) out.push("jobless", "employment", "report", "labor", "market", "economy");
  // Dec 30: "US real GDP growth in Q4 2026?": "economic growth", "gdp growth rate" and "gross domestic product" found nothing
  if (/\bgdp\b/.test(s)) out.push("gross", "domestic", "product", "economic", "economy", "rate", "report");
  // Dec 31: Kalshi's title has no year, so "2028 election" and "vance 2028" found nothing. The next one is 2028's until it is held
  if (/\bprice up\b/.test(s)) out.push("down");   // "bitcoin down" is the other side of "BTC price up in next 15 mins?"
  if (/\bnext presidential election\b/.test(s)) out.push("2028", "president");
  if (/\bu\.s\. presidential election\b/.test(s)) out.push("next", "president");   // now titled "2028 U.S. Presidential Election winner?": "next president" found nothing
  if (/\bmrbeast\b/.test(s)) out.push("mr", "beast");
  for (const w of s.match(NTHS) ?? NONE) out.push(NTH[w]!);
  out.push(...month, ...numbers(s), ...(short ?? NONE).flatMap((w) => SHORT[w]!));
  return out.length ? [...new Set(out)] : NONE;
}
