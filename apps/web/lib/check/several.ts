// Two or more bets typed at once, as for a parlay (Dec 27): "chiefs and lakers", "mahomes, kelce", "chiefs cowboys". No one bet has them all, so every
// search found nothing. Read only when the search as typed finds nothing: "Trinidad and Tobago" is one name. No data loading here.
import { TWO_WORD_TEAMS, withoutCities } from "@/lib/kalshiTeams";

// "chiefs/lakers", "chiefs with lakers", "chiefs lakers parlay" too; not the slash of "o/u" or "m/l", nor the "or" of "10 or more":
// "lakers win by 10 or more" with no such spread open listed the points of Morez Johnson, a player of another game (Jan 2)
const BETWEEN = /\s*,\s*|\s+(?:and|plus|with|w\/|or(?! (?:more|less|fewer|higher|lower|greater|above|below|over|under|better)\b)|vs?\.?|&|\+|\/)\s+|(?<=[a-z]{3})\/(?=[a-z]{3})/i, PARLAY = /\b(?:same game )?(?:parlay|sgp)s?\b/gi, MOST = 3;
/** Kinds of bet, not a bet by themselves: "chiefs, over" is not two searches, and a list of every "points" bet is slow to make. */
const KIND = /^(?:over|under|totals?|points?|pts|rebounds?|assists?|yards|yds|goals?|runs?|spreads?|ml|win(?:s|ner)?|yes|no|to|the|vs?|game|games|today|tonight|tomorrow)$/i;

/** A day is when, not a second team: "nba wednesday" with no NBA game that day listed the next NBA games in turn with Wednesday's college games (Jan 2).
 *  Only with nothing typed between: "wednesday and stranger things" are two shows. */
const DAY = /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|mon|tues?|wed|thur?s?|fri|sat|sun|on|this|next|week|weekend|morning|afternoon|evening|night|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;

/** Between two searches that are both asked for: "chiefs and lakers". An "or", a comma or a slash leaves each one on its own. */
const BOTH = /\s(?:and|plus|with|w\/|vs?\.?|&|\+)\s/i;

/** Two-word names typed with nothing between the teams: "ohio state georgia" was read as Ohio, State and Georgia, so it listed Ohio's and Sacramento State's games (Jan 2). */
const LAST = "state|st|tech|city|united", FIRST = "north|south|east|west|central|new|san|los|las|golden|green|notre|tampa|oklahoma city|kansas city|salt lake", CLUBS = ["sheffield wednesday", "lamar jackson" /* one player, not Lamar's game and Jackson State's (Jan 2) */, "real madrid", "atletico madrid", "paris saint germain", "inter milan", "ac milan", "aston villa", "crystal palace", "west ham", "nottingham forest", "bayern munich", "borussia dortmund",
    "red raiders", "red wolves", "red storm", "blue devils", "blue demons", "crimson tide", "tar heels", "fighting irish", "fighting illini", "horned frogs", "sun devils", "yellow jackets", "demon deacons", "scarlet knights", "nittany lions", "green wave", "mean green"],
  // hockey, whose titles write the city too: it stays, and counts as one team
  HOCKEY = ["anaheim ducks", "boston bruins", "buffalo sabres", "calgary flames", "carolina hurricanes", "chicago blackhawks", "colorado avalanche", "(?:columbus )?blue jackets", "dallas stars", "(?:detroit )?red wings",
    "edmonton oilers", "florida panthers", "los angeles kings", "minnesota wild", "montreal canadiens", "nashville predators", "new jersey devils", "new york islanders", "new york rangers", "ottawa senators",
    "philadelphia flyers", "pittsburgh penguins", "san jose sharks", "seattle kraken", "st\\.? louis blues", "tampa bay lightning", "(?:toronto )?maple leafs", "vancouver canucks", "(?:vegas )?golden knights", "washington capitals", "winnipeg jets"],
  NAMES = new RegExp(`\\b(?:${[...CLUBS, ...HOCKEY, ...TWO_WORD_TEAMS].join("|")})\\b|\\b(?:(?:${FIRST}) [a-z]+(?: (?:${LAST})\\b)?|[a-z]+ (?:${LAST})\\b)|\\S+`, "gi");

/** The searches typed in one. `teams`: nothing stands between the words, so each must be a team by itself. `any`: "celtics or knicks", where one may have no
 *  bets today (Jan 1: the Celtics' game was hidden because the Knicks had none). undefined = just one search, or too many. */
export function severalAsked(q: string): { parts: string[]; teams: boolean; any: boolean } | undefined {
  const clean = q.replace(PARLAY, " ").replace(/[?!.]+$/, "").replace(/\s+/g, " ").trim(), said = clean.split(BETWEEN).filter(Boolean), teams = said.length < 2;
  const parts = [...new Set(teams ? withoutCities(clean).match(NAMES) ?? [] : said)];
  return parts.length > 1 && parts.length <= MOST && !parts.some((p) => KIND.test(p) || (teams && DAY.test(p))) && parts.every((p) => (teams ? /^\d*[a-z]{2,}(?: [a-z]{2,}){0,2}$/i.test(p) : p.length > 1)) ? { parts, teams, any: !teams && !BOTH.test(clean) } : undefined;
}

/** Each search's results, in the order typed. undefined when one finds nothing (with `any`: when all do); the longest is tried first, as the likeliest to be unknown, so that ends soon. */
export function eachOf<T>(parts: readonly string[], find: (part: string) => T[], any = false): T[][] | undefined {
  const found = new Map<string, T[]>();
  for (const p of [...parts].sort((a, b) => b.length - a.length)) {
    const list = find(p);
    if (list.length) found.set(p, list);
    else if (!any) return undefined;
  }
  return found.size ? parts.flatMap((p) => (found.has(p) ? [found.get(p)!] : [])) : undefined;
}

/** In turns: every one's first, then every one's second. */
export function inTurns<T>(found: readonly (readonly T[])[]): T[] {
  return Array.from({ length: Math.max(...found.map((f) => f.length)) }, (_, k) => found.flatMap((f) => (k < f.length ? [f[k]!] : []))).flat();
}
