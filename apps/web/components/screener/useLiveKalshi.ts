"use client";
// Dec 26: a list left open kept the Kalshi prices it opened with, for up to 10 minutes away and for as long as it stayed on screen. The cards now take
// Kalshi's price in place: no card moves, comes or goes, and what is open stays open. The list itself is still asked for again after a while away (useCameBack).
import { useMemo, useState } from "react";
import { fetchRow, type ApiRow } from "@/lib/api";
import { isKalshiBet } from "@/lib/kalshiHome";
import { useWhileWatched } from "@/lib/online";
import type { Market } from "@/lib/types";

/** Between two looks while the list is on screen. */
export const LIST_LOOK_MS = 60_000;
/** Cards kept fresh in one list: two requests (lib/api.ts SOME_MAX). */
const LIST_MAX = 80;

/** When Kalshi was read for this bet, unix s; 0 = no price of Kalshi's in it. */
const readAt = (m: Market | undefined): number => Math.max(0, ...(m?.sides.map((s) => s.xvenue?.at ?? 0) ?? []));

/** The row at `m`'s prices, when they are Kalshi's and newer than the row's own. Nobody selling that side now, or an older answer: the row as it was. */
export function atNewerPrice(r: ApiRow, m: Market | undefined): ApiRow {
  const side = m?.sides.find((s) => s.side_index === r.side.side_index), at = side?.xvenue?.at, had = r.side.xvenue?.at;
  if (!m || !side || at === undefined || (had !== undefined && at <= had)) return r;
  return { ...r, market: { ...r.market, sides: m.sides, best: m.best }, side: { ...r.side, ...side } };
}

/** `rows` and the pages under them ("Show more"), with Kalshi's prices kept fresh while someone is looking. The same arrays when nothing is newer. */
export function useLiveKalshi(rows: ApiRow[] | undefined, more: ApiRow[] | undefined): { rows?: ApiRow[]; more?: ApiRow[] } {
  const [got, setGot] = useState<ReadonlyMap<string, Market>>(new Map());
  const ids = useMemo(() => [...new Set([...(rows ?? []), ...(more ?? [])].filter((r) => isKalshiBet(r.market)).map((r) => r.market.id))].slice(0, LIST_MAX), [rows, more]);
  useWhileWatched(async () => {
    const answers = await Promise.allSettled(ids.map((id) => fetchRow(id)));
    // added to what was read before: one look without an answer put every card back to the price the list opened with
    setGot((had) => {
      const next = new Map([...had].filter(([id]) => ids.includes(id)));
      for (const a of answers) if (a.status === "fulfilled" && readAt(a.value) >= readAt(next.get(a.value.id))) next.set(a.value.id, a.value);
      return next;
    });
  }, LIST_LOOK_MS, { on: ids.length > 0 });
  const at = (list: ApiRow[] | undefined) => {
    if (!list || !got.size) return list;
    const next = list.map((r) => atNewerPrice(r, got.get(r.market.id)));
    return next.some((r, i) => r !== list[i]) ? next : list;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return { rows: useMemo(() => at(rows), [rows, got]), more: useMemo(() => at(more), [more, got]) };
}
