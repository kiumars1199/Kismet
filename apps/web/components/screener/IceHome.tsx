"use client";

// UI v2 home (docs/design/ui-v2 Main, A-HomeByPayout, Empty): the payout-range tabs, sport chips, sort control and the
// ranked rows. A presentational layer over useScreener's answer: every number on a row comes from the data contract
// (lib/ice-home.ts rowFigures), and the list is whatever the server returned for the URL's filters.
import { KalshiBetView } from "@/components/market/KalshiDetail";
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { Ago, useNow, usePassedHere } from "@/components/clock";
import { useOpenDrawer } from "@/components/market/drawer";
import { TapLink } from "./TapLink";
import { fetchFlagsAhead, type ApiRow } from "@/lib/api";
import type { FilterState } from "@/lib/filters/state";
import { TAXONOMY } from "@/lib/taxonomy";
import { GROUPS, multiLabel } from "./FilterBar";
import { hasEdge } from "@/lib/data/edge";
import { isKalshiBet, kalshiAgeNote } from "@/lib/kalshiHome";
import { timeIsStart } from "@/lib/format";
import { KalshiRowView } from "./KalshiRow";
import { WatchStar } from "@/components/watch/WatchStar";
import { LogBetButton, kalshiLogTarget } from "@/components/journal/LogBetButton";
import { PolymarketRowView } from "./PolymarketRow";
import { useDay } from "./KalshiDay";
import { BY_CHANCE, RANGES, betsText, nextRangeWithBets, rangeOf, rangePatch, rowFigures, sportChips, sportLabel } from "@/lib/ice-home";

type Change = (p: Partial<FilterState>, opts?: { replace?: boolean }) => void;

const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";

/** Bets per range for the current sport (the tabs show a count on each). null = not in yet, or it failed. `ready`: they are for the filters on screen
 *  (the tabs keep the last ones while new ones load). Each range's own first page, about 4 kB: a tap on its tab
 *  has the bets already (fetchFlagsAhead). */
function useRangeCounts(state: FilterState, scanned: number | undefined): { counts: (number | null)[]; ready: boolean } {
  const [counts, setCounts] = useState<(number | null)[]>(() => RANGES.map(() => null));
  const [answered, setAnswered] = useState<string | null>(null);   // the filters the last answer (or failure) was for
  // everything but the range and the sort: sport, dates and the rest of the user's own filters
  const base = JSON.stringify({ ...state, pays_min: undefined, pays_max: undefined, sort: BY_CHANCE, strict_tier: true, page: 1 });
  useEffect(() => {
    let live = true;
    const b = JSON.parse(base) as FilterState;
    Promise.all(RANGES.map((r) => fetchFlagsAhead({ ...b, pays_min: r.min, pays_max: r.max }).then((d) => d.total)))
      .then((c) => { if (live) { setCounts(c); setAnswered(base); } })
      .catch(() => { if (live) { setCounts(RANGES.map(() => null)); setAnswered(base); } });
    return () => { live = false; };
  }, [base, scanned]);
  return { counts, ready: answered === base };
}

/** K1: "Kalshi | Polymarket", on the home while Kalshi data is on. Kalshi is the default (the URL carries ven=polymarket for the other). */
export function VenueSwitch({ state, set }: { state: FilterState; set: Change }) {
  const kalshi = state.venue === "kalshi";
  const btn = (on: boolean) => `flex min-h-11 items-center justify-center rounded-xl px-4 text-[15px] font-bold ${on ? "bg-accent text-on-accent" : "text-text hover:bg-raised"}`;
  return (
    <div role="group" aria-label="Venue" data-testid="venue-switch" className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface p-1 md:w-[240px] md:flex-none">
      <button type="button" aria-pressed={kalshi} className={btn(kalshi)} onClick={() => set({ venue: "kalshi" })}>Kalshi</button>
      <button type="button" aria-pressed={!kalshi} className={btn(!kalshi)} onClick={() => set({ venue: "polymarket" })}>Polymarket</button>
    </div>
  );
}

export function PayoutTabs({ state, counts, set }: { state: FilterState; counts: (number | null)[]; set: Change }) {
  const on = rangeOf(state);
  return (
    <div role="tablist" aria-label="Payout range" className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border bg-surface p-1">
      {RANGES.map((r, i) => {
        const sel = on?.key === r.key;
        return (
          <TapLink key={r.key} state={state} patch={rangePatch(r)} mode="flags" role="tab" aria-selected={sel} data-testid={`range-${r.key}`} onTap={() => set(rangePatch(r))}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl ${sel ? "bg-accent text-on-accent" : "text-text hover:bg-raised"}`}>
            <span className={`${tight} text-base font-bold`}>{r.label}</span>
            <span className={`text-xs font-semibold ${sel ? "text-on-accent" : "text-faint"}`}>{counts[i] === null ? " " : betsText(counts[i]!)}</span>
          </TapLink>
        );
      })}
    </div>
  );
}

const ALL_SPORTS: Partial<FilterState> = { topics: undefined, categories: undefined, favorites_only: false };
export function SportChips({ state, facets, set, saved = [] }: { state: FilterState; facets: Parameters<typeof sportChips>[0]; set: Change; saved?: string[] }) {
  const [more, setMore] = useState(false);   // the "More" panel: every other sport and topic (the bar has no Sport or topic dropdown any more)
  const panel = useRef<HTMLDivElement>(null);
  // low on the screen, the panel opened behind the tab bar, as if the tap did nothing (a phone held sideways, Dec 30)
  useEffect(() => { if (more) panel.current?.scrollIntoView?.({ block: "nearest" }); }, [more]);
  const found = sportChips(facets);
  const topic = state.topics?.length === 1 ? state.topics[0] : undefined;
  const cat = !topic && state.categories?.length === 1 ? state.categories[0] : undefined;
  const many = (state.topics?.length ?? 0) > 1 || !!state.favorites_only;   // the saved set, or a hand-built list: "Your topics (N)" / "N topics"
  const none = !topic && !cat && !state.topics?.length && !state.categories?.length;
  // the chosen sport stays visible and pressed even when this range has no bet in it (review: it vanished with its count)
  const picked = topic ?? cat;
  const chips = picked && !found.some((c) => c.id === picked) ? [{ id: picked, label: TAXONOMY[picked]?.label ?? picked, cat: !topic, n: 0 }, ...found] : found;
  if (!chips.length && none && !saved.length) return null;   // nothing to pick (the zero-picks state): no lone "All sports" chip
  const chip = (on: boolean) => `inline-flex min-h-11 flex-none items-center whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold ${on ? "border-accent bg-accent/12 text-accent" : "border-border text-muted hover:text-text"}`;
  // the finger is down on a sport: its list is asked for now, about 0.1 s before the tap ends (a scroll that starts on a chip costs one 4 kB request)
  const near = (p: Partial<FilterState>) => ({ onPointerDown: () => { fetchFlagsAhead({ ...state, ...p, page: 1 }).catch(() => {}); } });
  const pick = (id: string) => { set(id.includes(".") ? { topics: [id], categories: undefined, favorites_only: undefined } : { categories: [id as never], topics: undefined, favorites_only: undefined }); setMore(false); };
  return (
    <>
    <div role="group" aria-label="Sport" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 min-[380px]:-mx-5 min-[380px]:px-5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {(many || saved.length > 0) && (
        <button type="button" data-testid="chip-yours" aria-pressed={many} className={chip(many)}
          onClick={() => set(many ? { topics: undefined, categories: undefined, favorites_only: false } : { favorites_only: true, topics: saved, categories: undefined })}>
          {many ? multiLabel(state.favorites_only && !state.topics?.length && saved.length ? { ...state, topics: saved } : state) : `Your topics (${saved.length})`}
        </button>
      )}
      <TapLink state={state} patch={ALL_SPORTS} mode="flags" aria-pressed={none} className={chip(none)} {...near(ALL_SPORTS)} onTap={() => set(ALL_SPORTS)}>All sports</TapLink>
      {chips.map((c) => {
        const on = c.cat ? cat === c.id : topic === c.id;
        const to: Partial<FilterState> = c.cat ? { categories: [c.id as never], topics: undefined, favorites_only: undefined } : { topics: [c.id], categories: undefined, favorites_only: undefined };
        return (
          <TapLink key={c.id} state={state} patch={to} mode="flags" aria-pressed={on} className={chip(on)} {...near(to)} onTap={() => set(to)}>
            {c.label}
          </TapLink>
        );
      })}
      <button type="button" data-testid="chip-more" aria-expanded={more} aria-controls="sport-more" className={chip(more)} onClick={() => setMore((v) => !v)}>More</button>
    </div>
    {more && (
      <div ref={panel} id="sport-more" data-testid="sport-more" role="group" aria-label="Other topics" className="flex scroll-mt-16 flex-col gap-2 rounded-[18px] border border-border bg-surface p-3">
        {GROUPS.map((g) => (
          <div key={g.id} className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-faint">{g.label}</span>
            <div className="flex flex-wrap gap-2">
              {[{ id: g.id, label: `All ${g.label}` }, ...g.topics].map((t) => {
                const on = (t.id === picked) || (!t.id.includes(".") && t.id === cat);
                return <button key={t.id} type="button" aria-pressed={on} data-testid={`more-${t.id}`} className={chip(on)} onClick={() => pick(t.id)}>{t.label}</button>;
              })}
            </div>
          </div>
        ))}
      </div>
    )}
    </>
  );
}

/** The row's day, in the viewer's zone: "Today", a weekday within the week ("Sun"), else the date ("Nov 21"). Hidden until the zone is known. */

/** One ranked row: chance (ours, accent) with the price under it, the bet in the middle, the payout on the right.
 *  By payout, the payout leads and the chance moves right (A-HomeByPayout).
 *  Drawn again only when its own bet changes: a tap on a tab drew all fifty just to dim them (Dec 31). */
export const IceRow = memo(function IceRow(p: { r: ApiRow; top?: boolean; payoutFirst?: boolean; more?: number; plain?: boolean }) {
  return isKalshiBet(p.r.market) ? <KalshiRow r={p.r} more={p.more} /> : <PolymarketRow r={p.r} more={p.more} plain={p.plain} />;   // K1: a Kalshi bet has its own row (no drawer, its own button)
});

/** K1: one Kalshi bet in the screener: the shared row with the live day label and how old the Kalshi quote is. */
function KalshiRow({ r, more = 0 }: { r: ApiRow; more?: number }) {
  const day = useDay(r.market.closes_at);
  const nowS = Math.floor(useNow(60_000) / 1000);
  const over = usePassedHere(r.market.closes_at);   // Dec 26: a list left open kept "Today" and "Bet on Kalshi" on a game already being played
  return <KalshiRowView r={r} more={more} sport={sportLabel(r.market)} over={over} day={over ? (timeIsStart(r.market) ? "Started" : "Closed") : day} old={kalshiAgeNote(r.side, nowS)}
    href={`/m/${encodeURIComponent(r.market.id)}?side=${r.side.side_index}`}
    pending={<LinkPending preview={() => <KalshiBetView m={r.market} sideIndex={r.side.side_index === 1 ? 1 : 0} nowS={nowS} />} />}
    star={<WatchStar marketId={r.market.id} side={r.side.side_index} market={r.market} />}
    action={<LogBetButton target={kalshiLogTarget(r.market, r.side)} price={r.side.ask} />} />;
}

/** Step 7: one Polymarket bet in the screener: the same simple card as Kalshi's (PolymarketRow.tsx), with the live day label and the title opening the detail. */
function PolymarketRow({ r, more = 0, plain = false }: { r: ApiRow; more?: number; plain?: boolean }) {
  const { open } = useOpenDrawer();
  const day = useDay(r.market.closes_at);
  const nowS = Math.floor(useNow(60_000) / 1000);   // the request time while hydrating, so the Kalshi age in the line matches the server's
  // M2b: a row that passes the one pick rule (lib/data/edge.ts hasEdge) shows our own chance; every other row (every row while nothing
  // validates, `plain`) shows the sharp-sportsbook or market chance and never calls itself a pick.
  const pick = !plain && hasEdge(r.market);
  return <PolymarketRowView r={r} more={more} sport={sportLabel(r.market)} day={day} pick={pick} venueLine={rowFigures(r.market, r.side, nowS).venueLine} onOpen={open} />;
}

/** Zero bets in a range (or at all): never a dead end. Alert me, jump to the next range that has bets, Check a bet.
 *  `onClear`: filters are on that can hide every bet. Jan 1: "Price 70% to 60%" read "Nothing is open to bet on at the moment", with 300 bets open. */
export function IceEmpty({ state, counts, set, allEmpty, actionsOnly = false, onClear }: { state: FilterState; counts: (number | null)[]; set: Change; allEmpty: boolean; actionsOnly?: boolean; onClear?: () => void }) {
  const on = rangeOf(state);
  const next = nextRangeWithBets(on, counts);   // M7: the nearest range after this one that has bets
  const btn = "inline-flex min-h-12 w-full items-center justify-center rounded-[14px] px-4 text-[15px] font-bold";
  const bell = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>;
  if (actionsOnly) return (   // zero picks: the heading and line are already above (T-hon1); here only the ways forward
    <div data-testid="ice-empty-actions" className="flex gap-2">
      <Link href="/alerts" className={`${btn} gap-2 bg-accent text-on-accent hover:bg-accent-hover`}>Alert me<LinkPending late /></Link>
      <Link href="/check" className={`${btn} border border-border text-text hover:bg-raised`}>Check a bet<LinkPending late /></Link>
    </div>
  );
  return (
    // docs/design/ui-v2 Empty: no card, a clock tile, the line, then the ways forward (never a dead end)
    <section aria-labelledby="ice-empty-h" data-testid="ice-empty" className="flex flex-col items-center gap-2.5 px-1 pb-4 pt-2 text-center">
      <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-[16px] border border-border bg-surface text-accent">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      </span>
      <h2 id="ice-empty-h" className={`${tight} text-[22px] font-extrabold leading-tight`}>
        {allEmpty ? state.watchlisted_only ? "No open bets from My list" : onClear ? "No bets fit your filters" : "No open bets right now" : `No ${on ? `${on.label} ` : ""}bets right now`}
      </h2>
      <p className="max-w-[34ch] text-[15px] text-muted">
        {allEmpty ? state.watchlisted_only ? "None of the bets you saved fits here right now. Tap the star on a bet to save it." : onClear ? "Every open bet is hidden by a filter you have on. Clear them to see the bets." : "Nothing is open to bet on at the moment. We check every 2 minutes."
          : onClear ? "Nothing in this range fits the filters you have on." : "Nothing is open in this range right now. We check every 2 minutes."}
      </p>
      {onClear && <button type="button" onClick={onClear} className={`${btn} mt-1 bg-accent text-on-accent hover:bg-accent-hover`}>Clear filters</button>}
      {!onClear && <Link href="/alerts" className={`${btn} mt-1 gap-2 bg-accent text-on-accent hover:bg-accent-hover`}>{bell}Alert me when one shows up<LinkPending late /></Link>}
      {next && !allEmpty && (
        <button type="button" onClick={() => set(rangePatch(next))} className={`${btn} border border-border text-text hover:bg-raised`}>See {next.label} bets</button>
      )}
      <Link href="/check" className={`${btn} border border-border text-text hover:bg-raised`}>Check a bet<LinkPending late /></Link>
    </section>
  );
}

/** "Updated 8 min ago" and the sort control, above the by-payout list. */
export function UpdatedLine({ scanned }: { scanned: number | undefined }) {
  return <span className="text-[13px] text-faint">{scanned ? <>Updated <Ago at={scanned} /></> : null}</span>;
}

export { useRangeCounts };
