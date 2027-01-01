// Alerts evaluator (docs/05 F-11, F-23; docs/10 demo deltas). Runs in the open tab in demo mode and
// on the server for signed-in users (lib/alerts-server.ts, /api/alerts/run).
// Pure over injected fetchers so it is unit-testable. Messages never say "bet this".
import type { MarketsResponse } from "@/lib/api";
import { closesIn, gameTime, pct, timeIsStart } from "@/lib/format";
import { hitPays } from "@/lib/mult";
import { formatOdds } from "@/lib/odds";
import { FilterState } from "@/lib/filters/state";
import { savedIds, savedKeys } from "@/lib/filters/user";
import { fullTitle } from "@/lib/card";
import { hasEdge } from "@/lib/data/edge";
import { chanceLine } from "@/lib/chance-line";
import { betQuote } from "@/lib/betFigures";
import { KALSHI_ID_PREFIX, KALSHI_STALE_S, kalshiPct, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiChanceLine } from "@/lib/kalshiChance";
import type { AlertEvent, AlertKind, AlertRule, JournalEntry, OddsFormat, Repo, WatchlistItem } from "@/lib/repo/types";
import { UniqueViolation } from "@/lib/repo/types";
import type { BigTrade } from "@/lib/bigtrade";
import type { Settlement } from "@/lib/journal";
import type { Execution, Market, Side } from "@/lib/types";
import { withTopic } from "@/lib/taxonomy";
import { openedDay } from "@/lib/presets-name";
import { builtinState, onHomeVenue } from "@/lib/views";

export const KIND_LABEL: Record<AlertRule["kind"], string> = {
  preset_match: "A new bet shows up",
  market_price: "A bet gets cheaper",
  edge_change: "The estimated return changes",
  closing_soon: "A bet closes soon",
  settled: "A bet is decided",
  big_trade: "Someone bets $10,000 or more",
  weekly_results: "Weekly results",
};

const bucket = (now: Date, cooldownMin: number) => Math.floor(now.getTime() / (Math.max(1, cooldownMin) * 60_000));
export const dedupeKey = (r: Pick<AlertRule, "id" | "cooldown_minutes">, marketId: string, side: 0 | 1 | null, now: Date) =>
  `${r.id}|${marketId}|${side ?? ""}|${bucket(now, r.cooldown_minutes)}`;
/** "Closing soon" is said once per bet, not once per cooldown: the day it closes is the key, so a bet moved to another day is said again. */
const closingKey = (r: Pick<AlertRule, "id">, m: Pick<Market, "id" | "closes_at">) => `${r.id}|${m.id}|closing|${Math.floor(m.closes_at / 86_400)}`;

export function inQuietHours(r: Pick<AlertRule, "quiet_hours">, now: Date, timeZone: string): boolean {
  if (!r.quiet_hours) return false;
  const [a, b] = r.quiet_hours;
  let h: number;
  try { h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now)); }
  catch { h = now.getHours(); }
  return a <= b ? h >= a && h < b : h >= a || h < b;
}

/** "Sun 1:00 PM" this week, "Apr 27" further off: a price move on a bet that closes in four months said "closes Tue 12:00 PM (120 days)" (Dec 28). */
function closesAt(unixSec: number, timeZone: string): string {
  try { return gameTime(unixSec, undefined, timeZone); }
  catch { return gameTime(unixSec); }   // a zone this browser doesn't know
}

/** "Pays 1.39x · Sharp sportsbooks: 79% · closes Sun 1:00 PM". A bet that passes the one pick rule (lib/data/edge.ts) keeps
 *  "79% chance to win"; every other bet, which is every bet while nothing validates, gets the plain chance line (M2b). */
export function message(m: Market, s: Side, timeZone: string, live?: { ask: number; roi: number } | null, odds: OddsFormat = "percent", from?: number): string {
  const ask = live?.ask ?? s.ask;
  const kalshi = isKalshi(m);
  const parts = hasEdge(m) ? [`${pct(s.win_prob)} chance to win`] : [kalshi ? kalshiChanceLine(m, s) : chanceLine(m, s)];
  if (from !== undefined) {
    const moved = `price ${kalshiPct(from).replace("%", "")}→${kalshiPct(ask)}`;
    if (parts[0]!.startsWith("Kalshi price: ")) parts[0] = moved;   // the same price, said twice
    else parts.unshift(moved);
  }
  // the card's payout, after the fee (betQuote: 1 / (price + fee)), never 1 / price (audit, Dec 12: the alert said 1.39x, the card 1.37x)
  // American odds too (Dec 27: they left the fee out, so +150 was announced for a bet that pays +140)
  const { pays } = betQuote(m, s, live ? { ask: live.ask } : {});
  const paid = odds === "american" ? formatOdds(pays && 1 / pays, odds) : hitPays({ id: m.id, pays });
  return [...(kalshi && !pays ? ["Nobody is selling this side on Kalshi right now"] : [`Pays ${paid}`, ...parts]),   // the title already names the side
    m.closes_at ? `${timeIsStart(m) ? "starts" : "closes"} ${closesAt(m.closes_at, timeZone)} (${closesIn(m.closes_at)})` : null].filter(Boolean).join(" · ");
}
const isKalshi = (m: Pick<Market, "id">) => m.id.startsWith(KALSHI_ID_PREFIX);
export const title = (m: Market, s?: Side) => withTopic(m, !s ? m.question : isKalshi(m) ? kalshiTitle(m.question, s.outcome) : fullTitle(m, s));

type Live = (Execution & { book_ok: true }) | null;
export interface Deps {
  repo: Repo;
  /** Evaluate only these kinds (the post-scan big-trade run). The other rules still count as context, e.g. for the
   *  markets a general big_trade rule follows. Omitted: every kind. */
  kinds?: AlertKind[];
  /** Rules resting in this run. Like `kinds`, they still count as context. */
  resting?: (r: AlertRule) => boolean;
  /** Whose rules these are (the server passes the user id). F16 dedupes a trade per user with it, so two of their
   *  rules never send the same trade, whichever runs first. Omitted (the in-browser demo): per rule. */
  owner?: string;
  fetchMarkets: (q: FilterState) => Promise<MarketsResponse>;
  fetchMarket: (id: string) => Promise<Market | null>;
  /** Ask for a rule's bets at the same moment: in the browser they then go out as one request (lib/api.ts fetchRow). The server's own run asks in turn. */
  together?: true;
  fetchBook: (token: string, q: number, cat: string) => Promise<Live>;
  /** "settled" rules: `rule|market` already announced. It is said once ever, so there is nothing left to ask: an open tab asked again every 2 minutes. */
  told?: Set<string>;
  /** "settled" rules: has this market resolved (Polymarket's own market status, lib/settle.ts)? Omitted: those rules never fire. */
  fetchSettlement?: (id: string) => Promise<Settlement>;
  /** The same for all of a rule's markets at once. An open tab asked one by one, up to 20 requests every 2 minutes, out of the 30 a minute that opening
   *  a bet needs too (Dec 25). Omitted (the server asks the venues itself): one by one. */
  fetchSettlements?: (ids: string[]) => Promise<Record<string, Settlement>>;
  /** "big_trade" rules (F16, Premium): recent trades of $10,000+ in these Polymarket events. Omitted: those rules never fire. */
  fetchBigTrades?: (eventIds: string[], sinceSec: number) => Promise<BigTrade[]>;
  now?: Date;
  /** The most alerts one user gets in a UTC day, and how many they already got today. Checked before every insert, so the cap holds
   *  however many rules fire: the server counts today's alert_events per user; the browser runner counts its local ones. */
  dailyCap?: { max: number; used: number };
  timeZone: string;
  /** The user's chosen topics (profile.favorite_topics): what "in my sports" filters by. None chosen: every sport, like Today. */
  favoriteTopics?: string[];
  odds?: OddsFormat;
  /** per-rule memory between runs in this tab: matched market keys (preset_match), last above/below (edge_change) */
  memory: Map<string, Set<string> | boolean>;
}

interface Hit { market: Market; side: Side; live?: { ask: number; roi: number } | null; above?: boolean; from?: number }
export const liveRoi = (x: Execution) => (x.net_edge / (x.best_ask + x.fee_at_ask)) * 100;

/** A saved Kalshi bet's price "moved" once it is this far from where the last alert (or the first look) left it. */
export const KALSHI_MOVE = 0.05;
/** Kalshi's own price for this side, read just now; null when nobody sells it or only the crawled price is known. */
const kalshiLiveAsk = (s: Side, now: Date): number | null => (s.xvenue?.at && now.getTime() / 1000 - s.xvenue.at <= KALSHI_STALE_S ? s.ask : null);

/** Which saved bets a "My list" alert looks at. A run looks at a few (each is a request or two), and they were simply the first ones in the list: a
 *  bet that was over kept its place for good, so with more than 20 saved the others were never looked at, and nothing said so (Dec 25). Bets that
 *  are over give up their place, and the ones starting or closing soonest come first. No date kept with it: looked at first, we can't tell. The date
 *  is the one it was saved with, so one that passed under two days ago is still looked at, last: the game may have been put off. */
type Saved = Pick<WatchlistItem, "market_id" | "side_index" | "snapshot">;
const closesOf = (w: Saved): number | null => { const c = (w.snapshot as { closes_at?: unknown } | null)?.closes_at; return typeof c === "number" ? c : null; };
/** The side they saved: My list reads it the same way. null: only the bet is known. Dec 26: "closes soon" used the better side of the bet instead, so
 *  someone who saved Denver could be told about Sacramento, with Sacramento's payout. */
const savedSide = (w: Saved): 0 | 1 | null => {
  const s = w.side_index ?? (w.snapshot as { saved_side?: unknown } | null)?.saved_side;
  return s === 0 || s === 1 ? s : null;
};
const oncePerBet = (list: Saved[]) => [...new Map([...list].reverse().map((w) => [w.market_id, w])).values()].reverse();
export function savedOpen(list: Saved[], now: Date, withinH = Infinity): string[] {
  const at = now.getTime() / 1000;
  return oncePerBet(list).map((w) => ({ id: w.market_id, closes: closesOf(w) }))
    .filter((w) => w.closes === null || (w.closes > at - 2 * 86_400 && w.closes - at <= withinH * 3600))
    .map((w) => ({ ...w, order: w.closes === null ? -Infinity : w.closes > at ? w.closes - at : 1e12 }))
    .sort((a, b) => (a.order === b.order ? 0 : a.order - b.order)).map((w) => w.id);
}
/** For "a bet is decided" the bets that are over come first, the latest first; what ended over two weeks ago is no news. Then the open ones: some are
 *  decided early. */
const NEWS_S = 14 * 86_400;
export function savedOver(list: Saved[], now: Date): string[] {
  const at = now.getTime() / 1000;
  const over = oncePerBet(list).map((w) => ({ id: w.market_id, closes: closesOf(w) })).filter((w) => w.closes !== null && w.closes <= at && w.closes >= at - NEWS_S);
  return [...over.sort((a, b) => b.closes! - a.closes!).map((w) => w.id), ...savedOpen(list, now)];
}

/** "The price of a saved bet moves" looks at ten saved bets a run (each is a request or two). They were always the ten closing soonest, so with more
 *  than ten saved the others were never looked at, and nothing said so (Dec 28). Now the five closing soonest every run, and the rest take turns. */
const MOVES_SOONEST = 5, MOVES_IN_TURN = 5;
export const movesNow = (ids: string[], now: Date) => someInTurn(ids, MOVES_SOONEST, MOVES_IN_TURN, now);
/** The first `first` every run, and `turns` of the rest: the next ones each ten minutes. */
function someInTurn(ids: string[], first: number, turns: number, now: Date): string[] {
  if (ids.length <= first + turns) return ids;
  const rest = ids.slice(first), at = (Math.floor(now.getTime() / 600_000) * turns) % rest.length;
  return [...ids.slice(0, first), ...[...rest.slice(at), ...rest.slice(0, at)].slice(0, turns)];
}
/** What a rule remembers about each saved bet, without the bets no longer saved or over. */
const kept = <T>(was: Record<string, T>, ids: string[]): Record<string, T> => Object.fromEntries(Object.entries(was).filter(([id]) => ids.includes(id)));

async function candidates(rule: AlertRule, d: Deps): Promise<Hit[]> {
  if (rule.kind === "preset_match") {
    const q = FilterState.safeParse({ ...(rule.query as object | null), ...openedDay(rule.query, d.now?.getTime()) });
    if (!q.success) return [];
    // made with a built-in view: that view as it is now, not the copy saved with the alert (Dec 24: the old ones matched nothing)
    const f = builtinState((rule.query as { _view?: string } | null)?._view) ?? q.data;
    // "In my sports": the user's topics, put in here (Dec 22: neither the daily job nor the open tab did, so this alert matched nothing, ever)
    if (f.favorites_only) { f.favorites_only = undefined; if (d.favoriteTopics?.length) f.topics = d.favoriteTopics; }
    // "My list only" the same way (Jan 1: the list was asked for with nobody's saved bets, so such an alert matched nothing). Those still open: old ones would take their places.
    if (f.watchlisted_only) {
      const all = await d.repo.watchlist.list(), open = new Set(savedOpen(all, d.now ?? new Date()));
      f.ids = savedIds(savedKeys(all.filter((w) => open.has(w.market_id))));
      f.watchlisted_only = undefined;
    }
    // onHomeVenue: Today's own list (its default venue); the source falls back to Polymarket without Kalshi data
    const look = (q: FilterState) => d.fetchMarkets({ ...q, group_by_event: false, page: 1, page_size: 50 });
    // A search on All bets with no site picked lists Kalshi's bets beside the others, and an alert made from it only ever read the others (Dec 30)
    const both = f.view !== "flags" && f.venue === "all" && !!f.q?.trim();
    const found = (await Promise.all(both ? [look({ ...f, venue: "kalshi" }), look(f)] : [look(onHomeVenue(f))])).flatMap((r) => r.rows);
    const res = { rows: [...new Map(found.map((r) => [`${r.market.id}|${r.side.side_index}`, r])).values()] };   // without Kalshi data both looks are the same list
    const keys = res.rows.map((r) => `${r.market.id}|${r.side.side_index}`);
    const prev = d.memory.get(rule.id);
    d.memory.set(rule.id, new Set([...(prev instanceof Set ? prev : []), ...keys]));   // everything seen, not the last look: a bet on the edge of its range drops off and comes back
    const fresh = res.rows.filter((r, i) => !(prev instanceof Set) || !prev.has(keys[i]!));
    return fresh.slice(0, Math.max(1, Math.min(10, rule.threshold ?? 1))).map((r) => ({ market: r.market, side: r.side }));
  }
  if (rule.kind === "closing_soon") {
    const hours = rule.threshold ?? 6;
    const listed = rule.market_id ? [] : await d.repo.watchlist.list(), sideOf = new Map(listed.map((w) => [w.market_id, savedSide(w)]));
    const ids = rule.market_id ? [rule.market_id] : savedOpen(listed, d.now ?? new Date(), hours + 48).slice(0, 20);   // 48: a game can be moved forward after it was saved
    const now = (d.now ?? new Date()).getTime() / 1000;
    const hits: Hit[] = [];
    const rows = d.together ? await Promise.all(ids.map((id) => d.fetchMarket(id))) : null;
    for (const [i, id] of ids.entries()) {
      const m = rows ? rows[i] : await d.fetchMarket(id);
      if (!m || !m.closes_at) continue;
      const left = m.closes_at - now;
      if (left > 0 && left <= hours * 3600) hits.push({ market: m, side: m.sides[rule.side_index ?? sideOf.get(id) ?? m.best.side_index] ?? m.best });
    }
    return hits;
  }
  // edge_change on My list (no market named): each saved market's live return against the level; fires when it crosses it
  if (rule.kind === "edge_change" && !rule.market_id && rule.threshold != null) {
    const listed = await d.repo.watchlist.list(), open = savedOpen(listed, d.now ?? new Date()), ids = movesNow(open, d.now ?? new Date());
    const sideOf = new Map(listed.map((w) => [w.market_id, savedSide(w)]));
    const hits: Hit[] = [];
    // a bet not looked at this run, or that didn't answer, keeps what was known: the next look compares with that
    const known = (rule.query ?? {}) as { _state?: Record<string, boolean>; _prices?: Record<string, number> };
    const state = kept(known._state ?? {}, open);
    const was = known._prices ?? {}, prices = kept(was, open);
    const rows = d.together ? await Promise.all(ids.map((id) => d.fetchMarket(id))) : null;
    for (const [i, id] of ids.entries()) {
      const m = rows ? rows[i] : await d.fetchMarket(id);
      if (!m || m.closes_at * 1000 <= (d.now ?? new Date()).getTime()) continue;
      const s = m.sides[sideOf.get(id) ?? m.best.side_index] ?? m.best;
      if (isKalshi(m)) {
        const ask = kalshiLiveAsk(s, d.now ?? new Date()), from = was[id];
        if (ask === null) continue;
        const moved = from !== undefined && Math.abs(ask - from) >= KALSHI_MOVE - 1e-9;
        prices[id] = from === undefined || moved ? ask : from;   // a slow drift adds up from the last alert, not from the last look
        if (moved) hits.push({ market: m, side: s, from });
        continue;
      }
      const token = m.tokens[s.side_index];
      const x = token ? await d.fetchBook(token, s.win_prob, m.category) : null;
      if (!x) continue;
      const live = { ask: x.best_ask, roi: liveRoi(x) };
      const above = live.roi >= rule.threshold;
      const key = `${rule.id}|${id}`;
      const stored = known._state?.[id];
      const mem = d.memory.get(key);
      const before = typeof mem === "boolean" ? mem : typeof stored === "boolean" ? stored : null;
      d.memory.set(key, above);
      state[id] = above;
      if (before !== null && before !== above) hits.push({ market: m, side: s, live, above });   // a cold look only records the state
    }
    // keep each market's last state on the rule, so the next run (a new serverless call, a new tab) starts warm
    const q = (rule.query ?? {}) as Record<string, unknown>;
    const next = { ...q, _state: state, ...(Object.keys(prices).length || q._prices ? { _prices: prices } : {}) };
    if (JSON.stringify([q._state ?? {}, q._prices ?? {}]) !== JSON.stringify([state, prices])) await d.repo.alert_rules.update(rule.id, { query: next as AlertRule["query"] });
    return hits;
  }
  // market_price / edge_change: live book for the one token
  if (!rule.market_id || rule.threshold == null) return [];
  const m = await d.fetchMarket(rule.market_id);
  if (!m || m.closes_at * 1000 <= (d.now ?? new Date()).getTime()) return [];   // closed: no bet left to alert on
  const s = m.sides[rule.side_index ?? m.best.side_index] ?? m.best;
  if (isKalshi(m)) {
    // fetchMarket reads Kalshi's live quote; a side with no seller, or only the crawled price (Kalshi didn't answer), is no price to alert on
    const ask = kalshiLiveAsk(s, d.now ?? new Date());
    return rule.kind === "market_price" && ask !== null && ask <= rule.threshold ? [{ market: m, side: s }] : [];
  }
  const token = m.tokens[s.side_index];
  const x = token ? await d.fetchBook(token, s.win_prob, m.category) : null;
  if (!x) return [];
  const live = { ask: x.best_ask, roi: liveRoi(x) };
  if (rule.kind === "market_price") return x.best_ask <= rule.threshold ? [{ market: m, side: s, live }] : [];
  const above = live.roi >= rule.threshold;
  const before = d.memory.get(rule.id);
  d.memory.set(rule.id, above);
  const crossed = typeof before === "boolean" ? before !== above : above;   // first look: fire only when already above
  return crossed ? [{ market: m, side: s, live }] : [];
}

/** F10 "settled": markets a rule watches. One market when the rule names it; otherwise every market the user has any
 *  other alert rule on, plus My list (the same set "closing soon" uses). */
function watchedIds(rule: AlertRule, all: AlertRule[], listed: string[], told: (id: string) => boolean = () => false): string[] {
  if (rule.market_id) return told(rule.market_id) ? [] : [rule.market_id];
  const own = all.filter((r) => r.enabled && r.kind !== "settled" && r.kind !== "big_trade" && r.market_id).map((r) => r.market_id!);
  return [...new Set([...own, ...listed])].filter((id) => !told(id));
}
/** "A bet is decided" asks about twenty of them a run (each is a request). They were always the first twenty, so with more saved the others were never
 *  asked about while those stayed open (Dec 28). Now the first ten every run (the ones that are over come first), and the rest take turns. */
const DECIDED_FIRST = 10, DECIDED_IN_TURN = 10;
export const decidedNow = (ids: string[], now: Date) => someInTurn(ids, DECIDED_FIRST, DECIDED_IN_TURN, now);
/** Big trades: every followed Polymarket bet up to this many. The feed takes twenty events a request, so this is five requests at most. */
const TRADES_MAX = 100;

/** The bets logged with "I placed this" that "a bet is decided" asks about too (Dec 26: the ones with money on them were the only ones it skipped). The
 *  ones My bets settled in the last day come first: the daily job, or the page itself, can be earlier than this alert. Of the open ones PLACED_AT_ONCE
 *  a run, others the next run: nothing says when a logged bet closes, so a season-long bet must not hold a place for good. */
type Placed = Pick<JournalEntry, "market_id" | "side_index" | "question" | "outcome" | "result" | "settled_at">;
const PLACED_AT_ONCE = 10;
export function placedIds(rows: Placed[], now: Date, told: (id: string) => boolean = () => false): string[] {
  const asked = rows.filter((r) => !/^(own|combo)-/.test(r.market_id) && !told(r.market_id));   // typed in by hand: no site has its result
  const ids = (list: Placed[]) => [...new Set(list.map((r) => r.market_id))];
  const fresh = ids(asked.filter((r) => r.result !== null && !!r.settled_at && now.getTime() - Date.parse(r.settled_at) < 86_400_000));
  const open = ids(asked.filter((r) => r.result === null));
  const at = open.length > PLACED_AT_ONCE ? (Math.floor(now.getTime() / 600_000) * PLACED_AT_ONCE) % open.length : 0;
  return [...fresh.slice(0, PLACED_AT_ONCE), ...[...open.slice(at), ...open.slice(0, at)].slice(0, PLACED_AT_ONCE)];
}

/** Settled payload: what happened, in plain words (no "bet this", no cents). */
/** The bet in words when Kismet no longer lists it, and which side it was: as it was saved, else as another alert on it is named. Dec 26: a decided
 *  Kalshi bet has nearly always left the list by then, so the alert said only "Settled · Yes won" under the alert's own name, never which bet. */
function betAsKept(id: string, rule: AlertRule, all: AlertRule[], saved: Saved[], placed: Placed[]): { name: string; side: 0 | 1; placed?: true } | null {
  const mine = placed.filter((p) => p.market_id === id), p = mine[0];
  if (p?.question && mine.every((x) => x.side_index === p.side_index))   // both sides placed: neither "won" nor "lost" is the whole story
    return { name: !p.outcome || id.startsWith("kalshi-") ? p.question : id.startsWith(KALSHI_ID_PREFIX) ? kalshiTitle(p.question, p.outcome) : `${p.question}: ${p.outcome}`, side: p.side_index, placed: true };
  for (const w of saved) {
    const s = w.market_id === id ? w.snapshot as { question?: unknown; outcome?: unknown } | null : null;
    if (w.side_index === null || typeof s?.question !== "string" || typeof s.outcome !== "string") continue;
    return { name: id.startsWith(KALSHI_ID_PREFIX) ? kalshiTitle(s.question, s.outcome) : `${s.question}: ${s.outcome}`, side: w.side_index };
  }
  const r = [rule, ...all].find((x) => x.market_id === id && x.side_index !== null && x.name);
  return r ? { name: r.name, side: r.side_index! } : null;
}

function settledPayload(rule: AlertRule, m: Market | null, winner: 0 | 1 | null, kept: ReturnType<typeof betAsKept>, placed: Placed[]) {
  // A Kalshi side is not a name: "Baltimore vs Cincinnati: Settled · Not Cincinnati won", and "Settled · Yes won" for someone who placed both
  // sides, without a word of which bet (Dec 31). The title is the bet itself, theirs when we know which side that is, else the side that won.
  if (kept && !kept.placed && m && isKalshi(m)) kept = { ...kept, name: title(m, m.sides[kept.side]) };
  else if (!kept && winner !== null) {
    const p = placed.find((x) => x.side_index === winner && x.question && x.outcome);
    const name = m && isKalshi(m) ? title(m, m.sides[winner]) : p?.market_id.startsWith(KALSHI_ID_PREFIX) ? kalshiTitle(p.question!, p.outcome!) : null;
    if (name) return { title: name, message: "Settled · this side won", rule_name: rule.name, kind: rule.kind };
  }
  if (kept && (!m || kept.placed || isKalshi(m)) && winner !== null) return { title: kept.name, message: `Settled · ${kept.placed ? "your" : "this"} bet ${kept.side === winner ? "won" : "lost"}`, rule_name: rule.name, kind: rule.kind };
  const won = winner === null ? null : (m?.sides[winner]?.outcome ?? (winner === 0 ? "Yes" : "No"));
  const message = won ? `Settled · ${won} won` : "Settled · no winner, so each side got part of the money";
  return { title: m && !(kept && isKalshi(m)) ? title(m) : kept?.name ?? rule.name, message, rule_name: rule.name, kind: rule.kind };
}

/** F16 threshold: one trade worth this much or more (source and detail: lib/bigtrade.ts). Here, not there, so the browser
 *  bundle that imports this file never pulls in lib/bigtrade.ts's zod. */
export const BIG_TRADE_USD = 10_000;
/** The daily run covers these too; look back a little more than that. Dedupe (rule + transaction) makes the overlap harmless. */
export const BIG_TRADE_LOOKBACK_H = 25;
const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** F16: trades of $10,000+ on the markets a "big_trade" rule watches (same set as "settled"). One hit per trade. */
async function bigTradeHits(rule: AlertRule, d: Deps, all: AlertRule[], now: Date) {
  if (!d.fetchBigTrades) return [];
  const listed = rule.market_id ? [] : savedOpen(await d.repo.watchlist.list(), now);
  // Polymarket's trades only: a saved Kalshi bet took one of the places and could never have a trade here (Dec 28)
  const ids = watchedIds(rule, all, listed).filter((id) => !id.startsWith(KALSHI_ID_PREFIX)).slice(0, TRADES_MAX);
  const markets = (await Promise.all(ids.map((id) => d.fetchMarket(id).catch(() => null))))
    .filter((m): m is Market => !!m);   // a market that left the live data has nothing left to follow
  if (!markets.length) return [];
  const since = Math.floor(now.getTime() / 1000) - BIG_TRADE_LOOKBACK_H * 3600;
  const trades = await d.fetchBigTrades([...new Set(markets.map((m) => m.event_id))], since);
  const hits: { market: Market; side: Side; trade: BigTrade }[] = [];
  for (const t of [...trades].sort((a, b) => b.ts - a.ts)) {   // newest first, so the cap below keeps the newest
    if (t.usd < BIG_TRADE_USD || t.ts < since) continue;
    const m = markets.find((x) => x.tokens.includes(t.token_id));
    if (!m) continue;
    const idx = m.tokens.indexOf(t.token_id) as 0 | 1;
    hits.push({ market: m, side: m.sides[idx] ?? m.best, trade: t });
  }
  return hits;
}

/** Monday check and a week key in the user's time zone (the Monday summary fires once per key). */
export function isoWeek(now: Date, timeZone: string): { dow: number; key: string } {
  let ymd = now.toISOString().slice(0, 10);
  try { ymd = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now); } catch { /* UTC */ }
  const d = new Date(`${ymd}T00:00:00Z`);
  const dow = d.getUTCDay() === 0 ? 7 : d.getUTCDay();   // 1 = Monday
  return { dow, key: ymd };   // the date itself: one Monday, one summary
}

/** A price or return alert on one bet stays true for as long as the price does, so it is said once a day at most, by the server and by
 *  an open tab alike (the tab said it every hour, to the phone and email too, until the day's alerts were gone: Dec 25). */
const RESTS_MS = 24 * 3_600_000;
export const onceADay = (r: Pick<AlertRule, "kind" | "market_id">) => r.kind === "market_price" || (r.kind === "edge_change" && !!r.market_id);
export const restsADay = (r: AlertRule, now: Date) =>
  onceADay(r) && !!r.last_fired_at && now.getTime() - Date.parse(r.last_fired_at) < RESTS_MS;

/** The open tab forgets on every page load, so "a new bet fits" told the same bets again each hour (Dec 25). Before a run, a rule this page has not
 *  looked at yet gets the bets it already told (the server's daily run does the same with the past events). Returns the rules that wait: told
 *  something within their "at most every N min" and nothing remembered on this page yet, or a price alert already said today. Changes `memory`. */
export function recall(rules: AlertRule[], told: Pick<AlertEvent, "rule_id" | "market_id" | "side_index">[], memory: Deps["memory"], now: Date): Set<string> {
  const wait = new Set<string>();
  for (const r of rules) {
    if (restsADay(r, now)) wait.add(r.id);
    if (r.kind !== "preset_match" || memory.has(r.id)) continue;
    if (r.last_fired_at && now.getTime() - Date.parse(r.last_fired_at) < r.cooldown_minutes * 60_000) wait.add(r.id);
    else {
      const keys = told.filter((e) => e.rule_id === r.id).map((e) => `${e.market_id}|${e.side_index}`);
      if (keys.length) memory.set(r.id, new Set(keys));
    }
  }
  return wait;
}

/** Evaluate enabled rules once. Returns the events it inserted (dedupe_key unique per cooldown bucket). */
export async function runRules(rules: AlertRule[], d: Deps): Promise<AlertEvent[]> {
  const now = d.now ?? new Date();
  const out: AlertEvent[] = [];
  const room = () => !d.dailyCap || d.dailyCap.used + out.length < d.dailyCap.max;   // the daily cap, hard
  const tradesSent = new Set<string>();   // F16: one alert per trade per user, even when two of their rules match it
  for (const rule of rules) {
    // the weekly summary is one message a week (Monday only) about the user's own record: a busy Monday that used the
    // daily cap must not skip the week. Every other kind stops at the cap.
    if (!room() && rule.kind !== "weekly_results") continue;
    if (!rule.enabled || (d.kinds && !d.kinds.includes(rule.kind)) || d.resting?.(rule) || inQuietHours(rule, now, d.timeZone)) continue;
    let fired = false;
    if (rule.kind === "weekly_results") {
      // once a week, on Monday (the user's day): their own record from the bets they logged. Not a pick, not a recommendation.
      const wk = isoWeek(now, d.timeZone);
      if (wk.dow !== 1) continue;
      try {
        const since = now.getTime() - 7 * 86_400_000;
        const rows = (await d.repo.journal.list()).filter((r) => (r.result === "won" || r.result === "lost") && !!r.settled_at && Date.parse(r.settled_at) >= since);
        const won = rows.filter((r) => r.result === "won").length;
        out.push(await d.repo.alert_events.insert({
          rule_id: rule.id, market_id: "weekly", side_index: null,
          payload: { title: "Your week", message: rows.length ? `This week: ${won}–${rows.length - won} on the bets you logged.` : "No logged bets settled this week.", rule_name: rule.name, kind: rule.kind },
          sent_channels: ["in_app", ...(rule.channels.includes("push") ? ["push"] : [])],
          read_at: null, dedupe_key: `${rule.id}|week|${wk.key}`,
        }));
        await d.repo.alert_rules.update(rule.id, { last_fired_at: now.toISOString() });
      } catch { /* already sent this week, or the insert failed: the next run tries again */ }
      continue;
    }
    if (rule.kind === "settled") {
      // once per rule and market, ever: a resolved market never reopens, so no cooldown bucket in the key
      try {
        if (!d.fetchSettlement && !d.fetchSettlements) continue;
        const saved = await d.repo.watchlist.list();
        const placed: Placed[] = await d.repo.journal.list(), told = (id: string) => d.told?.has(`${rule.id}|${id}`) ?? false;
        const ids = [...new Set([...(rule.market_id ? [] : placedIds(placed, now, told)), ...decidedNow(watchedIds(rule, rules, rule.market_id ? [] : savedOver(saved, now), told), now)])];
        const known = d.fetchSettlements && ids.length ? await d.fetchSettlements(ids) : null;
        for (const id of ids) {
          const st = known ? known[id] : await d.fetchSettlement!(id).catch(() => null);
          if (!st?.resolved) continue;
          const m = await d.fetchMarket(id).catch(() => null), kept = betAsKept(id, rule, rules, saved, placed);
          if (!room()) break;
          try {
            out.push(await d.repo.alert_events.insert({
              rule_id: rule.id, market_id: id, side_index: kept?.side ?? st.winner_side_index,   // the side they have: the page it opens says whether that one won
              payload: settledPayload(rule, m, st.winner_side_index, kept, placed.filter((p) => p.market_id === id)),
              sent_channels: ["in_app", ...(rule.channels.includes("push") ? ["push"] : [])],
              read_at: null, dedupe_key: `${rule.id}|${id}|settled`,
            }));
            fired = true;
          } catch (e) {
            if (!(e instanceof UniqueViolation)) throw e;
          }
        }
      } catch { continue; }
      if (fired) await d.repo.alert_rules.update(rule.id, { last_fired_at: now.toISOString() });
      continue;
    }
    if (rule.kind === "big_trade") {
      try {
        let n = 0;
        for (const h of await bigTradeHits(rule, d, rules, now)) {
          const t = h.trade;
          const key = `${t.tx}|${t.token_id}`;
          if (tradesSent.has(key)) continue;
          if (n >= 10 || !room()) break;   // same cap as the other kinds
          tradesSent.add(key);
          n++;
          try {
            out.push(await d.repo.alert_events.insert({
              rule_id: rule.id, market_id: h.market.id, side_index: h.side.side_index,
              payload: {
                title: title(h.market), rule_name: rule.name, kind: rule.kind,
                message: `A ${usd0(t.usd)} ${t.side === "SELL" ? "sale" : "buy"} on ${h.side.outcome} at ${pct(t.price)}. Large trades are public; they are not a tip.`,
              },
              sent_channels: ["in_app", ...(rule.channels.includes("push") ? ["push"] : [])],
              // per user, not per rule: a second rule of theirs on the same trade hits this key and sends nothing
              read_at: null, dedupe_key: `bt|${d.owner ?? rule.id}|${t.tx}|${t.token_id}`,
            }));
            fired = true;
          } catch (e) {
            if (!(e instanceof UniqueViolation)) throw e;
          }
        }
      } catch { continue; }
      if (fired) await d.repo.alert_rules.update(rule.id, { last_fired_at: now.toISOString() });
      continue;
    }
    let hits: Hit[];
    try { hits = await candidates(rule, d); } catch { continue; }   // one bad rule never blocks the rest
    for (const h of hits.slice(0, 10)) {
      if (!room()) break;
      try {
        out.push(await d.repo.alert_events.insert({
          rule_id: rule.id, market_id: h.market.id, side_index: h.side.side_index,
          payload: { title: title(h.market, h.side), message: message(h.market, h.side, d.timeZone, h.live, d.odds, h.from), rule_name: rule.name, kind: rule.kind, ...(h.above === undefined ? {} : { above: h.above }) },
          sent_channels: ["in_app", ...(rule.channels.includes("push") ? ["push"] : [])],
          read_at: null, dedupe_key: rule.kind === "closing_soon" ? closingKey(rule, h.market) : dedupeKey(rule, h.market.id, h.side.side_index, now),
        }));
        fired = true;
      } catch (e) {
        if (!(e instanceof UniqueViolation)) throw e;   // already sent within the cooldown
      }
    }
    if (fired) await d.repo.alert_rules.update(rule.id, { last_fired_at: now.toISOString() });
  }
  return out;
}
