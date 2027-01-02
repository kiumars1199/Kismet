// Server-side filtering, sorting, grouping and facets (docs/04 § Server filtering).
// Missing fields (volume_24h, created_at, competitive, ...) count as "no value": a min/max filter on them
// excludes the row and sorting puts them last in either direction. Values are never invented.
import { PART_WINNER } from "@/lib/partWinner";
import { cityPlace, clubWins, TEAM_CITY } from "@/lib/search/leads";
import { edgeAtShownPrice, ladder, ladderOn } from "@/lib/data/edge";
import type { Store } from "@/lib/data/store";
import { parse, toFilterState, type Chip, type ParsedQuery } from "@/lib/search/parse";
import { isKalshiWinner, kalshiBetTypes } from "@/lib/kalshiGame";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import { TAXONOMY, topicsOf } from "@/lib/taxonomy";
import type { Execution, Market, Side, StoreMarket } from "@/lib/types";
import { tierOf, type FilterState, type SortKey } from "./state";
import { PAYS_BANDS, band, paysBand } from "./bands";
export { PAYS_BANDS, paysBand };   // T-295: moved to ./bands (light, for the bet cards)
import type { SideTyped } from "./sideTyped";   // the type only: pages import this file, and the reader of typed bets is the server's
import { onUs, usActive, usRoi } from "./us";
import { quotePays, rangePays } from "@/lib/betFigures";
import { RANGES, chanceP } from "@/lib/ice-home";
import { collapseNumbered, honestBetOk, honestList, honestSide, ladderKey, ladderNumbers } from "@/lib/data/honest";

export const GROUP_ROWS = 4;
export interface UserCtx { watchlist: Set<string>; favoriteTopics: string[] }
export interface Row { market: StoreMarket; side: Side; moreInEvent?: number; next?: { market: StoreMarket; side: Side } }   // moreInEvent: Best bets only (T-cov3, lib/data/edge.ts ladder)
export interface Group {
  event_id: string; event: string; slug: string;
  closes_at: number;        // earliest close among member rows
  flagged: number;          // member rows that are flags
  size: number;             // matching rows in the group (rows below are cut to GROUP_ROWS)
  best: Row;                // first row = best by the current sort
  rows: Row[];
}
export type Counts = Record<string, number>;
export interface Facets {
  categories: Counts; topics: Counts; market_types: Counts; periods: Counts; verdicts: Counts;
  // Simple-filter pills (docs/13 §2), each counted with every filter but its own:
  pays: Counts;             // PAYS_BANDS keys + "any"
  chance: Counts;           // CHANCE_BANDS keys + "any" (the 40% floor is part of the chance filter)
  roi: Counts;              // rows with return >= 5 / 10 / 20 % + "any"
  closes_h: number[];       // rows by whole hours to close: [i] = ceil(hours) == i (0..168), [169] = later
}

/** docs/13 §2 chance choices: [key, label, min, max]. */
export const CHANCE_BANDS: [string, string, number, number][] = [
  ["likely", "Likely (80%+)", 0.8, 1], ["leans", "Leans your way (55–80%)", 0.55, 0.8],
  ["coin", "Coin flip (40–55%)", 0.4, 0.55], ["long", "Long shot (under 40%)", 0, 0.4],
];
/** backtest.json by_pays key for a side: ask 0.10 → "10x+". */
export interface Page {
  total: number;            // matching rows
  total_groups?: number;    // matching event groups (when grouped)
  page: number; page_size: number;
  pages: number;            // page count for this filter
  // Flat: rows[(page-1)*page_size ...]. Grouped: page_size = event groups per page (max 50), each cut to
  // GROUP_ROWS rows (Group.size is the full count), so a page holds <= 200 rows.
  rows: Row[];              // rows on this page (grouped: the page's groups flattened, best first)
  groups?: Group[];
  facets: Facets;           // counts for the current filter minus that facet
  search?: { chips: Chip[]; relaxed?: string };   // how q was understood; relaxed = honest fallback note (docs/13)
  parsed?: ParsedQuery;     // server only (marketsPage strips it)
}

/** Request-time clock (unix s) for the closed-market filter. DATA_CLOCK=scan (unit and e2e runs on the fixtures)
 *  pins it to the scan time, so fixture markets don't close as the calendar moves on. */
export const nowFor = (store: Pick<Store, "meta">): number =>
  process.env.DATA_CLOCK === "scan" ? store.meta.scanned_at : Date.now() / 1000;
/** Markets still open at `now`: one whose closes_at has passed is never listed or offered as a bet. */
export const openOnly = <T extends { closes_at: number }>(list: T[], now: number): T[] => list.filter((m) => m.closes_at > now);

/** "tonight" and "sunday" for a search that sends no time zone (Check a bet): US games run past midnight UTC, so a UTC day missed Sunday night's. */
const US_EAST = "America/New_York";

const OR_DRAW = /\bor (?:to )?(?:draws?|ties?)\b|\bdouble chance\b|\bnot (?:to )?(?:win|lose|beat)\b|^not (?!to\b|a\b)/i, OR_DRAW_WORDS = /^(?:draws?|ties?|double|chance|not)$/i;
interface SearchPlan { f: FilterState; hits: Map<string, number> | null; parsed: ParsedQuery | null; relevance: boolean }

/**
 * q → filters + text hits (docs/13). A pasted URL/slug matches its event. Otherwise q is parsed; filter words merge
 * into FilterState (explicit filters win) and the leftover text goes to the index. With text and the default sort,
 * rows rank by relevance; a typed sort word ("soonest") or a chosen sort wins.
 */
function planSearch(store: Store, f: FilterState, parsed?: ParsedQuery): SearchPlan {
  const q = f.q ?? "";
  const direct = parsed ? null : store.search.slug(q);
  if (direct) return { f, hits: direct, parsed: null, relevance: false };
  const ctx = { cities: store.search.cities, tz: f.tz ?? US_EAST, now: Date.now() };
  let p = parsed ?? parse(q, ctx);
  // "arsenal win or draw", "arsenal not to win": the other team's win is that bet, and its title has no such word. The words found only
  // "Will Arsenal vs. Brentford end in a draw? No", which a Brentford win pays as well (Dec 31). Which side: lib/check/winner.ts
  if (OR_DRAW.test(q)) { const team = p.text.filter((w) => !OR_DRAW_WORDS.test(w)); if (team.length) p = { ...p, text: team }; }
  let hits = p.text.length ? store.search.find(p.text.join(" ")) : null;
  // "temperature dec 27": a bet with the date in its title is about that day, whenever it closes. "chiefs jan 4": no title says it, so it is the day.
  // "jan 1 games", "new years eve games", "week 18" are games: the words alone found the weather, snow and "$1,800" (Dec 31)
  if (!parsed && p.closes && (p.text.length || p.topics) && !p.chips.some((x) => /^(?:games?|matches|(?:week|wk)\s*\d+)$/i.test(x.raw.trim()))) {
    const w = parse(q, { ...ctx, asWords: true }), found = w.text.length > p.text.length ? store.search.find(w.text.join(" ")) : null;
    if (found?.size && anyAsked(store, found, w)) [p, hits] = [w, found];
  }
  // "mcdavid goals" asked for soccer bets on McDavid, "europa league winner" for League of Legends ones, "nba mvp winner" for games (Dec 26).
  // When no bet the words find is of the topic or the kind asked for, the topic's word is taken as part of the name, then "winner" is let go.
  if (hits && !anyAsked(store, hits, p)) {
    const names = p.topics ? parse(q, { ...ctx, asNames: true }) : p, typed = p.text.join(" "), named = names.text.join(" ");
    const byName = named === typed ? hits : store.search.find(named);
    for (const x of new Set([names, anyKind(p), anyKind(names)])) {
      const found = x.text.join(" ") === typed ? hits : byName;
      if (!found?.size || !anyAsked(store, found, x)) continue;
      [p, hits] = [x, found];
      break;
    }
  }
  const defaultSort = f.sort.key === "roi" && f.sort.dir === "desc";
  return { f: toFilterState(p, f, store.meta.scanned_at * 1000), hits, parsed: p, relevance: !!hits && !p.sort && defaultSort };
}

/** Is a bet the words found also of the topic and the kind of bet the search names? */
function anyAsked(store: Store, hits: Map<string, number>, { topics, marketTypes, periods }: ParsedQuery): boolean {
  if (!topics && !marketTypes) return hits.size > 0;
  for (const id of hits.keys()) {
    const m = store.byId.get(id);
    if (!m) continue;
    const on = topics && topicsOf(m);
    if ((!on || topics.some((t) => on.has(t))) && ofType(m, marketTypes, periods)) return true;
  }
  return false;
}
/** The same search without "winner", "to win", "moneyline": a prize has no such bet. A spread or a total stays asked for. */
const anyKind = (p: ParsedQuery): ParsedQuery =>
  p.marketTypes?.join() === "moneyline" ? { ...p, marketTypes: undefined, chips: p.chips.filter((c) => c.kind !== "type") } : p;
/** Is `m` one of these kinds of bet? Every Kalshi bet's market_type is "yes/no": its series and title say more (lib/kalshiGame.ts). */
/** Every kind a bet is found under. Kalshi's bets on one game in one series are all the same kind, so it is worked out once for them (`seen`). */
function typesOf(m: StoreMarket, seen?: Map<string, readonly Market["market_type"][]>): readonly Market["market_type"][] {
  if (!m.id.startsWith(KALSHI_ID_PREFIX)) return [m.market_type];
  let t = seen?.get(m.event_id);
  if (!t) { t = kalshiBetTypes(m); seen?.set(m.event_id, t); }
  return t;
}
const ofType = (m: StoreMarket, types: FilterState["market_types"], periods?: FilterState["periods"]): boolean =>
  m.id.startsWith(KALSHI_ID_PREFIX) && types ? kalshiBetTypes(m).some((k) => types.includes(k)) : inSet(m.market_type, types) || (!!periods && !!types?.includes("moneyline") && PART_WINNER.test(m.question));   // who wins a half is a "prop" there

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const gte = (x: number | null | undefined, min?: number) => min === undefined || (num(x) && x >= min);
const lte = (x: number | null | undefined, max?: number) => max === undefined || (num(x) && x <= max);
const below = (x: number | null | undefined, max?: number) => max === undefined || (num(x) && x < max);   // pays bands are [min, max)
const inSet = <T>(x: T, set?: readonly T[]) => !set || set.includes(x);

export function pickSide(m: StoreMarket, side: FilterState["side"]): Side | undefined {
  const [a, b] = m.sides;
  switch (side) {
    case "best": return m.best;
    case "yes": return a;
    case "no": return b;
    case "favorite": return a && b ? (b.mid > a.mid ? b : a) : a;
    case "underdog": return a && b ? (b.mid < a.mid ? b : a.mid < b.mid ? a : b) : a;
  }
}

/** Payout multiplier per $1 staked, before fee (docs/13): 1 / ask. */
export const paysOf = (s: Pick<Side, "ask">) => (s.ask > 0 ? 1 / s.ask : null);

/** QA-A #69: what "Biggest payout" sorts by: what $1 really returns after the fee, 1 / (ask + fee), the same after-fee
 *  multiplier the cards show (lib/betQuote.ts `pays`, lane B; repoint here once it lands). */
export const sortPays = (s: Pick<Side, "ask" | "fee">) => (s.ask > 0 ? 1 / (s.ask + (s.fee ?? 0)) : null);

/** Asking for long shots (pays >= 2x, price <= 40¢, chance <= 40%) lifts the default 40% floor (docs/13 § Matching). */
export const liftsFloor = (f: FilterState) =>
  (f.pays_min ?? 0) >= 2 || (f.price_max ?? 1) <= 0.4 || (f.win_prob_max ?? 1) <= 0.4;

/** Side-level filters; the 40% win-chance floor applies unless win_prob_min is set (wp=0 turns it off) or lifted. */
export function sideOk(s: Side, f: FilterState): boolean {
  const pays = paysOf(s);
  return gte(s.ask, f.price_min) && lte(s.ask, f.price_max) &&
    gte(pays, f.pays_min) && below(pays, f.pays_max) &&
    gte(s.win_prob, f.win_prob_min ?? (liftsFloor(f) ? 0 : f.win_prob_floor_default)) && lte(s.win_prob, f.win_prob_max) &&
    gte(s.edge, f.edge_min) && (!f.edge_low_positive || s.edge_low > 0) &&
    gte(s.roi_pct, f.roi_min) && gte(s.model_events, f.min_events);
}

function executionOk(x: Execution | undefined, f: FilterState): boolean {
  if (!f.verdicts && f.retention_min === undefined && f.capacity_min_usd === undefined) return true;
  return !!x && inSet(x.verdict, f.verdicts) && gte(x.retention, f.retention_min) && gte(x.capacity_usd, f.capacity_min_usd);
}

const SORT_VALUE: Record<SortKey, (r: Row) => number | null | undefined> = {
  edge: (r) => r.side.edge,
  edge_low: (r) => r.side.edge_low,
  realistic_edge: (r) => r.side.realistic_edge,
  roi: (r) => r.side.roi_pct,
  win_prob: (r) => r.side.win_prob,
  price: (r) => r.side.ask,
  closes: (r) => r.market.closes_at,
  volume: (r) => r.market.volume,
  volume_24h: (r) => r.market.volume_24h,
  liquidity: (r) => r.market.liquidity,
  spread: (r) => r.market.spread,
  capacity: (r) => r.market.execution?.capacity_usd,
  retention: (r) => r.market.execution?.retention,
  evidence: (r) => r.side.model_events,
  competitive: (r) => r.market.competitive,
  newest: (r) => r.market.created_at,
  pays: (r) => quotePays(r.market, r.side),   // QA-A #69: the after-fee payout the card shows (US price on a US card)
};

/** Missing values last in either direction; ties by closes_at asc, then id. `us`: the "On Polymarket US" filter is on,
 *  so "Best estimated return" ranks by the US return (docs/OVERHAUL.md §G2). */
export function comparator(sort: FilterState["sort"], us = false, honest = false): (a: Row, b: Row) => number {
  // M2b: while nothing validates the chance a row shows is chanceOf (sharp books, else the market's own), so that is what ranks
  const get = us && sort.key === "roi" ? (r: Row) => usRoi(r.market, r.side.roi_pct)
    : honest && sort.key === "win_prob" ? (r: Row) => chanceP(r.market, r.side) : SORT_VALUE[sort.key];
  const sign = sort.dir === "asc" ? 1 : -1;
  return (a, b) => {
    const x = get(a), y = get(b);
    const hx = num(x), hy = num(y);
    if (hx !== hy) return hx ? -1 : 1;
    if (hx && hy && x !== y) return (x - y) * sign;
    return a.market.closes_at - b.market.closes_at || (a.market.id < b.market.id ? -1 : a.market.id > b.market.id ? 1 : 0);
  };
}

/** Sports first: on the home list (flags view, the home's own view) with no topic, category, search or saved topics chosen and the default
 *  highest-chance sort, sports bets come before every other category; each group keeps the sort inside it. It is part of the one
 *  comparator, so pages, the Free sample and both venues (Polymarket and Kalshi, lib/data/respond.ts) agree. A chosen topic, a search or
 *  another sort is the user's own order and is left alone. `anySort`: the Free sample ranks by chance whatever the sort, so it asks only about the topic. */
export function sportsFirstOn(f: Pick<FilterState, "view" | "strict_tier" | "q" | "topics" | "categories" | "favorites_only" | "sort">, anySort = false): boolean {
  return f.view === "flags" && !!f.strict_tier && !f.q?.trim() && !f.topics?.length && !f.categories?.length && !f.favorites_only
    && (anySort || (f.sort.key === "win_prob" && f.sort.dir === "desc"));
}
export const isSports = (r: Row): boolean => r.market.category === "sports";
export function withSportsFirst(cmp: (a: Row, b: Row) => number, on: boolean): (a: Row, b: Row) => number {
  return on ? (a, b) => Number(isSports(b)) - Number(isSports(a)) || cmp(a, b) : cmp;
}

/** Today's order while it lists real open bets: sports first (above), then in each payout range who wins a game before its spreads, totals and players,
 *  highest chance first inside each. A game has dozens of those, and each has a line right at the range's edge, so the first 24 cards on Dec 29 were
 *  all "Indiana not to win by 25 or more points" at 90%. Not in a search or another sort: those follow what was asked for. */
export const winnersFirstOn = (f: Pick<FilterState, "view" | "strict_tier" | "q" | "sort">): boolean =>
  f.view === "flags" && !!f.strict_tier && !f.q?.trim() && f.sort.key === "win_prob" && f.sort.dir === "desc";
export function homeOrder(f: FilterState, us = f.us): (a: Row, b: Row) => number {
  const chance = comparator(f.sort, us, true);
  return withSportsFirst(winnersFirstOn(f) ? (a, b) => Number(isKalshiWinner(b.market, b.side)) - Number(isKalshiWinner(a.market, a.side)) || chance(a, b) : chance, sportsFirstOn(f));
}

/** A name, and nothing about the kind of bet, its side, payout or chance: who wins is what it asks for first. */
const onlyNamed = (p: ParsedQuery): boolean => p.text.length > 0 && (!p.marketTypes || p.marketTypes.join() === "moneyline") && !p.periods && !p.side && !p.pays && !p.chance && !p.price;

function groupByEvent(rows: Row[], flagIds?: Map<string, unknown>): Group[] {
  const groups = new Map<string, Group>();
  for (const r of rows) {
    const m = r.market;
    let g = groups.get(m.event_id);
    if (!g) groups.set(m.event_id, (g = { event_id: m.event_id, event: m.event, slug: m.slug, closes_at: m.closes_at, flagged: 0, size: 0, best: r, rows: [] }));
    g.rows.push(r);
    g.size++;
    g.closes_at = Math.min(g.closes_at, m.closes_at);
    if (m.execution && (!flagIds || flagIds.has(m.id))) g.flagged++;
  }
  return [...groups.values()];
}

// Facet bits: a row counts toward facet X when every filter except X passes.
const CAT = 1, TOPIC = 2, MT = 4, PER = 8, VD = 16, PAYS = 32, CHANCE = 64, ROI = 128, CLOSES = 256, TIER = 512;

/** Filters the honest list ignores (lib/data/honest.ts): they read the model's numbers, which no bet on that list is judged by. */
export const HONEST_IGNORES = {
  edge_min: undefined, edge_low_positive: undefined, min_events: undefined, roi_min: undefined,
  validated_only: undefined, retention_min: undefined, capacity_min_usd: undefined, verdicts: undefined,
} satisfies Partial<FilterState>;

/** The bets to go through: only the ones the words found, when a search has any (Dec 26: each letter typed went through all 164,000 Kalshi bets,
 *  though a bet the words don't find counts nowhere). A list with an id twice is gone through whole, so both still show. */
function searched(list: StoreMarket[], byId: Map<string, StoreMarket>, hits: Map<string, number> | null): StoreMarket[] {
  if (!hits || hits.size >= list.length || byId.size !== list.length) return list;
  const out: StoreMarket[] = [];
  for (const id of hits.keys()) { const m = byId.get(id); if (m) out.push(m); }
  return out;
}

/** The first `n` of `rows` in `cmp` order, without sorting the rest. */
export function firstOf<T>(rows: T[], n: number, cmp: (a: T, b: T) => number): T[] {
  if (n * 8 > rows.length) return [...rows].sort(cmp).slice(0, n);
  const top: T[] = [];
  for (const r of rows) {
    if (top.length === n && cmp(r, top[n - 1]!) >= 0) continue;
    let lo = 0, hi = top.length;   // halving: rows that come worst first would otherwise be compared with every kept one
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cmp(r, top[mid]!) < 0) hi = mid; else lo = mid + 1; }
    top.splice(lo, 0, r);
    if (top.length > n) top.pop();
  }
  return top;
}

/** What every tap worked out again for each bet of a whole list, kept once made: its topics, its kinds, and the side the honest list shows, with no payout
 *  range picked and in each of the home's three ranges (Dec 26: Free's list goes through all three on every tap). A store's list never changes (as lib/data/honest.ts ladderNumbers), so this goes when the list does. */
const perBet = new WeakMap<StoreMarket[], { topics: Set<string>[]; types: Map<string, readonly Market["market_type"][]>; side: Map<string, (Side | null)[]> }>();
function keptFor(list: StoreMarket[]) {
  let kept = perBet.get(list);
  if (!kept) perBet.set(list, (kept = { topics: new Array(list.length), types: new Map(), side: new Map() }));
  return kept;
}
/** The kept sides for this payout range; undefined for a range the visitor made up (there is no end of those, so none are kept). */
function sidesFor(kept: ReturnType<typeof keptFor>, min: number | undefined, max: number | undefined): (Side | null)[] | undefined {
  if (!(min === undefined && max === undefined) && !RANGES.some((r) => r.min === min && (r.max === max || max === undefined))) return undefined;
  const key = `${min}-${max}`;
  let side = kept.side.get(key);
  if (!side) kept.side.set(key, (side = new Array(kept.topics.length)));
  return side;
}

/** FilterState.ids: each bet's id, with the side saved after a "~" (lib/filters/user.ts savedKeys). */
function savedSides(ids: readonly string[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const key of ids) {
    const [id, side] = key.split("~") as [string, string?];
    out.set(id, [...(out.get(id) ?? []), ...(side === undefined ? [] : [+side])]);
  }
  return out;
}
/** The side saved; with both sides saved, the one in the payout range asked for. */
function savedSide<S extends { side_index: number }>(m: { sides: readonly S[] }, sides: readonly number[] | undefined, inRange: (s: S) => boolean): S | undefined {
  const mine = sides?.length ? m.sides.filter((s) => sides.includes(s.side_index)) : [];
  return mine.find(inRange) ?? mine[0];
}

/** `quick`: for an ungrouped list whose counts nobody reads (as someone types, Check a bet, each payout range of Free's list). The same rows and total, with every facet count left at 0.
 *  `anyOrder`: the caller takes every row and puts them in its own order, so they aren't sorted first.
 *  `sideTyped`: reads which side a search asks for (lib/filters/sideTyped.ts), for the honest list and All bets ("clippers cavs under" listed 230 or more, Dec 31). */
export function apply(store: Store, f0: FilterState, user?: UserCtx, parsed?: ParsedQuery, { quick = false, anyOrder = false, sideTyped }: { quick?: boolean; anyOrder?: boolean; sideTyped?: SideTyped } = {}): Page {
  const plan = f0.q ? planSearch(store, f0, parsed) : null;
  const fq = plan?.f ?? f0;
  const hits = plan?.hits ?? null;
  // M2b: the home (strict_tier) while nothing validates lists every open bet, not the (empty) picks: ranked by chance, never a pick
  const honest = fq.view === "flags" && !!fq.strict_tier && honestList(store.meta);
  // the model's own filters (the Value and Price check sections, hidden on the honest list) don't apply to it: a saved view or link
  // carrying one would otherwise empty the list with no control on screen to clear it
  const f: FilterState = honest ? { ...fq, ...HONEST_IGNORES } : fq;
  const source = f.view === "flags" && !honest ? store.flags : store.markets;
  // Tier is a facet bit, not a source filter: Pays band counts include both tiers, because picking a band
  // searches both (tierOf). Markets view ignores tier.
  const tier = f.view === "flags" && !honest ? tierOf(f) : "all";
  const only = f.ids ? savedSides(f.ids) : null;
  const fav = f.favorites_only ? (user?.favoriteTopics ?? []) : null;
  const fNoVerdicts = { ...f, verdicts: undefined }; // verdicts are a facet (VD bit)
  const us = usActive(store.meta, f);                // "On Polymarket US": a plain filter, not a facet
  const minEdge = store.meta.rule.min_edge;

  const facets: Facets = {
    categories: Object.fromEntries(["sports", "crypto", "politics", "finance", "culture", "weather", "tech", "geopolitics", "other"].map((k) => [k, 0])),
    topics: Object.fromEntries(Object.keys(TAXONOMY).map((k) => [k, 0])),
    market_types: Object.fromEntries(["moneyline", "spreads", "totals", "props", "yes/no", "multi-outcome"].map((k) => [k, 0])),
    periods: Object.fromEntries(["full", "1H", "2H", "1Q", "2Q", "3Q", "4Q"].map((k) => [k, 0])),
    verdicts: Object.fromEntries(["worth it", "thin", "not worth it", "no sellers", "no book"].map((k) => [k, 0])),
    pays: { any: 0, ...Object.fromEntries(PAYS_BANDS.map(([k]) => [k, 0])) },
    chance: { any: 0, ...Object.fromEntries(CHANCE_BANDS.map(([k]) => [k, 0])) },
    roi: { any: 0, "5": 0, "10": 0, "20": 0 },
    closes_h: new Array(170).fill(0),
  };
  // pays / chance / return / closes are facets: checked as mask bits, not inside sideOk
  const fSide: FilterState = { ...f, pays_min: undefined, pays_max: undefined, win_prob_min: 0, win_prob_max: undefined, roi_min: undefined };
  const floor = f.win_prob_min ?? (honest || liftsFloor(f) ? 0 : f.win_prob_floor_default);   // honest: no model floor, the chance is the shown one
  const anyFloor = liftsFloor({ ...f, win_prob_min: undefined, win_prob_max: undefined }) ? 0 : f.win_prob_floor_default;   // chance "Any"
  // Honest list: a strike ladder is one bet in the list (collapseNumbered), so a facet bucket counts it once too. `ladder1` is the row's ladder
  // as a number, 0 when no other market is on it; each bucket keeps a mark per ladder.
  const list = searched(source, source === store.flags ? store.flagsById : store.byId, hits);
  const kept = list === source ? keptFor(source) : null;
  const keptSide = kept && honest && f.side === "best" && f.sort.key !== "pays" ? sidesFor(kept, f.pays_min, f.pays_max) : undefined;
  const numbers = honest && list === source ? ladderNumbers(source) : null;
  const byKey = new Map<string, number>();   // a search reads a few bets, not in the store's order: their ladders are numbered as they come
  const ladderOf = (i: number, m: StoreMarket, s: Side): number => {
    if (numbers) return numbers.of(i, m.sides.indexOf(s));
    const k = ladderKey(m, s);
    let n = byKey.get(k);
    if (!n) byKey.set(k, (n = byKey.size + 1));
    return n;
  };
  // "nba underdogs" has set the list's side itself, and asks for teams as well; a side picked in Filters is left alone.
  // Only the teams the search finds: with none ("bitcoin favorites") it lists as it did
  const odds = f0.side === "best" && (f.side === "favorite" || f.side === "underdog");
  const asked = sideTyped && (honest || f.view === "markets") && f0.q && (f.side === "best" || odds)
    ? sideTyped(f0.q, plan?.parsed?.text.join(" ") ?? "", odds ? list.filter((m) => m.market_type === "moneyline" && (!hits || hits.has(m.id)) && (!f.topics || f.topics.some((id) => topicsOf(m).has(id)))) : list, (s) => parse(s, { cities: store.search.cities, tz: f0.tz ?? US_EAST }), (m) => honestBetOk(m, nowFor(store))) : undefined;
  // "barca": "Will FC Barcelona win" stood on its No, at 19% a long shot, so the club's own bet was not listed at all (Jan 2). The club typed, to win
  const bareName = asked === undefined && sideTyped && f.side === "best" && plan?.parsed && onlyNamed(plan.parsed) ? plan.parsed.text.join(" ") : "";
  const club = bareName ? list.reduce<number>((top, m) => (top === 2 || (hits && !hits.has(m.id)) ? top : Math.max(top, clubWins(m, bareName))), 0) : 0;
  const marks = (numbers ? numbers.count : list.length) + 1;
  let ladder1 = 0;
  type Seen = Map<string | number, Uint8Array>;
  const seen = { cat: new Map() as Seen, topic: new Map() as Seen, mt: new Map() as Seen, per: new Map() as Seen, vd: new Map() as Seen, pays: new Map() as Seen, chance: new Map() as Seen, roi: new Map() as Seen, closes: new Map() as Seen };
  const once = (facet: Seen, bucket: string | number): boolean => {
    if (!ladder1) return true;
    let set = facet.get(bucket);
    if (!set) facet.set(bucket, (set = new Uint8Array(marks)));
    if (set[ladder1]) return false;
    set[ladder1] = 1;
    return true;
  };
  const bump = (c: Counts, k: string, facet: Seen) => { if (once(facet, k)) c[k] = (c[k] ?? 0) + 1; };

  const nos: number[] = [];   // each row's ladder1
  const rows: Row[] = [];
  const now = nowFor(store);
  for (let i = 0; i < list.length; i++) {
    const m = list[i]!;
    if (m.closes_at <= now) continue;   // closed since the scan: not a bet any more, counts nowhere
    if (honest && !honestBetOk(m, now)) continue;   // started games and wide-spread quotes are never listed as bets (#172)
    let mask = 0;
    if (!inSet(m.category, f.categories)) mask |= CAT;
    const topics = kept ? (kept.topics[i] ??= topicsOf(m)) : topicsOf(m);
    if (f.topics && !f.topics.some((id) => topics.has(id))) mask |= TOPIC;
    if (!ofType(m, f.market_types, f.periods)) mask |= MT;
    if (!inSet(m.derived.period, f.periods)) mask |= PER;
    if (!honest && f.verdicts && !(m.execution && f.verdicts.includes(m.execution.verdict))) mask |= VD;
    // tier best = the one has-an-edge rule's tier and its shown-price check (lib/data/edge.ts edgeAtShownPrice): a US card with no US edge is no Best bet anywhere
    if (tier !== "all" && ((m.tier ?? "best") !== tier || (tier === "best" && !edgeAtShownPrice(m)))) mask |= TIER;
    if (quick && mask) continue;   // not listed, and nothing is counted

    const said = club && clubWins(m, bareName) === club && honestBetOk(m, now) ? m.sides[0] : asked?.(m);
    const typed = said !== undefined ? said : savedSide(m, only?.get(m.id), (s) => { const p = rangePays(m, s); return p !== null && gte(p, f.pays_min) && below(p, f.pays_max); });   // a saved bet is listed by the side saved: the other one pays another range
    if (typed === null || (typed && rangePays(m, typed) === null)) continue;   // the opposite of the spread or winner typed, or nobody sells the side asked for
    const s = typed ?? (keptSide ? (keptSide[i] === undefined ? (keptSide[i] = honestSide(m, { min: f.pays_min, max: f.pays_max }) ?? null) : keptSide[i])
      : honest && f.side === "best" ? honestSide(m, { min: f.pays_min, max: f.pays_max }, f.sort.key === "pays") : pickSide(m, f.side));
    if (!s) continue;
    const wp = honest ? chanceP(m, s) : s.win_prob;   // the chance the row shows (chance filters and facets read the same number)
    // UI v2 home (strict_tier): the row shows the price the user would pay on its venue (the Polymarket US quote on a US card)
    // UI v2 home (strict_tier): the payout ranges bucket the payout the row shows, so a 1.34x row never sits in the 1.5–3x tab
    const pays = f.strict_tier ? rangePays(m, s) : paysOf(s);
    if (!gte(pays, f.pays_min) || !below(pays, f.pays_max)) mask |= PAYS;
    if (!gte(wp, typed ? (f.win_prob_min ?? 0) : floor) || !lte(wp, f.win_prob_max)) mask |= CHANCE;   // a side asked for is listed at any chance: "arsenal draw" is 22%
    if (!gte(s.roi_pct, f.roi_min)) mask |= ROI;
    if (!gte(m.hours_to_close, f.closes_after_h) || !lte(m.hours_to_close, f.closes_within_h) ||
        !gte(m.closes_at, f.closes_from) || !lte(m.closes_at, f.closes_to)) mask |= CLOSES;
    if (quick && mask) continue;
    const other =
      !sideOk(s, fSide) ||
      (f.exclude_categories?.includes(m.category) ?? false) ||
      (f.frequency ? !f.frequency.some((fr) => m.derived.frequency.includes(fr)) : false) ||
      (f.live_only && !m.derived.is_live) ||
      !gte(m.volume, f.volume_min) || !gte(m.volume_24h, f.volume_24h_min) ||
      !gte(m.liquidity, f.liquidity_min) || !lte(m.spread, f.spread_max) ||
      (f.validated_only && !m.validated) ||
      (f.watchlisted_only && !user?.watchlist.has(m.id)) ||
      (only && !only.has(m.id)) ||
      (fav && !fav.some((id) => topics.has(id))) ||
      (hits && !hits.has(m.id)) ||
      (us && !(honest ? m.us?.ask != null : onUs(m, minEdge))) ||   // honest: listed on Polymarket US with a live price (no edge test)
      !executionOk(m.execution, fNoVerdicts);
    if (other) continue;   // fails a non-facet filter: counts nowhere
    if (honest) ladder1 = ladderOf(i, m, s);
    if (mask === 0) { rows.push({ market: m, side: s }); nos.push(ladder1); }
    if (quick) continue;

    if (!(mask & ~CAT)) bump(facets.categories, m.category, seen.cat);
    if (!(mask & ~TOPIC)) for (const id of topics) bump(facets.topics, id, seen.topic);
    if (!(mask & ~MT)) for (const k of typesOf(m, kept?.types)) bump(facets.market_types, k, seen.mt);   // every kind the filter finds it under: "Moneyline" said 0 over every Kalshi game (Dec 27)
    if (!(mask & ~PER)) bump(facets.periods, m.derived.period, seen.per);
    if (!(mask & ~VD) && m.execution) bump(facets.verdicts, m.execution.verdict, seen.vd);
    // Picking a 2x+ band lifts the long-shot floor, so those bands are counted the way they would show.
    if (!(mask & ~(PAYS | CHANCE | (f.tier === "best" ? TIER : 0))) && pays !== null) {
      const b = band(PAYS_BANDS, pays);
      const lifted = gte(wp, f.win_prob_min ?? 0) && lte(wp, f.win_prob_max);
      if (!(mask & (CHANCE | TIER)) && once(seen.pays, "any")) facets.pays.any!++;
      if (b && (PAYS_BANDS.find(([k]) => k === b)![2] >= 2 ? lifted : !(mask & CHANCE)) && once(seen.pays, b)) facets.pays[b]!++;
    }
    if (!(mask & ~CHANCE)) {
      if (gte(wp, anyFloor) && once(seen.chance, "any")) facets.chance.any!++;
      // chance filters are inclusive at both ends (win_prob_max uses <=), so a boundary row counts in both bands
      for (const [k, , lo, hi] of CHANCE_BANDS) if (wp >= lo && wp <= hi && once(seen.chance, k)) facets.chance[k]!++;
    }
    if (!(mask & ~ROI)) for (const k of ["any", "5", "10", "20"]) if ((k === "any" || s.roi_pct >= +k) && once(seen.roi, k)) facets.roi[k]!++;
    if (!(mask & ~CLOSES)) { const h = Math.min(169, Math.max(0, Math.ceil(m.hours_to_close))); if (once(seen.closes, h)) facets.closes_h[h]!++; }
  }

  let cmp = honest ? homeOrder(f, us) : withSportsFirst(comparator(f.sort, us, false), sportsFirstOn(f));
  // A topic typed on Today ("golf") has no order chosen, and no bet there has an estimated return: they came soonest first, then by the ticker's letters, so the
  // Masters began with Akshay Bhatia at 0.9% and had its favorite in 47th place (Dec 31). Of the bets that close together the likeliest comes first.
  if (honest && f.view === "flags" && f.sort.key === "roi") {
    const chance = comparator({ key: "win_prob", dir: "desc" }, us, true), by = cmp;
    cmp = (a, b) => (a.side.roi_pct === b.side.roi_pct && a.market.closes_at === b.market.closes_at ? chance(a, b) : by(a, b));
  }
  if (plan?.relevance && hits) {
    // "ohio state" began with Ohio against North Dakota State (Jan 2): each word is in that title, apart. A title that holds them together comes first.
    // Only a school's name: a game's title says "Giants", and "new york giants" would begin with season bets
    const typed = plan.parsed?.text.join(" ").toLowerCase().replace(/ st$/, " state") ?? "", together = / (?:state|tech)$/.test(typed) ? typed : "";
    const whole = (m: StoreMarket) => (together && `${m.question} | ${m.event}`.toLowerCase().includes(together) ? 1e6 : 0);
    // "chiefs first half" began with a 10-point spread, and who wins the half was nowhere near the top (Jan 2): first, as a whole game's winner is for "chiefs"
    const part = !!plan.parsed?.periods && !plan.parsed.marketTypes;
    const p = plan.parsed, bare = !!p && onlyNamed(p), city = bare && !p.topics?.length && TEAM_CITY.test(typed);
    const lead = (m: StoreMarket) => (!bare || m.id.startsWith(KALSHI_ID_PREFIX) ? 0 : city ? cityPlace(m) : clubWins(m, typed)) * 1e5;
    // text score × (1 + 0.5 × estimated return, 0–50% scaled to 0–1) + 10% if it closes within 24 h
    const score = new Map(rows.map((r) => {
      const s = hits.get(r.market.id) ?? 0;
      return [r.market, s * (1 + 0.5 * Math.min(1, Math.max(0, r.side.roi_pct / 50))) + (r.market.hours_to_close <= 24 ? 0.1 * s : 0) + whole(r.market) + lead(r.market) + (part && PART_WINNER.test(r.market.question) ? 5e5 : 0)];
    }));
    const by = cmp;
    cmp = (a, b) => score.get(b.market)! - score.get(a.market)! || by(a, b);
  }
  const extra = plan?.parsed ? { parsed: plan.parsed, search: { chips: plan.parsed.chips } } : {};
  // T-cov3, ladder on (ld=1 AND the server flag KISMET_LADDER=1, lib/data/edge.ts ladderOn): Best bets keeps one bet per
  // event (its top by rank) and counts the rest (moreInEvent); the event view keeps all. ld=1 alone does nothing.
  const oneAnEvent = !honest && f.view === "flags" && f.ladder && ladderOn();
  if (honest || (!f.group_by_event && !oneAnEvent)) {
    // M2b, honest list: a strike ladder is one bet, the rung with the highest chance (lib/data/honest.ts)
    const listed: Row[] = honest && !only ? collapseNumbered(rows, nos, cmp, f.pays_min) : rows;
    const start = (f.page - 1) * f.page_size;
    return {
      total: listed.length, page: f.page, page_size: f.page_size, facets, pages: Math.max(1, Math.ceil(listed.length / f.page_size)),
      rows: (anyOrder ? listed : firstOf(listed, start + f.page_size, cmp)).slice(start, start + f.page_size),   // Dec 26: sorting 108,000 rows for the first 50 was a fifth of a tap
      ...extra,
    };
  }
  rows.sort(cmp);
  const listed = oneAnEvent ? ladder(rows) : rows;
  const base = { total: listed.length, page: f.page, page_size: f.page_size, facets, ...extra };
  if (!f.group_by_event) {
    const start = (f.page - 1) * f.page_size;
    return { ...base, pages: Math.max(1, Math.ceil(listed.length / f.page_size)), rows: listed.slice(start, start + f.page_size) };
  }

  // Page over event groups. Each group carries its best row plus up to GROUP_ROWS-1 more (size = full count;
  // expand via /api/events/[id]). Groups per page = page_size, capped so a page never exceeds 200 rows.
  // Best bets: each group is its event's one listed bet; size still counts every matching bet in the event
  const reps = listed !== rows ? new Map(listed.map((r) => [r.market.event_id, r])) : null;
  const all = groupByEvent(rows, store.flagsById).map((g) => (reps ? { ...g, best: reps.get(g.event_id)!, rows: [reps.get(g.event_id)!] } : g));
  const per = Math.min(f.page_size, Math.floor(200 / GROUP_ROWS));
  const groups = all.slice((f.page - 1) * per, f.page * per).map((g) => (g.size > GROUP_ROWS ? { ...g, rows: g.rows.slice(0, GROUP_ROWS) } : g));
  return { ...base, page_size: per, pages: Math.max(1, Math.ceil(all.length / per)), total_groups: all.length, groups, rows: groups.flatMap((g) => g.rows) };
}
