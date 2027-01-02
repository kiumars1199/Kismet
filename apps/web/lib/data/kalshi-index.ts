// F3: every open Kalshi market, searchable by words and topic. Pure functions (no I/O): store.ts loads the file and
// caches the built index for 120 s. Kalshi rows have no model chance, so they never become flags or Best bets.
import { kalshiPays } from "@/lib/kalshiHome";
import { feeMultIn } from "@/lib/kalshiId";
import { SEASON_WINS_SERIES, kalshiNicknames, nicknamed, plainTeams, spursToo } from "@/lib/kalshiTeams";
import { TEXT_ALIASES } from "@/lib/search/aliases";
import { WHOLE, alsoTyped, asSearched, fold, leagueTitle, seasonWins } from "@/lib/search/spelling";
import { isNamedAnswer, likeliestFirst, questionOf } from "@/lib/search/favoritesFirst";
import { MONEY_WAY, STOP, parse } from "@/lib/search/parse";
import { plainLines } from "@/lib/search/typed";
import { swaps, typo } from "@/lib/search/index";
import { distance } from "@/lib/search/wordIndex";
import { collegeWords, missesSchool, otherSchool } from "@/lib/collegeTeams";
import { leagueWords } from "@/lib/kalshiLeagues";
import { priceAsked, priceOff } from "@/lib/check/typed-price";
import { eachOf, inTurns, severalAsked } from "@/lib/check/several";
import { spreadAsked, spreadOff } from "@/lib/check/spread";
import { winnerAsked, winnerIs } from "@/lib/check/winner";
import { byTotal, isGameTotal, justTotal, totalAsked, totalOff } from "@/lib/check/total";
import { kalshiBetTypes, kalshiSearchRank } from "@/lib/kalshiGame";
import { kalshiPageUrl } from "@/lib/trade/urls";
import { kalshiFiltered, kalshiKeeps, type KalshiFilter } from "@/lib/filters/kalshiList";
import { withoutNumber } from "@/lib/check/without-number";
import { whenAsked } from "@/lib/data/when-asked";
import type { KalshiFile, KalshiIndexFile, MarketType } from "@/lib/types";

export const KALSHI_PAGE_MAX = 50;

/** One Kalshi row as /api/markets serves it. `price_cents` = what a Yes costs now (ask, else last trade); null = "No price yet". */
export interface KalshiRow {
  ticker: string; title: string; subtitle: string; topic: string;
  price_cents: number | null; yes_bid_cents: number | null; volume: number;
  ask_cents: number | null;   // what a Yes costs right now; null = nobody is selling (price_cents is then the last trade)
  closes_at: number | null;   // unix s
  starts_at: number | null;   // the game's start (unix s), when the crawl knows it
  at?: number;                // when Kalshi was asked for this price (unix s); absent = the crawl's price
  has_page?: true;            // Kismet has a page for this bet (/m/kalshi:<ticker>); set by respond.ts
  url: string;
  fee_mult?: number;          // this bet's own Kalshi fee multiplier, when it is not the standard 1
  venue: "kalshi";
}
export interface KalshiPage { total: number; page: number; page_size: number; pages: number; rows: KalshiRow[]; topic_counts?: TopicCounts }
/** Bets per category ("sports") and per topic under one ("sports.nfl"), as the Polymarket list's facets have them. */
export interface TopicCounts { categories: Record<string, number>; topics: Record<string, number> }

type Tuple = KalshiIndexFile["rows"][number];
/** `words(i)`: what a search looks in for row i, made when first asked for; `ready` makes them all ahead of the first search. */
export interface KalshiIndex { fetchedAt: number; rows: Tuple[]; words: (i: number) => Words; ready: () => Promise<void>; feeMult?: Record<string, number> }
interface Words { hay: string; nick: string[] }

/** What a search looks in: the title, the label, the ticker, and names as typed. */
const hayOf = (t: Tuple) => {
  const ticker = t[0].toLowerCase(), code = t[3].startsWith("sports") ? ticker : "";
  return `${fold(`${t[1]} ${t[2]}`)}\n${code}\n${[...alsoTyped(`${t[1]} ${t[2]}`), ...(code ? [] : [ticker, ticker.replace(/^kx/, "")])].join(" ")}`;
};
const LETTER = /[a-z0-9]/;
/** How well `hay` has the word `w`: 2 = a word of it starts with `w`, 1 = `w` is only in the middle of one ("nato" in "gubernatorial"; not counted
 *  for up to three letters: "ai" listed every bet on Spain, Dec 26), 0 = not at all. A game's ticker (between the line breaks above) runs its
 *  codes together, so after its series they count anywhere: "kc" in KXNFLGAME-26DEC27KCDEN,
 *  "1h" in KXNFL1HWINNER, but not "pga" in KXCUPGAME. */
export function wordIn(hay: string, w: string): 0 | 1 | 2 {
  let i = hay.indexOf(w);
  if (i < 0) return 0;
  const whole = WHOLE.has(w), digit = /\d/.test(w), from = hay.indexOf("\n"), to = hay.lastIndexOf("\n");
  const codes = from < to ? hay.indexOf("-", from) : -1;
  for (; i >= 0; i = hay.indexOf(w, i + 1)) {
    if (i > from && i < to) { if (i === from + 3 || (codes > 0 && i > codes) || digit) return 2; }
    else if ((i === 0 || !LETTER.test(hay[i - 1]!)) && !(whole && LETTER.test(hay[i + w.length] ?? ""))) return 2;
  }
  return w.length > 3 || digit ? 1 : 0;
}
/** "mortgage rates" for a title that says Mortgage Rate. undefined = no word to change. */
export function singular(words: readonly string[]): string[] | undefined {
  const one = words.map((w) => (w.length >= 5 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  return one.some((w, k) => w !== words[k]) ? one : undefined;
}
/** Team nicknames, and the topic's words ("weather.other": no title says weather, so "new york weather" found nothing). Matched from the start of
 *  the word: "nets" must not find the Hornets, nor "port" every bet in sports. */
const nickOf = (t: Tuple) => [...kalshiNicknames(t[0]), ...leagueWords(t[0]), ...collegeWords(t[0], t[1], t[2]), ...spursToo(t[1]), ...topicWords(t[3])];
/** What people call a league whose topic is its letters: "football" listed only bets with the word in their title, the champions, and no game (Dec 29). */
const SPORT_WORDS: Record<string, string> = { "sports.nfl": "football", "sports.cfb": "college football", "sports.nba": "basketball", "sports.ncaab": "college basketball", "sports.nhl": "hockey", "sports.mlb": "baseball", "finance.daily-close": "stocks" };
/** "other" is no word people mean: it is left out. */
const topicWords = (topic: string) => {
  let w = topicSeen.get(topic);
  if (!w) topicSeen.set(topic, (w = tokens(`${topic} ${SPORT_WORDS[topic] ?? ""}`).filter((x) => x !== "other")));
  return w;
};
const topicSeen = new Map<string, string[]>();   // a few dozen topics for 164,000 rows
const plain = (t: Tuple): Tuple => {
  const title = plainTeams(t[1], t[0]), subtitle = plainTeams(t[2], t[0]);
  return title === t[1] && subtitle === t[2] ? t : ([t[0], title, subtitle, ...t.slice(3)] as unknown as Tuple);
};
const byVolume = (a: Tuple, b: Tuple) => b[8] - a[8];

const indexOf = (fetchedAt: number, all: Tuple[], feeMult?: Record<string, number>): KalshiIndex => {
  const rows = all.map(plain).sort(byVolume);
  const { at: words, ready } = whenAsked(rows, (t): Words => ({ hay: hayOf(t), nick: nickOf(t) }));
  return { fetchedAt, rows, words, ready, feeMult };
};

/** From kalshi_index.json (every open market). */
export const indexFromFile = (f: KalshiIndexFile): KalshiIndex => indexOf(f.meta.fetched_at, f.rows, f.meta.fee_mult);

/** Kalshi's fee multiplier for a row (lib/kalshiId.ts feeMultIn); undefined = the standard fee. */
export const feeMultOf = (ix: Pick<KalshiIndex, "feeMult">, t: Tuple): number | undefined => feeMultIn(ix.feeMult, t);

/** Fallback when the scan wrote no kalshi_index.json (older scans, fixtures): the top markets in kalshi.json. */
export function indexFromKalshi(f: KalshiFile): KalshiIndex {
  return indexOf(f.meta.fetched_at, f.markets.map((m): Tuple => [
    m.ticker, m.title, m.subtitle, m.topic ?? "other", m.series_ticker, m.yes_bid_cents, m.yes_ask_cents,
    m.last_price_cents ?? null, m.volume, m.close_time ? Date.parse(m.close_time) / 1000 : null, m.start_ts ?? null,
  ]));
}

const rowOf = (t: Tuple, mult?: number): KalshiRow => ({
  ticker: t[0], title: t[1], subtitle: t[2], topic: t[3],
  price_cents: t[6] ?? t[7] ?? null, yes_bid_cents: t[5], volume: t[8], ask_cents: t[6], closes_at: t[9], starts_at: t[10] ?? null, url: kalshiPageUrl(t[4], t[0]), venue: "kalshi", ...(mult === undefined ? {} : { fee_mult: mult }),
});

/** A row at Kalshi's price right now (`yes` in dollars, null = nobody is selling: the last trade then, as in the file). The crawl is minutes old,
 *  so a search said 62% and the bet's own page 64% (Dec 26). */
export const rowAtAsk = (r: KalshiRow, t: Tuple, yes: number | null, at?: number): KalshiRow => {
  const ask = yes === null ? null : Math.round(yes * 1e6) / 1e4;   // cents, sub-cent kept, without 0.57 * 100 = 56.99999
  return { ...r, ask_cents: ask, price_cents: ask ?? t[7] ?? null, ...(at === undefined ? {} : { at }) };
};

/** A row is in topic `id` when its topic is `id` or a child of it ("sports.nfl" is in "sports" and in "sports.nfl"). */
export const inTopic = (topic: string, id: string) => topic === id || topic.startsWith(`${id}.`);

export interface KalshiQuery { q?: string; topics?: string[]; categories?: string[]; page: number; page_size: number; tz?: string; filter?: KalshiFilter; counts?: boolean }

/** The words of a search. A decimal is one word: split at its point, "fed funds above 3.25%" led with "Above 1.25%" (Dec 27). "3.50" is written 3.5. */
export const tokens = (q: string) => {
  const all = asSearched(fold(q)).replace(/\b(\d+\.\d*[1-9])0+(?!\d)/g, "$1").split(/(?:[^a-z0-9.]|(?<!\d)\.|\.(?!\d))+/).filter(Boolean), names = all.filter((w) => !BETWEEN.test(w));
  return names.length > 1 ? names : all;
};
/** Between two teams it says nothing: a game's winner is "Lakers vs Warriors" and its points "Lakers at Warriors", so either word hid the other bets (Dec 31). */
const BETWEEN = /^(?:v|vs|versus|at)$/;
/** "over 224.5", "-7.5": the search without its line, for when Kalshi has no bet at that number. */
const LINES = /(?:\b(?:over|under|above|below)\s+)?(?:[+\-−]\s?\d+(?:\.\d+)?|\b\d+\.\d+)(?=\s|$)|\b(?:over|under|above|below)\s+\d+(?=\s|$)/gi;
/** A row that has the word typed goes before one that only begins with it, and a row that has the number typed ("inflation over 3%": Above 3.0%) goes before one with only its first digits ("Above 3.5%", "2036"). */
function wholeFirst(ix: KalshiIndex, hits: number[], words: readonly string[]): number[] {
  const word = words.length === 1 && /^[a-z]{3,}$/.test(words[0]!) ? words[0]! : undefined;
  if (word && hits.length > 1) {   // "oil" began with the Oilers, "gold" with Golden State (Dec 30)
    const is = new RegExp(`\\b${word}\\b`), whole: number[] = [], start: number[] = [];
    for (const i of hits) { const { hay, nick } = ix.words(i); (is.test(hay) || nick.includes(word) ? whole : start).push(i); }
    return whole.length && start.length ? [...whole, ...start] : hits;
  }
  const nums = words.filter((w) => /^\d+(?:\.\d+)?$/.test(w));
  if (!nums.length || hits.length < 2) return hits;
  const has = nums.map((n) => new RegExp(`(?<![\\d.])${n.includes(".") ? `${n.replace(".", "\\.")}0*` : `${n}(?:\\.0+)?`}(?!\\.?\\d)`));
  const exact = (i: number) => { const text = `${ix.rows[i]![1]} ${ix.rows[i]![2]}`.replace(/(\d),(?=\d{3})/g, "$1"); return has.every((r) => r.test(text)); };
  const first = hits.filter(exact);
  if (!first.length || first.length === hits.length) return hits;
  const in1 = new Set(first);
  return [...first, ...hits.filter((i) => !in1.has(i))];
}

/** "over under", "nba o/u": a game's total. Looked for as words, "o" and "u" began something in most titles (the Super Bowl led "nba o/u"), and "over" is in the
 *  title of every "Above 3.3%" too (Jan 2). With a number after it ("over under 220") it is that line: totalHits. Not "ou": Oklahoma. */
const OVER_UNDER = /(^|\s)(?:o\/us?|overs?(?:\/| ?- ?| (?:and |or )?)unders?)(?=\s|$)(?!\s*\d)/gi;
const ALIAS = new RegExp(`\\b(${Object.keys(TEXT_ALIASES).sort((a, b) => b.length - a.length).join("|")})\\b`, "g");

/** American odds: "+200", "-150". */
const ODDS = /(?:^|\s)[+\-−]\d{3,5}(?=\s|$)/;

/** "chiefs ml": the bet on who wins is a game market, which only its ticker says (KXNFLGAME). */
const WINNER = /^(?:ml|moneylines?)$/, MONEYLINE = /\b(?:ml|moneylines?)\b/i;

/** The search on All bets looks for every word typed. When nothing has them all, it looks again for what was meant, as the other searches do: the
 *  words that name no bet are left out ("will the chiefs win" found no Kalshi bet, Dec 26) and short names are written out ("philly").
 *  undefined = nothing to change, or nothing left to look for. */
export function asMeant(q: string): string[] | undefined {
  const typed = tokens(q), meant = tokens(q.toLowerCase().replace(MONEY_WAY, "").replace(ALIAS, (w) => TEXT_ALIASES[w]!)).filter((w) => !STOP.has(w)).map((w) => (WINNER.test(w) ? "game" : w));
  return meant.length && meant.join(" ") !== typed.join(" ") ? meant : undefined;
}

/** What else the search says beside names: a day, a sport, a kind of bet ("chiefs tonight", "nfl spreads", "football"). The other searches read these
 *  words; here they were looked for in the titles and found nothing (Dec 26). So do a chance, price or payout ("long shots", "pays 3x") and
 *  "favorites"/"underdogs", about the price this list shows: the one to buy Yes. undefined = none of them, or a return or a side, which it doesn't know.
 *  `list`: nothing but how a list is asked for, "best bets", "biggest payout", "closing soon" (Dec 30: each found no Kalshi bet). "Good" is such a word, "15% return" is not. */
interface Read { words: string[]; topics?: string[]; types?: MarketType[]; when?: { from: number; to: number }; chance?: [number, number]; pays?: [number, number]; odds?: "favorite" | "underdog"; list?: boolean }
const LIST = /\b(?:bets?|picks?|markets?|games?)\b/i;
function asRead(q: string, now: number, tz = "America/New_York"): Read | undefined {
  const p = parse(q, { now: now * 1000, tz });
  const odds = p.side === "favorite" || p.side === "underdog" ? p.side : undefined, chance = p.chance ?? p.price;
  const list = !p.text.length && (!!p.sort || p.roiMin !== undefined || (!p.chips.length && LIST.test(q)));
  if (p.chips.some((x) => x.kind === "return" && /\d/.test(x.raw)) || (p.side && !odds) || (odds && p.marketTypes?.some((x) => x !== "moneyline")) || !(p.closes || p.topics || p.marketTypes || p.periods || chance || p.pays || odds || p.sort || p.roiMin !== undefined || list)) return undefined;
  return { list, chance, pays: p.pays, odds, words: tokens([...p.text, ...(p.periods ?? [])].join(" ")), topics: p.topics, types: odds ? ["moneyline"] : p.marketTypes, when: p.closes };   // "1H" is in the ticker (KXNFL1HWINNER)
}
/** Is a row of that kind, on that day? A game's day is its start: Kalshi closes it days later. */
const fits = (t: Tuple, r: Read, mult?: number): boolean => {
  if (r.chance || r.pays) {
    const ask = t[6] === null ? null : t[6] / 100, pays = kalshiPays(ask, mult);
    if (ask === null || pays === null) return false;   // nobody is selling
    if (r.chance && (ask < r.chance[0] || ask > r.chance[1])) return false;
    if (r.pays && (pays < r.pays[0] || pays > r.pays[1])) return false;
  }
  const at = (t[10] ?? t[9] ?? Infinity) * 1000;
  return (!r.when || (at >= r.when.from && at <= r.when.to)) && (!r.topics || r.topics.some((id) => inTopic(t[3], id)))
    && (!r.types || kalshiBetTypes({ kalshi_ticker: t[0], question: t[1] }).some((k) => r.types!.includes(k)));
};

/** Of the bets on who wins, each game's favorite (the one that costs most) or the rest of its teams. A draw is neither, and only a game has them. */
function byOdds(rows: readonly Tuple[], hits: number[], odds: "favorite" | "underdog"): number[] {
  const game = (t: Tuple) => t[0].slice(0, t[0].lastIndexOf("-")), top = new Map<string, number>();
  const teams = hits.filter((i) => rows[i]![6] !== null && rows[i]![10] != null && !/^(tie|draw)$/i.test(rows[i]![2]));
  for (const i of teams) top.set(game(rows[i]!), Math.max(top.get(game(rows[i]!)) ?? 0, rows[i]![6]!));
  return teams.filter((i) => (rows[i]![6] === top.get(game(rows[i]!))) === (odds === "favorite"));
}

/** Is a bet still on the list: not closed, and its game not started (Kismet lists bets before the game only). `now`: unix s. */
const listed = (t: Tuple, now: number) => !(t[9] !== null && t[9] <= now) && !(t[10] != null && t[10] <= now);
/** How many bets All bets lists with no search and no filter. */
export const countListed = (ix: KalshiIndex, now = Date.now() / 1000): number => ix.rows.reduce((n, t) => n + (listed(t, now) ? 1 : 0), 0);

/** A search's bets in order, kept for half a minute as Today's are (lib/data/respond.ts pageCache): "Show more" and everybody else with the same search went
 *  through all 160,000 bets again for each page, 0.6 s for "big payout" (Jan 1). Short, because a game that starts drops out. Prices are added after. */
const KEPT_S = 30, KEPT_MAX = 16;
interface Found { at: number; hits: readonly number[]; counts?: TopicCounts }
const searches = new WeakMap<KalshiIndex, Map<string, Found>>();
function foundFor(ix: KalshiIndex, query: KalshiQuery, now: number): Found {
  const key = JSON.stringify(query, (k, v) => (k === "page" || k === "page_size" ? undefined : v));
  let kept = searches.get(ix);
  if (!kept) searches.set(ix, (kept = new Map()));
  const had = kept.get(key);
  if (had && now >= had.at && now - had.at < KEPT_S) return had;
  const hits = inOrder(ix, hitsOf(ix, query, now), query.q);
  const found: Found = { at: now, hits, counts: query.counts ? topicCounts(ix, query.topics?.length || query.categories?.length ? hitsOf(ix, { ...query, topics: undefined, categories: undefined }, now) : hits) : undefined };
  kept.delete(key);
  if (kept.size >= KEPT_MAX) kept.delete(kept.keys().next().value!);   // the oldest
  kept.set(key, found);
  return found;
}

/** Rows whose title, label or ticker contain every word of q, in the topics asked for (OR within topics and
 *  categories, AND between them and with q), biggest volume first. `now` (unix s) hides markets that already closed or whose game started. */
export function searchKalshi(ix: KalshiIndex, query: KalshiQuery, now = Date.now() / 1000): KalshiPage {
  const { hits, counts } = foundFor(ix, query, now);
  const size = Math.min(Math.max(1, query.page_size), KALSHI_PAGE_MAX);
  const pages = Math.max(1, Math.ceil(hits.length / size));
  const page = Math.min(Math.max(1, query.page), pages);
  return { total: hits.length, page, page_size: size, pages, rows: hits.slice((page - 1) * size, page * size).map((i) => rowOf(ix.rows[i]!, feeMultOf(ix, ix.rows[i]!))),
    ...(counts ? { topic_counts: counts } : {}) };
}

/** "nba biggest payout", "nfl closing soon", "safest bets": the bets found, in the order typed (Dec 30: the most traded stayed first). Bets nobody sells go last. */
function inOrder(ix: KalshiIndex, hits: number[], q?: string): number[] {
  const sort = q ? parse(q).sort : undefined;
  if (!sort || !["pays", "win_prob", "closes"].includes(sort.key)) return hits;   // the most traded come first as they are
  const value = (i: number): number | null => { const t = ix.rows[i]!; return sort.key === "closes" ? t[10] ?? t[9] : sort.key === "win_prob" ? t[6] : kalshiPays(t[6] === null ? null : t[6] / 100, feeMultOf(ix, t)); };
  const at = new Map(hits.map((i) => [i, value(i)])), way = sort.dir === "asc" ? 1 : -1;
  return [...hits].sort((a, b) => { const x = at.get(a) ?? null, y = at.get(b) ?? null; return x === null || y === null ? Number(x === null) - Number(y === null) : (x - y) * way; });
}

/** What each topic would leave with the rest of the search as it is (a topic already picked doesn't cut the others' counts). */
function topicCounts(ix: KalshiIndex, hits: readonly number[]): TopicCounts {
  const by = new Map<string, number>(), out: TopicCounts = { categories: {}, topics: {} };
  for (const i of hits) { const t = ix.rows[i]![3]; by.set(t, (by.get(t) ?? 0) + 1); }
  for (const [topic, n] of by) {
    const parts = topic.split(".");
    for (let k = 1; k <= parts.length; k++) {
      const id = parts.slice(0, k).join("."), into = k === 1 ? out.categories : out.topics;
      into[id] = (into[id] ?? 0) + n;
    }
  }
  return out;
}

/** The rows a search finds, in the order they are shown. A spread typed ("jets -6.5", "jets by 7") starts with the bets it means, the nearest line
 *  first: the most traded came first, so it led with New England's, and "jets -7" with who wins (Dec 27). */
function hitsOf(ix: KalshiIndex, query: KalshiQuery, now: number): number[] {
  if (query.q) query = { ...query, q: plainLines(leagueTitle(query.q)) };
  const hits = wordHits(ix, query.q ? { ...query, q: query.q.replace(OVER_UNDER, "$1totals") } : query, now);
  let lead = query.q ? spreadHits(ix, query, query.q, now) : [];
  if (!lead.length && query.q) lead = totalHits(ix, query, query.q, hits, now);
  if (!lead.length && query.q) lead = winnerHits(ix, query, query.q, hits, now);
  if (!lead.length && query.q) lead = nearPrice(ix, query, query.q, hits, now);
  if (!lead.length) {
    if (hits.length || !query.q) return hits;
    const several = severalHits(ix, query, query.q, now);
    if (several.length) return several;
    const right = respelled(ix, query.q, now, query.tz);
    if (right) return hitsOf(ix, { ...query, q: right }, now);
    const bare = priceAsked(query.q) ? undefined : withoutNumber(query.q, query.tz, now * 1000);   // "cavaliers by 10" before their spreads are open: their games. A price far from any stays nothing (nearPrice)
    return bare ? hitsOf(ix, { ...query, q: bare }, now) : hits;
  }
  if (covered(query.q!)) return lead;   // one team's: the other's are not it
  const led = new Set(lead);
  return [...lead, ...hits.filter((i) => !led.has(i))];
}

/** "chiefs cowboys", "chiefs and lakers": no bet has both, so each one's, in turns (found nothing, Dec 27). */
function severalHits(ix: KalshiIndex, query: KalshiQuery, q: string, now: number): number[] {
  const several = severalAsked(q);
  const each = several && eachOf(several.parts, (p) => {
    const team = winnerHits(ix, query, `${p} ml`, wordHits(ix, { ...query, q: `${p} ml` }, now), now);
    return several.teams && !team.length ? [] : [...new Set([...team, ...hitsOf(ix, { ...query, q: p }, now)])];
  }, several.any);
  return each ? [...new Set(inTurns(each))] : [];
}

/** "steelers cover", "will the steelers cover the spread" (found nothing, Dec 27). */
const COVER = /^(.+?)\s+(?:(?:will not|won[’']?t|not|doesn[’']?t|don[’']?t|can[’']?t)\s+)?(?:(?:will|to)\s+)?covers?(?:\s+the\s+spread)?$/i;
const covered = (q: string) => COVER.exec(q.replace(/[?!.]+$/, "").trim());

/** The words of all titles, labels and nicknames, with how many bets have each. Made at the first search that finds nothing, kept with the index. */
const vocabularies = new WeakMap<KalshiIndex, Map<string, number>>();
function vocabulary(ix: KalshiIndex): Map<string, number> {
  let all = vocabularies.get(ix);
  if (all) return all;
  const texts = new Map<string, number>(), add = (t: string) => { texts.set(t, (texts.get(t) ?? 0) + 1); };
  for (const [i, t] of ix.rows.entries()) { add(t[1]); add(t[2].split(":")[0]!); for (const n of ix.words(i).nick) add(n); }   // "LeBron James: 25+": one name for all its lines
  vocabularies.set(ix, (all = new Map()));
  for (const [text, n] of texts) for (const w of fold(text).split(/[^a-z]+/)) if (w.length > 3) all.set(w, (all.get(w) ?? 0) + n);
  return all;
}

/** `q` with the names that are in no bet put right, as the other searches do ("cheifs", "patroits": nothing with Kalshi picked, Dec 27): two letters
 *  swapped, else a letter or two off, the commonest name first. undefined = nothing to put right, or a word that can't be. */
function respelled(ix: KalshiIndex, q: string, now: number, tz?: string): string | undefined {
  const words = [...new Set(tokens(parse(q, { now: now * 1000, tz }).text.join(" ")))].filter((w) => typo(w) > 0 && !/^covers?$/.test(w));
  if (!words.length) return undefined;
  const known = [...vocabulary(ix)];
  let out = fold(q), changed = false;
  for (const w of words.slice(0, 6)) {
    if (known.some(([k]) => k.startsWith(w))) continue;
    const swapped = new Set(swaps(w));
    let best: { k: string; d: number; n: number } | undefined;
    for (const [k, n] of known) {
      const d = swapped.has(k) ? 0 : distance(w, k, typo(w));
      if (d <= typo(w) && (!best || d < best.d || (d === best.d && n > best.n))) best = { k, d, n };
    }
    if (!best) return undefined;
    out = out.replace(new RegExp(`\\b${w}\\b`, "g"), best.k);
    changed = true;
  }
  return changed && out !== fold(q) ? out : undefined;
}

function spreadHits(ix: KalshiIndex, query: KalshiQuery, q: string, now: number): number[] {
  const cover = covered(q);   // no line named: the team's spreads, the main one (nearest even) first
  const ask = spreadAsked(cover ? `${cover[1]} -1` : q, (s) => parse(s, { now: now * 1000, tz: query.tz }));
  if (ask?.near === undefined) return [];
  const found: { i: number; off: number }[] = [];
  for (const i of wordHits(ix, { ...query, q: `${ask.rest} spread` }, now)) {
    const t = ix.rows[i]!, off = spreadOff({ kalshi_ticker: t[0], question: t[1] }, t[2], ask);
    if (off === "either") return [];
    if (off !== undefined) found.push({ i, off: cover ? Math.abs((t[6] ?? 100) - 50) : off });
  }
  return found.sort((a, b) => a.off - b.off).map((x) => x.i);
}

/** "bitcoin 92000", "sp500 6850" with no bet at that number found nothing, though Kalshi has one a step away (Dec 27): the nearest, within a tenth, the
 *  soonest to close first among those as near. */
function nearPrice(ix: KalshiIndex, query: KalshiQuery, q: string, hits: readonly number[], now: number): number[] {
  const ask = priceAsked(q);
  if (!ask || (hits.length && !ask.way) || !tokens(ask.rest).some((w) => /[a-z]{2}/.test(w) && !STOP.has(w))) return [];
  const found: { i: number; off: number }[] = [];
  for (const i of hits.length ? hits : wordHits(ix, { ...query, q: ask.rest }, now)) {
    const off = priceOff(ix.rows[i]![2], ask);
    if (off === 0 && hits.length) return [];   // Kalshi has that very number, and the words found it
    if (off !== undefined) found.push({ i, off });
  }
  return found.sort((a, b) => a.off - b.off || (ix.rows[a.i]![9] ?? Infinity) - (ix.rows[b.i]![9] ?? Infinity)).map((x) => x.i);
}

/** The team to win a search names, its next game first. "lakers over celtics" led with players' points and "chelsea to win" with Arsenal (Dec 27). */
function winnerHits(ix: KalshiIndex, query: KalshiQuery, q: string, hits: readonly number[], now: number): number[] {
  const ask = winnerAsked(q, (s) => parse(s, { now: now * 1000, tz: query.tz }));
  if (!ask || ask.cover) return [];
  const from = (list: readonly number[]): number[] | undefined => {
    const out: number[] = [];
    for (const i of list) {
      if (ix.rows[i]![10] == null) continue;
      const is = winnerIs({ kalshi_ticker: ix.rows[i]![0], question: ix.rows[i]![1] }, ix.rows[i]![2], ask);
      if (is === "unclear") return undefined;
      if (is) out.push(i);
    }
    return out;
  };
  const had = from(hits);
  return ((had && !had.length ? from(wordHits(ix, { ...query, q: ask.rest.trim() }, now)) : had) ?? []).sort((a, b) => ix.rows[a]![10]! - ix.rows[b]![10]!);
}

/** The totals a search means. "chiefs broncos over" led with players' yards and spreads ("wins by over 6.5"), "chiefs over 45" with who wins, and
 *  "mahomes 260 yards" found nothing, as Kalshi has 250 and 275 (Dec 27). With no line named: the next game's totals, the main one (nearest even) first. */
function totalHits(ix: KalshiIndex, query: KalshiQuery, q: string, hits: readonly number[], now: number): number[] {
  const read = (s: string) => parse(s, { now: now * 1000, tz: query.tz }), bet = (i: number) => ({ kalshi_ticker: ix.rows[i]![0], question: ix.rows[i]![1] });
  type Found = { i: number; off: number; total: boolean };
  // the words often found them already, further down: a second search only when they didn't
  const pick = (of: (i: number) => Found | undefined, again: string): Found[] => {
    const from = (list: readonly number[]) => list.flatMap((i) => ((ix.rows[i]![10] != null || SEASON_WINS_SERIES.test(ix.rows[i]![4])) && of(i)) || []);
    const had = from(hits);
    return had.length ? had : from(wordHits(ix, { ...query, q: again }, now));
  };
  const plain = seasonWins(q.replace(/[?!.]+$/, "").trim()), rest = justTotal(q, read);
  if (rest) {
    return pick((i) => (isGameTotal(bet(i)) ? { i, off: Math.abs((ix.rows[i]![6] ?? 100) - 50), total: true } : undefined), `${rest} total`)
      .sort((a, b) => ix.rows[a.i]![10]! - ix.rows[b.i]![10]! || a.off - b.off).map((x) => x.i);   // the team's next game first
  }
  const ask = totalAsked(plain, read);
  if (!ask || (!ask.way && hits.length) || read(plain).closes) return [];   // a number alone may be anything ("jan 9"): only when the words found nothing
  const near = pick((i) => { if (ask.league && !isGameTotal(bet(i))) return undefined; const off = totalOff(bet(i), ix.rows[i]![2], ask); return off === undefined ? undefined : { i, off, total: isGameTotal(bet(i)) }; }, ask.rest.replace(/\b(?:over|under)\b/gi, " ").trim());
  const held = new Set(hits);
  return near.some((x) => !x.off && held.has(x.i)) ? [] : near.sort(byTotal).map((x) => x.i);   // Kalshi has that very line, and the words found it
}

function wordHits(ix: KalshiIndex, query: KalshiQuery, now: number): number[] {
  let words = query.q ? [...new Set(tokens(query.q))] : [];
  if (words.length > 2 && !words.includes("t")) words = words.filter((w) => w !== "at");   // "chiefs at broncos" led with a player's "ATD" (Dec 27); not AT&T
  // the first way of reading the search that finds something; a word found only inside another one is the last
  const as = (w: string[] | undefined, r?: Read) => (w ? matches(ix, query, w, now, r).hits : []);
  const typed = matches(ix, query, words, now);
  const said = query.q ? asRead(query.q, now, query.tz) : undefined;
  // nothing but a day ("jan 1", "nfl 1/3") is that day's bets, not every title that says "before Jan 1"
  // and nothing but odds ("+200", "-150") is the bets that pay about that: 200 was looked for in the titles and led with "$200,000 or above" (Dec 27)
  // "bitcoin this month": the bets whose title says so, if there are any, as on Today (lib/filters/apply.ts)
  const titled = !!said?.topics && typed.hits.length > 0 && /\b(?:this|next) (?:month|year)\b/i.test(query.q!);
  let hits = said && !titled && !said.words.length && (said.when || (said.pays && ODDS.test(query.q!))) ? as([], said) : [];
  if (!hits.length) hits = typed.hits;
  // "safe bets", "likely winners": a price and no name. Without its "bets", "safe" was looked for as a name and found Safe Superintelligence (Dec 26).
  const priceOnly = !!said && !said.words.length && !!(said.chance || said.pays || said.odds || said.list);
  if (!hits.length && !priceOnly) hits = as(asMeant(query.q ?? ""));
  const read = hits.length ? undefined : said;
  if (read) hits = as(read.words, read);
  // "nba mvp winner": a prize is no game, so "winner" asked for nothing there is
  if (read && !hits.length && !read.odds && read.types?.join() === "moneyline" && read.words.length) hits = as(read.words, { ...read, types: undefined });
  // only other words for the same thing: "will the government shut down", "nfl champion"
  if (!hits.length && !said && query.q) {
    const p = parse(query.q, { now: now * 1000, tz: query.tz });
    if (p.text.length && p.chips.every((c) => c.kind === "text")) hits = as(tokens(p.text.join(" ")));
  }
  if (!hits.length) hits = as(singular(words));
  if (!hits.length) hits = typed.inside;
  // "ev share over 20%", "fed funds under 3.25": the title says "Above"
  const wayless = words.filter((w) => !/^(?:over|under|above|below)$/.test(w));
  if (!hits.length && wayless.length > 1 && wayless.length < words.length) hits = as(wayless);
  // "blazers wizards over 224.5" with no bet at that number: that game's bets, not nothing
  const lineless = !hits.length && query.q ? query.q.replace(LINES, " ").trim() : "";
  if (lineless && lineless !== query.q?.trim() && tokens(lineless).some((w) => w.length > 1 && !STOP.has(w))) return wordHits(ix, { ...query, q: lineless }, now);
  const f = query.filter;
  if (f && kalshiFiltered(f)) hits = hits.filter((i) => { const t = ix.rows[i]!; return kalshiKeeps({ ticker: t[0], topic: t[3], ask_cents: t[6], closes_at: t[9], starts_at: t[10] ?? null, fee_mult: feeMultOf(ix, t) }, f, now); });
  // "chiefs ml" is who wins the game: the Super Bowl's winner, more traded, came first (Dec 27)
  if (MONEYLINE.test(query.q ?? "")) {
    const games = hits.filter((i) => kalshiSearchRank({ kalshi_ticker: ix.rows[i]![0], question: ix.rows[i]![1] }) === 2);
    if (games.length) hits = games;
  }
  // "nfl mvp", "super bowl": the likeliest name first, not the most traded. By what buyers offer: a name nobody wants can be on sale at 99%
  if (words.length && !said?.odds) hits = likeliestFirst(hits, (i) => { const t = ix.rows[i]!; return isNamedAnswer(t[0], t[2]) ? questionOf(t[0]) : undefined; }, (i) => ix.rows[i]![5] ?? 0);
  const named = wholeFirst(ix, hits, words), theirs = new Set(named.filter((i) => nicknamed(ix.rows[i]![0], words)));
  const order = theirs.size && theirs.size < named.length ? [...theirs, ...named.filter((i) => !theirs.has(i))] : named;
  // "penn" began with Penn St., "unc" with UNC Asheville (Jan 2), as on Today
  const other = query.q ? otherSchool(query.q) : undefined, last = new Set(other ? order.filter((i) => { const t = ix.rows[i]!; return other({ niche: t[3].split(".")[1] ?? "", event: t[1] }); }) : []);
  return last.size ? [...order.filter((i) => !last.has(i)), ...last] : order;
}

/** The rows that have a word's letters anywhere, in order: the only ones `wordIn` and a nickname can match. One search looks through the list up to ten
 *  times with the same words when it finds little, and each letter typed asks again; going through all 160,000 bets each time took 0.7 s (Jan 1).
 *  Read from the letters before it when those were asked for ("celt" is only where "cel" is). The last 40 words are kept, with the index. */
const KEPT_WORDS = 40;
const withLetters = new WeakMap<KalshiIndex, Map<string, readonly number[]>>();
function rowsWith(ix: KalshiIndex, words: readonly string[]): readonly number[] {
  let kept = withLetters.get(ix);
  if (!kept) withLetters.set(ix, (kept = new Map()));
  let best: { w: string; rows: readonly number[]; whole: boolean } | undefined;
  for (const w of words) {
    for (let n = w.length; n > 0; n--) {
      const rows = kept.get(w.slice(0, n));
      if (!rows) continue;
      if (!best || rows.length < best.rows.length) best = { w, rows, whole: n === w.length };
      break;
    }
  }
  const w = best?.w ?? words.reduce((a, b) => (b.length > a.length ? b : a));   // the longest is likely the rarest
  let rows = best?.rows;
  if (!best?.whole) {
    const out: number[] = [], has = (i: number) => { const { hay, nick } = ix.words(i); if (hay.includes(w) || nick.some((n) => n.startsWith(w))) out.push(i); };
    if (rows) for (const i of rows) has(i);
    else for (let i = 0; i < ix.rows.length; i++) has(i);
    rows = out;
  }
  kept.delete(w);
  if (kept.size >= KEPT_WORDS) kept.delete(kept.keys().next().value!);   // the one asked for longest ago
  kept.set(w, rows!);
  return rows!;
}

function matches(ix: KalshiIndex, query: KalshiQuery, words: string[], now: number, read?: Read): { hits: number[]; inside: number[] } {
  const topics = query.topics?.length ? query.topics : undefined;
  const cats = query.categories?.length ? query.categories : undefined;
  const hits: number[] = [], inside: number[] = [];   // inside: some word is only in the middle of another
  const some = words.length ? rowsWith(ix, words) : undefined, misses = words.length && query.q ? missesSchool(query.q) : undefined;
  for (let k = 0, n = (some ?? ix.rows).length; k < n; k++) {
    const i = some ? some[k]! : k, t = ix.rows[i]!;
    if (!listed(t, now)) continue;
    if (topics && !topics.some((id) => inTopic(t[3], id))) continue;
    if (cats && !cats.some((id) => inTopic(t[3], id))) continue;
    if (read && !fits(t, read, feeMultOf(ix, t))) continue;
    if (misses && t[0].startsWith("KXNCAA") && misses(`${t[1]} | ${t[2]}`)) continue;
    if (words.length) {
      const { hay, nick } = ix.words(i);
      let least = 2;
      for (const w of words) {
        const has = wordIn(hay, w);
        if (has < least && !nick.some((n) => (WHOLE.has(w) ? n === w : n.startsWith(w)))) least = has;
        if (!least) break;
      }
      if (!least) continue;
      if (least === 1) { inside.push(i); continue; }
    }
    hits.push(i);
  }
  return { hits: read?.odds ? byOdds(ix.rows, hits, read.odds) : hits, inside };
}
