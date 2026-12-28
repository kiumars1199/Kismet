"use client";
// Dec 26: a list left open kept the Kalshi prices it opened with, for up to 10 minutes away and for as long as it stayed on screen. The cards now take
// Kalshi's price in place: no card moves, comes or goes, and what is open stays open. The list itself is still asked for again after a while away (useCameBack).
import { useMemo, useRef, useState } from "react";
import { fetchRow, type ApiRow } from "@/lib/api";
import type { KalshiRow } from "@/lib/data/kalshi-index";
import { KALSHI_ID_PREFIX, isKalshiBet } from "@/lib/kalshiHome";
import { useWhileWatched } from "@/lib/online";
import type { Market } from "@/lib/types";

/** Between two looks while the list is on screen. */
export const LIST_LOOK_MS = 60_000;
/** Bets asked about in one look: four requests at most (lib/api.ts SOME_MAX). */
export const LOOK_MAX = 160;
/** Which bets the `turn`-th look asks about. All of them, up to LOOK_MAX; a longer list takes turns, from its end: what "Show more" just added is what
 *  is on the screen. Dec 28: only the first 80 were ever asked about, so with "Show more", or 100 or 200 a page, the ones being read kept the price
 *  the list opened with. */
export function inTurn(ids: string[], turn: number): string[] {
  if (ids.length <= LOOK_MAX) return ids;
  const end = ids.length - (turn % Math.ceil(ids.length / LOOK_MAX)) * LOOK_MAX;
  return ids.slice(Math.max(0, end - LOOK_MAX), end);
}

/** When Kalshi was read for this bet, unix s; 0 = no price of Kalshi's in it. */
const readAt = (m: Market | undefined): number => Math.max(0, ...(m?.sides.map((s) => s.xvenue?.at ?? 0) ?? []));

/** The row at `m`'s prices, when they are Kalshi's and newer than the row's own. Nobody selling that side now, or an older answer: the row as it was. */
export function atNewerPrice(r: ApiRow, m: Market | undefined): ApiRow {
  const side = m?.sides.find((s) => s.side_index === r.side.side_index), at = side?.xvenue?.at, had = r.side.xvenue?.at;
  if (!m || !side || at === undefined || (had !== undefined && at <= had)) return r;
  return { ...r, market: { ...r.market, sides: m.sides, best: m.best }, side: { ...r.side, ...side } };
}

/** What each of these bets costs now, looked up while someone is there: empty until the first look. `ids`: the same array while the list is. */
function useMarketsNow(ids: string[]): ReadonlyMap<string, Market> {
  const [got, setGot] = useState<ReadonlyMap<string, Market>>(new Map());
  const turn = useRef({ ids, n: 0 });
  useWhileWatched(async () => {
    if (turn.current.ids !== ids) turn.current = { ids, n: 0 };
    const answers = await Promise.allSettled(inTurn(ids, turn.current.n++).map((id) => fetchRow(id)));
    // added to what was read before: one look without an answer put every card back to the price the list opened with
    setGot((had) => {
      const next = new Map([...had].filter(([id]) => ids.includes(id)));
      for (const a of answers) if (a.status === "fulfilled" && readAt(a.value) >= readAt(next.get(a.value.id))) next.set(a.value.id, a.value);
      return next;
    });
  }, LIST_LOOK_MS, { on: ids.length > 0 });
  return got;
}

/** A row of All bets at `m`'s Yes price, when that was read later than the row's own. */
export function rowAtNewerPrice(r: KalshiRow, m: Market | undefined): KalshiRow {
  const yes = m?.sides.find((s) => s.side_index === 0), at = yes?.xvenue?.at;
  if (!yes || at === undefined || at <= (r.at ?? 0)) return r;
  const cents = Math.round(yes.ask * 1e6) / 1e4;   // sub-cent kept, as rowAtAsk (lib/data/kalshi-index.ts)
  return { ...r, ask_cents: cents, price_cents: cents, at };
}

/** All bets with Kalshi picked (Dec 27): its rows are not cards with a Market, so they were left at the price the page opened with. */
export function useLiveKalshiRows(rows: KalshiRow[]): KalshiRow[] {
  const ids = useMemo(() => rows.filter((r) => r.has_page).map((r) => KALSHI_ID_PREFIX + r.ticker), [rows]);
  const got = useMarketsNow(ids);
  return useMemo(() => (got.size ? rows.map((r) => rowAtNewerPrice(r, got.get(KALSHI_ID_PREFIX + r.ticker))) : rows), [rows, got]);
}

/** `rows` and the pages under them ("Show more"), with Kalshi's prices kept fresh while someone is looking. The same arrays when nothing is newer. */
export function useLiveKalshi(rows: ApiRow[] | undefined, more: ApiRow[] | undefined): { rows?: ApiRow[]; more?: ApiRow[] } {
  const ids = useMemo(() => [...new Set([...(rows ?? []), ...(more ?? [])].filter((r) => isKalshiBet(r.market)).map((r) => r.market.id))], [rows, more]);
  const got = useMarketsNow(ids);
  const at = (list: ApiRow[] | undefined) => {
    if (!list || !got.size) return list;
    const next = list.map((r) => atNewerPrice(r, got.get(r.market.id)));
    return next.some((r, i) => r !== list[i]) ? next : list;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return { rows: useMemo(() => at(rows), [rows, got]), more: useMemo(() => at(more), [more, got]) };
}
