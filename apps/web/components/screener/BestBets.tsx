"use client";

// / "Most likely" (M2b: honest home), rebuilt for a casual bettor on a phone (docs/OVERHAUL.md §B, §G2; T-302):
//   title + one sentence · payout-range tabs and sport chips · the ranked rows (most likely winner first, each with one plain chance
//   line) · "More bets" · on Free, one locked card where the free list ends. While nothing validates (response.honest) the rows are
//   open bets and the page says so; a row that passes the one pick rule (lib/data/edge.ts) keeps the validated-pick layout.
// No tier or section jargon, no stat tiles: every number's basis is inside each card's "Why this bet?" and on
// /results (one link here). R2-6: a filter change keeps the current list on screen, dimmed and marked busy,
// until the new one arrives (no skeleton flash). The old Big payouts / More bets with an edge / Combos rows, closing-soon
// strip and results ticker are gone: "Bigger payouts" is a chip (best bets that win less often), lower-confidence
// bets come in through a payout filter (tierOf), Combos has its own page, results are one link away.
import Link from "next/link";
import { choiceHasBets, reserveHeading } from "./headingReserve";
import { useSearchParams } from "next/navigation";
import { cameFromTab, tabTapDone } from "@/lib/tabTap";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useNow, useZone } from "@/components/clock";
import { closeWindows } from "@/lib/filters/closes";
import type { ApiGroup, ApiRow, MarketsResponse } from "@/lib/api";
import { formatCount, plural } from "@/lib/format";
import { savePresetFromState } from "@/lib/presets";
import { usePublishScan } from "@/lib/scanClock";
import { TAXONOMY } from "@/lib/taxonomy";
import { SaveViewDialog } from "@/components/presets/SaveViewDialog";
import { suggestViewName } from "@/lib/presets-name";
import { CardSkeleton } from "@/components/market/bits";
import { AppliedPills } from "./AppliedPills";
import { FilterPanel } from "./FilterPanel";
import { EmptyState, ErrorState, StaleBanner } from "./States";
import { BestBetsHeading } from "./BestBetsHeading";
import { Closest } from "./Closest";
import { KalshiNearest } from "./KalshiNearest";
import { Parlays } from "./Parlays";
import { LockedBets } from "./LockedBets";
import { defaultState, type FilterState } from "@/lib/filters/state";
import { useProfile } from "@/lib/repo/hooks";
import { useMeta, useScreener } from "./useScreener";
import { OtherMarkets, SearchBestCaption, SearchHead, SearchNoBest } from "./IceSearch";
import { SearchChips } from "@/components/search/SearchChips";
import { HONEST_LINE, honestLine, LIST_NAME } from "@/lib/zeroPicks";
import { IceEmpty, IceRow, PayoutTabs, SportChips, UpdatedLine, useRangeCounts } from "./IceHome";
import { AdminTiming, type PageTiming } from "./AdminTiming";
import { TodayControls, clearPatch, filterCount, groupBySport } from "./TodayFilters";
import { sportLabel } from "@/lib/ice-home";
import { ownsHome, RANGES, byPayout, homeDefaults, rangeJumpTarget, rangeOf, rangePatch } from "@/lib/ice-home";

const nf = formatCount;   // docs/18 §4: counts short, rounded down

/** One slot per game: the best bet in it plus the others (when grouped), or one slot per bet (flat). */
type Slot = { rows: ApiRow[]; size: number };
function slotsOf(rows: ApiRow[], groups: ApiGroup[] | undefined): Slot[] {
  if (!groups) return rows.map((r) => ({ rows: [r], size: 1 }));
  return groups.map((g) => ({ rows: rows.slice(g.start, g.start + g.count), size: g.size })).filter((s) => s.rows.length);
}


/** initial: the server's /api/flags page 1 for this URL, so the cards and the headline count are final on first
 *  paint (no client fetch, no LCP change). */
/** On a saved-topics landing the server left without a range: no range while the URL is still the saved topics; leave them
 *  (fav=0, All sports) and the home's range applies, as a reload of that URL would. */
const ownsSavedOrHome = (p: URLSearchParams) => ownsHome(p) || p.get("fav") === "1" || p.get("fav") === "true";

/** Cards on a phone's first screen, with room to spare. */
const FIRST_CARDS = 6;
/** The first `n` cards in the order the page shows them (sport by sport), so drawing the rest later adds below and moves nothing. */
export function firstCards<S, G extends { slots: S[] }>(groups: G[], n: number): G[] {
  let left = n;
  return groups.flatMap((g) => { if (left <= 0) return []; const slots = g.slots.slice(0, left); left -= slots.length; return [{ ...g, slots }]; });
}

/** `homeRange`: the range the home opens on (the payout preference), always; every view the user moves to without naming a range gets it.
 *  `bareLanding`: the server left this saved-topics landing without a range (no best bet in the topics in any range today: their own
 *  empty state or Free's whole-sample fallback), so the client shows no range while the URL is still those saved topics. */
const noChange = () => () => {};
const noSportOn = (s: FilterState) => !s.topics?.length && !s.categories?.length && !s.favorites_only;

export function BestBets({ initial, homeRange = RANGES[0], bareLanding = false, kalshi = false, kalshiDefault = false, pageTiming }: { initial?: { main: MarketsResponse; soon?: MarketsResponse; scanned_at?: number }; homeRange?: { min: number; max?: number }; bareLanding?: boolean; kalshi?: boolean; kalshiDefault?: boolean; pageTiming?: PageTiming }) {
  const noHome = bareLanding;
  // the opening range: the user's payout preference, decided on the server (app/signed-in/best/page.tsx); a stable reference per range
  // K1: `kalshi` = Kalshi data is on and loaded (decided on the server, app/signed-in/best/page.tsx): the home lists Kalshi bets unless the URL says ven=polymarket
  const homeArg = useMemo(() => ({ patch: homeDefaults(homeRange), owns: noHome ? ownsSavedOrHome : ownsHome, always: { strict_tier: true }, ...(kalshiDefault ? { venue: "kalshi" as const } : {}) }), [homeRange.min, homeRange.max, noHome, kalshiDefault]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sc = useScreener("flags", initial?.main, homeArg);
  const { state, reset, error, set: change } = sc;
  const tap = useRef(false);   // the question on screen was asked with a tap here, not with Back
  const set = useCallback((...a: Parameters<typeof change>) => { tap.current = true; change(...a); }, [change]);
  const kal = kalshi && state.venue === "kalshi";   // the list on screen is Kalshi bets
  const meta = useMeta();
    // R2-6: keep the last answer on screen while the next one loads (dimmed, aria-busy), never a skeleton flash.
  const fresh = sc.data ? { data: sc.data, more: sc.more, moreGroups: sc.moreGroups, to: state } : null;   // to: the question this answers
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
  const [firstOther, setFirstOther] = useState<ApiRow | null | undefined>();
  const { counts: tabCounts, ready: countsReady } = useRangeCounts(sc.query, scanned);
  const counts = countsReady ? tabCounts : tabCounts.map(() => null);   // what the page says and where it goes: never from another filter's counts
  // the topic has no best bet in ANY range: a range tab picked over a sport with bets elsewhere is the Ice empty state instead (next range)
  // M7: a payout range with no bets is never the view: go to the next range that has some (nearest after it). Once per range, so two
  // inconsistent answers can't bounce the page between tabs. The tabs' own counts say where; nothing moves while they load, in a search,
  // or on the by-payout view (it has no range).
  // Once per page (a Back onto an empty range stays), replacing the history entry, never with a bet drawer open (?m= would be lost):
  // see lib/ice-home rangeJumpTarget.
  const jumped = useRef(false);
  const sp = useSearchParams();
  const jumpTo = rangeJumpTarget({ q, byPayout: byPayout(state), zeroNow, on: rangeOf(state), counts, drawerOpen: sp.has("m"), jumpedAlready: jumped.current });
  useEffect(() => {
    if (!jumpTo) return;
    jumped.current = true;
    set(rangePatch(jumpTo), { replace: true });
  }, [jumpTo, set]);
  const honest = !!data?.honest;   // M2b: the scan flagged no pick, so the rows are the ranked open bets (the server says so in the response)
  const namedEmpty = !q && (!!topic || yoursOnly) && (!rangeOf(state) || counts.every((c) => c === 0));

  const save = async (name: string, emoji: string | null) => {
    try {
      await savePresetFromState(state, name, emoji);
      setSaving(false);
      setSaved({ ok: true, msg: `Saved “${name}”. Open it any time: Filters, then Saved views.` });
    } catch (e) {
      setSaved({ ok: false, msg: e instanceof Error ? e.message : "Couldn't save this view." });
    }
  };

  // the one clock (components/clock.tsx): the request's time and zone while hydrating, so the server render and the
  // hydration agree (the filter count is text); the browser's after. Recomputed once a minute at most.
  const minute = Math.floor(useNow() / 60_000) * 60_000;
  const { zone } = useZone();
  const tz = zone ?? "UTC";
  const win = useMemo(() => closeWindows(minute, tz), [minute, tz]);
  const fCount = filterCount(state, win, kalshi);
  // in a search: is anything on that can hide a bet? The order hides none; a sport is not in the count above
  const filtered = filterCount({ ...state, sort: defaultState().sort }, win, kalshi) > 0;
  const hiding = !noSportOn(state) || state.pays_min !== undefined || state.pays_max !== undefined || filtered;
  // Jan 1: NFL with a price filter nothing fits read "No open bets in NFL right now. Widen your topics", with dozens of NFL bets open. With a filter on, it is the filter
  const emptyTitle = filtered ? (topic ? `No ${topic} bets fit your filters` : "No bets in your topics fit your filters") : topic ? `No open bets in ${topic} right now` : "No open bets in your topics right now";
  const clearFilters = () => set(clearPatch(state, homeRange, kalshi));
  const emptyNode = zeroNow && namedEmpty ? (
    <EmptyState
      tourTarget compact
      title={emptyTitle}
      line={filtered ? "Clear the filters to see what is open, or pick another sport." : "Nothing is open with these filters right now. Widen your topics, or see every sport. The closest games are below."}
      onReset={filtered ? clearFilters : reset}
      resetLabel={filtered ? "Clear filters" : "See every sport"}
      link={{ href: "/settings#s-topics", label: "Choose more topics" }}
    />
  ) : undefined;
  const explicitRange = sp.has("x0") || sp.has("x1");   // the opening range is not a chosen one: parlays load only for a range the user picked (they land late and would push the list)
  const pay = byPayout(state);
  const isHomeDefault = state.pays_min === homeRange.min && state.pays_max === homeRange.max && state.sort.key === "win_prob" && state.sort.dir === "desc";   // the opening view reads as "nothing on"
  const allEmpty = !!data && data.total === 0 && (pay || !rangeOf(state) || counts.every((c) => c === 0));
  // An empty range: which message is true ("none in this range" or "none at all") hangs on the other ranges' counts, and the page may be about to
  // go to one that has bets. Wait for them (Dec 24: it said "No open bets right now" first, then swapped, and kept saying it with bets one tab away).
  const deciding = zeroNow && !q && !pay && !!rangeOf(state) && (!countsReady || !!jumpTo);
  const flat = slots;   // one row per game (the best bet in it); the rest sit under "+N more in this game"
  // Today: with "All sports" the cards sit under small sport headings (only when 2+ sports are in the list and no sport is picked)
  const noSport = noSportOn(state);
  const grouped = noSport && !q && !pay && new Set(flat.map((sl) => sportLabel(sl.rows[0]!.market))).size > 1;
  // "Show more" pages are grouped on their own and added below: loading more never moves what is already on screen
  const firstN = data ? slotsOf(data.rows, data.groups).length : 0;
  // Marc, Dec 23 ("disgustingly quick"): after a tab tap the first screen of cards is drawn at once, the rest right after it
  // Never while the page starts: the server drew every card, so a tap on Today in that moment made React draw the whole page again (Dec 25).
  const tapped = useSyncExternalStore(noChange, cameFromTab, () => false);
  const [whole, setWhole] = useState(!tapped);
  useEffect(() => { tabTapDone(); const t = setTimeout(() => setWhole(true), 60); return () => clearTimeout(t); }, []);
  // The same after a tap on a payout or a sport, whose answer is mostly in hand: all fifty new cards were drawn before the tap showed (0.2 to 0.4 s, Dec 31).
  // Only near the top of the page, and never on Back: a list cut short there would lose the place.
  const answers = view?.to, drawn = useDeferredValue(answers);
  const short = drawn !== answers && tap.current && window.scrollY < 400;
  useEffect(() => { if (answers === state && drawn === answers) tap.current = false; }, [answers, drawn, state]);
  const all = whole && !short;
  const groupChunks = firstN >= flat.length ? [flat] : [flat.slice(0, firstN), flat.slice(firstN)];
  const groups = groupChunks.flatMap((chunk, ci) => groupBySport(chunk).map((g, gi) => ({ ...g, key: `${ci}:${g.sport}`, same: ci > 0 && gi === 0 && groupBySport(groupChunks[ci - 1]!).at(-1)?.sport === g.sport })));
  const card = (sl: Slot, top: boolean) => (
    <li key={`${sl.rows[0]!.market.id}:${sl.rows[0]!.side.side_index}`} className="flex flex-col gap-1">
      <IceRow r={sl.rows[0]!} top={top} payoutFirst={pay} more={sl.size - 1} plain={honest} />
    </li>
  );
  // ./headingReserve.ts: with nothing else on, a sport the chip row counts open bets for ends on the short heading for sure (honest list:
  // Free sees the first bets of whatever is open, so open bets means bets shown)
  const reserveNeeded = sample && (!noSport || fCount > 0 || state.venue === "polymarket");
  const shortForSure = honest && fCount === 0 && state.venue !== "polymarket" && choiceHasBets(state, sc.facets, savedTopics);
  const heldHeight = useRef(false);
  if (!reserveNeeded) heldHeight.current = false; else if (!shortForSure) heldHeight.current = true;
  const reserve = reserveHeading({ needed: reserveNeeded, sure: shortForSure, held: heldHeight.current });
  const loadingList = !data || deciding || (busy && (emptySample || data.total === 0));
  // Free's sample: what sits under a short list is in view, and a longer answer would push it off (CLS > 0.1 at 390px). It goes while
  // the next answer loads (a removal on the tap is not a shift) and comes back under the new list, inside the list's screenful of height.
  const hideTail = sample && busy;

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 md:max-w-[720px]">
      {/* On Free with a sport or filter on, the answer can be "none of today's free bets are in this filter" (h1 on two lines, a button, the locked card): that
          block keeps its height so the controls under it do not jump when that answer lands (CLS). The plain Today view reserves nothing, and
          neither does a sport that has open bets (its answer is the short one): ./headingReserve.ts. */}
      {!q && <section className={`flex flex-col gap-1 ${reserve ? "min-h-[256px] md:min-h-[170px]" : ""}`}>
        {/* P9: Free sees the day's sample, so the line says "10 of 34 today on Free". The h1 keeps "Best bets" unless the first-screen fallback or an empty topic puts its message there. */}
        <BestBetsHeading total={busy && data?.total === 0 ? undefined : data?.total} shown={rows.length} sample={sample} daily={daily} fallback={data?.free_fallback} topicTotal={data?.free_fallback_topic_total} topic={topic} yours={!!state.favorites_only}
          emptyTitle={zeroNow && namedEmpty ? emptyTitle : undefined} emptyBody={emptyNode}
          belowButton={!error && data && emptySample && !busy ? <LockedBets total={data.total} shown={0} daily={daily ?? 0} topic={topic} /> : undefined}
          onShowAll={() => { set({ topics: undefined, categories: undefined, favorites_only: undefined }); }}>
          {/* Today: one short line. Free: the allowance and the way up; paid: the order. No reserved height (it was the big gap under the title). */}
          <p data-testid="bets-subline" className="text-[15px] text-muted">
            {sample ? <>{daily} bets per range on Free{kal ? "" : ", with delayed prices"}. <Link href="/pricing" className="relative inline-block text-accent-hover underline-offset-4 after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] hover:underline">Upgrade to see all.</Link>{honest && <span className="mt-1 block">{HONEST_LINE}</span>}</>
              : honest ? honestLine(state.sort) : q ? "Open bets that match come first, then the others." : pay ? "Biggest payouts first." : state.sort.key === "closes" ? "Closing soonest first." : "Most likely to win first."}
          </p>
        </BestBetsHeading>
      </section>}

      {q && <SearchHead q={q} onSearch={(v) => set({ q: v })} />}
      {q && <SearchChips q={state.q} search={data?.search} onChange={set} />}
      {!pay && !q && <PayoutTabs state={state} counts={tabCounts.map((c, i) => (rangeOf(state)?.key === RANGES[i]!.key && data && !busy ? data.total : c))} set={set} />}
      {!pay && !q && <SportChips state={state} facets={sc.facets} set={set} saved={savedTopics} />}
      <AdminTiming page={pageTiming} />
      {pay && (
        <div className="flex items-center justify-between gap-3">
          <UpdatedLine scanned={scanned} />
        </div>
      )}
      {/* Today (owner, Dec 8): one row right above the list: the count, "Clear" when something is on, and the ONE "Filters" button (the sheet holds
          the venue switch, Multiplier, Date, Sort, saved views and every other filter; each choice applies at once). */}
      <div data-testid="all-filters" className="flex items-center justify-between gap-3">
        <p data-testid="bar-count" className="min-w-0 text-sm font-medium text-soft" aria-live="polite">
          {q || data?.total === undefined ? " " : sample ? `Showing ${nf(rows.length)} of ${plural(data!.total, "bet")}` : plural(data!.total, "bet")}
        </p>
        <div className="flex flex-none items-center gap-1">
          {fCount > 0 && <button type="button" data-testid="filters-clear" onClick={() => set(clearPatch(state, homeRange, kalshi))} className="inline-flex min-h-11 items-center px-2.5 text-[14px] font-semibold text-accent-hover hover:underline">Clear</button>}
          <FilterPanel state={state} mode="flags" facets={sc.facets} meta={meta} onChange={set} onReset={reset} honest={honest} kalshi={kalshi && state.venue !== "polymarket"} count={fCount}
            buttonClass="font-semibold"
            top={(close) => <TodayControls state={state} win={win} kalshi={kalshi && !q} honest={honest} usOn={usOn} set={set} close={close} onSave={() => (setSaved(null), setSaving(true))} />} />
        </div>
      </div>
      <span role="status" className="text-[13px] text-accent-softer empty:hidden">{saved?.ok ? saved.msg : ""}</span>
      <StaleBanner scannedAt={scanned} compact />
      <AppliedPills state={state} mode="flags" kalshi={kalshi && state.venue !== "polymarket"} onChange={set} onReset={reset} omit={(k) => (pay && k === "wp") || k === "pays" || k.startsWith("categories:") || k.startsWith("topics:") || k === "cw" || k === "ca" || k === "cf" || k === "ct"} />

      {q && <SearchBestCaption total={busy ? undefined : (data?.total_groups ?? data?.total)} />}{/* one row per game, so the count is games */}
      {error && !data ? (
        <ErrorState onRetry={sc.retry} what="bets" error={error} />
      ) : loadingList ? (
        <ul className="flex flex-col gap-2.5" aria-busy="true" aria-label="Loading bets">
          {Array.from({ length: 4 }, (_, i) => <li key={i} className="flex"><CardSkeleton /></li>)}
        </ul>
      ) : data.total === 0 ? (
        <>
          {q ? <SearchNoBest q={q} kalshi={kal} firstOther={firstOther} onClear={hiding ? () => set({ ...clearPatch(state, homeRange, kalshi), topics: undefined, categories: undefined, favorites_only: undefined }) : undefined} />
            : !namedEmpty && <IceEmpty state={state} counts={counts} set={set} allEmpty={allEmpty} onClear={filtered ? clearFilters : undefined} />}
          {q && <OtherMarkets q={q} exclude={new Set()} onFirst={setFirstOther} />}
          {!honest && <Parlays state={explicitRange ? state : { ...state, pays_min: undefined, pays_max: undefined }} />}
          {!q && !kal && <div className="min-h-[64px]"><Closest state={state} /></div>}{/* it lands late: hold the one-line "nothing fits" height so the controls under it stay put (CLS) */}
          {!q && kal && <KalshiNearest state={state} />}{/* Kalshi: never a dead end, the closest open bets (Marc, Dec 8) */}
        </>
      ) : (
        <>
        {/* fixed, out of the flow: in the flow its removal moved the whole list up when the answer landed (CLS) */}
        {busy && <p role="status" data-testid="bets-updating" className="fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-1.5 text-sm font-medium text-text shadow">Updating bets…</p>}
        {/* Free's sample can be short or empty and is replaced by a long one, or the reverse: it keeps a screenful of height, so the filters
            under the list stay below the fold before and after and never jump up into view (CLS) */}
        <div data-testid="bets-list" aria-busy={busy || short} inert={busy || undefined} className={`flex flex-col gap-2.5 transition-opacity duration-200 ease-out ${busy ? "pointer-events-none opacity-40" : ""} ${sample ? "min-h-[100svh]" : ""}`}>
          {error && <ErrorState onRetry={sc.retry} what="bets" error={error} />}
          {!emptySample && (grouped ? (
            <div className="flex flex-col gap-2.5">
              {(all ? groups : firstCards(groups, FIRST_CARDS)).map((g) => (
                <section key={g.key} aria-label={g.sport} data-testid="sport-group" className="flex flex-col gap-2.5">
                  {!g.same && <h2 className="px-1 pt-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-faint">{g.sport}</h2>}
                  <ul aria-label={`${LIST_NAME}: ${g.sport}`} className="flex flex-col gap-2.5">{g.slots.map((sl) => card(sl, false))}</ul>
                </section>
              ))}
            </div>
          ) : (
            <ul aria-label={LIST_NAME} className="flex flex-col gap-2.5">{(all ? flat : flat.slice(0, FIRST_CARDS)).map((sl, i) => card(sl, i === 0 && !pay))}</ul>
          ))}
          {!honest && !hideTail && <Parlays state={explicitRange ? state : { ...state, pays_min: undefined, pays_max: undefined }} />}{/* built combos that pay the chosen range (owner, Dec 1), after the single bets so the cards never move; they are built from picks, so not while nothing validates */}
          {q && <OtherMarkets q={q} exclude={new Set(rows.map((r) => r.market.id))} />}
          {sample && !emptySample && !hideTail && <LockedBets total={data.total} shown={rows.length} daily={daily} topic={topic} />}
          {!sample && sc.hasMore && (
            <button type="button" onClick={sc.loadMore} disabled={sc.loadingMore}
              className="mx-auto min-h-11 rounded-xl border border-border bg-surface px-5 text-sm hover:border-accent-border">
              {sc.loadingMore ? "Loading…" : left > 0 ? `Show more (${nf(left)} left)` : "Show more"}
            </button>
          )}
        </div>
        </>
      )}

      <SaveViewDialog open={saving} title="Save this view" name={suggestViewName(isHomeDefault ? { ...state, pays_min: undefined, pays_max: undefined, sort: defaultState().sort } : state)} error={saved && !saved.ok ? saved.msg : null} onSubmit={save} onClose={() => setSaving(false)} />
      <p className="text-[13px] text-faint">
        {/* Gate 2: the claim only under real picks (they cost less than their record says), never under the ranked open bets */}
        {data && data.total > 0 && !honest && <>Each one costs less than the win chance our history gives it, after the fee. Any single bet can lose.{" "}</>}
        {data && data.total > 0 && honest && <>A chance is not a promise: any single bet can lose.{" "}</>}
        <Link href="/results" className="inline-flex min-h-11 items-center text-accent-hover underline-offset-4 hover:underline">See how we track results</Link>
      </p>
    </div>
  );
}
