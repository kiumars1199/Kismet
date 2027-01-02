"use client";

// /markets "All markets" (F-01): grouped rows on desktop, compact cards on mobile, URL-driven.
import { cleanEventLine } from "@/lib/format";
import { Ago } from "@/components/clock";
import { startTransition, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { fetchEventListed, groupRows, type ApiGroup, type ApiRow, type MarketsResponse } from "@/lib/api";
import { emptyList } from "@/lib/filters/empty";
import { otherDays } from "@/lib/check/without-day";
import { NO_KALSHI_FILTERS, kalshiFiltered, kalshiPill } from "@/lib/filters/kalshiList";
import { useBackToCard } from "@/lib/backToCard";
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
import { MarketTable, moreLabel, type Item } from "./MarketTable";
import { EmptyState, ErrorState, StaleBanner } from "./States";
import { useDesktop } from "./useDesktop";
import { useMeta, useScreener } from "./useScreener";
import { usePublishScan } from "@/lib/scanClock";
import { ListSearch } from "./ListSearch";
import { SortNote } from "./SortNote";
import { KalshiResults } from "./KalshiResults";
import { UnpricedResults } from "./UnpricedResults";
import { VenueAvailabilityBar } from "@/components/venues/VenueAvailability";

const VENUES = [["all", "All"], ["kalshi", "Kalshi"], ["polymarket", "Polymarket"]] as const;

type Expanded = Record<string, { rows?: ApiRow[]; loading?: boolean; failed?: boolean }>;

/** What a phone's page comes with: about three screens. */
const FIRST_ITEMS = 16;
const noChange = () => () => {};
/** The room of the items not drawn yet: a card as tall as .card-offscreen guesses it (app/globals.css, by the phone's width), a heading, a "more" button, and the gaps. */
export function roomFor(items: { kind: Item["kind"] }[]): string {
  const cards = items.filter((it) => it.kind === "row").length;
  return `calc(${cards} * var(--card-room) + ${items.reduce((a, it) => a + 10 + (it.kind === "group" ? 32 : it.kind === "more" ? 44 : 0), -10)}px)`;
}

/** initial: the server's /api/markets page 1 for this URL (no first fetch). */
export function MarketsScreener({ initial, scannedAt, kalshiOn }: { initial?: MarketsResponse; scannedAt?: number; kalshiOn?: boolean } = {}) {
  const sc = useScreener("markets", initial);
  const { state, set, reset, data, loading, error } = sc;
  const meta = useMeta();
  const desktop = useDesktop();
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
      const ev = await fetchEventListed(g.event_id, state);
      const shown = new Set(groupRows(data!, g).map((r) => r.market.id));
      const byId = new Map(ev.markets.map((m) => [m.id, m]));
      const rows = (ev.listed ?? []).flatMap(({ id, side_index }) => {
        const market = byId.get(id), side = market?.sides[side_index];
        return market && side && !shown.has(id) ? [{ market, side }] : [];
      });
      setExpanded((e) => ({ ...e, [g.event_id]: { rows } }));
    } catch {
      setExpanded((e) => ({ ...e, [g.event_id]: { failed: true } }));   // it went back to "+3 more" without a word
    }
  };

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    if (!data.groups) return data.rows.map((r) => ({ kind: "row", r }));
    return data.groups.flatMap((g) => {
      const ex = expanded[g.event_id];
      const out: Item[] = [{ kind: "group", g }, ...groupRows(data, g).map((r): Item => ({ kind: "row", r })), ...(ex?.rows ?? []).map((r): Item => ({ kind: "row", r }))];
      const hidden = g.size - g.count;
      if (hidden > 0) out.push({ kind: "more", g, hidden, expanded: !!ex?.rows, loading: ex?.loading, failed: ex?.failed });
      return out;
    });
  }, [data, expanded]);

  // every list on the page counts: a search whose only bets are on Kalshi, or not priced yet, read "0 bets match" above them (Dec 24)
  const found = (data?.total ?? 0) + (data?.kalshi?.total ?? 0) + (data?.unpriced?.total ?? 0);
  const empty = emptyList(state, data?.facets?.chance?.long);
  // "kentucky tonight" with Kentucky's next game on Tuesday said "Try other words" (Jan 2). Offered, not listed as if it were tonight's, as Check a bet does
  const otherDay = data && !found ? otherDays(state.q) : undefined;

  // QA-A #46: the scan the rows on screen come from; the header pill names the same one
  const scanned = data?.scanned_at ?? scannedAt ?? meta?.meta.scanned_at;
  usePublishScan(scanned);
  const cardList = useBackToCard<HTMLUListElement>();
  const table = <MarketTable items={items} sort={state.sort} onSort={(sort) => set({ sort })} onToggleGroup={toggle} pro={pro} loading={loading} />;
  // Reload on a phone: 194 cards were in the page and started before the first could be tapped (0.5 s busy, 1.1 s to see it, on a slow one; Dec 31).
  // The page comes with the first screens of cards and the room of the rest, so its height and the place on it are the same; the rest is drawn right
  // after, giving way to taps. Only for a page as it loads: coming here or going back inside the site, the whole list is there at once.
  const starting = useSyncExternalStore(noChange, () => false, () => true);
  const [whole, setWhole] = useState(!starting);
  useEffect(() => startTransition(() => setWhole(true)), []);
  const later = whole ? [] : items.slice(FIRST_ITEMS);
  const cards = (
              <ul ref={cardList} className={`flex flex-col gap-2.5 ${loading ? "opacity-60" : ""}`}>
                {(whole ? items : items.slice(0, FIRST_ITEMS)).map((it) =>
                  it.kind === "group" ? (
                    <li key={`g${it.g.event_id}`} className="px-1 pt-3 font-heading text-sm font-semibold text-soft">{cleanEventLine(it.g.event)}</li>
                  ) : it.kind === "row" ? (
                    <li key={`${it.r.market.id}:${it.r.side.side_index}`} className="card-offscreen"><MarketCard r={it.r} pro={pro} /></li>
                  ) : (
                    <li key={`m${it.g.event_id}`}>
                      <button type="button" onClick={() => toggle(it.g)} aria-expanded={it.expanded} className="min-h-11 px-1 text-[13px] text-accent-hover">
                        {moreLabel(it)}
                      </button>
                    </li>
                  ),
                )}
                {later.length > 0 && <li aria-hidden="true" data-testid="cards-room" style={{ height: roomFor(later) }} />}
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
            {/* "All" holds Kalshi's bets only with a search; nothing said so (Jan 1) */}
            {state.venue === "all" && !state.q?.trim() && <p data-testid="venue-note" className="w-full text-[13px] text-muted">These are Polymarket&apos;s bets. To see Kalshi&apos;s, tap Kalshi or search.</p>}
          </div>
        )}
        <FilterPills state={state} mode="markets" facets={kalshiView ? undefined : sc.facets} meta={meta} onChange={set} onReset={reset} kalshiView={kalshiView} kalshiTopics={data?.kalshi?.topic_counts} typedOrder={data?.search?.chips.find((c) => c.kind === "sort")?.label.replace(/ first$/, "")} />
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
        ) : otherDay ? (
          <EmptyState title="No open bets for that day" line="There may be some on another day." onReset={() => set({ q: otherDay })} resetLabel={`Search "${otherDay}" for any day`} />
        ) : data?.kalshi && state.venue === "kalshi" ? (
          data.kalshi.total === 0 ? (
            <EmptyState title="No Kalshi bets match" line="Try other words or clear the filters." onReset={() => set({ q: undefined, topics: undefined, categories: undefined, ...NO_KALSHI_FILTERS })} resetLabel="Clear search and filters" />
          ) : (
            <>
              <KalshiResults page={data.kalshi} searched={!!state.q} />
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
            {data.kalshi?.total ? <KalshiResults page={data.kalshi} searched={!!state.q} /> : null}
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
