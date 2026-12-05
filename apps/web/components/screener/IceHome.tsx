"use client";

// UI v2 home (docs/design/ui-v2 Main, A-HomeByPayout, Empty): the payout-range tabs, sport chips, sort control and the
// ranked rows. A presentational layer over useScreener's answer: every number on a row comes from the data contract
// (lib/ice-home.ts rowFigures), and the list is whatever the server returned for the URL's filters.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Ago, Pending, useNow, useZone } from "@/components/clock";
import { drawerHref, useOpenDrawer } from "@/components/market/drawer";
import { fetchFlags, type ApiRow } from "@/lib/api";
import { cardVenue, plainTitle, sideLabel } from "@/lib/card";
import type { FilterState } from "@/lib/filters/state";
import { TAXONOMY } from "@/lib/taxonomy";
import { GROUPS, multiLabel } from "./FilterBar";
import { hasEdge } from "@/lib/data/edge";
import { KALSHI_CREDIT_URL, isKalshiBet, kalshiAgeNote, kalshiChanceLine, kalshiFeeLine, kalshiPaysText, kalshiPct } from "@/lib/kalshiHome";
import { KALSHI_URL_RE } from "@/lib/betFigures";
import { RiskNote } from "@/components/trade/RiskNote";
import { BY_CHANCE, RANGES, betsText, chanceLine, nextRangeWithBets, rangeOf, rangePatch, rowFigures, sportChips, sportLabel } from "@/lib/ice-home";

type Change = (p: Partial<FilterState>, opts?: { replace?: boolean }) => void;

const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";

/** Bets per range for the current sport, from three one-row requests (the tabs show a count on each). null = not in yet. */
function useRangeCounts(state: FilterState, scanned: number | undefined): (number | null)[] {
  const [counts, setCounts] = useState<(number | null)[]>(() => RANGES.map(() => null));
  // everything but the range and the sort: sport, dates and the rest of the user's own filters
  const base = JSON.stringify({ ...state, pays_min: undefined, pays_max: undefined, sort: BY_CHANCE, strict_tier: true, page: 1, page_size: 1 });
  useEffect(() => {
    const ac = new AbortController();
    const b = JSON.parse(base) as FilterState;
    Promise.all(RANGES.map((r) => fetchFlags({ ...b, pays_min: r.min, pays_max: r.max }, { signal: ac.signal }).then((d) => d.total)))
      .then((c) => !ac.signal.aborted && setCounts(c))
      .catch(() => {});
    return () => ac.abort();
  }, [base, scanned]);
  return counts;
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
          <button key={r.key} type="button" role="tab" aria-selected={sel} data-testid={`range-${r.key}`} onClick={() => set(rangePatch(r))}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl ${sel ? "bg-accent text-on-accent" : "text-text hover:bg-raised"}`}>
            <span className={`${tight} text-base font-bold`}>{r.label}</span>
            <span className={`text-xs font-semibold ${sel ? "text-on-accent" : "text-faint"}`}>{counts[i] === null ? " " : betsText(counts[i]!)}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SportChips({ state, facets, set, saved = [] }: { state: FilterState; facets: Parameters<typeof sportChips>[0]; set: Change; saved?: string[] }) {
  const [more, setMore] = useState(false);   // the "More" panel: every other sport and topic (the bar has no Sport or topic dropdown any more)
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
  const pick = (id: string) => { set(id.includes(".") ? { topics: [id], categories: undefined, favorites_only: undefined } : { categories: [id as never], topics: undefined, favorites_only: undefined }); setMore(false); };
  return (
    <>
    <div role="group" aria-label="Sport" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {(many || saved.length > 0) && (
        <button type="button" data-testid="chip-yours" aria-pressed={many} className={chip(many)}
          onClick={() => set(many ? { topics: undefined, categories: undefined, favorites_only: false } : { favorites_only: true, topics: saved, categories: undefined })}>
          {many ? multiLabel(state.favorites_only && !state.topics?.length && saved.length ? { ...state, topics: saved } : state) : `Your topics (${saved.length})`}
        </button>
      )}
      <button type="button" aria-pressed={none} className={chip(none)} onClick={() => set({ topics: undefined, categories: undefined, favorites_only: false })}>All sports</button>
      {chips.map((c) => {
        const on = c.cat ? cat === c.id : topic === c.id;
        return (
          <button key={c.id} type="button" aria-pressed={on} className={chip(on)}
            onClick={() => set(c.cat ? { categories: [c.id as never], topics: undefined, favorites_only: undefined } : { topics: [c.id], categories: undefined, favorites_only: undefined })}>
            {c.label}
          </button>
        );
      })}
      <button type="button" data-testid="chip-more" aria-expanded={more} aria-controls="sport-more" className={chip(more)} onClick={() => setMore((v) => !v)}>More</button>
    </div>
    {more && (
      <div id="sport-more" data-testid="sport-more" role="group" aria-label="Other topics" className="flex flex-col gap-2 rounded-[18px] border border-border bg-surface p-3">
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
function useDay(closesAt: number | null | undefined) {
  const now = useNow();
  const { zone, known } = useZone();
  if (closesAt == null) return null;
  const z = known ? zone : "UTC";
  const ymd = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: z });
  const at = closesAt * 1000;
  const label = ymd(at) === ymd(now) ? "Today"
    : at - now < 6 * 86_400_000 ? new Date(at).toLocaleDateString("en-US", { weekday: "short", timeZone: z })
    : new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: z });
  return known ? label : <Pending text={label} />;
}

/** One ranked row: chance (ours, accent) with the price under it, the bet in the middle, the payout on the right.
 *  By payout, the payout leads and the chance moves right (A-HomeByPayout). */
export function IceRow(p: { r: ApiRow; top?: boolean; payoutFirst?: boolean; more?: number; plain?: boolean }) {
  return isKalshiBet(p.r.market) ? <KalshiRow r={p.r} more={p.more} /> : <PolymarketRow {...p} />;   // K1: a Kalshi bet has its own row (no drawer, its own button)
}

/** K1: one Kalshi bet. The payout leads (1 / (ask + Kalshi's fee)), one chance line says where the chance comes from, the basis is one tap away
 *  ("Where this comes from"), the button goes to Kalshi, and the row credits Kalshi. The title opens its own detail page (/m/kalshi:<ticker>, K2), not the Polymarket drawer. */
function KalshiRow({ r, more = 0 }: { r: ApiRow; more?: number }) {
  const day = useDay(r.market.closes_at);
  const nowS = Math.floor(useNow(60_000) / 1000);
  const old = kalshiAgeNote(r.side, nowS);
  const feeLine = kalshiFeeLine(r.side);
  const url = KALSHI_URL_RE.test(r.market.url) ? r.market.url : null;
  return (
    <article data-testid="bet-card" data-row data-honest="1" data-kalshi="1" data-market-id={r.market.id} data-venue="kalshi"
      className="relative flex flex-col gap-2 rounded-[18px] border border-border bg-surface px-4 py-3">
      <div className="flex items-center gap-3.5">
        <span className="flex w-[74px] flex-none flex-col items-start">
          <span data-slot="pays" className={`${tight} text-[30px] font-extrabold leading-none text-accent`}>{kalshiPaysText(r.side.ask)}</span>
          <span data-slot="caption" className="mt-1 text-xs text-faint">payout</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <h3 data-slot="title" className={`${tight} line-clamp-2 text-base font-bold leading-tight text-text`}><Link data-testid="kalshi-open" href={`/m/${encodeURIComponent(r.market.id)}?side=${r.side.side_index}`} className="after:absolute after:inset-0 after:content-['']">{r.market.question}: {r.side.outcome}</Link></h3>
          <span data-slot="chance-line" className="text-[14px] font-semibold text-text">{kalshiChanceLine(r.market, r.side)}</span>
          <span data-slot="side" className="truncate text-[13px] text-muted">{`${sideLabel(r.side)} · ${sportLabel(r.market)} · `}{day}{more > 0 ? ` · +${more} more in this event` : ""}</span>
        </span>
      </div>
      <details data-testid="kalshi-basis" className="relative z-10 text-[13px] text-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-soft">Where this comes from</summary>
        <ul className="mt-1 flex flex-col gap-1">
          <li data-testid="kalshi-payout-basis">Payout: $1 ÷ Kalshi&apos;s price ({kalshiPct(r.side.ask)}), the way Kalshi shows it.</li>
          {feeLine && <li data-testid="kalshi-fee-line">{feeLine} Some Kalshi markets charge a different fee.</li>}
          {old && <li data-testid="kalshi-age">{old}</li>}
          <li>{r.side.fair ? `Chance: what sharp sportsbooks give the same bet (${r.side.fair.books} books), after taking out their margin.` : "Chance: Kalshi's own price for this bet. No sportsbook line was matched to it."}</li>
        </ul>
      </details>
      <div className="relative z-10 flex flex-col gap-1">
        {url && (
          <a data-venue="kalshi" data-testid="venue-button" href={url} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            Bet on Kalshi
          </a>
        )}
        <RiskNote />
        <span data-kalshi-credit className="text-center text-xs text-faint">Prices from <a href={KALSHI_CREDIT_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Kalshi</a></span>
      </div>
    </article>
  );
}

function PolymarketRow({ r, top, payoutFirst, more = 0, plain = false }: { r: ApiRow; top?: boolean; payoutFirst?: boolean; more?: number; plain?: boolean }) {
  const { open } = useOpenDrawer();
  const day = useDay(r.market.closes_at);
  const nowS = Math.floor(useNow(60_000) / 1000);   // the request time while hydrating, so the Kalshi age in the line matches the server's
  const f = rowFigures(r.market, r.side, nowS);
  // M2b: a row that passes the one pick rule (lib/data/edge.ts hasEdge) keeps the validated-pick layout (our chance, the price, the payout,
  // TOP PICK on the first). Every other row, which is every row while nothing validates, is a plain open bet: the payout leads and one
  // chance line says what the chance is and where it comes from. Nothing there calls it a pick.
  const pick = !plain && hasEdge(r.market);   // plain: the response says nothing validates (data.honest), so no row is a pick whatever its fields say
  const lead = payoutFirst ? { big: f.pays, small: "payout" } : { big: f.chance, small: `price ${f.price}` };
  const trail = payoutFirst ? { big: f.chance, small: `price ${f.price}` } : { big: f.pays, small: "payout" };
  const meta = `${sideLabel(r.side)} · ${sportLabel(r.market)} · ${day}${more > 0 ? ` · +${more} more in this game` : ""}`;
  if (!pick) return (
    <article data-testid="bet-card" data-row data-honest="1" data-market-id={r.market.id} data-venue={cardVenue(r.market, r.side).kind} data-tier={r.market.tier ?? undefined}
      className="relative flex flex-col gap-2 rounded-[18px] border border-border bg-surface px-4 py-3">
      <div className="flex items-center gap-3.5">
        <span className="flex w-[74px] flex-none flex-col items-start">
          <span data-slot="pays" className={`${tight} text-[30px] font-extrabold leading-none text-accent`}>{f.pays}</span>
          <span data-slot="caption" className="mt-1 text-xs text-faint">payout</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <h3 data-slot="title" className={`${tight} line-clamp-2 text-base font-bold leading-tight text-text`}>
            <a href={drawerHref(r.market.id, r.side.side_index)} title={r.market.question}
              onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open(r.market.id, r.side.side_index); }}
              className="after:absolute after:inset-0 after:rounded-[18px] after:content-['']">{plainTitle(r.market, r.side)}</a>
          </h3>
          <span data-slot="chance-line" className="text-[14px] font-semibold text-text">{chanceLine(r.market, r.side)}</span>
          <span data-slot="side" className="truncate text-[13px] text-muted">{meta}</span>
          {f.venueLine && <span data-slot="venue-line" data-testid="venue-line" className="text-[13px] font-medium text-accent-soft">{f.venueLine}</span>}
        </span>
      </div>
    </article>
  );
  return (
    <article data-testid="bet-card" data-row data-market-id={r.market.id} data-venue={cardVenue(r.market, r.side).kind} data-tier={r.market.tier ?? undefined} data-top={top ? "1" : undefined}
      className={`relative flex flex-col gap-2 rounded-[18px] border bg-surface px-4 py-3 ${top ? "border-accent" : "border-border"}`}>
      {top && <span data-slot="top" className="self-start rounded-full bg-accent px-2 py-[3px] text-[11px] font-extrabold tracking-[0.08em] text-on-accent">TOP PICK</span>}
      <div className="flex items-center gap-3.5">
        <span className="flex w-[74px] flex-none flex-col items-start">
          <span data-slot={payoutFirst ? "pays" : "chance"} className={`${tight} text-[30px] font-extrabold leading-none text-accent`}>{lead.big}</span>
          <span data-slot="caption" className="mt-1 text-xs text-faint">{lead.small}</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <h3 data-slot="title" className={`${tight} line-clamp-2 text-base font-bold leading-tight text-text`}>
            {/* the title is the link; its ::after stretches over the whole row, so the row is one big tap target */}
            <a href={drawerHref(r.market.id, r.side.side_index)} title={r.market.question}
              onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open(r.market.id, r.side.side_index); }}
              className="after:absolute after:inset-0 after:rounded-[18px] after:content-['']">{plainTitle(r.market, r.side)}</a>
          </h3>
          {/* one line, day only (the mockup's "Bet Browns · NFL · Sun"); the other bets in the same game are one tap away in the detail */}
          <span data-slot="side" className="truncate text-[13px] text-muted">{meta}</span>
          {f.venueLine && <span data-slot="venue-line" data-testid="venue-line" className="text-[13px] font-medium text-accent-soft">{f.venueLine}</span>}
        </span>
        <span className="flex-none text-right">
          <span data-slot={payoutFirst ? "chance" : "pays"} className={`${tight} block text-xl font-bold text-text`}>{trail.big}</span>
          <span data-slot="caption" className="text-xs text-faint">{trail.small}</span>
        </span>
      </div>
    </article>
  );
}

/** Zero bets in a range (or at all): never a dead end. Alert me, jump to the next range that has bets, Check a bet. */
export function IceEmpty({ state, counts, set, allEmpty, actionsOnly = false }: { state: FilterState; counts: (number | null)[]; set: Change; allEmpty: boolean; actionsOnly?: boolean }) {
  const on = rangeOf(state);
  const next = nextRangeWithBets(on, counts);   // M7: the nearest range after this one that has bets
  const btn = "inline-flex min-h-12 w-full items-center justify-center rounded-[14px] px-4 text-[15px] font-bold";
  const bell = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>;
  if (actionsOnly) return (   // zero picks: the heading and line are already above (T-hon1); here only the ways forward
    <div data-testid="ice-empty-actions" className="flex gap-2">
      <Link href="/alerts" className={`${btn} gap-2 bg-accent text-on-accent hover:bg-accent-hover`}>Alert me</Link>
      <Link href="/check" className={`${btn} border border-border text-text hover:bg-raised`}>Check a bet</Link>
    </div>
  );
  return (
    // docs/design/ui-v2 Empty: no card, a clock tile, the line, then the ways forward (never a dead end)
    <section aria-labelledby="ice-empty-h" data-testid="ice-empty" className="flex flex-col items-center gap-2.5 px-1 pb-4 pt-2 text-center">
      <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-[16px] border border-border bg-surface text-accent">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      </span>
      <h2 id="ice-empty-h" className={`${tight} text-[22px] font-extrabold leading-tight`}>
        {allEmpty ? "No open bets right now" : `No ${on ? `${on.label} ` : ""}bets right now`}
      </h2>
      <p className="max-w-[34ch] text-[15px] text-muted">
        {allEmpty ? "Nothing is open to bet on at the moment. We check every 2 minutes." : "Nothing is open in this range right now. We check every 2 minutes."}
      </p>
      <Link href="/alerts" className={`${btn} mt-1 gap-2 bg-accent text-on-accent hover:bg-accent-hover`}>{bell}Alert me when one shows up</Link>
      {next && !allEmpty && (
        <button type="button" onClick={() => set(rangePatch(next))} className={`${btn} border border-border text-text hover:bg-raised`}>See {next.label} bets</button>
      )}
      <Link href="/check" className={`${btn} border border-border text-text hover:bg-raised`}>Check a bet</Link>
    </section>
  );
}

/** "Updated 8 min ago" and the sort control, above the by-payout list. */
export function UpdatedLine({ scanned }: { scanned: number | undefined }) {
  return <span className="text-[13px] text-faint">{scanned ? <>Updated <Ago at={scanned} /></> : null}</span>;
}

export { useRangeCounts };
