// Two or more bets typed at once, as for a parlay (Dec 27): "chiefs and lakers", "mahomes, kelce", "chiefs cowboys". No one bet has them all, so every
// search found nothing. Read only when the search as typed finds nothing: "Trinidad and Tobago" is one name. No data loading here.
// "chiefs/lakers", "chiefs with lakers", "chiefs lakers parlay" too; not the slash of "o/u" or "m/l"
const BETWEEN = /\s*,\s*|\s+(?:and|plus|with|w\/|or|vs?\.?|&|\+|\/)\s+|(?<=[a-z]{3})\/(?=[a-z]{3})/i, PARLAY = /\b(?:same game )?(?:parlay|sgp)s?\b/gi, MOST = 3;
/** Kinds of bet, not a bet by themselves: "chiefs, over" is not two searches, and a list of every "points" bet is slow to make. */
const KIND = /^(?:over|under|totals?|points?|pts|rebounds?|assists?|yards|yds|goals?|runs?|spreads?|ml|win(?:s|ner)?|yes|no|to|the|vs?|game|games|today|tonight|tomorrow)$/i;

/** Between two searches that are both asked for: "chiefs and lakers". An "or", a comma or a slash leaves each one on its own. */
const BOTH = /\s(?:and|plus|with|w\/|vs?\.?|&|\+)\s/i;

/** Two-word names typed with nothing between the teams: "ohio state georgia" was read as Ohio, State and Georgia, so it listed Ohio's and Sacramento State's games (Jan 2). */
const LAST = "state|st|tech|city|united", FIRST = "north|south|east|west|central|new|san|los|las|golden|green|notre|tampa|oklahoma city|kansas city|salt lake", NAMES = new RegExp(`\\b(?:(?:${FIRST}) [a-z]+(?: (?:${LAST})\\b)?|[a-z]+ (?:${LAST})\\b)|\\S+`, "gi");

/** The searches typed in one. `teams`: nothing stands between the words, so each must be a team by itself. `any`: "celtics or knicks", where one may have no
 *  bets today (Jan 1: the Celtics' game was hidden because the Knicks had none). undefined = just one search, or too many. */
export function severalAsked(q: string): { parts: string[]; teams: boolean; any: boolean } | undefined {
  const clean = q.replace(PARLAY, " ").replace(/[?!.]+$/, "").replace(/\s+/g, " ").trim(), said = clean.split(BETWEEN).filter(Boolean), teams = said.length < 2;
  const parts = [...new Set(teams ? clean.match(NAMES) ?? [] : said)];
  return parts.length > 1 && parts.length <= MOST && !parts.some((p) => KIND.test(p)) && parts.every((p) => (teams ? /^\d*[a-z]{2,}(?: [a-z]{2,}){0,2}$/i.test(p) : p.length > 1)) ? { parts, teams, any: !teams && !BOTH.test(clean) } : undefined;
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
