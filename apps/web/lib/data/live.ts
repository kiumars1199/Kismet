// Live page data (server only). Reads the Kalshi index for started, unsettled games, asks Kalshi for those tickers' current Yes price through the
// existing quote reader (lib/data/kalshi-live.ts: batched, 3 s timeout, its own 10 s per-ticker cache), and caches the finished answer for 10 s,
// so any number of people polling every 10 s cost Kalshi about one small request per instance per 10 s. Same answer for everyone (no personal pick).
import { canBeta } from "@/lib/beta";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { groupLive, liveAsk, liveCandidates, LIVE_MAX_GAMES, LIVE_REFRESH_MS, nextGames, type LiveBody } from "@/lib/live";
import { liveQuotes, liveQuotesOn } from "./kalshi-live";
import { getKalshiIndex } from "./store";

let held: { body: LiveBody; until: number } | undefined;
let inflight: Promise<LiveBody> | undefined;
export const _resetLive = () => { held = undefined; inflight = undefined; };

async function build(nowS: number): Promise<LiveBody> {
  const ix = await getKalshiIndex();
  if (!ix) return { games: [], at: nowS, unavailable: true };   // the list of bets could not be read: said "no games in progress", and took the games off an open page (Jan 2)
  const all = liveCandidates(ix.rows, nowS, ix.feeMult), cands = liveAsk(all, nowS);
  const none = (): LiveBody => ({ games: [], at: nowS, next: nextGames(ix.rows, nowS) });
  if (!cands.length) return none();
  if (!liveQuotesOn()) return { games: [], at: nowS, unavailable: true };
  const q = await liveQuotes(cands.map((c) => c.ticker));
  if (!q.size) return { games: [], at: nowS, unavailable: true };   // Kalshi did not answer: say so, never an empty "no games"
  const body = groupLive(cands, new Map([...q].map(([t, v]) => [t, v.yes])), nowS);
  if (!body.games.length) return none();   // started, but nothing on them is sold any more
  return new Set(all.map((c) => c.key)).size > LIVE_MAX_GAMES ? { ...body, more: true } : body;
}

/** The live games now. Cached for LIVE_REFRESH_MS (3 s when Kalshi did not answer); concurrent callers share one build. `now` (ms) is for tests. */
export async function liveSnapshot(now = Date.now()): Promise<LiveBody> {
  if (held && held.until > now) return held.body;
  return (inflight ??= build(Math.floor(now / 1000))
    .then((body) => { held = { body, until: now + (body.unavailable ? 3_000 : LIVE_REFRESH_MS) }; return body; })
    .finally(() => { inflight = undefined; }));
}

/** Is Live on for this viewer: Kalshi data permission and the Kalshi beta gate. The plan check is the caller's: can(tier, "live_data"). */
export const liveOn = (me: Parameters<typeof canBeta>[0]): boolean => kalshiDataEnabled() && canBeta(me, "kalshi");
