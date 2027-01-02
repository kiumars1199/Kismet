"use client";
// Dashboard panel kinds (docs/05 F-10). Each panel fetches its own data and links to its full view.
import { LinkPending } from "@/components/shell/LinkPending";
import { ClosesLine } from "@/components/clock";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { beforeClose } from "@/components/market/labels";
import { eventHref } from "@/components/alerts/eventHref";
import { betHref, drawerHref, opensPage } from "@/components/market/drawer";
import { fetchCurve, fetchFlags, fetchMarkets, fetchRow, type ApiRow, type Curve, type StoreMarket } from "@/lib/api";
import { DASH, edge, money, pct, price, ret, sideEdge, formatCount, timeIsStart } from "@/lib/format";
import { betQuote } from "@/lib/betFigures";
import type { FilterState } from "@/lib/filters/state";
import { summarize } from "@/lib/journal";
import { resolveUserFilters, savedKeys } from "@/lib/filters/user";
import { useCollection, usePicked, useProfile, useStoreState } from "@/lib/repo/hooks";
import type { WatchSnapshot } from "@/components/watch/WatchStar";
import { StoreNotice } from "@/components/auth/StoreNotice";
import type { DashboardPanel, WatchlistItem } from "@/lib/repo/types";
import { fullTitle, loggedTitle } from "@/lib/card";
import { KALSHI_ID_PREFIX, kalshiChancePct, kalshiPaysText, kalshiPct, kalshiTitle, isKalshiBet } from "@/lib/kalshiHome";
import { useWhileWatched } from "@/lib/online";
import { onHomeVenue, viewById, viewHref } from "@/lib/views";
import { kalshiWhen } from "@/lib/filters/kalshiList";
import { kalshiRowTitle } from "@/components/screener/KalshiResults";
import type { KalshiPage } from "@/lib/data/kalshi-index";
import { Count } from "@/components/kit";

// The chart library is about 100 kB, for one box: it came down before the page showed anything (Dec 27). Its box keeps its height while it loads.
const CurveLines = dynamic(() => import("./CurveLines").then((m) => m.CurveLines), { ssr: false });

export const PANEL_KINDS = {
  preset_table: "List of bets",
  kpi: "Count and highest chance",
  watchlist: "My list",
  calibration_chart: "How often bets won, by price",
  journal_summary: "My bets summary",
  alerts_inbox: "Latest alerts",
} as const;
export type PanelKind = keyof typeof PANEL_KINDS;
export const needsView = (k: string) => k === "preset_table" || k === "kpi";

/** A box's own data, asked for again every 2 minutes while someone is there and at once when they come back (lib/online.ts). Dec 29: one failed refresh
 *  wiped every box to "Couldn't load this box" for 2 minutes, and a phone woken up showed last night's bets until the next one. What is on screen stays
 *  through a hiccup; past KEEP_MS it is too old to show as now. */
const EVERY_MS = 120_000, KEEP_MS = 10 * 60_000;
function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [s, setS] = useState<{ key: string | null; data?: T; at?: number; error?: boolean }>({ key: null });
  const now = useRef(key);
  useEffect(() => { now.current = key; });
  const run = () => load().then(
    (data) => { if (now.current === key) setS({ key, data, at: Date.now() }); },
    () => { if (now.current === key) setS((o) => (o.key === key && o.data !== undefined && Date.now() - o.at! < KEEP_MS ? o : { key, error: true })); });
  useEffect(() => {
    if (key) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useWhileWatched(run, EVERY_MS, { on: !!key });
  return s.key === key ? s : { key, data: undefined, error: false };
}

export function panelTitle(p: DashboardPanel, presets: ReturnType<typeof useCollection<"presets">>) {
  if (p.title) return p.title;
  const v = viewById(p.preset_id, presets);
  if (p.kind === "calibration_chart") return `How often bets won · ${segName((p.query as { segment?: string })?.segment ?? "all")}`;
  return v && needsView(p.kind) ? (p.kind === "kpi" ? `${v.name}, in numbers` : v.name) : PANEL_KINDS[p.kind as PanelKind] ?? p.kind;
}

export function fullViewHref(p: DashboardPanel, presets: ReturnType<typeof useCollection<"presets">>): string {
  const v = viewById(p.preset_id, presets);
  switch (p.kind) {
    case "preset_table": case "kpi": return v ? viewHref(v.state) : "/markets";
    case "watchlist": return "/watchlist";
    case "calibration_chart": return "/results";
    case "journal_summary": return "/bets";
    case "alerts_inbox": return "/alerts?tab=inbox";
    default: return "/";
  }
}

export const segName = (s: string) => (s === "all" ? "all bets" : s.startsWith("cat:") ? s.charAt(4).toUpperCase() + s.slice(5) : s.toUpperCase());

const Muted = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm text-muted">{children}</p>;
const Loading = () => (
  <div className="flex flex-col gap-2 py-1" aria-label="Loading">
    {[0, 1, 2].map((i) => <div key={i} className="h-9 animate-pulse rounded-input bg-muted-bg" />)}
  </div>
);
const Failed = () => <Muted>Couldn&apos;t load this box. It retries every 2 minutes.</Muted>;

/** Today's list (Kalshi first) for a view built on it; All markets for the rest. */
const fetchView = (q: FilterState) => (q.view === "flags" ? fetchFlags(onHomeVenue(q)) : fetchMarkets(q));

/** A view saved from All bets with "Kalshi" picked. Its bets come beside the rows (`kalshi`), as on that page. Dec 27: read as rows there were none, so
 *  its box always said "Nothing matches this view right now" and counted 0. */
const kalshiList = (q: FilterState) => q.view !== "flags" && q.venue === "kalshi";

/** A bet's name ends with its side ("... not to win"), so cutting it to one line can turn the bet around. */
const rowName = "line-clamp-3 break-words text-sm font-medium";

function KalshiRows({ rows }: { rows: KalshiPage["rows"] }) {
  const pathname = usePathname();
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => {
        const { at, start } = kalshiWhen(r);
        // "Price", not "chance": the list holds bets nobody is buying at that price too, and All bets itself never calls it a chance (Jan 1)
        const line = <>
          <span className={rowName}>{kalshiRowTitle(r)}</span>
          <span className="text-xs text-muted">{r.ask_cents === null ? "No price yet" : `Price ${kalshiPct(r.ask_cents / 100)} · pays ${kalshiPaysText(r.ask_cents / 100, r.fee_mult)}`}{at !== null && <> · <ClosesLine at={at} start={start} /></>}</span>
        </>;
        return (
          <li key={r.ticker}>
            {r.has_page
              ? <Link href={betHref(KALSHI_ID_PREFIX + r.ticker, 0, pathname)} className="block py-2.5 hover:text-accent-hover">{line}<LinkPending late /></Link>
              : <a href={r.url} target="_blank" rel="noopener noreferrer" className="block py-2.5 hover:text-accent-hover">{line}</a>}
          </li>
        );
      })}
    </ul>
  );
}

function MarketRows({ rows, pro }: { rows: ApiRow[]; pro: boolean }) {
  const pathname = usePathname();
  return (
    <ul className="divide-y divide-border">
      {rows.map(({ market: m, side: s }) => isKalshiBet(m) ? (
        <li key={`${m.id}:${s.side_index}`}>
          <Link href={betHref(m.id, s.side_index, pathname)} className="block py-2.5 hover:text-accent-hover">
            <span className={rowName}>{kalshiTitle(m.question, s.outcome)}</span>
            <span className="text-xs text-muted">{kalshiChancePct(s)} chance · pays {s.ask === null ? DASH : kalshiPaysText(s.ask, m.fee_mult)} · <ClosesLine at={m.closes_at} start={timeIsStart(m)} /></span>
            <LinkPending late />
          </Link>
        </li>
      ) : (
        <li key={`${m.id}:${s.side_index}`}>
          <Link href={pathname + drawerHref(m.id, s.side_index)} scroll={false} className="flex items-center justify-between gap-3 py-2.5 hover:text-accent-hover">
            <span className="min-w-0">
              <span className={rowName}>{fullTitle(m, s)}</span>
              <span className="text-xs text-muted">Bet {s.outcome} · pays {betQuote(m, s).paysText ?? DASH} · Won before {pct(s.win_prob)} · <ClosesLine at={m.closes_at} /></span>
            </span>
            <span className={`flex-none font-heading text-lg font-bold tabular-nums ${(betQuote(m, s).roi ?? 0) > 0 ? "text-accent" : "text-muted"}`}>{pro ? sideEdge(s) : betQuote(m, s).retText}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const BOX_ROWS = 6;
/** A view saved with "My list only" or "My topics only" on, as the bets and topics they stand for (Jan 1: its box always said nothing matched). */
function useMine(state: FilterState): FilterState {
  const saved = usePicked("watchlist", (list) => (state.watchlisted_only ? savedKeys(list) : ""));
  return resolveUserFilters(state, { favorites: useProfile().favorite_topics, saved });
}
/** How many bets a view has, as the All bets page counts them: every list on that page. */
const foundIn = (d: Awaited<ReturnType<typeof fetchView>>) => d.total + (d.kalshi?.total ?? 0) + (d.unpriced?.total ?? 0);

function PresetTable({ state }: { state: FilterState }) {
  const pro = useProfile().numbers_mode === "pro";
  const q = { ...useMine(state), group_by_event: false, page: 1, page_size: BOX_ROWS };
  const r = useLoad(JSON.stringify(q), () => fetchView(q));
  if (r.error) return <Failed />;
  if (!r.data) return <Loading />;
  const kalshi = kalshiList(state) ? r.data.kalshi : undefined;
  if (kalshi?.rows.length) return <><p className="text-xs text-muted"><Count n={kalshi.total} /> matching</p><KalshiRows rows={kalshi.rows} /></>;
  // a search on All bets, no site picked: Kalshi's bets come beside the rows here too (Dec 30: a "lakers" box left out all 68, or said nothing matched)
  const also = r.data.kalshi?.rows ?? [], rows = r.data.rows;
  if (!rows.length && !also.length) return <Muted>Nothing matches this view right now.</Muted>;
  const first = Math.max(BOX_ROWS / 2, BOX_ROWS - also.length);   // both kinds are in view, in that page's order
  return <>
    <p className="text-xs text-muted"><Count n={foundIn(r.data)} /> matching</p>
    {rows.length > 0 && <MarketRows rows={also.length ? rows.slice(0, first) : rows} pro={pro} />}
    {also.length > 0 && <KalshiRows rows={also.slice(0, BOX_ROWS - Math.min(first, rows.length))} />}
  </>;
}

function Kpi({ state }: { state: FilterState }) {
  const base = { ...useMine(state), group_by_event: false, page: 1, page_size: 1 };
  const home = state.view === "flags" && !!state.strict_tier;   // Today's list is ranked by chance, and a Kalshi bet has no estimated return
  const best = home ? base : { ...base, sort: { key: "roi" as const, dir: "desc" as const } };
  const soon = { ...base, closes_within_h: Math.min(6, state.closes_within_h ?? 6) };
  const r = useLoad(JSON.stringify(base), () => Promise.all([fetchView(best), fetchView(soon)]));
  if (r.error) return <Failed />;
  if (!r.data) return <Loading />;
  const [a, b] = r.data;
  const first = a.rows[0], top = first?.side.roi_pct;
  const cell = (label: string, value: string, accent = false) => (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted">{label}</span>
      <span className={`font-heading text-[32px] font-bold leading-none tracking-[-0.02em] tabular-nums ${accent ? "text-accent" : ""}`}>{value}</span>
    </div>
  );
  // Kalshi's list is in order of money traded, so its highest chance isn't known here: the two counts
  if (kalshiList(state) || (!first && !!a.kalshi?.total)) return <div className="grid grid-cols-2 gap-4 py-2">{cell("Bets", formatCount(foundIn(a)))}{cell("Closing in 6 h", formatCount(foundIn(b)))}</div>;
  return (
    <div className="grid grid-cols-3 gap-4 py-2">
      {cell(home ? "Bets" : state.view === "flags" ? "Best bets" : "Markets", formatCount(foundIn(a)))}
      {home ? cell("Highest chance", !first ? DASH : isKalshiBet(first.market) ? kalshiChancePct(first.side) : pct(first.side.win_prob), true) : cell("Best estimated return", ret(top), true)}
      {cell("Closing in 6 h", formatCount(foundIn(b)))}
    </div>
  );
}

/** A saved bet's price now, as My list has it; "was 68%" until that is here, or when it can't be had. It was the price of the day the bet was saved, with
 *  nothing saying so (Dec 27). */
function priceNow(id: string, side: 0 | 1 | undefined, snap: Partial<WatchSnapshot>, m: StoreMarket | undefined): string {
  const kalshi = id.startsWith(KALSHI_ID_PREFIX), say = kalshi ? kalshiPct : price;
  const closes = m?.closes_at ?? snap.closes_at;
  if (closes !== undefined && closes * 1000 <= Date.now()) return m && timeIsStart(m) ? "Started" : "Closed";
  if (!m) return snap.ask === undefined ? DASH : `was ${say(snap.ask)}`;
  const s = m.sides[side ?? snap.saved_side ?? m.best.side_index] ?? m.best;
  return kalshi && !s.xvenue ? DASH : say(s.ask);   // no xvenue: nobody sells that side on Kalshi right now
}

const LIST_SHOWN = 8;
/** The saved bets that fit in the box: those still open first, newest first, as on My list. Dec 30: it was the first eight as the browser held them,
 *  so with eight saved a new one did not show until the page was loaded again, and finished bets kept open ones out. */
export function listShown(items: readonly WatchlistItem[], now = Date.now()): WatchlistItem[] {
  const over = (w: WatchlistItem) => { const at = (w.snapshot as Partial<WatchSnapshot> | null)?.closes_at; return at !== undefined && at * 1000 <= now; };
  return [...items].sort((a, b) => Number(over(a)) - Number(over(b)) || b.created_at.localeCompare(a.created_at)).slice(0, LIST_SHOWN);
}

function Watchlist() {
  const store = useStoreState();
  const items = useCollection("watchlist");
  const shown = listShown(items);
  const pathname = usePathname();
  const ids = [...new Set(shown.map((w) => w.market_id))];
  const now = useLoad(ids.join(",") || null, async () => {
    const got = await Promise.allSettled(ids.map((id) => fetchRow(id)));
    return new Map(got.flatMap((g, i) => (g.status === "fulfilled" ? [[ids[i]!, g.value] as const] : [])));
  }).data;
  if (!items.length && store !== "ready") return <StoreNotice what="your list" />;
  if (!items.length) return <Muted>Nothing saved yet. Save any bet to see it here.</Muted>;
  return <>
    {items.length > shown.length && <p className="text-xs text-muted">{shown.length} of <Count n={items.length} /> saved</p>}
    <ul className="divide-y divide-border">
      {shown.map((w) => {
        const snap = (w.snapshot ?? {}) as Partial<WatchSnapshot>;
        const name = !snap.question ? `Market ${w.market_id}` : !snap.outcome ? snap.question : w.market_id.startsWith(KALSHI_ID_PREFIX) ? kalshiTitle(snap.question, snap.outcome) : loggedTitle(snap.question, snap.outcome, w.side_index === 1 || snap.saved_side === 1 ? 1 : 0, null);
        return (
          <li key={w.id}>
            <Link href={betHref(w.market_id, w.side_index ?? undefined, pathname)} scroll={opensPage(betHref(w.market_id, undefined, pathname))} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent-hover">
              <span className="line-clamp-3 min-w-0 break-words">{name}</span>
              <span className="flex-none text-muted tabular-nums">{priceNow(w.market_id, w.side_index ?? undefined, snap, now?.get(w.market_id))}</span>
              {w.market_id.startsWith(KALSHI_ID_PREFIX) && <LinkPending late />}
            </Link>
          </li>
        );
      })}
    </ul>
  </>;
}

function Calibration({ segment, h }: { segment: string; h: number }) {
  const r = useLoad(`${segment}|${h}`, () => fetchCurve(segment, h));
  if (r.error) return <Muted>Nothing to show yet for {segName(segment)} this long before closing.</Muted>;
  if (!r.data) return <Loading />;
  const c = r.data as Curve;
  const data = c.points.map((p) => ({ price: Math.round(p.price * 100), won: Math.round(p.win_prob * 1000) / 10, fair: Math.round(p.price * 100) }));
  return (
    <div className="flex h-full min-h-48 flex-col gap-2">
      <p className="text-xs text-muted">Based on <Count n={c.events} /> past events, priced {beforeClose(c.horizon_h)} before closing. Many overlap, so we count them as about <Count n={c.neff} /> separate bets. Above the dashed line, bets won more often than the price said.</p>
      <div className="min-h-40 flex-1">
        <CurveLines data={data} />
      </div>
    </div>
  );
}

function JournalSummary() {
  const rows = useCollection("journal");
  const store = useStoreState();
  const pro = useProfile().numbers_mode === "pro";
  if (!rows.length && store !== "ready") return <StoreNotice what="your bets" />;
  if (!rows.length) return <Muted>No bets yet. Tap “I placed this” on a bet in Today, or add one in My bets.</Muted>;
  const s = summarize(rows);
  const tone = (x: number | null) => (x === null || x === 0 ? "" : x > 0 ? "text-positive" : "text-negative");
  const cell = (label: string, value: string, cls = "") => (
    <div className="flex flex-col gap-1"><span className="text-xs text-muted">{label}</span><span className={`font-heading text-2xl font-bold tabular-nums ${cls}`}>{value}</span></div>
  );
  return (
    <div className="grid grid-cols-2 gap-4 py-2 sm:grid-cols-4">
      {cell("Profit / loss", s.settled ? money(s.pnl, true) : DASH, tone(s.pnl))}
      {cell("Return", ret(s.roi), tone(s.roi))}
      {cell("Win rate", pct(s.win_rate))}
      {cell("Vs closing", pro ? edge(s.avg_clv) : s.avg_clv === null ? DASH : s.avg_clv >= 0 ? "Beating it" : "Behind it", tone(s.avg_clv))}
    </div>
  );
}

function AlertsInbox() {
  const store = useStoreState();
  const events = useCollection("alert_events");
  const pathname = usePathname();
  const last = [...events].sort((a, b) => b.fired_at.localeCompare(a.fired_at)).slice(0, 6);
  if (!last.length && store !== "ready") return <StoreNotice what="your alerts" />;
  if (!last.length) return <Muted>No alerts yet. Set one up under Alerts.</Muted>;
  return (
    <ul className="divide-y divide-border">
      {last.map((e) => {
        const p = (e.payload ?? {}) as { title?: string; message?: string };
        return (
          <li key={e.id}>
            <Link href={eventHref(e, pathname)} scroll={opensPage(eventHref(e, pathname))} className="block py-2.5 text-sm hover:text-accent-hover">
              <span className={`line-clamp-3 break-words ${e.read_at ? "" : "font-semibold"}`}>{p.title ?? e.market_id}</span>
              <span className="block truncate text-xs text-muted">{p.message}</span>
              {e.market_id.startsWith(KALSHI_ID_PREFIX) && <LinkPending late />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function PanelBody({ panel }: { panel: DashboardPanel }) {
  const presets = useCollection("presets");
  const view = viewById(panel.preset_id, presets);
  switch (panel.kind) {
    case "preset_table": return view ? <PresetTable state={view.state} /> : <Muted>This view was deleted.</Muted>;
    case "kpi": return view ? <Kpi state={view.state} /> : <Muted>This view was deleted.</Muted>;
    case "watchlist": return <Watchlist />;
    case "calibration_chart": {
      const q = (panel.query ?? {}) as { segment?: string; h?: number };
      return <Calibration segment={q.segment ?? "all"} h={q.h ?? 24} />;
    }
    case "journal_summary": return <JournalSummary />;
    case "alerts_inbox": return <AlertsInbox />;
    default: return <Muted>Unknown box.</Muted>;
  }
}

