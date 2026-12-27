"use client";

// /markets "All markets" (F-01): grouped rows on desktop, compact cards on mobile, URL-driven.
import { cleanEventLine } from "@/lib/format";
import { Ago } from "@/components/clock";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { fetchEvent, groupRows, type ApiGroup, type ApiRow, type MarketsResponse } from "@/lib/api";
import { pickSide, sideOk } from "@/lib/filters/apply";
import { emptyList } from "@/lib/filters/empty";
import { NO_KALSHI_FILTERS, kalshiFiltered, kalshiPill } from "@/lib/filters/kalshiList";
import { defaultState } from "@/lib/filters/state";
import { formatCount } from "@/lib/format";
import { useProfile } from "@/lib/repo/hooks";
import { PresetBar } from "@/components/presets/PresetBar";
import { QuickChips } from "@/components/presets/QuickChips";
import { KalshiViewLinks } from "@/components/presets/KalshiViewLinks";
import { ExportCsv } from "@/components/presets/ExportCsv";
import { MarketCard } from "@/components/market/MarketCard";
import { Skeleton } from "@/components/market/bits";
import { FilterPills } from "@/components/search/FilterPills";
import { SearchChips } from "@/components/search/SearchChips";
import { AppliedPills } from "./AppliedPills";
import type { Item } from "./MarketTable";
import { EmptyState, ErrorState, StaleBanner } from "./States";
import { useDesktop } from "./useDesktop";
import { useMeta, useScreener } from "./useScreener";
import { usePublishScan } from "@/lib/scanClock";
import { ListSearch } from "./ListSearch";
import { SortNote } from "./SortNote";
import { KalshiResults } from "./KalshiResults";
import { UnpricedResults } from "./UnpricedResults";
import { VenueAvailabilityBar } from "@/components/venues/VenueAvailability";

// The table for computers and its library, about 35 kB: a phone only ever shows cards and downloaded it too (Dec 27). A wide screen asks for it as soon as
// this file runs, not when the table is first drawn.
let tableHere = false;
const loadTable = () => import("./MarketTable").then((m) => { tableHere = true; return m; });
const MarketTable = dynamic(() => loadTable().then((m) => m.MarketTable), { loading: () => null });   // `loading` also keeps the wait to the table: without it the whole page waited, and an early tap was lost
if (typeof window !== "undefined" && window.matchMedia?.("(min-width: 768px)").matches) void loadTable().catch(() => {});

const VENUES = [["all", "All"], ["kalshi", "Kalshi"], ["polymarket", "Polymarket"]] as const;

type Expanded = Record<string, { rows?: ApiRow[]; loading?: boolean }>;

/** initial: the server's /api/markets page 1 for this URL (no first fetch). phone: the server knows it is one, so its page has no table. */
export function MarketsScreener({ initial, scannedAt, kalshiOn, phone }: { initial?: MarketsResponse; scannedAt?: number; kalshiOn?: boolean; phone?: boolean } = {}) {
  const sc = useScreener("markets", initial);
  const { state, set, reset, data, loading, error } = sc;
  const meta = useMeta();
  const desktop = useDesktop(phone);
  const pro = useProfile().numbers_mode === "pro";
  // F3: the venue chips are decided on the server (kalshiOn: permission on and a Kalshi index loaded), so the row is in the
  // first paint and nothing shifts when /api/meta lands; the meta count is only the fallback when the page gave no answer.
  const showVenues = kalshiOn ?? (meta?.counts.kalshi ?? 0) > 0;
  const kalshiView = showVenues && state.venue === "kalshi";

  // A phone's first screen was five rows of buttons and no bet (Dec 24). Saved views, the quick chips and the export wait behind one button there;
  // from 768 px everything is where it was. Hidden with CSS, so the server's page and the browser's are the same.
  const [tools, setTools] = useState(false);
  const wide = tools ? "contents" : "hidden md:contents";

  const [expanded, setExpanded] = useState<Expanded>({});
  useEffect(() => setExpanded({}), [data]);

  const toggle = async (g: ApiGroup) => {
    if (expanded[g.event_id]?.rows) return setExpanded(({ [g.event_id]: _, ...rest }) => rest);
    setExpanded((e) => ({ ...e, [g.event_id]: { loading: true } }));
    try {
      const ev = await fetchEvent(g.event_id);
      const shown = new Set(groupRows(data!, g).map((r) => r.market.id));
      const rows = ev.markets.flatMap((m) => {
        const side = pickSide(m, state.side);
        return !shown.has(m.id) && side && sideOk(side, state) ? [{ market: m, side }] : [];
      });
      setExpanded((e) => ({ ...e, [g.event_id]: { rows } }));
    } catch {
      setExpanded(({ [g.event_id]: _, ...rest }) => rest);
    }
  };

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    if (!data.groups) return data.rows.map((r) => ({ kind: "row", r }));
    return data.groups.flatMap((g) => {
      const ex = expanded[g.event_id];
      const out: Item[] = [{ kind: "group", g }, ...groupRows(data, g).map((r): Item => ({ kind: "row", r })), ...(ex?.rows ?? []).map((r): Item => ({ kind: "row", r }))];
      const hidden = g.size - g.count;
      if (hidden > 0) out.push({ kind: "more", g, hidden, expanded: !!ex?.rows, loading: ex?.loading });
      return out;
    });
  }, [data, expanded]);

  // every list on the page counts: a search whose only bets are on Kalshi, or not priced yet, read "0 bets match" above them (Dec 24)
  const found = (data?.total ?? 0) + (data?.kalshi?.total ?? 0) + (data?.unpriced?.total ?? 0);
  const empty = emptyList(state);

  // QA-A #46: the scan the rows on screen come from; the header pill names the same one
  const scanned = data?.scanned_at ?? scannedAt ?? meta?.meta.scanned_at;
  usePublishScan(scanned);
  const tableNow = <MarketTable items={items} sort={state.sort} onSort={(sort) => set({ sort })} onToggleGroup={toggle} pro={pro} loading={loading} />;
  // Until the table's code is here the server's own table stays as it is: any change to it in that moment made React take it off the page and put it
  // back, and everything under it jumped.
  const [firstTable] = useState(tableNow);
  const [tableReady, setTableReady] = useState(() => tableHere);
  useEffect(() => {
    if (desktop === false || tableReady) return;
    let on = true;
    loadTable().then(() => { if (on) setTableReady(true); }, () => {});
    return () => { on = false; };
  }, [desktop, tableReady]);
  const table = tableReady ? tableNow : firstTable;
  const cards = (
              <ul className={`flex flex-col gap-2.5 ${loading ? "opacity-60" : ""}`}>
                {items.map((it) =>
                  it.kind === "group" ? (
                    <li key={`g${it.g.event_id}`} className="px-1 pt-3 font-heading text-sm font-semibold text-soft">{cleanEventLine(it.g.event)}</li>
                  ) : it.kind === "row" ? (
                    <li key={`${it.r.market.id}:${it.r.side.side_index}`} className="card-offscreen"><MarketCard r={it.r} pro={pro} /></li>
                  ) : (
                    <li key={`m${it.g.event_id}`}>
                      <button type="button" onClick={() => toggle(it.g)} aria-expanded={it.expanded} className="min-h-11 px-1 text-[13px] text-accent-hover">
                        {it.loading ? "Loading…" : it.expanded ? "Show fewer" : `+${formatCount(it.hidden)} more in this event`}
                      </button>
                    </li>
                  ),
                )}
              </ul>
  );

  // no search and no filter: every bet is on the list, and "812 Kalshi bets match · 812 open on Kalshi" said it twice (Dec 25)
  const kalshiAll = !state.q?.trim() && !state.topics?.length && !state.categories?.length && !kalshiFiltered(state);
  return (
    <div className="mx-auto flex w-full max-w-[1600px] gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-bold leading-tight tracking-tight md:text-[34px]">All bets</h1>
            {/* one line, also after /api/meta lands (CLS). It read "477 bets match · 527 open (502 priced) · scanned …": three counts, and nothing said why they differ (Dec 24) */}
            <p data-testid="markets-count-line" className="mt-1 min-h-5 text-sm text-muted">
              {kalshiView
                ? (data?.kalshi ? kalshiAll ? `${formatCount(data.kalshi.total)} ${data.kalshi.total === 1 ? "bet" : "bets"} open on Kalshi` : `${formatCount(data.kalshi.total)} ${data.kalshi.total === 1 ? "Kalshi bet matches" : "Kalshi bets match"}` : "Loading bets…")
                : data ? `${formatCount(found)} ${found === 1 ? "bet matches" : "bets match"}` : "Loading bets…"}
              {meta && (kalshiView
                ? !kalshiAll && <> · {formatCount(meta.counts.kalshi)} open on Kalshi</>
                : <> · prices from <Ago at={scanned} /></>)}
            </p>
          </div>
          {/* the button mounts after /api/me answers: its row is reserved (min-h-11, own line on a phone), so the filter rows
              below don't jump 56 px (CLS, F3 review). The Kalshi view has no export, so it has no row. */}
          {!kalshiView && (
            <div className={`${tools ? "flex" : "hidden md:flex"} min-h-11 w-full flex-wrap items-center gap-2 md:w-auto`}>
              <ExportCsv state={state} />
            </div>
          )}
        </header>
        <ListSearch q={state.q} onChange={(q, replace) => set({ q }, { replace })} />
        {showVenues && (
          <div role="group" aria-label="Venue" className="flex flex-wrap items-center gap-2" data-testid="venue-chips">
            {VENUES.map(([v, label]) => (
              <button key={v} type="button" aria-pressed={state.venue === v} onClick={() => set({ venue: v })}
                className={`min-h-11 rounded-full border px-4 text-sm ${state.venue === v ? "border-accent-border bg-accent-bg text-accent-soft" : "border-border bg-surface text-soft hover:border-accent-border"}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <FilterPills state={state} mode="markets" facets={kalshiView ? undefined : sc.facets} meta={meta} onChange={set} onReset={reset} kalshiView={kalshiView} kalshiTopics={data?.kalshi?.topic_counts} />
        {!kalshiView && (
          <button type="button" data-testid="markets-tools" aria-expanded={tools} onClick={() => setTools((o) => !o)} className="-my-2 min-h-11 self-start text-[13px] font-medium text-accent-hover md:hidden">
            {tools ? "Hide views and export" : "Saved views and export"}
          </button>
        )}
        {!kalshiView && <div className={wide}><PresetBar state={state} onChange={set} /><QuickChips state={state} onChange={set} /></div>}
        {kalshiView && <KalshiViewLinks state={state} canSave={!kalshiAll} onChange={set} />}
        <SearchChips q={state.q} search={data?.search} onChange={set} />
        <AppliedPills state={state} mode="markets" onChange={set} onReset={reset} omit={kalshiView ? (k) => !kalshiPill(k, state) : undefined} />
        {!kalshiView && <SortNote />}
        <StaleBanner scannedAt={scanned} />

        {error && !data ? (
          <ErrorState onRetry={sc.retry} error={error} />
        ) : data?.kalshi && state.venue === "kalshi" ? (
          data.kalshi.total === 0 ? (
            <EmptyState title="No Kalshi bets match" line="Try other words or clear the filters." onReset={() => set({ q: undefined, topics: undefined, categories: undefined, ...NO_KALSHI_FILTERS })} resetLabel="Clear search and filters" />
          ) : (
            <>
              <KalshiResults page={data.kalshi} />
              <Pager page={data.kalshi.page} pages={data.kalshi.pages} onPage={(page) => set({ page })} />
            </>
          )
        ) : !data ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading bets">
            {/* #9 (Nov 20): a filter change says it is loading, as Best bets' "Updating bets…" does */}
            <p role="status" data-testid="markets-updating" className="text-sm font-medium text-soft">Loading bets…</p>
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-16" />)}
          </div>
        ) : data.total === 0 && (data.kalshi?.total || data.unpriced?.total) ? (
          <>
            {data.kalshi?.total ? <KalshiResults page={data.kalshi} /> : null}
            {data.unpriced && <UnpricedResults page={data.unpriced} />}
          </>
        ) : data.total === 0 ? (
          <EmptyState title={empty.title} line={empty.line} resetLabel={empty.label} onReset={
            empty.way === "clear_filters" ? () => set({ ...defaultState(), q: state.q })
            : empty.way === "show_long_shots" ? () => set({ win_prob_min: 0 })
            : empty.way === "clear_search" ? () => set({ q: undefined }) : reset} />
        ) : (
          <>
            {error && <ErrorState onRetry={sc.retry} error={error} />}
            <VenueAvailabilityBar venues={["kalshi", "polymarket_intl"]} />
            {/* F8: the risk note sits under each row's bet link (MarketTable) and each card's buttons (MarketCard) */}
            {desktop !== false && <div className={desktop ? undefined : "hidden md:block"}>{table}</div>}
            {desktop !== true && <div className={desktop === false ? undefined : "md:hidden"}>{cards}</div>}
            <Pager page={data.page} pages={data.pages} onPage={(page) => set({ page })} />
            {data.kalshi && <KalshiResults page={data.kalshi} also />}
            {data.unpriced && <UnpricedResults page={data.unpriced} also />}
          </>
        )}
      </div>
    </div>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  const btn = "min-h-11 rounded-input border border-border bg-surface px-4 hover:border-accent-border disabled:opacity-40 disabled:hover:border-border";
  return (
    <nav aria-label="Pages" className="flex items-center justify-center gap-3 py-2 text-sm">
      <button type="button" className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="text-muted">Page {page} of {pages}</span>
      <button type="button" className={btn} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}
