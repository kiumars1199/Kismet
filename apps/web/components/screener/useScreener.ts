"use client";

// Screener state: the URL is the only source of truth (lib/filters/url.ts); data comes from lib/api.ts.
import { usePathname, useSearchParams } from "next/navigation";
import { softNav } from "@/lib/softNav";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchFlags, fetchMarkets, fetchMeta, flagsInHand, type MarketsResponse, type MetaResponse } from "@/lib/api";
import { resolveUserFilters, savedKeys } from "@/lib/filters/user";
import type { FilterState } from "@/lib/filters/state";
import { parse, serialize } from "@/lib/filters/url";
import { usePicked, useProfile } from "@/lib/repo/hooks";
import { useCameBack } from "@/lib/online";
import { wentBack } from "@/lib/wentBack";
import { useLiveKalshi } from "./useLiveKalshi";

export type Mode = "markets" | "flags";

import { BEST_BETS_VERDICTS } from "@/lib/filters/state";
import { leaveSavedTopics } from "@/lib/filters/default-topics";
export { BEST_BETS_VERDICTS };

/** `defaults` (the Ice home's first range): applied only when `owns` says the URL doesn't choose the view itself (lib/ice-home ownsHome). */
export type Defaults = { patch: Partial<FilterState>; owns: (params: URLSearchParams) => boolean; always?: Partial<FilterState>; venue?: FilterState["venue"] };   // venue: the home's venue while the URL has no ven (K1: Kalshi, when its data is on)
function stateFrom(params: URLSearchParams, mode: Mode, defaults?: Defaults): FilterState {
  const base = { ...parse(params), ...(defaults?.always ?? {}), ...(defaults?.venue && !params.has("ven") ? { venue: defaults.venue } : {}) };   // `always`: applied whatever the URL says (the Ice home's strict tier)
  const s = defaults && !defaults.owns(params) ? { ...base, ...defaults.patch } : base;
  if (mode === "markets") return s;
  return {
    ...s,
    view: "flags",
    verdicts: params.has("vd") ? s.verdicts : BEST_BETS_VERDICTS,
  };
}

/** Query string for a state on a page; Best bets omits its own defaults so its URL stays short. */
export function queryFor(s: FilterState, mode: Mode): string {
  const p = serialize(s);
  if (mode === "flags") {
    p.delete("view");
    if (p.get("vd") === BEST_BETS_VERDICTS.join(",")) p.delete("vd");
  }
  const q = p.toString();
  return q ? `?${q}` : "";
}

// Scan meta changes at most once per scan; one request per page load is enough.
let metaPromise: Promise<MetaResponse> | null = null;
export function useMeta() {
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  useEffect(() => {
    let live = true;
    (metaPromise ??= fetchMeta().catch((e) => ((metaPromise = null), Promise.reject(e))))
      .then((m) => live && setMeta(m))
      .catch(() => {});
    return () => void (live = false);
  }, []);
  return meta;
}

/** `extra`: server pages appended by "Show more" after `data` (QA-A #71: counted, not inferred from row counts, which
 *  live re-pricing can shrink below a full page). */
type Result = { key: string; data?: MarketsResponse; more?: MarketsResponse["rows"]; moreGroups?: NonNullable<MarketsResponse["groups"]>; extra?: number; error?: string };

/** The address each server-rendered first page was for. A search or a filter changes the address without asking the server for the page again
 *  (lib/softNav.ts), so going to a bet and Back draws the page Next kept, with the list of the address it first loaded with: the box said "eth" and
 *  the tab "1.5–3x" over the unfiltered list (Dec 28). The object is the same one on Back, and a new one whenever the server was asked. */
const firstPageOf = new WeakMap<MarketsResponse, string>();
/** The last list on screen in each view, for that Back: it is there at once, with the pages "Show more" had added, so the place on the page is too. */
const lastShown: Partial<Record<Mode, { at: number; res: Result }>> = {};
const SHOWN_MS = 10 * 60_000;
const shownBefore = (mode: Mode, key: string): Result | undefined => {
  const l = lastShown[mode];
  return l && l.res.key === key && Date.now() - l.at < SHOWN_MS ? l.res : undefined;
};

/** `serverPage`: the server-rendered first page for the URL the page loaded with; used instead of the first fetch. */
export function useScreener(mode: Mode, serverPage?: MarketsResponse, defaults?: Defaults) {
  const params = useSearchParams();
  const pathname = usePathname();

  // drawer params (m, side) don't change the list
  const key = useMemo(() => {
    const p = new URLSearchParams(params);
    p.delete("m");
    if (/^[01]$/.test(p.get("side") ?? "")) p.delete("side");   // side=no in an older link is the "Which side" filter
    return p.toString();
  }, [params]);
  const [initial] = useState(() => {
    if (!serverPage) return undefined;
    if (!firstPageOf.has(serverPage)) firstPageOf.set(serverPage, key);
    return firstPageOf.get(serverPage) === key ? serverPage : undefined;
  });
  const state = useMemo(() => stateFrom(new URLSearchParams(key), mode, defaults), [key, mode, defaults]);

  const profile = useProfile();
  // "Mine" filters resolve in the browser (lib/filters/user.ts): favorites → topics, watchlist → ids.
  // Read only when that filter is on: every star tapped drew all the cards again (Dec 31).
  const watchKey = usePicked("watchlist", (list) => (state.watchlisted_only ? savedKeys(list) : ""));
  const favKey = state.favorites_only && !state.topics?.length ? profile.favorite_topics.join(",") : "";   // F5: /bets?fav=1&t=… already carries the topics
  const query = useMemo(
    () => resolveUserFilters(state, { favorites: favKey ? favKey.split(",") : [], saved: watchKey }),
    [state, favKey, watchKey],
  );
  // The server already resolved "Your topics" for the URL the page loaded with (firstPage), so the profile landing later is not a new
  // question: it refetched the same answer and "Updating bets…" came and went (CLS 0.024). `query` still carries the favorites, so "Show more" asks for the right pages.
  const initialKey = useRef(initial ? key : null);
  // The home's own range is not in the address. It changes under an open Today when a slow save of "Today opens on" is answered after the tap on
  // Today (Dec 28): the tab went to 1.5–3x and the list under it stayed the old range's.
  const opensOn = defaults && !defaults.owns(new URLSearchParams(key)) ? `${defaults.patch.pays_min ?? ""}-${defaults.patch.pays_max ?? ""}` : "";
  const fetchKey = `${mode}?${key}#${watchKey}#${initialKey.current === key ? "" : favKey}#${opensOn}`;
  const load = useCallback(
    (s: typeof query, init?: RequestInit) =>
      (mode === "flags" ? fetchFlags : fetchMarkets)(s, init),
    [mode],
  );

  // Back to an address nobody filtered: the page Next kept is the first 50 bets, so after "Show more" a bet opened from further down came back to the top of
  // the page (Jan 2). Any other way here (a tab, a link) takes the server's list.
  const [held, setRes] = useState<Result>(() => (wentBack() !== null && serverPage && shownBefore(mode, fetchKey)) || (initial ? { key: fetchKey, data: initial } : (serverPage && shownBefore(mode, fetchKey)) || { key: "" }));
  const [retry, setRetry] = useState(0);
  // The list for this URL may be here already (the payout tabs' lists come with their counts): then it is drawn in the tap's own frame, with no
  // dimmed "Updating bets…" step before it. The effect below then holds the same answer.
  const inHand = useMemo(() => {
    if (held.key === fetchKey || retry || mode !== "flags" || query.q) return undefined;
    const s = serialize(query).toString();
    return flagsInHand(s ? `?${s}` : "");
  }, [held.key, fetchKey, retry, mode, query]);
  const res = useMemo<Result>(() => (inHand ? { key: fetchKey, data: inHand } : held), [inHand, fetchKey, held]);
  useEffect(() => { if (res.data && !res.error) lastShown[mode] = { at: Date.now(), res }; }, [mode, res]);
  const first = useRef(held.key === fetchKey);
  useEffect(() => {
    if (first.current) {   // the server already sent this page, or it was on screen before Back
      first.current = false;
      if (held.key === fetchKey) return;
    }
    const ac = new AbortController();
    load(query, { signal: ac.signal, ...(retry ? { cache: "no-store" as const } : {}) })   // a retry (an error, a new scan) never takes a list kept from before
      .then((data) => { if (!ac.signal.aborted) setRes({ key: fetchKey, data }); })
      .catch((e) => !ac.signal.aborted && setRes((r) => ({ key: fetchKey, data: r.data, error: String(e?.message ?? e) })));
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchKey, retry]);

  // back after a while: the list is asked for again behind the one on screen, which stays until the new one is here, and stays if it can't be had
  const asked = useRef(fetchKey);
  useEffect(() => { asked.current = fetchKey; }, [fetchKey]);
  useCameBack(() => {
    const mine = fetchKey;
    load(query, { cache: "no-store" }).then((data) => { if (asked.current === mine) setRes({ key: mine, data }); }, () => {});
  });

  const set = useCallback(
    (patch: Partial<FilterState>, opts?: { replace?: boolean }) => {
      const href = pathname + queryFor({ ...state, page: 1, ...leaveSavedTopics(state, patch, profile.favorite_topics) }, mode);
      softNav(href, { replace: opts?.replace, scroll: !!patch.page });
    },
    [state, pathname, mode, profile.favorite_topics],
  );
  const reset = useCallback(() => softNav(pathname), [pathname]);

  /** Append the next page without touching the URL (Best bets "Show more"). */
  const [loadingMore, setLoadingMore] = useState(false);
  // QA-A #71: the last page the server has is the last "Show more"; asking past it got a 400 (the dead last click)
  const lastPage = res.data ? res.data.page + (res.extra ?? 0) : 0;
  const hasMore = !!res.data && lastPage < res.data.pages;
  const loadMore = useCallback(async () => {
    if (!res.data || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = await load({ ...query, page: lastPage + 1 });
      // QA-A #46: a page from another scan (a new scan landed, or another server answered) would skip or repeat bets.
      // Start the list again from page 1 of one scan instead of appending.
      if (next.scanned_at !== undefined && res.data.scanned_at !== undefined && next.scanned_at !== res.data.scanned_at) {
        setRetry((n) => n + 1);
        return;
      }
      setRes((r) => {
        if (r.key !== fetchKey) return r;
        const offset = (r.data?.rows.length ?? 0) + (r.more?.length ?? 0);   // next page's group starts shift past the rows already held
        const groups = next.groups?.map((g) => ({ ...g, start: g.start + offset }));
        return { ...r, more: [...(r.more ?? []), ...next.rows], moreGroups: groups ? [...(r.moreGroups ?? []), ...groups] : r.moreGroups, extra: Math.max((r.extra ?? 0) + 1, next.page - (r.data?.page ?? 1)) };   // the server skips a page live prices emptied
      });
    } catch {
      // a failed page leaves the list as it was; the button stays for another try
    } finally {
      setLoadingMore(false);
    }
  }, [res, loadingMore, hasMore, lastPage, load, query, fetchKey]);

  const fresh = res.key === fetchKey;
  const data = fresh && !res.error ? res.data : undefined;
  const more = fresh ? res.more : undefined;
  const live = useLiveKalshi(data?.rows, more);
  return {
    state, set, reset, mode,
    /** what the server was asked: `state` with "My list only" and "My topics only" as the bets and topics they stand for */
    query,
    // T-291 #11: only this URL's own answer. While a filter change loads (or after it failed) the list shows its
    // skeleton or error, never the previous filter's rows. The facet counts keep the last answer so the pills don't jump.
    data: useMemo(() => (data && live.rows !== data.rows ? { ...data, rows: live.rows! } : data), [data, live.rows]),
    facets: res.data?.facets,
    more: live.more ?? [],
    moreGroups: fresh ? (res.moreGroups ?? []) : [],
    loading: !fresh,
    error: fresh ? res.error : undefined,
    retry: () => setRetry((n) => n + 1),
    loadMore, loadingMore,
    /** another server page exists after the ones held */
    hasMore: fresh && !res.error && hasMore,
  };
}
