"use client";
// The Parlay page (T-parlay, overhaul step 5): "Your parlay" box on top, today's bets below as simple cards with one + Add / Added ✓ button.
// The picks are the combo store (me-combo-v1) the tray and the combo checker already use; the numbers are lib/combos.ts combo() on them, so
// the same legs show the same chance and payout on /check/combo. Every figure has its basis one tap away (Details, Why this bet?).
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useDay } from "@/components/screener/KalshiDay";
import { useCombo } from "@/components/combo/useCombo";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { plainTitle } from "@/lib/card";
import { chancePct } from "@/lib/chance";
import { multiplyLine, type Leg } from "@/lib/combos";
import type { ParlayBet } from "@/lib/data/parlayBets";
import { kalshiTitle } from "@/lib/kalshiHome";
import { noLiveRecord } from "@/lib/proof";
import { legPaysText, PARLAY_STAKE, parlayTotals, sameGameReason } from "@/lib/parlay";
import { matchBets, PARLAY_SEARCH_MIN } from "@/lib/parlay-search";

const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";
/** The bet in plain words: the Kalshi card's title for a Kalshi bet, else the same plain title the other lists use (a leg carries no market type, so the question's own rules decide). */
const legTitle = (l: Pick<Leg, "question" | "outcome" | "event" | "side_index" | "kalshi_ticker">) =>
  l.kalshi_ticker ? kalshiTitle(l.question, l.outcome) : plainTitle({ question: l.question, event: l.event, category: "other", niche: "", market_type: "yes/no" } as never, { outcome: l.outcome, side_index: l.side_index });
const legPays = legPaysText;

function YourParlay({ legs, onRemove, onClear, titleOf }: { legs: Leg[]; onRemove: (id: string) => void; onClear: () => void; titleOf: (l: Leg) => string }) {
  const t = parlayTotals(legs);
  return (
    <section aria-label="Your parlay" data-testid="parlay-box" className="flex flex-col gap-2 rounded-[18px] border border-accent-border bg-surface px-4 py-3.5">
      <h2 className="text-xs font-semibold text-muted">Your parlay{legs.length > 0 ? ` · ${legs.length} ${legs.length === 1 ? "bet" : "bets"}` : ""}</h2>
      {legs.length === 0 ? (
        <p data-testid="parlay-empty" className="text-[15px] text-soft">Tap + Add on any bet below.</p>
      ) : (
        <>
          <ul className="grid grid-cols-1">
            {legs.map((l) => (
              <li key={l.market_id} data-testid="parlay-leg" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 border-b border-border last:border-b-0">
                <p className="min-w-0 pt-2 text-[15px] leading-snug text-text">
                  <span className="line-clamp-2 break-words font-semibold">{titleOf(l)}</span>
                  <span className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
                    <span>{chancePct(l.q_low)} chance</span>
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
              <li>Chances are our cautious ones, a little under what a single bet shows, because small errors multiply across bets.</li>
              <li>The payout multiplies each bet&apos;s payout after fees: every bet is bought and the winnings roll into the next. Prices are from when you added each bet.</li>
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
    <article data-testid="parlay-bet" data-market-id={l.market_id} className="grid grid-cols-1 gap-1.5 rounded-[18px] border border-border bg-surface px-4 pb-2 pt-3.5">
      <h3 className="line-clamp-2 break-words text-[17px] font-semibold leading-snug text-text">{title}</h3>
      <p className="text-[15px] text-soft"><span className="font-semibold text-text">{chancePct(l.q_low)} chance</span> · pays <span className="font-bold text-accent">{legPays(l)}</span></p>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-xs text-muted">{b.sport} · {day}</span>
        <button type="button" data-testid="parlay-add" aria-pressed={added} aria-label={`${added ? "Added" : "Add"}: ${title}`} onClick={(e) => onToggle(e.currentTarget.closest("article"))}
          className={`inline-flex min-h-11 min-w-[104px] items-center justify-center rounded-xl px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${added ? "border border-accent bg-accent/12 text-accent" : "bg-accent text-on-accent hover:bg-accent-hover"}`}>
          {added ? "Added ✓" : "+ Add"}
        </button>
      </div>
      {reason && <p role="alert" data-testid="parlay-reason" className="text-[13px] text-warning">{reason}</p>}
      <details className="text-[13px] text-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">Why this bet?</summary>
        <ul className="mb-1 flex flex-col gap-1.5 pb-1">
          <li>Chance: our cautious estimate for this bet, a little under its single-bet card, because small errors multiply in a parlay.</li>
          <li>Payout: after the fee, {legPays(l)} for this bet on its own.</li>
          <li>One bet per game, so the results don&apos;t move together.</li>
        </ul>
      </details>
      <p className="-mt-1 pb-1 text-xs text-muted">{RISK_NOTE}</p>
    </article>
  );
}

/** Dec 23: with the list scrolled, "Your parlay" is far above, so a tap on + Add changed a chance and payout nobody could see. Its last line, kept
 *  over the phone's tabs while the box's own is off the top of the screen; a tap goes back up to it. */
function ParlayBar({ legs, end }: { legs: Leg[]; end: RefObject<HTMLDivElement | null> }) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!end.current) return;
    const io = new IntersectionObserver(([e]) => setAway(!!e && !e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(end.current);
    return () => io.disconnect();
  }, [end]);
  if (!away || legs.length === 0) return null;
  const t = parlayTotals(legs);
  return (
    <>
      {/* room after the footer, so its last lines (the disclaimer) can scroll clear of the bar */}
      {createPortal(<div aria-hidden="true" className="h-16 flex-none" />, document.body)}
    <button type="button" data-testid="parlay-bar" onClick={() => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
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

export function ParlayBuilder({ bets }: { bets: ParlayBet[] }) {
  const legs = useCombo((s) => s.legs);
  const add = useCombo((s) => s.add);
  const remove = useCombo((s) => s.remove);
  const clear = useCombo((s) => s.clear);
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);
  const [sport, setSport] = useState<string | null>(null);
  const sports = sportsOf(bets);
  const [q, setQ] = useState("");   // owner, Dec 23: "I can't search, I can just add from the given ones"
  // The list is today's 30 likeliest games; the search also asks the server for today's other games that match (GET /api/parlays/bets:
  // the same rules and numbers as the list). `more`: those answers, by the words they answer. `seen`: every bet met this way, so one that
  // was added keeps its title and its game (the same-game rule) after the box is cleared.
  const [more, setMore] = useState<{ q: string; bets: ParlayBet[] } | null>(null);
  const seen = useRef(new Map<string, ParlayBet>());
  const words = q.trim();
  useEffect(() => {
    if (words.length < PARLAY_SEARCH_MIN) return;
    const stop = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/parlays/bets?${new URLSearchParams({ q: words })}`, { signal: stop.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ bets: ParlayBet[] }>) : { bets: [] }))
        .then((d) => { for (const b of d.bets) seen.current.set(b.leg.market_id, b); setMore({ q: words, bets: d.bets }); })
        .catch(() => { /* offline or a newer search: the page's own list still answers */ });
    }, 200);
    return () => { clearTimeout(t); stop.abort(); };
  }, [words]);
  const inSport = sport && sports.some((x) => x.label === sport) ? bets.filter((b) => b.sport === sport) : bets;
  const listed = new Set(bets.map((b) => b.leg.market_id));
  const games = new Set(bets.map((b) => b.game));
  // a game already in the list is not shown twice; a sport chip narrows these too
  const extra = more && more.q === words && words.length >= PARLAY_SEARCH_MIN
    ? more.bets.filter((b) => !listed.has(b.leg.market_id) && !games.has(b.game) && (inSport === bets || b.sport === sport)) : [];
  const shown = extra.length ? [...matchBets(inSport, q), ...extra] : matchBets(inSport, q);
  const searching = words.length >= PARLAY_SEARCH_MIN && more?.q !== words;   // the server has not answered these words yet
  const every = [...seen.current.values(), ...bets];
  const gameOf = new Map(every.map((b) => [b.leg.market_id, b.game]));
  const titles = new Map(every.map((b) => [b.leg.market_id, b.title]));
  const titleOf = (l: Leg) => titles.get(l.market_id) ?? legTitle(l);   // a leg no longer listed keeps the question's own wording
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
    const reason = sameGameReason({ market_id: b.leg.market_id, event_id: b.leg.event_id, game: b.game }, picked) ?? add(b.leg);
    setNotice(reason ? { id: b.leg.market_id, text: reason } : null);
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <YourParlay legs={legs} titleOf={titleOf} onRemove={(id) => { setNotice(null); remove(id); }} onClear={() => { setNotice(null); clear(); }} />
      <div ref={end} aria-hidden="true" className="-mt-4 h-px" />
      <ParlayBar legs={legs} end={end} />
      <section aria-labelledby="parlay-bets-h" className="grid grid-cols-1 gap-3">
        <h2 id="parlay-bets-h" className="text-base font-semibold text-text">Today&apos;s bets</h2>
        {bets.length > 0 && (
          <div className="relative">
            <label htmlFor="parlay-q" className="sr-only">Search today&apos;s bets</label>
            {/* 16 px text: an iPhone zooms the page on a smaller input */}
            <input id="parlay-q" data-testid="parlay-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a team or sport"
              enterKeyHint="search" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              className="min-h-12 w-full rounded-button border border-border bg-surface px-3.5 text-base text-text placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
            {q && (
              <button type="button" data-testid="parlay-search-clear" aria-label="Clear search" onClick={() => setQ("")}
                className="absolute right-0.5 top-0.5 flex size-11 items-center justify-center rounded-input text-lg text-muted hover:text-text">×</button>
            )}
          </div>
        )}
        {sports.length > 1 && (
          <div role="group" aria-label="Sport" data-testid="parlay-sports" className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
            <button type="button" aria-pressed={inSport === bets} className={chip(inSport === bets)} onClick={() => setSport(null)}>All sports</button>
            {sports.map((x) => (
              <button key={x.label} type="button" aria-pressed={sport === x.label} className={chip(sport === x.label)} onClick={() => setSport(x.label)}>{x.label}</button>
            ))}
          </div>
        )}
        {bets.length === 0 ? (
          <p data-testid="parlay-none" className="text-[15px] text-muted">No open bets to pick from right now. Check back soon.</p>
        ) : shown.length === 0 && searching ? (
          <p role="status" data-testid="parlay-searching" className="min-h-[148px] text-[15px] text-muted">Searching today&apos;s games…</p>
        ) : shown.length === 0 ? (
          <div data-testid="parlay-no-match" className="flex flex-col items-start gap-1 rounded-[18px] border border-border bg-surface p-4">
            <p role="status" className="text-[15px] text-soft">No bet in today&apos;s games matches “{q.trim()}”{inSport !== bets ? ` in ${sport}` : ""}.</p>
            <p className="text-sm text-muted">This is today&apos;s games, one bet a game. A parlay with other bets? <Link href="/check/combo" className="text-accent-hover underline underline-offset-4">Check it here</Link>.</p>
            <button type="button" onClick={() => { setQ(""); setSport(null); }} className="mt-1 inline-flex min-h-11 items-center rounded-input border border-border bg-muted-bg px-4 text-sm font-semibold hover:border-accent-border">Show all bets</button>
          </div>
        ) : (
          <ul aria-label="Today's bets" className="grid grid-cols-1 gap-3">
            {shown.map((b) => {
              const added = legs.some((l) => l.market_id === b.leg.market_id && l.side_index === b.leg.side_index);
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
  );
}
