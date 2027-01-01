"use client";
// The Parlay page (T-parlay, overhaul step 5): "Your parlay" box on top, today's bets below as simple cards with one + Add / Added ✓ button.
// The picks are the combo store (me-combo-v1) the tray and the combo checker already use; the numbers are lib/combos.ts combo() on them, so
// the same legs show the same chance and payout on /check/combo. Every figure has its basis one tap away (Details, Why this bet?).
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { fetchMeta } from "@/lib/api-core";
import { useCameBack, useWhileWatched } from "@/lib/online";
import { useDay } from "@/components/screener/KalshiDay";
import { LEGS_LOOK_MS, legNow } from "@/components/combo/legNow";
import { useCombo } from "@/components/combo/useCombo";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { parlayGapLine } from "@/lib/kalshiChance";
import { allOnKalshi, KALSHI_CHANCES, legChance, legChanceFrom, legChanceWords, multiplyLine, type Leg } from "@/lib/combos";
import type { ParlayBet } from "@/lib/data/parlayBets";
import { noLiveRecord } from "@/lib/proof";
import { legName } from "@/lib/legName";
import { legPaysText, otherSiteReason, PARLAY_STAKE, parlayTotals, sameGameReason } from "@/lib/parlay";
import { ParlaySearch, useParlaySearch } from "./ParlaySearch";

const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";
const legPays = legPaysText;

function YourParlay({ legs, onRemove, onClear, titleOf }: { legs: Leg[]; onRemove: (id: string) => void; onClear: () => void; titleOf: (l: Leg) => string }) {
  const t = parlayTotals(legs);
  const gap = parlayGapLine(legs.map((l) => ({ title: titleOf(l), gap: l.gap })));
  return (
    <section aria-label="Your parlay" data-testid="parlay-box" className="flex flex-col gap-2 rounded-[18px] border border-accent-border bg-surface px-4 py-3.5">
      <h2 className="text-xs font-semibold text-muted">Your parlay{legs.length > 0 ? ` · ${legs.length} ${legs.length === 1 ? "bet" : "bets"}` : ""}</h2>
      {legs.length === 0 ? (
        <p data-testid="parlay-empty" className="text-[15px] text-soft">Search for a team above, or tap + Add on any bet below.</p>
      ) : (
        <>
          <ul className="grid grid-cols-1">
            {legs.map((l) => (
              <li key={l.market_id} data-testid="parlay-leg" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-b border-border last:border-b-0">
                <p className="min-w-0 pt-2 text-[15px] leading-snug text-text">
                  <span className="line-clamp-5 break-words font-semibold">{titleOf(l)}</span>
                  <span className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
                    <span>{legChanceWords(l)}</span>
                    <a href={l.url} target="_blank" rel="noopener noreferrer" data-testid="parlay-open" className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent-hover underline underline-offset-2">{/* one text node: a flex link drops the space between separate items ("Openon Polymarket") */}<span>Open<span className="sr-only"> {titleOf(l)}</span> on {l.kalshi_ticker ? "Kalshi" : "Polymarket"}</span></a>
                  </span>
                </p>
                <button type="button" onClick={() => onRemove(l.market_id)} aria-label={`Remove ${titleOf(l)}`}
                  className="flex size-11 items-center justify-center rounded-input text-muted hover:bg-raised hover:text-negative">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </li>
            ))}
          </ul>
          {t ? (
            <div className="flex flex-col gap-0.5 pt-1">
              <p data-testid="parlay-totals" className={`${tight} text-[22px] font-extrabold leading-tight text-text`}>{t.chance} chance all win · <span className="whitespace-nowrap">pays <span data-testid="parlay-pays" className="text-accent">{t.pays}</span></span></p>
              <p data-testid="parlay-stake" className="text-[17px] font-semibold tabular-nums text-text">${PARLAY_STAKE} → {t.stake}</p>
              {gap && <p data-testid="parlay-gap" className="text-[13px] text-text">{gap}</p>}
              {t.sameEvent.length > 0 && (
                <p role="alert" data-testid="same-event" className="text-[13px] text-warning">Two bets are from the same game ({t.sameEvent.join(", ")}). Their results move together, so these numbers are off. Remove one.</p>
              )}
            </div>
          ) : (
            <p data-testid="parlay-one-more" className="text-[15px] text-soft">Add one more bet to see what the parlay pays.</p>
          )}
          <details data-testid="parlay-details" className="text-[13px] text-muted">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">Details</summary>
            <ul className="mb-1 flex flex-col gap-1.5 pb-1">
              {t && <li>{multiplyLine(legs)}</li>}
              <li>{allOnKalshi(legs) ? KALSHI_CHANCES : "Chances are our cautious ones, a little under what a single bet shows, because small errors multiply across bets."}</li>
              <li>The payout multiplies each bet&apos;s payout after fees: every bet is bought and the winnings roll into the next. Prices are looked up again every minute while you&apos;re here.</li>
              <li>{noLiveRecord("parlays")}</li>
              {legs.map((l) => (
                <li key={l.market_id}>{titleOf(l)}: pays {legPays(l)} on its own.</li>
              ))}
            </ul>
          </details>
          <div className="flex items-center justify-between gap-3">
            <p data-testid="parlay-risk" className="text-xs text-muted">{RISK_NOTE}</p>
            <button type="button" onClick={onClear} className="inline-flex min-h-11 items-center px-1 text-[13px] font-medium text-muted hover:text-text">Clear</button>
          </div>
        </>
      )}
    </section>
  );
}

function BetCard({ b, added, onToggle, reason }: { b: ParlayBet; added: boolean; onToggle: (card: Element | null) => void; reason: string | null }) {
  const { leg: l } = b;
  const day = useDay(b.closes_at);
  const title = b.title;
  return (
    <article data-testid="parlay-bet" data-market-id={l.market_id} className="grid grid-cols-1 gap-1 rounded-[18px] border border-border bg-surface px-4 pb-1 pt-3.5">
      <h3 className="line-clamp-5 break-words text-[17px] font-semibold leading-snug text-text">{title}</h3>
      {/* Dec 24: the figures beside the button, and the note beside "Why this bet?": each card was five rows, two of them nearly empty */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] text-soft"><span className="font-semibold text-text">{legChance(l)} chance</span> · pays <span className="font-bold text-accent">{legPays(l)}</span></p>
          <p className="truncate text-xs text-muted">{b.sport} · {day}</p>
        </div>
        <button type="button" data-testid="parlay-add" aria-pressed={added} aria-label={`${added ? "Added" : "Add"}: ${title}`} onClick={(e) => onToggle(e.currentTarget.closest("article"))}
          className={`inline-flex min-h-11 min-w-[104px] items-center justify-center rounded-xl px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${added ? "border border-accent bg-accent/12 text-accent" : "bg-accent text-on-accent hover:bg-accent-hover"}`}>
          {added ? "Added ✓" : "+ Add"}
        </button>
      </div>
      {reason && <p role="alert" data-testid="parlay-reason" className="text-[13px] text-warning">{reason}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-3">
      <details className="text-[13px] text-muted [&[open]]:basis-full">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">Why this bet?</summary>
        <ul className="mb-1 flex flex-col gap-1.5 pb-1">
          <li>{legChanceFrom(l)}</li>
          <li>Payout: after the fee, {legPays(l)} for this bet on its own.</li>
          <li>One bet per game, so the results don&apos;t move together.</li>
        </ul>
      </details>
      <p className="text-xs text-muted">{RISK_NOTE}</p>
      </div>
    </article>
  );
}

/** Dec 23: with the list scrolled, "Your parlay" is far above, so a tap on + Add changed a chance and payout nobody could see. Its last line, kept
 *  over the phone's tabs while the box's own is off the top of the screen; a tap goes back up to it. */
function ParlayBar({ legs, end, always, onOpen }: { legs: Leg[]; end: RefObject<HTMLDivElement | null>; always: boolean; onOpen: () => void }) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!end.current) return;
    const io = new IntersectionObserver(([e]) => setAway(!!e && !e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(end.current);
    return () => io.disconnect();
  }, [end]);
  if (!(away || always) || legs.length === 0) return null;
  const t = parlayTotals(legs);
  return (
    <>
      {/* room after the footer, so its last lines (the disclaimer) can scroll clear of the bar */}
      {createPortal(<div aria-hidden="true" className="h-16 flex-none" />, document.body)}
    <button type="button" data-testid="parlay-bar" onClick={() => { onOpen(); window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }}
      className="fixed inset-x-3 bottom-[calc(68px+env(safe-area-inset-bottom))] z-30 mx-auto flex min-h-14 max-w-[720px] items-center justify-between gap-3 rounded-[18px] border border-accent-border bg-surface px-4 py-2 text-left lg:bottom-4">
      <span className="min-w-0">
        <span className="block text-xs text-muted">Your parlay · {legs.length} {legs.length === 1 ? "bet" : "bets"}</span>
        <span className="block text-[15px] font-semibold text-text">
          {t ? <>{t.chance} chance all win · <span className="whitespace-nowrap">pays <span className="text-accent">{t.pays}</span></span></> : "Add one more bet to see what it pays"}
        </span>
      </span>
      <span className="flex-none text-[13px] font-medium text-accent">See it</span>
    </button>
    </>
  );
}

const chip = (on: boolean) => `inline-flex min-h-11 flex-none items-center whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold ${on ? "border-accent bg-accent/12 text-accent" : "border-border text-muted hover:text-text"}`;

/** The sports in the list, the biggest first (ties keep list order): the chips over Today's bets. */
export function sportsOf(bets: Pick<ParlayBet, "sport">[]): { label: string; n: number }[] {
  const n = new Map<string, number>();
  for (const b of bets) n.set(b.sport, (n.get(b.sport) ?? 0) + 1);
  return [...n].map(([label, k]) => ({ label, n: k })).sort((a, b) => b.n - a.n);
}

const keyOf = (b: ParlayBet) => b.leg.market_id + b.leg.side_index;

/** The bets on screen at their prices now, in place: none moves, comes or goes. The picked ones above them were followed every minute and these were
 *  not, so one bet showed two payouts (Dec 26). A newer price that came with the page or a search wins. */
function useLiveBets(shown: ParlayBet[]): (b: ParlayBet) => ParlayBet {
  const [got, setGot] = useState<ReadonlyMap<string, Leg>>(new Map());
  const now = (b: ParlayBet): ParlayBet => { const l = got.get(keyOf(b)); return l && (l.at ?? 0) >= (b.leg.at ?? 0) ? { ...b, leg: l } : b; };
  useWhileWatched(async () => {
    const next = await Promise.all(shown.map(async (b) => [keyOf(b), await legNow(now(b).leg)] as const));
    if (next.some(([, l]) => l)) setGot((had) => new Map([...had, ...next.filter((x): x is [string, Leg] => !!x[1])]));
  }, LEGS_LOOK_MS, { on: shown.length > 0 });
  return now;
}

export function ParlayBuilder({ bets: listed }: { bets: ParlayBet[] }) {
  const legs = useCombo((s) => s.legs);
  const add = useCombo((s) => s.add);
  const remove = useCombo((s) => s.remove);
  const clear = useCombo((s) => s.clear);
  // Today's bets come with the page. Asked for only once our server has answered: a refresh with no connection would leave the page for the browser's error screen.
  const router = useRouter();
  useCameBack(() => void fetchMeta().then(() => router.refresh(), () => {}));
  const [notice, setNotice] = useState<{ id: string; side: number; text: string } | null>(null);
  const [sport, setSport] = useState<string | null>(null);
  const found = useParlaySearch(legs.length && !legs.some((l) => l.kalshi_ticker || l.market_id.startsWith("kalshi:")) ? "polymarket" : "kalshi");
  const now = useLiveBets(found.on ? (found.res && "bets" in found.res ? found.res.bets : []) : listed);
  const search = found.res && "bets" in found.res ? { ...found, res: { ...found.res, bets: found.res.bets.map(now) } } : found;
  const bets = listed.map(now);
  const sports = sportsOf(bets);
  const shown = sport && sports.some((x) => x.label === sport) ? bets.filter((b) => b.sport === sport) : bets;
  const known = [...search.seen, ...bets];   // a side's own title: both sides of a game can be found
  const gameOf = new Map(known.map((b) => [b.leg.market_id, b.game]));
  const titles = new Map(known.map((b) => [b.leg.market_id + b.leg.side_index, b.title]));
  const titleOf = (l: Leg) => titles.get(l.market_id + l.side_index) ?? legName(l, true);   // a leg no longer listed keeps the question's own wording
  const picked = legs.map((l) => ({ market_id: l.market_id, event_id: l.event_id, game: gameOf.get(l.market_id) }));

  // The box above grows and shrinks with each bet. Browsers with scroll anchoring keep the list still; iPhone Safari has none, so the list jumped
  // under the finger. There, the tapped card is put back where it was.
  const end = useRef<HTMLDivElement>(null);
  const held = useRef<{ el: Element; top: number } | null>(null);
  useLayoutEffect(() => {
    const h = held.current;
    held.current = null;
    if (h?.el.isConnected) window.scrollBy({ top: h.el.getBoundingClientRect().top - h.top, behavior: "instant" });
  }, [legs]);
  const toggle = (b: ParlayBet, added: boolean, card: Element | null) => {
    held.current = card && !CSS.supports("overflow-anchor", "auto") && (end.current?.getBoundingClientRect().top ?? 0) < 0 ? { el: card, top: card.getBoundingClientRect().top } : null;
    if (added) { setNotice(null); return remove(b.leg.market_id); }
    const reason = sameGameReason({ market_id: b.leg.market_id, event_id: b.leg.event_id, game: b.game }, picked) ?? otherSiteReason(b.kalshi, legs) ?? add(b.leg);
    setNotice(reason ? { id: b.leg.market_id, side: b.leg.side_index, text: reason } : null);
  };

  const isAdded = (b: ParlayBet) => legs.some((l) => l.market_id === b.leg.market_id && l.side_index === b.leg.side_index);
  return (
    <div className="grid grid-cols-1 gap-4">
      <ParlaySearch search={search} isAdded={isAdded} onToggle={(b) => toggle(b, isAdded(b), null)} notice={notice} />
      {/* while searching, the results sit right under the box and the parlay is the bar at the bottom */}
      <div hidden={search.on} className="grid grid-cols-1 gap-4 [&[hidden]]:hidden">
      <YourParlay legs={legs} titleOf={titleOf} onRemove={(id) => { setNotice(null); remove(id); }} onClear={() => { setNotice(null); clear(); }} />
      <div ref={end} aria-hidden="true" className="-mt-4 h-px" />
      {!search.on && <ParlayBar legs={legs} end={end} always={false} onOpen={() => {}} />}
      <section aria-labelledby="parlay-bets-h" className="grid grid-cols-1 gap-3">
        <h2 id="parlay-bets-h" className="text-base font-semibold text-text">Today&apos;s bets</h2>
        {sports.length > 1 && (
          <div role="group" aria-label="Sport" data-testid="parlay-sports" className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
            <button type="button" aria-pressed={shown === bets} className={chip(shown === bets)} onClick={() => setSport(null)}>All sports</button>
            {sports.map((x) => (
              <button key={x.label} type="button" aria-pressed={sport === x.label} className={chip(sport === x.label)} onClick={() => setSport(x.label)}>{x.label}</button>
            ))}
          </div>
        )}
        {bets.length === 0 ? (
          <p data-testid="parlay-none" className="text-[15px] text-muted">No open bets to pick from right now. Check back soon.</p>
        ) : (
          <ul aria-label="Today's bets" className="grid grid-cols-1 gap-3">
            {shown.map((b) => {
              const added = isAdded(b);
              return (
                <li key={b.leg.market_id + b.leg.side_index} className="grid grid-cols-1">
                  <BetCard b={b} added={added} onToggle={(card) => toggle(b, added, card)} reason={notice?.id === b.leg.market_id ? notice.text : null} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </div>
      {search.on && <ParlayBar legs={legs} end={end} always onOpen={search.clear} />}
    </div>
  );
}
