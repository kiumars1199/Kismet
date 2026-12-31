// Live page (overhaul step 8, owner Dec 8): games already in progress, Kalshi's price right now. Pure and client-safe: which index rows are
// "live", how they group, how they order, and the figures on a line. The server side (quotes, cache) is lib/data/live.ts.
// Rules: Pro and Premium only; Kalshi's own price only (no sportsbook chance, no model number, no in-game odds feed); grouped by game,
// the game that started last first (with more than LIVE_MAX_GAMES on, the ones traded most are shown); inside a game a NEUTRAL order (the game winner first, then by ticker): nothing is ranked or recommended.
import { kalshiPageUrl } from "@/lib/trade/urls";
import type { KalshiIndexFile } from "@/lib/types";
import { isKalshiGame, isPartOfGame, kalshiGameKey, kalshiGameRank } from "@/lib/kalshiGame";
import { feeMultIn } from "@/lib/kalshiId";
import { kalshiPaysText, kalshiPct, kalshiTitle } from "@/lib/kalshiHome";

export const LIVE_LABEL = "Live: Kalshi's price right now. No sportsbook chance during the game.";
export const LIVE_EMPTY = "No games in progress on Kalshi right now.";
export const LIVE_NEXT = "Starting next";
export const LIVE_MAX_NEXT = 6;
export const LIVE_DOWN = "Kalshi's prices are not available right now. Trying again.";
/** Under the games when some are left out. */
export const LIVE_MORE = "These are the games traded most on Kalshi. More are in progress there.";
export const LIVE_REFRESH_MS = 10_000;
/** A game whose estimated start is older than this is treated as over (Kalshi markets can stay open long after the final whistle). */
export const LIVE_WINDOW_S = 12 * 3600;
export const LIVE_LONG_S = 5 * 3600;
export const LIVE_MAX_GAMES = 12;
export const LIVE_MAX_LINES = 8;   // per game; 12 x 8 = 96 tickers, under the quote batch limit (100)

export interface LiveLine { ticker: string; title: string; ask: number; url: string; fee_mult?: number }   // ask: Kalshi's Yes buy price, dollars (0-1)
export interface LiveGame { key: string; title: string; startedAt: number; lines: LiveLine[] }
export interface LiveBody { games: LiveGame[]; at: number; unavailable?: boolean; more?: boolean; next?: NextGame[] }   // more: games in progress that are not here (LIVE_MAX_GAMES); next: only when none is in progress
/** A game that has not started: no price, only when it starts. */
export interface NextGame { key: string; title: string; startsAt: number }

type Tuple = KalshiIndexFile["rows"][number];
export interface LiveCandidate { ticker: string; question: string; label: string; url: string; key: string; startedAt: number; volume: number; fee_mult?: number }

const KALSHI_URL_RE = /^https:\/\/kalshi\.com\/markets\/[^\s]+$/;
const rankOf = (c: LiveCandidate) => kalshiGameRank({ kalshi_ticker: c.ticker, niche: "" });
const TICKERS = new Intl.Collator("en", { numeric: true });   // "2 or more" before "10 or more"
const byTicker = (a: LiveCandidate, b: LiveCandidate) => TICKERS.compare(a.ticker, b.ticker);
/** Neutral order inside a game: the game winner, then full-game spreads and totals, then by ticker. Never by price or chance. */
const neutral = (a: LiveCandidate, b: LiveCandidate) => rankOf(a) - rankOf(b) || byTicker(a, b);

/** The open full-game markets (winner, spread, total) of games that have started and are not settled, at `nowS` (unix s). */
export function liveCandidates(rows: readonly Tuple[], nowS: number, feeMult?: Record<string, number>): LiveCandidate[] {
  const out: LiveCandidate[] = [];
  for (const t of rows) {
    const [ticker, title, subtitle, topic, series, , , , volume, close] = t;
    const start = t[10];
    if (start == null || start > nowS || nowS - start > LIVE_WINDOW_S) continue;   // not started, unknown start, or long over
    if (close !== null && close <= nowS) continue;   // settled
    const m = { kalshi_ticker: ticker, niche: topic.split(".")[1] ?? topic };
    if (!isKalshiGame(m) || isPartOfGame({ ...m, question: title })) continue;
    const key = kalshiGameKey(m);
    if (!key) continue;
    const mult = feeMultIn(feeMult, t);
    out.push({ ticker, question: title, label: subtitle, url: kalshiPageUrl(series, ticker), key, startedAt: start, volume, ...(mult === undefined ? {} : { fee_mult: mult }) });
  }
  return out;
}

/** The markets of one game that fit: who wins, then its spreads and totals in turns, the ones traded most of each. Never chosen by price or chance.
 *  Dec 30: it was the first by ticker, and an NBA game has some 50 of them, so all six places went to one team's spreads ("Houston to win by 10",
 *  12, 14, 16, 18, 2): the other team's spreads and every total were never shown. */
function linesOf(cands: readonly LiveCandidate[]): LiveCandidate[] {
  const wins = cands.filter((c) => rankOf(c) === 0).sort(byTicker), kinds = new Map<string, LiveCandidate[]>();
  for (const c of cands) if (rankOf(c) !== 0) { const k = c.ticker.split("-")[0]!, l = kinds.get(k); if (l) l.push(c); else kinds.set(k, [c]); }
  const lists = [...kinds].sort(([a], [b]) => TICKERS.compare(a, b)).map(([, l]) => l.sort((a, b) => b.volume - a.volume || byTicker(a, b)));
  const rest: LiveCandidate[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) rest.push(l[i]!);
  return [...wins, ...rest].slice(0, LIVE_MAX_LINES).sort(neutral);
}

/** The candidates to ask Kalshi about: the games traded most, a neutral order inside each, capped so one poll is one small call. Dec 26: it was the
 *  games that started last, so on a busy evening (64 college games at once on Dec 30) an NBA or NFL game left the page as soon as twelve small games
 *  had started after it. A game that began over LIVE_LONG_S before `nowS` is most likely done and only waiting for its result: it goes last. */
export function liveAsk(cands: readonly LiveCandidate[], nowS = 0): LiveCandidate[] {
  const traded = new Map<string, number>();
  for (const c of cands) traded.set(c.key, (traded.get(c.key) ?? 0) + c.volume);
  const done = new Set(cands.filter((c) => nowS - c.startedAt > LIVE_LONG_S && nowS > 0).map((c) => c.key));
  const keys = [...traded].sort(([a, x], [b, y]) => Number(done.has(a)) - Number(done.has(b)) || y - x || (a < b ? -1 : 1)).slice(0, LIVE_MAX_GAMES).map(([k]) => k);
  return keys.flatMap((k) => linesOf(cands.filter((c) => c.key === k)));
}

/** "Los Angeles L vs Golden State Winner?" names a bet; the game is "Los Angeles L vs Golden State". */
const winnerName = (q: string): string => q.replace(/\s+winner\s*\??\s*$/i, "") || q;

/** With no game on, the page said so and stopped there (Dec 31). The games that start next: the ones traded most of the next 24 hours (of the next week when
 *  there are none), like the live ones, and the first to start first. By who wins, so each game is there once. */
export function nextGames(rows: readonly Tuple[], nowS: number): NextGame[] {
  const by = new Map<string, NextGame & { volume: number }>();
  for (const [ticker, title, , topic, , , , , volume, close, start] of rows) {
    if (start == null || start <= nowS || start - nowS > 7 * 86_400 || (close !== null && close <= nowS)) continue;
    const m = { kalshi_ticker: ticker, niche: topic.split(".")[1] ?? topic };
    if (kalshiGameRank(m) !== 0 || isPartOfGame({ ...m, question: title })) continue;
    const key = kalshiGameKey(m);
    if (!key) continue;
    const g = by.get(key);
    if (g) g.volume += volume; else by.set(key, { key, title: winnerName(title), startsAt: start, volume });
  }
  const all = [...by.values()], day = all.filter((g) => g.startsAt - nowS <= 86_400);
  return (day.length ? day : all).sort((a, b) => b.volume - a.volume || a.startsAt - b.startsAt).slice(0, LIVE_MAX_NEXT)
    .sort((a, b) => a.startsAt - b.startsAt || (a.key < b.key ? -1 : 1)).map(({ key, title, startsAt }) => ({ key, title, startsAt }));
}

/** The heading over a game's bets. Late in a game the winner's bets have no price left, and it read "Chicago vs Atlanta: Spread" over the totals too. */
const gameName = (c: LiveCandidate): string => (rankOf(c) === 0 ? winnerName(c.question) : c.question.replace(/:\s[^:]*$/, ""));

/** Group by game (most recently started first), lines in the neutral order. Lines with no live Yes price are dropped (a finished market has
 *  none). `quotes`: ticker -> Kalshi's Yes ask in dollars. */
export function groupLive(cands: readonly LiveCandidate[], quotes: ReadonlyMap<string, number | null>, nowS: number): LiveBody {
  const byGame = new Map<string, LiveCandidate[]>();
  for (const c of cands) {
    const ask = quotes.get(c.ticker);
    if (ask == null || !(ask > 0 && ask < 1)) continue;
    const list = byGame.get(c.key);
    if (list) list.push(c); else byGame.set(c.key, [c]);
  }
  const games: LiveGame[] = [...byGame.entries()].map(([key, list]) => {
    const sorted = list.slice().sort(neutral).slice(0, LIVE_MAX_LINES);
    return {
      key, title: gameName(sorted[0]!), startedAt: Math.max(...list.map((c) => c.startedAt)),
      lines: sorted.map((c) => ({
        ticker: c.ticker, title: kalshiTitle(c.question, c.label.trim() || "Yes"), ask: quotes.get(c.ticker)!,
        url: KALSHI_URL_RE.test(c.url) ? c.url : "https://kalshi.com", ...(c.fee_mult === undefined ? {} : { fee_mult: c.fee_mult }),
      })),
    };
  });
  games.sort((a, b) => b.startedAt - a.startedAt || (a.key < b.key ? -1 : 1));
  return { games: games.slice(0, LIVE_MAX_GAMES), at: nowS };
}

/** What one line prints: Kalshi's price as a percent and the payout after Kalshi's fee (the fee helper the Kalshi card uses). No cents. */
export const liveFigures = (ask: number, mult?: number): { price: string; pays: string } => ({ price: `Kalshi price ${kalshiPct(ask)}`, pays: `pays ${kalshiPaysText(ask, mult)}` });
