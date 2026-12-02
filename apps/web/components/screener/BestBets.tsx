"use client";

// / "Best bets", rebuilt for a casual bettor on a phone (docs/OVERHAUL.md §B, §G2; T-302):
//   title + one sentence · one chip row (top 6 sports + More, Today / This week, Safer / Balanced / Bigger payouts,
//   On Polymarket US, More filters) · "Today's top 5" · "More bets" · on Free, one locked card where the free list ends.
// No tier or section jargon, no stat tiles: every number's basis is inside each card's "Why this bet?" and on
// /track-record (one link here). R2-6: a filter change keeps the current list on screen, dimmed and marked busy,
// until the new one arrives (no skeleton flash). The old Big payouts / More bets with an edge / Combos rows, closing-soon
// strip and results ticker are gone: "Bigger payouts" is a chip (best bets that win less often), lower-confidence
// bets come in through a payout filter (tierOf), Combos has its own page, results are one link away.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { timeWindow } from "@/lib/search/parse";
import { FilterBar } from "./FilterBar";
import type { ApiGroup, ApiRow, MarketsResponse } from "@/lib/api";
import { cardVenue, plainTitle, priceText, sideLabel } from "@/lib/card";
import { formatCount } from "@/lib/format";
import { savePresetFromState } from "@/lib/presets";
import { usePublishScan } from "@/lib/scanClock";
import { TAXONOMY } from "@/lib/taxonomy";
import { drawerHref, useOpenDrawer } from "@/components/market/drawer";
import { SaveViewDialog } from "@/components/presets/SaveViewDialog";
import { SavedViews } from "@/components/presets/SavedViews";
import { suggestViewName } from "@/lib/presets-name";
import { CardSkeleton } from "@/components/market/bits";
import { AppliedPills } from "./AppliedPills";
import { FilterPanel } from "./FilterPanel";
import { EmptyState, ErrorState, StaleBanner } from "./States";
import { BestBetsHeading } from "./BestBetsHeading";
import { Closest } from "./Closest";
import { Parlays } from "./Parlays";
import { LockedBets } from "./LockedBets";
import { LogUpsell } from "@/components/journal/LogBetButton";
import { defaultState } from "@/lib/filters/state";
import { useProfile } from "@/lib/repo/hooks";
import { useMeta, useScreener } from "./useScreener";
import { OtherMarkets, SearchBestCaption, SearchHead, SearchNoBest } from "./IceSearch";
import { SearchChips } from "@/components/search/SearchChips";
import { NO_PICKS_TITLE, noPicks } from "@/lib/zeroPicks";
import { IceEmpty, IceRow, PayoutTabs, SortSelect, SportChips, UpdatedLine, useRangeCounts } from "./IceHome";
import { HOME_DEFAULTS, HOME_DEFAULT_KEYS, RANGES, byPayout, rangeOf } from "@/lib/ice-home";

const HOME_DEFAULTS_ARG = { patch: HOME_DEFAULTS, keys: HOME_DEFAULT_KEYS };   // module const: a stable reference
const H = 3_600_000;
const r2 = (x: number) => Math.round(x * 100) / 100;
const nf = formatCount;   // docs/18 §4: counts short, rounded down

/** 44px chip (R2: tap targets), the same look as the other pills. */
const chip = (on: boolean) =>
  `inline-flex min-h-11 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm ${
    on ? "border-accent-border bg-accent-bg text-accent-soft" : "border-border bg-surface text-soft hover:border-accent-border hover:text-text"
  }`;

/** One slot per game: the best bet in it plus the others (when grouped), or one slot per bet (flat). */
type Slot = { rows: ApiRow[]; size: number };
function slotsOf(rows: ApiRow[], groups: ApiGroup[] | undefined): Slot[] {
  if (!groups) return rows.map((r) => ({ rows: [r], size: 1 }));
  return groups.map((g) => ({ rows: rows.slice(g.start, g.start + g.count), size: g.size })).filter((s) => s.rows.length);
}

/** "+3 more in this game": the other bets in the same game, inline under the card (docs/17 fix 2), in card words. */
function MoreInGame({ slot }: { slot: Slot }) {
  const [open, setOpen] = useState(false);
  const { open: openDrawer } = useOpenDrawer();
  const others = slot.rows.slice(1);
  if (slot.size < 2) return null;
  const ev = slot.rows[0]!.market;
  return (
    <div className="flex flex-col">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-1.5 self-start px-1 text-[13px] text-accent-hover hover:text-accent-soft">
        {open ? "Hide" : `+${nf(slot.size - 1)} more in this game`}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={`transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`}><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </button>
      {open && (
        <ul className="flex flex-col rounded-xl border border-border bg-surface px-3 py-1 text-[13px]">
          {others.map(({ market: m, side: s }) => (
            <li key={`${m.id}:${s.side_index}`} className="border-b border-border last:border-0">
              <a href={drawerHref(m.id, s.side_index)} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openDrawer(m.id, s.side_index); }}
                className="flex min-h-11 flex-col justify-center py-2 hover:text-accent-hover">
                <span className="line-clamp-2">{plainTitle(m, s)}</span>
                <span className="text-xs text-muted">{sideLabel(s)} · pays {priceText(cardVenue(m, s).ask ?? s.ask)}</span>
              </a>
            </li>
          ))}
          {slot.size > slot.rows.length && (
            <li><a href={`/event/${ev.event_id}`} className="flex min-h-11 items-center text-accent-hover hover:text-accent-soft">All {nf(slot.size)} in this game</a></li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Closing windows in the viewer's timezone, stored as hours from the scan (what the data measures from); the same
 *  arithmetic as the Closes pill on All markets (components/search/FilterPills.tsx). */
function windowFor(kind: "today" | "week", scannedAt: number | undefined) {
  if (!scannedAt) return { closes_after_h: undefined, closes_within_h: kind === "today" ? 24 : 168 };
  const scan = scannedAt * 1000;
  const w = timeWindow(kind, Math.max(scan, Date.now()), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const after = (w.from - scan) / H;
  return { closes_after_h: after > 0.05 ? r2(after) : undefined, closes_within_h: r2((w.to - scan) / H) };
}

/** initial: the server's /api/flags page 1 for this URL, so the cards and the headline count are final on first
 *  paint (no client fetch, no LCP change). */
export function BestBets({ initial }: { initial?: { main: MarketsResponse; soon?: MarketsResponse; scanned_at?: number } }) {
  const sc = useScreener("flags", initial?.main, HOME_DEFAULTS_ARG);
  const { state, set, reset, error } = sc;
  const meta = useMeta();
    // R2-6: keep the last answer on screen while the next one loads (dimmed, aria-busy), never a skeleton flash.
  const fresh = sc.data ? { data: sc.data, more: sc.more, moreGroups: sc.moreGroups } : null;
  const last = useRef(fresh);   // the last answer shown; a ref, so keeping it never re-renders
  if (fresh) last.current = fresh;
  const view = fresh ?? (sc.loading ? last.current : null);
  const data = view?.data;
  const busy = !fresh && !!view;
  // Free: the day's sample, then one locked card (docs/19 P3). Read from the server's answer (free_daily), never from
  // the client's tier: that is "free" until /api/me answers, which painted a paid page as "Free shows 89 …" (T-288).
  const daily = data?.free_daily;
  const sample = daily !== undefined;
  // T-wt2b/T-wt2d: when none of today's free bets match, the locked card sits right under the heading (first view, compact on a phone),
  // whether the page loaded that way or a filter change emptied it. The tap on "Show today's free bets" takes it away at once (busy).
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ ok: boolean; msg: string } | null>(null);

  const rows = data ? [...data.rows, ...view!.more] : [];
  const emptySample = sample && rows.length === 0;   // Free, and none of today's bets match (only meaningful once data is in)
  const slots = data ? slotsOf(rows, data.groups ? [...data.groups, ...view!.moreGroups] : undefined) : [];
  // QA-A #70/#71: bets left, in bets (`total` counts bets; a game slot holds `size` of them), never below 0. Live
  // re-pricing can drop rows from a page, so whether a button shows comes from the pages held (sc.hasMore), not this.
  const left = data ? Math.max(0, data.total - slots.reduce((a, x) => a + x.size, 0)) : 0;
  // QA-A #46: the scan the cards on screen come from, never /api/meta's (another server may answer that one)
  const scanned = data?.scanned_at ?? initial?.scanned_at ?? meta?.meta.scanned_at;
  usePublishScan(scanned);   // the header pill names this same scan
  // §G2: the "On Polymarket US" chip exists once the scan carries US quotes (older scans: the filter is a no-op)
  // T-wt2d: with no rows yet to tell (an empty list before /api/meta answers) the chip is assumed: on a phone it wraps the
  // "Save this view" row, so adding it a few seconds in moved the page 52 px (CLS 0.015 on a new Pro user's empty landing).
  // #169 CLS: unknown until /api/meta answers, the chip is assumed (a scan without US quotes is the rare case): its late arrival wrapped the whole chip row (0.013 at 390)
  const usOn = meta ? meta.meta.us?.ok === true : true;
  const topic = state.topics?.length === 1 ? TAXONOMY[state.topics[0]!]?.label : state.categories?.length === 1 ? TAXONOMY[state.categories[0]!]?.label : undefined;

  const yoursOnly = !!state.favorites_only || !!state.topics?.length;   // narrowed to the topics the user chose
  const savedTopics = useProfile().favorite_topics.filter((id) => TAXONOMY[id]);
  // T-wt2d: nothing matches in the user's topics or a topic: the h1 says so ("No best bets in College basketball today"), and the way out
  // (See all best bets, Choose more topics) sits right under it. With no topic in play the Ice empty state (Alert me, next range, Check a bet) shows.
  const zeroNow = !!data && !error && data.total === 0 && !busy;
  const q = state.q?.trim() || "";   // UI v2 Search: best bets that match first, then the other markets with no edge
  const [firstOther, setFirstOther] = useState<ApiRow | undefined>();
  const counts = useRangeCounts(state, scanned);
  // the topic has no best bet in ANY range: a range tab picked over a sport with bets elsewhere is the Ice empty state instead (next range)
  const namedEmpty = (!!topic || yoursOnly) && !q && (!rangeOf(state) || counts.every((c) => c === 0));
  const emptyTitle = noPicks(meta?.meta) ? NO_PICKS_TITLE : topic ? `No best bets in ${topic} today` : "No best bets in your topics today";   // T-hon1
  const emptyNode = zeroNow && namedEmpty ? (
    <EmptyState
      tourTarget compact
      title={emptyTitle}
      line={`No bet with these filters is good value right now. Widen your topics, or see all best bets. The closest games are below.`}
      onReset={reset}
      resetLabel="See all best bets"
      link={{ href: "/settings#s-topics", label: "Choose more topics" }}
    />
  ) : undefined;

  const save = async (name: string, emoji: string | null) => {
    try {
      await savePresetFromState(state, name, emoji);
      setSaving(false);
      setSaved({ ok: true, msg: `Saved “${name}”` });
    } catch (e) {
      setSaved({ ok: false, msg: e instanceof Error ? e.message : "Couldn't save this view." });
    }
  };

  const win = useMemo(() => ({ today: windowFor("today", scanned), week: windowFor("week", scanned) }), [scanned]);
  const sp = useSearchParams();
  const explicitRange = sp.has("x0") || sp.has("x1");   // the opening range is not a chosen one: parlays load only for a range the user picked (they land late and would push the list)
  const pay = byPayout(state);
  const isHomeDefault = state.pays_min === HOME_DEFAULTS.pays_min && state.pays_max === HOME_DEFAULTS.pays_max && state.sort.key === "win_prob" && state.sort.dir === "desc";   // the opening view reads as "nothing on"
  const none = noPicks(meta?.meta);   // T-hon1: the scan flagged no Best bet at all, whatever the filters
  const allEmpty = !!data && data.total === 0 && (none || pay || counts.every((c) => c === 0));
  const flat = slots;   // one row per game (the best bet in it); the rest sit under "+N more in this game"
  const loadingList = !data || (busy && (emptySample || data.total === 0));

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 md:max-w-[720px]">
      {!q && <section className="flex flex-col gap-1">
        {/* P9: Free sees the day's sample, so the line says "10 of 34 today on Free". The h1 keeps "Best bets" unless the first-screen fallback or an empty topic puts its message there. */}
        <BestBetsHeading total={busy && data?.total === 0 ? undefined : data?.total} shown={rows.length} sample={sample} daily={daily} fallback={data?.free_fallback} topicTotal={data?.free_fallback_topic_total} topic={topic} yours={!!state.favorites_only}
          emptyTitle={zeroNow && namedEmpty ? emptyTitle : undefined} emptyBody={emptyNode}
          belowButton={!error && data && emptySample && !busy ? <LockedBets total={data.total} shown={0} daily={daily ?? 0} topic={topic} /> : undefined}
          onShowAll={() => { set({ topics: undefined, categories: undefined, favorites_only: undefined }); }}>
          {/* Free reserves the blurb's old height (the locked card or the "Show today's free bets" button fills it when the sample is empty), so a filter change doesn't push the tabs down (CLS) */}
          <div className={sample ? "min-h-[136px] max-md:min-h-[190px]" : ""}>
            <p data-testid="bets-subline" className={`text-[15px] text-muted ${sample ? "min-h-[44px]" : ""}`}>
              {sample && data ? `${rows.length < data.total ? `${rows.length} of ` : ""}${nf(data.total)} today on Free. ` : ""}
              {q ? "Best bets that match come first, then the other markets." : pay ? "Biggest payouts first, all with an edge." : "Pick a payout range. Highest chance comes first."}
            </p>
          </div>
        </BestBetsHeading>
      </section>}

      {q && <SearchHead q={q} onSearch={(v) => set({ q: v })} />}
      {q && <SearchChips q={state.q} search={data?.search} onChange={set} />}
      {!pay && !q && <PayoutTabs state={state} counts={counts.map((c, i) => (rangeOf(state)?.key === RANGES[i]!.key && data && !busy ? data.total : c))} set={set} />}
      {!pay && !q && <SportChips state={state} facets={sc.facets} set={set} saved={savedTopics} sort={allEmpty ? undefined : <SortSelect state={state} set={set} />} />}
      {pay && (
        <div className="flex items-center justify-between gap-3">
          <UpdatedLine scanned={scanned} />
          <SortSelect state={state} set={set} />
        </div>
      )}
      <StaleBanner scannedAt={scanned} />
      <AppliedPills state={state} mode="flags" onChange={set} onReset={reset} omit={(k) => (pay && k === "wp") || k === "pays" || k.startsWith("categories:") || k.startsWith("topics:") || k === "cw" || k === "ca" || k === "cf" || k === "ct"} />

      {q && <SearchBestCaption total={busy ? undefined : data?.total} />}
      {error && !data ? (
        <ErrorState onRetry={sc.retry} what="best bets" error={error} />
      ) : loadingList ? (
        <ul className="flex flex-col gap-2.5" aria-busy="true" aria-label="Loading best bets">
          {Array.from({ length: 4 }, (_, i) => <li key={i} className="flex"><CardSkeleton /></li>)}
        </ul>
      ) : data.total === 0 ? (
        <>
          {q ? <SearchNoBest q={q} firstOther={firstOther} none={noPicks(meta?.meta)} /> : !namedEmpty && <IceEmpty state={state} counts={counts} set={set} allEmpty={allEmpty} />}
          {q && <OtherMarkets q={q} exclude={new Set()} onFirst={setFirstOther} />}
          {!none && <Parlays state={explicitRange ? state : { ...state, pays_min: undefined, pays_max: undefined }} />}
          {!q && <div className="min-h-[64px]"><Closest state={state} /></div>}   {/* it lands late: hold the one-line "nothing fits" height so the controls under it stay put (CLS) */}
        </>
      ) : (
        <>
        {busy && <p role="status" data-testid="bets-updating" className="sticky top-16 z-20 mx-auto -mb-2 rounded-full border border-border bg-surface px-4 py-1.5 text-sm font-medium text-text shadow">Updating bets…</p>}
        {/* Free's sample can be short or empty and is replaced by a long one, or the reverse: it keeps a screenful of height, so the filters
            under the list stay below the fold before and after and never jump up into view (CLS) */}
        <div data-testid="bets-list" aria-busy={busy} inert={busy || undefined} className={`flex flex-col gap-2.5 transition-opacity duration-200 ease-out ${busy ? "pointer-events-none opacity-40" : ""} ${sample ? "min-h-[100svh]" : ""}`}>
          {error && <ErrorState onRetry={sc.retry} what="best bets" error={error} />}
          {!emptySample && (
            <ul aria-label="Best bets" className="flex flex-col gap-2.5">
              {flat.map((sl, i) => (
                <li key={`${sl.rows[0]!.market.id}:${sl.rows[0]!.side.side_index}`} className="flex flex-col gap-1">
                  <IceRow r={sl.rows[0]!} top={i === 0 && !pay} payoutFirst={pay} />
                  <MoreInGame slot={sl} />
                </li>
              ))}
            </ul>
          )}
          <Parlays state={explicitRange ? state : { ...state, pays_min: undefined, pays_max: undefined }} />   {/* built combos that pay the chosen range (owner, Dec 1), after the single bets so the cards never move */}
          {q && <OtherMarkets q={q} exclude={new Set(rows.map((r) => r.market.id))} />}
          {!emptySample && <LogUpsell />}   {/* nothing to log from an empty list; a new element mounting in the first view also counts as a big shift */}
          {sample && !emptySample && <LockedBets total={data.total} shown={rows.length} daily={daily} topic={topic} />}
          {!sample && sc.hasMore && (
            <button type="button" onClick={sc.loadMore} disabled={sc.loadingMore}
              className="mx-auto min-h-11 rounded-xl border border-border bg-surface px-5 text-sm hover:border-accent-border">
              {sc.loadingMore ? "Loading…" : left > 0 ? `Show more (${nf(left)} left)` : "Show more"}
            </button>
          )}
        </div>
        </>
      )}

      {/* Mark's filter bar (Nov 20, Nov 22): every sport and topic, a payout band and a date or date range. The v2 home leads with the
          payout tabs and sport chips; the full bar stays one tap away, so nothing the bar could do is lost. */}
      <details data-testid="all-filters" className="group rounded-[14px] border border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-[15px] font-semibold text-text">
          Sport, payout and date
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="transition-transform group-open:rotate-180"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div className="px-3 pb-3">
          <FilterBar state={state} facets={sc.facets} win={win} total={data?.total} shown={sample ? rows.length : undefined} fallback={!!data?.free_fallback} onChange={set} />
        </div>
      </details>

      <div role="group" aria-label="More filters" className="flex flex-wrap items-center gap-2">
        {usOn && (
          <button type="button" aria-pressed={state.us} data-testid="us-chip" className={chip(state.us)}
            title="Only bets you can place on Polymarket US, at its price and fee" onClick={() => set({ us: !state.us })}>
            On Polymarket US
          </button>
        )}
        <FilterPanel state={state} mode="flags" facets={sc.facets} meta={meta} onChange={set} onReset={reset} />
        <button type="button" onClick={() => (setSaved(null), setSaving(true))} className="inline-flex min-h-11 flex-none items-center whitespace-nowrap px-2 text-[13px] text-muted hover:text-text">+ Save this view</button>
        <SavedViews onApply={set} className="inline-flex min-h-11 flex-none items-center whitespace-nowrap px-2 text-[13px] text-muted hover:text-text" />
        <span role="status" className="text-[13px] text-accent-softer empty:hidden">{saved?.ok ? saved.msg : ""}</span>
      </div>
      <SaveViewDialog open={saving} title="Save this view" name={suggestViewName(isHomeDefault ? { ...state, pays_min: undefined, pays_max: undefined, sort: defaultState().sort } : state)} error={saved && !saved.ok ? saved.msg : null} onSubmit={save} onClose={() => setSaving(false)} />
      <p className="text-[13px] text-faint">
        Each one costs less than the win chance our history gives it, after the fee. Any single bet can lose.{" "}
        <Link href="/track-record" className="inline-flex min-h-11 items-center text-accent-hover underline-offset-4 hover:underline">See how we track results</Link>
      </p>
    </div>
  );
}
