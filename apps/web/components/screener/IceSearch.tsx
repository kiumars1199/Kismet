"use client";

// UI v2 Search (docs/design/ui-v2 Search): a search on Best bets shows the best bets that match first ("Best bets · N", the ranked
// rows), then "Other markets · no edge right now": the matching open markets that aren't a best bet, with their price only (no chance:
// we don't call them a bet). Never a dead end: with no best bet in the results it says so, with Alert me and Check a bet.
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useWhen } from "@/components/market/When";
import { drawerHref, useOpenDrawer } from "@/components/market/drawer";
import { fetchMarkets, type ApiRow } from "@/lib/api";
import { sideHasEdge } from "@/lib/data/edge";
import { betQuote } from "@/lib/betFigures";
import { plainTitle } from "@/lib/card";
import { checkHref } from "@/lib/check/href";
import { sportLabel, wholePct } from "@/lib/ice-home";

const caption = "text-xs font-bold uppercase tracking-[0.08em] text-faint";

/** "Searching “browns”" with Cancel: clears the search, back to the ranked home. */
export function SearchHead({ q, onSearch }: { q: string; onSearch: (q: string) => void }) {
  const pathname = usePathname();
  return (
    // docs/design/ui-v2 Search: the search box with the query, and Cancel back to the ranked home
    <form role="search" aria-label="Search bets" className="flex items-center gap-2.5"
      onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get("q") ?? "").trim(); if (v) onSearch(v); }}>
      <h1 className="sr-only">Search results for {q}</h1>
      <label className="flex min-h-12 flex-1 items-center gap-2.5 rounded-[14px] border border-accent bg-surface px-3.5">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none text-muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input key={q} name="q" defaultValue={q} aria-label="Search bets" data-testid="search-input" enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent text-base text-text outline-none" />
      </label>
      <Link href={pathname} data-testid="search-cancel" className="inline-flex min-h-11 flex-none items-center text-[15px] font-semibold text-accent">Cancel</Link>
    </form>
  );
}

/** "Best bets · 1": the caption over the matching best bets. */
export function SearchBestCaption({ total }: { total: number | undefined }) {
  return <h2 data-testid="search-best-h" className={caption}>Best bets · {total ?? "…"}</h2>;
}

/** No best bet matches the search: say so, with the two ways forward. */
/** `firstOther`: the first open market listed below (undefined while that list loads, null when nothing matches at all). */
export function SearchNoBest({ q, firstOther, none = false }: { q: string; firstOther?: ApiRow | null; none?: boolean }) {
  const btn = "inline-flex min-h-12 flex-1 items-center justify-center rounded-[14px] px-4 text-[15px] font-bold";
  return (
    <section data-testid="search-no-best" className="flex flex-col gap-3 rounded-[18px] border border-border bg-surface p-4">
      <p className="text-[15px] text-text">
        {firstOther === null
          ? (none ? <>No bet passes our checks today, and no open market matches “{q}”.</> : <>Nothing matches “{q}” right now: no best bet and no open market.</>)
          : none
            ? <>No bet passes our checks today, so nothing for “{q}” is a best bet. The markets below are open; none of them is a pick.</>
            : <>No best bet matches “{q}” right now. The markets below are open, but their price shows no edge.</>}
      </p>
      <div className="flex gap-2">
        <Link href="/alerts" className={`${btn} bg-accent text-on-accent hover:bg-accent-hover`}>Alert me</Link>
        <Link href={firstOther ? checkHref(firstOther.market.id, firstOther.side.side_index as 0 | 1) : "/check"} className={`${btn} border border-border text-text hover:bg-raised`}>Check a bet</Link>
      </div>
    </section>
  );
}

function OtherRow({ r }: { r: ApiRow }) {
  const { open } = useOpenDrawer();
  const when = useWhen(r.market.closes_at);
  const q = betQuote(r.market, r.side);
  return (
    <li className="border-b border-border">
      <a href={drawerHref(r.market.id, r.side.side_index)} data-testid="other-market" data-market-id={r.market.id}
        onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open(r.market.id, r.side.side_index); }}
        className="flex min-h-14 items-center justify-between gap-3 py-2 hover:bg-raised/40">
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-text">{plainTitle(r.market, r.side)}</span>
          <span className="text-[13px] text-faint">{sportLabel(r.market)} · {when.game}</span>
        </span>
        <span className="flex-none text-sm text-muted">price {wholePct(q.ask)}</span>
      </a>
    </li>
  );
}

/** The other open markets that match `q`, minus the best bets already shown (`exclude`). */
export function OtherMarkets({ q, exclude, onFirst }: { q: string; exclude: Set<string>; onFirst?: (r: ApiRow | null | undefined) => void }) {
  const [rows, setRows] = useState<ApiRow[] | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setRows(null);
    fetchMarkets({ q, page_size: 20, group_by_event: false }, { signal: ac.signal })
      .then((d) => setRows(d.rows))
      .catch(() => !ac.signal.aborted && setRows([]));
    return () => ac.abort();
  }, [q]);
  // never a best bet here: not the rows shown above, and not one hidden under "+N more", locked on Free or on a later page (review #193)
  const list = (rows ?? []).filter((r) => !exclude.has(r.market.id) && !sideHasEdge(r.market, r.side)).slice(0, 10);
  // undefined while loading, null once loaded with nothing (so the copy above never points at an empty list)
  useEffect(() => { onFirst?.(rows === null ? undefined : (list[0] ?? null)); }, [rows === null, list[0]?.market.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (rows !== null && !list.length) return null;
  return (
    <section aria-labelledby="other-h" data-testid="other-markets" className="mt-2 flex flex-col gap-1">
      <h2 id="other-h" className={caption}>Other markets · no edge right now</h2>
      {rows === null
        ? <div aria-busy="true" className="h-40 animate-pulse rounded-[14px] bg-surface" />
        : <ul className="flex flex-col">{list.map((r) => <OtherRow key={`${r.market.id}:${r.side.side_index}`} r={r} />)}</ul>}
    </section>
  );
}
