// Search index (docs/13 § Matching and ranking), server only. Words (./wordIndex.ts) of the question (boost 3), event (2),
// outcomes (2), teams/players/cities (3), tags + niche + topic labels (1). Words are AND-ed with prefix matching;
// when that finds nothing, a second pass allows typos (1 edit for words of 5+ letters, 2 for 9+), so
// "barcelna" finds Barcelona while exact searches ("texans") never pick up look-alikes ("texas").
// A pasted Polymarket URL or event slug matches `slug`. Aliases are expanded by the parser (lib/search/parse.ts).
import { TAXONOMY, topicsOf } from "@/lib/taxonomy";
import { COLLEGE, collegeWords, missesSchool, otherSchool, polySchoolWords } from "@/lib/collegeTeams";
import { leagueWords } from "@/lib/kalshiLeagues";
import { gameCode, kalshiGameKey, kalshiSearchRank } from "@/lib/kalshiGame";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import { gameNicknamed, kalshiNicknames, nicknamed, shortNames, teamCities } from "@/lib/kalshiTeams";
import type { StoreMarket } from "@/lib/types";
import { isNamedAnswer, likeliestFirst, questionOf } from "./favoritesFirst";
import { SLUG_URL } from "./parse";
import { WHOLE, alsoTyped, asSearched, fold } from "./spelling";
import { WordIndex, type Fuzzy } from "./wordIndex";

export const tokenize = (s: string) => fold(s).split(/[^a-z0-9.]+/).map((t) => t.replace(/^\.+|\.+$/g, "")).filter(Boolean);

/** Names people type that are spelled right, a letter or two from somebody else's. With no bet on them the search guessed: "salah" listed Sarah Huckabee Sanders,
 *  "ohtani" Al Thani, "canelo" Díaz-Canel, "hurts" Ted Hurst (Dec 31, the real list). Nothing found is the true answer. */
const SPELLED = new Set(("draymond salah haaland mbappe messi ronaldo neymar bellingham palmer foden rodri yamal griezmann saliba isak wirtz lebron curry durant jokic tatum booker edwards morant harden embiid maxey flagg " +
  "ingram butler mahomes kelce allen burrow hurts barkley jefferson chase henry purdy stroud daniels maye jacobs goff gibbs parsons garrett rodgers bowers crosby ovechkin mcdavid matthews makar pastrnak bedard celebrini hughes " +
  "judge ohtani betts trout harper skubal skenes sinner alcaraz djokovic medvedev swiatek gauff osaka serena scheffler mcilroy tiger woods spieth hamilton norris leclerc mcgregor pereira adesanya usyk joshua canelo crawford " +
  "drake kendrick beyonce rihanna adele weeknd eminem oscars grammys emmys spiderman batman moana shrek biden harris obama newsom starmer macron").split(" "));
/** Everyday words the same happened to: "wheat" listed 1,221 Oklahoma City Thunder bets (heat), "trial" the Trail Blazers, "recession" longest receptions, "valentine"
 *  Palestine. A plural whose singular is a bet's word ("goals", "robots") is not here: that guess is right. */
const WORDS = new Set(("recession wheat sugar cattle bonds trial independent flood chess poker interception interceptions birdie ballon singer concert streaming premiere iphone border alive loser losers police valentine " +
  "bread burger water solar trucks crash marines bombs shooter terror swing bettor words phrase leaks winger pitcher catcher batter running punter coaches managers owner owners pitch mascot batting streak trick walks " +
  "comedy drama anime manga marvel franchise watches sculpture novel nobel hiking hunting kitten fence media hackers server april loans debit nurse diving luger padel ashes serie squid " +
  "joker bridgerton andor zelda matrix letterman colbert rogan ellen parton willie daytona cotton layoffs mcdonalds paramount slack settlement execution fight fights").split(" "));
/** Manchester City against Leeds United holds both words of "manchester united" (Dec 31). */
const otherManchester = (m: StoreMarket): boolean => { const t = `${m.question} ${m.event}`; return /manchester city/i.test(t) && !/man(?:chester)? u/i.test(t); };
/** The awards, not a man: "oscars" listed Oscar Delp's touchdown (Dec 31). */
const AWARDS = /\b(?:oscars|emmys|grammys)\b/i;
/** "golden state" is only ever "Warriors" in these bets, so it listed the Georgia State Panthers (Dec 31). Kalshi's own list writes the city. */
const asWritten = (typed: string): string => asSearched(typed.toLowerCase()).replace(/\bgolden state\b(?! valk)/g, "warriors");

export const typo: Fuzzy = (term) => (/\d/.test(term) || SPELLED.has(term) || WORDS.has(term) ? 0 : term.length >= 9 ? 2 : term.length >= 5 ? 1 : 0);
/** `w` with two neighbouring letters the other way round: "cheifs", "eagels" (Dec 26). Two letters off for `typo`, one slip on a phone. */
export const swaps = (w: string): string[] => (w.length < 5 || /\d/.test(w) ? [] : [...w.slice(1)].flatMap((c, k) => (c === w[k] ? [] : [w.slice(0, k) + c + w[k] + w.slice(k + 2)])));
/** `q` with each word that finds nothing by itself put right, or null when one can't be. Word by word, so a long search of common words costs a few
 *  small lookups; trying every swap in the whole search kept a server busy for 2 s. */
function unswapped(q: string, finds: (word: string) => boolean): string | null {
  const words: string[] = [];
  for (const w of tokenize(q)) {
    const right = finds(w) ? w : SPELLED.has(w) || WORDS.has(w) ? undefined : swaps(w).find(finds);
    if (!right) return null;
    words.push(right);
  }
  return words.join(" ");
}
const BOOSTS = [3, 2, 2, 3, 1];   // question, event, outcomes, entities, tags

interface Entity { name: string; ids: string[] }   // a team, player or city and the markets that mention it
export interface SearchIndex {
  /** Matching market ids → score (higher = better). Empty query → null (no filter). */
  find(q: string): Map<string, number> | null;
  /** Markets of a pasted Polymarket URL or event slug, else null. */
  slug(q: string): Map<string, number> | null;
  /** Teams, players and cities whose name matches q (prefix, and a slip in it unless `guess` is false), best first. */
  entities(q: string, limit: number, guess?: boolean): Entity[];
  /** Does any bet have these words just as typed (or their beginnings), with nothing put right? */
  has(q: string): boolean;
  cities: string[];
}

/** Polymarket's tag for a cup is its letters. */
const CUPS: Record<string, string> = { uel: "uefa europa league", uecl: "uefa conference league", ucl: "uefa champions league" };
const GENERIC = new Set(["yes", "no", "over", "under", "up", "down", "draw", "tie", "other"]);

/** Teams from "A vs. B" event titles and outcomes, players from props ("Name: …"), cities from weather questions. */
function entitiesOf(m: StoreMarket): string[] {
  const out: string[] = [];
  if (m.category === "sports") {
    const ev = m.event.replace(/\s+-\s+.*$/, "").replace(/^[^:]*:\s*/, "");
    const vs = ev.split(/\s+vs\.?\s+/i);
    if (vs.length === 2) out.push(...vs);
    for (const s of m.sides) if (!GENERIC.has(s.outcome.toLowerCase()) && s.outcome.length > 2) out.push(s.outcome);
    const who = /^([^:]+):/.exec(m.question)?.[1];
    if (m.market_type === "props" && who && !/\svs\.?\s/i.test(who) && !/^(exact score|set handicap)/i.test(who)) out.push(who);
  }
  if (m.derived.city) out.push(m.derived.city);
  return [...new Set(out.map((x) => x.trim()).filter((x) => x.length > 1))];
}

export function buildSearch(markets: StoreMarket[], bySlug: Map<string, StoreMarket[]>): SearchIndex {
  const steps = searchSteps(markets, () => bySlug);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

const SEARCH_SLICE = 4000;
/** "Chiefs Team Total: O/U 23.5": points, which its title never says, so "chiefs over 24 points" found nothing (Jan 2). Hockey's and soccer's are goals, and written otherwise. */
const TEAM_POINTS = /\bTeam Total: O\/U \d/;
/** buildSearch, stopping every SEARCH_SLICE bets so a caller can let other requests run (lib/data/store.ts prepareSearch). */
export function* searchSteps(markets: StoreMarket[], bySlugOf: () => Map<string, StoreMarket[]>): Generator<void, SearchIndex> {
  const ents = new Map<string, Entity>();
  const bets = new WordIndex(BOOSTS, tokenize, alsoTyped, WHOLE);
  // the game each Kalshi bet is on (0 = none) and its place among that game's bets
  const games = new Map<string, number>(), game: number[] = [], rank: number[] = [];
  for (const [i, m] of markets.entries()) {
    if (i && i % SEARCH_SLICE === 0) yield;
    const names = entitiesOf(m);
    for (const n of names) {
      const k = n.toLowerCase();
      const e = ents.get(k) ?? ents.set(k, { name: n, ids: [] }).get(k)!;
      e.ids.push(m.id);
    }
    // a day and teams, not "27": the MVP and the Super Bowl both end so, and counted as one game
    const key = m.category === "sports" && m.id.startsWith(KALSHI_ID_PREFIX) ? gameCode(kalshiGameKey(m)) : null;
    if (key && !games.has(key)) games.set(key, games.size + 1);
    game.push(key ? games.get(key)! : 0);
    rank.push(key ? kalshiSearchRank(m) : 0);
    // "Rain & snow" is that topic's name: with it, a rain bet was found for "snow" (Dec 26)
    bets.add([
      m.question, m.event,
      // "Points O/U 24.5" with a Yes and a No has neither word, so "shai over 24.5" found nothing (Jan 1)
      m.sides.map((s) => s.outcome).join(" ") + (/\bO\/U \d/.test(m.question) && /^yes$/i.test(m.sides[0]!.outcome) ? " Over Under" : ""),
      [...names, ...(TEAM_POINTS.test(m.question) ? ["points"] : []), ...kalshiNicknames(m.kalshi_ticker), ...leagueWords(m.kalshi_ticker), ...(m.kalshi_ticker ? collegeWords(m.kalshi_ticker, m.question, m.sides[0]?.outcome) : polySchoolWords(m)), ...shortNames(`${m.question} ${m.event}`)].join(" "),
      [...m.tags, ...m.tags.flatMap((t) => CUPS[t] ?? []), m.niche, ...(m.kalshi_ticker ? [] : teamCities(m.niche, `${m.question} ${m.event}`)), ...[...topicsOf(m)].map((id) => (id === "weather.precipitation" ? "Precipitation" : TAXONOMY[id]?.label ?? ""))].join(" "),
    ]);
  }
  bets.done();
  yield;

  const entityList = [...ents.values()];
  const named = new WordIndex([1], tokenize, alsoTyped);
  for (const e of entityList) named.add([e.name]);
  named.done();
  yield;
  const bySlug = bySlugOf();

  const byId = new Map(markets.filter((m) => m.kalshi_ticker).map((m) => [m.id, m]));
  const cities = [...new Set(markets.flatMap((m) => (m.derived.city ? [m.derived.city] : [])))];

  const slug = (q: string) => {
    const raw = q.trim();
    const s = SLUG_URL.exec(raw)?.[1] ?? (/^[a-z0-9-]+$/i.test(raw) ? raw.toLowerCase() : null);
    const hits = s ? bySlug.get(s.toLowerCase()) : undefined;
    return hits ? new Map(hits.map((m) => [m.id, 1])) : null;
  };

  const index: SearchIndex = {
    slug,
    cities,
    find(typed) {
      const q = asWritten(typed);
      if (!q.trim()) return null;
      const direct = slug(typed);
      if (direct) return direct;
      // text with no letter or digit (an emoji, "%") matches nothing; null would mean "no search" and list every market (audit, Dec 12)
      if (!tokenize(q).length) return new Map();
      let res = bets.search(q);
      if (!res.length) res = bets.search(q, typo);
      const put = res.length ? null : unswapped(q, (w) => bets.knows(w, typo));
      if (put) res = bets.search(put, typo);
      if (AWARDS.test(typed)) res = res.filter(({ doc }) => markets[doc]!.category !== "sports");
      const misses = missesSchool(typed);
      if (misses) res = res.filter(({ doc }) => { const m = markets[doc]!; return !COLLEGE.has(m.niche) || !misses(`${m.question} | ${m.event} | ${m.sides[0]?.outcome}`); });
      if (/\bmanchester united\b/.test(q)) res = res.filter(({ doc }) => !otherManchester(markets[doc]!));
      // "colts" listed 36 first-touchdown bets before the game itself (Dec 26: short titles score higher). Of one game's bets who wins comes first,
      // then the spread and the total; the game as a whole keeps the place its best match earned.
      // A game has up to 33 spreads and 29 totals: the ones nearest to even lead ("blazers wizards" began with over 195.5 at 95%), the named team's
      // before the other's ("washington spread"). A title a little longer or shorter moves a score by less than 15%, a name by more.
      const best: number[] = [], line: number[] = [];
      let high = 0;
      for (const { doc, score } of res) {
        if (score > high) high = score;
        const g = game[doc]!;
        if (!g) continue;
        if (score > (best[g] ?? 0)) best[g] = score;
        if (rank[doc] === 1 && score > (line[g] ?? 0)) line[g] = score;
      }
      const words = tokenize(q), lift = high * 1.5;   // past any other bet's score
      const named = new Map<number, boolean>(), isNamed = (g: number, m: StoreMarket) => { let is = named.get(g); if (is === undefined) named.set(g, (is = nicknamed(m.kalshi_ticker, words))); return is; };
      const place = ({ doc, score }: { doc: number; score: number }): [string, number] => {
        const m = markets[doc]!, g = game[doc]!, top = g ? best[g]! + (isNamed(g, m) ? lift : 0) : 0;
        if (rank[doc] === 2) return [m.id, top * 1.2 + score / 100];
        if (rank[doc] === 1) return [m.id, top * (1.1 + (score > line[game[doc]!]! * 0.85 ? 0.05 : 0) + 0.08 * Math.min(0.5, 1 - m.best.win_prob))];
        // no game: of bets that fit about as well, the one people trade ("2028 election" began with Ukraine's, Dec 26)
        return [m.id, game[doc] ? score : score * (1 + 0.05 * Math.log10(1 + Math.max(0, m.volume || 0)))];
      };
      const placed = res.map(place);
      // one word: the bets that have it go before those with a longer word ("gold" began with Golden State, "oil" with the Oilers; as in Kalshi's full list)
      const whole = words.length === 1 && /^[a-z]{3,}$/.test(words[0]!) ? bets.holding(words[0]!) : undefined;
      if (whole?.size && res.some((r) => !whole.has(r.doc))) {
        const past = placed.reduce((top, [, s]) => Math.max(top, s), 0);
        placed.forEach((p, i) => { if (whole.has(res[i]!.doc)) p[1] += past; });
      }
      // a Polymarket team's nickname alone: "niners" began with a signing and "sixers" with cricket's Sydney Sixers, not that team's game (Jan 2)
      const teams = words.length === 1 ? res.map(({ doc }) => !markets[doc]!.kalshi_ticker && gameNicknamed(markets[doc]!, words)) : [];
      if (teams.includes(true) && teams.includes(false)) {
        const past = placed.reduce((top, [, s]) => Math.max(top, s), 0);
        placed.forEach((p, i) => { if (teams[i]) p[1] += past; });
      }
      // "alabama" began with Alabama State's game and "oregon" can with Oregon State's (Jan 2; Check a bet and the parlay builder since Jan 1)
      const other = otherSchool(q);
      if (other) placed.forEach((p, i) => { if (other(markets[res[i]!.doc]!)) p[1] /= 1_000; });
      return new Map(placed);
    },
    has(typed) {
      const q = asWritten(typed);
      return tokenize(q).length > 0 && bets.search(q).length > 0;
    },
    entities(typed, limit, guess = true) {
      const q = asWritten(typed);
      if (!tokenize(q).length) return [];
      let res = named.search(q);
      if (!res.length && guess) res = named.search(q, typo);
      return res
        .map((r) => ({ e: entityList[r.doc]!, score: r.score }))
        .sort((a, b) => b.score - a.score || b.e.ids.length - a.e.ids.length)
        .slice(0, limit)
        .map((x) => x.e);
    },
  };
  return { ...index, find: (q) => favoritesFirst(index.find(q)) };

  /** The likeliest name first among a question's names that fit the search about as well (a much lower score is a worse fit, and stays below). */
  function favoritesFirst(found: Map<string, number> | null): Map<string, number> | null {
    if (!found || found.size < 2) return found;
    const list = [...found].sort((a, b) => b[1] - a[1]), top = new Map<string, number>();
    const asked = (id: string) => { const m = byId.get(id); return m?.kalshi_ticker && isNamedAnswer(m.kalshi_ticker, m.sides[0]?.outcome) ? questionOf(m.kalshi_ticker) : undefined; };
    for (const [id, s] of list) { const g = asked(id); if (g && !top.has(g)) top.set(g, s); }
    if (!top.size) return found;
    const fit = ([id, s]: [string, number]) => { const g = asked(id); return g && s >= top.get(g)! * 0.7 ? g : undefined; };
    const moved = likeliestFirst(list, fit, ([id]) => 1 - (byId.get(id)!.sides[1]?.ask ?? 1));   // what buyers offer: a name nobody wants can be on sale at 99%
    return new Map(moved.map(([id], i) => [id, list[i]![1]]));
  }
}
