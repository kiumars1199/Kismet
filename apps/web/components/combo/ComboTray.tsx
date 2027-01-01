"use client";
// Combo builder tray (docs/18 §5.1): the user's own calculator, pinned to the bottom of every page once a leg is
// added. Shows combo chance, Pays Nx, return and the cautious check, all at one chance: the cautious one (Marc #74).
// A leg from an event already in the combo is refused (by event id); saved legs that closed or whose date has
// passed are dropped on load, with a note (Marc #42). Venue actions:
// Polymarket has no combo contract, so each leg opens its own page; Kalshi (behind its data-permission flag) can
// quote a real combo, and in paper mode that combo can go to the demo order ticket. No "safe" combos, ever.
import { ExternalLink } from "@/components/kit/icons";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { btn, btnGhost, btnPrimary } from "@/components/kit";
import { parlayGapLine } from "@/lib/kalshiChance";
import { allOnKalshi, combo, droppedNote, KALSHI_CHANCES, kalshiComboEdge, legChanceWords, MIN_LEGS, multiplyLine, type Leg } from "@/lib/combos";
import { kalshiPaysText } from "@/lib/kalshiHome";
import { winsPhrase, LONG_SHOT_LINE, winsAbout } from "@/lib/format";
import { legName } from "@/lib/legName";
import { legPaysText, parlayX } from "@/lib/parlay";
import { chancePct } from "@/lib/chance";
import { noLiveRecord } from "@/lib/proof";
import { openTicket, useTradeConfig } from "@/lib/trade/ext";
import { InfoTip } from "@/components/market/bits";
import { LEGS_LOOK_MS, legNow } from "./legNow";
import { useCombo } from "./useCombo";
import { BetaBadge } from "@/components/beta/BetaBadge";
import { useEntitlements } from "@/lib/entitlements";
import { fetchEnds } from "@/lib/fetchEnds";
import { fetchTwice } from "@/lib/ask";
import { useCameBack, useWhileWatched } from "@/lib/online";

type Quote = { ok: true; ticker: string; ask: number; ask_cents: number } | { ok: false; error: string; code?: string };

let kalshiP: Promise<boolean> | null = null;
function useKalshiCheck(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    // a lost answer is not "no": it hid the Kalshi price for the rest of the visit, so the next parlay opened asks again (Dec 25)
    kalshiP ??= fetchTwice("/api/combos/kalshi").then(async (r) => {
      if (r.status >= 500) throw new Error("no answer");
      return r.ok && !!((await r.json()) as { enabled?: boolean }).enabled;
    }).catch(() => ((kalshiP = null), false));
    let live = true;
    kalshiP.then((v) => live && setOn(v));
    return () => void (live = false);
  }, []);
  return on;
}

/** Every picked bet at its price now, priced where its card prices it (betQuote). They kept the price of the day they were added, so a parlay opened
 *  again two days later paid what it used to (Dec 26). A bet that can't be had, or that nobody sells right now, keeps its numbers. */
async function requoteSaved() {
  await Promise.all(useCombo.getState().legs.map(async (l) => {
    const next = await legNow(l);
    if (next) useCombo.getState().replaceLeg(next);
  }));
}

/** How often the picked bets are checked for one that has closed. */
const CLOSED_LOOK_MS = 15_000;

export function ComboTray() {
  const { legs, open, remove, clear, setOpen } = useCombo();
  const allowed = useEntitlements().canBeta("combos");   // Premium (lib/beta.ts): a saved combo stays hidden without it
  const [dropped, setDropped] = useState(0);
  const [saved, setSaved] = useState(false);   // the bets kept in this browser are in hand
  const onParlay = usePathname() === "/combos";   // the Parlay page has its own "Your parlay" box: no second tray over it
  useEffect(() => {
    // A dev build runs this twice (StrictMode): the second prune finds nothing, so only a real count is kept, never reset to 0.
    void Promise.resolve(useCombo.persist?.rehydrate()).then(async () => {   // ?. : never the reason a whole page fails (useCombo.ts, comboStorage)
      const n = useCombo.getState().prune();
      if (n > 0) setDropped((d) => d + n);
      setSaved(true);
    });
  }, []);
  // The same parlay in every tab (Dec 28): a bet opened in a new tab and added there was missing here, and the next bet added here put it out.
  // Coming back to a tab reads it again too: a phone stops a tab in the background, which then hears nothing.
  useEffect(() => {
    if (!saved) return;
    const read = () => void useCombo.persist?.rehydrate();
    const other = (e: StorageEvent) => { if (e.key === "me-combo-v1" || e.key === null) read(); };
    const back = () => { if (document.visibilityState === "visible") read(); };
    window.addEventListener("storage", other);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("storage", other); document.removeEventListener("visibilitychange", back); };
  }, [saved]);
  const quoting = allowed && saved && legs.length > 0;
  useEffect(() => { if (quoting) void requoteSaved(); }, [quoting]);
  useWhileWatched(requoteSaved, LEGS_LOOK_MS, { on: quoting });
  useCameBack(() => { const n = useCombo.getState().prune(); if (n > 0) setDropped((d) => d + n); });   // a bet that closed while the page sat in the background
  // and one that closes while the page is on screen: it stayed, and the parlay went on showing what it pays (Dec 29)
  const picked = saved && legs.length > 0;
  useEffect(() => {
    if (!picked) return;
    const t = setInterval(() => { const n = useCombo.getState().prune(); if (n > 0) setDropped((d) => d + n); }, CLOSED_LOOK_MS);
    return () => clearInterval(t);
  }, [picked]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, setOpen]);
  if (!allowed) return null;
  if (!legs.length || onParlay) {   // the Parlay page has no tray to say it in: a bet left "Your parlay" there without a word (Dec 29)
    return dropped ? (
      <p role="status" data-testid="combo-dropped" className="fixed inset-x-3 top-[calc(72px+env(safe-area-inset-top))] z-30 mx-auto max-w-[760px] rounded-card border border-border bg-surface px-4 py-3 text-[13px] text-soft">{/* under the header: at the bottom it covered a bet page's Bet button (Dec 23) */}
        {droppedNote(dropped)} {!legs.length && "Your saved parlay is empty. "}<button type="button" onClick={() => setDropped(0)} className="-my-3 ml-1 inline-flex min-h-11 min-w-11 items-center justify-center font-semibold text-accent hover:underline">OK</button>
      </p>
    ) : null;
  }

  const c = combo(legs);
  const ready = legs.length >= MIN_LEGS;
  return (
    <>
      <div aria-hidden="true" className="h-24 md:h-20" />
      <section
        aria-label="Your parlay"
        data-testid="combo-tray"
        className="fixed inset-x-3 bottom-[calc(68px+env(safe-area-inset-bottom))] z-30 mx-auto flex max-h-[72dvh] max-w-[760px] flex-col rounded-card border border-accent-border bg-surface lg:bottom-4 md:inset-x-8"
      >
        <div className="flex items-center gap-3 px-4 py-3">
          <button type="button" aria-expanded={open} aria-controls="combo-body" onClick={() => setOpen(!open)} className="flex min-h-11 min-w-0 flex-1 flex-col items-start text-left">
            <span className="flex items-center gap-2"><span className="text-xs text-muted">Your parlay · {legs.length} {legs.length === 1 ? "bet" : "bets"}</span><BetaBadge /></span>
            <span data-testid="combo-summary" className="truncate font-heading text-[17px] font-bold">
              {ready ? <>Pays {parlayX(c.pays)} <span className="font-sans text-sm font-medium text-soft">· {winsPhrase(winsAbout(c.q_low))}</span></> : <span className="font-sans text-sm font-medium text-soft">Add one more bet to see the parlay</span>}
            </span>
          </button>
          {ready && (
            <span className="hidden flex-none text-right sm:block">
              <span className="block text-xs text-muted">Chance to win</span>
              <span className="font-heading text-[17px] font-bold text-accent">{chancePct(c.q_low)}</span>
            </span>
          )}
          <button type="button" onClick={() => setOpen(!open)} aria-label={open ? "Collapse parlay" : "Expand parlay"} className="flex size-11 flex-none items-center justify-center rounded-input text-muted hover:bg-raised hover:text-text">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={open ? "" : "rotate-180"}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </div>
        {dropped > 0 && (
          <p role="status" data-testid="combo-dropped" className="mx-4 mb-3 text-[13px] text-muted">
            {droppedNote(dropped)}
          </p>
        )}
        {c.same_event.length > 0 && (
          <p role="alert" data-testid="same-event" className="mx-4 mb-3 rounded-input border border-warning/30 bg-warning/5 px-3 py-2 text-[13px] text-warning">
            Two bets come from the same event ({c.same_event.join(", ")}). Their results move together, so these numbers are off. Use bets from different events.
          </p>
        )}
        {open && <Body id="combo-body" legs={legs} onRemove={remove} onClear={clear} />}
      </section>
    </>
  );
}

export function Body({ id, legs, onRemove, onClear }: { id: string; legs: Leg[]; onRemove: (id: string) => void; onClear: () => void }) {
  const c = combo(legs);
  const gap = parlayGapLine(legs.map((l) => ({ title: legName(l), gap: l.gap })));
  const ready = legs.length >= MIN_LEGS;
  const kalshiOn = useKalshiCheck();
  const trade = useTradeConfig();
  const allKalshi = legs.every((l) => l.kalshi_ticker);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [checking, setChecking] = useState(false);
  const key = legs.map((l) => `${l.market_id}:${l.side_index}`).join(",");
  const asked = useRef(0);
  // bets changed: the old price goes, and so does one still on its way (it showed up under the new parlay, Dec 24)
  useEffect(() => { asked.current++; setQuote(null); setChecking(false); }, [key]);

  const askKalshi = async (): Promise<Quote | null> => {
    const r = await fetchEnds("/api/combos/kalshi", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ legs: legs.map((l) => ({ ticker: l.kalshi_ticker, side: l.side_index === 0 ? "yes" : "no" })) }),
    });
    return r.ok ? r.json() : null;
  };
  const check = async () => {
    const mine = ++asked.current;
    setChecking(true);
    const q = await askKalshi().catch(() => null) ?? { ok: false as const, error: "Couldn't check Kalshi right now." };
    if (mine !== asked.current) return;
    setQuote(q); setChecking(false);
  };
  // Kalshi's price stayed as first read for as long as the parlay was open, beside "looked up again every minute" (Dec 27)
  useWhileWatched(async () => {
    const mine = asked.current, q = await askKalshi();
    if (q && mine === asked.current) setQuote(q);
  }, LEGS_LOOK_MS, { on: !!quote?.ok });
  const k = quote?.ok ? kalshiComboEdge(c.q_low, quote.ask * 100) : null;
  const paper = () =>
    openTicket({
      title: `Parlay: ${legs.map((l) => legName(l)).join(" + ")}`,
      ticker: quote?.ok ? quote.ticker : null,
      side: 0,
      sides: [
        { label: "Yes, every bet wins", winProb: c.q_low, ask: quote?.ok ? quote.ask : null },
        { label: "No", winProb: 1 - c.q_low, ask: null },
      ],
      journal: {
        market_id: quote?.ok ? `kalshi-${quote.ticker.replace(/[^\w-]/g, "_")}` : `combo-${legs.map((l) => l.market_id).join("-")}`.slice(0, 120),
        question: `Parlay · ${legs.length} bets: ${legs.map((l) => legName(l)).join(" + ")}`.slice(0, 300),
        category: null, niche: null,
      },
    });

  return (
    <div id={id} className="flex flex-col gap-4 overflow-y-auto border-t border-border px-4 pb-4 pt-3">
      <ol className="flex flex-col">
        {legs.map((l, i) => (
          <li key={l.market_id} className="flex items-center gap-3 border-b border-border py-2 last:border-b-0">
            <span className="flex size-6 flex-none items-center justify-center rounded-full bg-muted-bg text-xs tabular-nums text-muted">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-3 break-words text-sm font-medium">{legName(l)}</p>
              {/* a Kalshi title already names the side: "Bet Not Houston wins by over 7.5 points" sat under it in Kalshi's own words (Dec 29) */}
              <p className="text-xs text-muted">{allOnKalshi([l]) ? "" : `Bet ${l.outcome} · `}Pays {legPaysText(l)} after fee · {legChanceWords(l)}{l.gap ? "" : " to win"}{allOnKalshi([l]) ? "" : " (cautious)"}</p>
            </div>
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 flex-none items-center px-2 text-[13px] text-accent-hover hover:text-accent-soft">
              Open<span className="sr-only"> {legName(l)} on {l.kalshi_ticker ? "Kalshi" : "Polymarket"}</span> <ExternalLink size={13} className="inline-block align-[-2px]" />
            </a>
            <button type="button" onClick={() => onRemove(l.market_id)} aria-label={`Remove ${legName(l)}`} className="flex size-11 flex-none items-center justify-center rounded-input text-muted hover:bg-raised hover:text-negative">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </li>
        ))}
      </ol>

      {ready && (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted">Chance to win</dt><dd data-testid="combo-chance" className="font-semibold">{chancePct(c.q_low)} <span className="font-normal text-muted">(about {winsAbout(c.q_low)})</span></dd></div>
            <div><dt className="text-xs text-muted">{k && quote?.ok ? "Kalshi pays" : "Pays"}</dt><dd data-testid="combo-pays" className="font-semibold">{k && quote?.ok ? kalshiPaysText(quote.ask) : parlayX(c.pays)}</dd></div>
            <div>
              <dt className="text-xs text-muted">Against the price<InfoTip label="What “Against the price” means" text="The chance to win, against the parlay's price after fees. The parlay only counts as a better price than usual if the chance still beats the price." /></dt>
              <dd className={`font-semibold ${c.has_edge ? "text-accent-softer" : "text-warning"}`}>{c.has_edge ? "Beats it" : "Doesn't beat it"}</dd>
            </div>
          </dl>
          {gap && <p data-testid="parlay-gap" className="text-[13px] text-text">{gap}</p>}
          <p className="text-xs leading-relaxed text-muted">
            {multiplyLine(legs)} {allOnKalshi(legs) ? KALSHI_CHANCES : `Chances are our cautious ones (our central estimate is ${chancePct(c.q)}).`} Payouts include each
            bet&apos;s fee: every bet bought and the winnings rolled into the next. Prices are looked up again every minute while you&apos;re here.
            {c.q_low < 0.25 && <> {LONG_SHOT_LINE}</>} Small errors in each bet multiply in a parlay.
            {/* no backtest figure or return in the tray (Gate 2): only that there is no live record yet */}
            {" "}{noLiveRecord("parlays")}
          </p>
          {k && quote?.ok && (
            <div data-testid="kalshi-quote" className="flex flex-col gap-1 rounded-input border border-border bg-raised px-3 py-2 text-[13px] text-soft">
              <p className="text-[15px] font-semibold text-text">Kalshi&apos;s price for this parlay: {kalshiPaysText(quote.ask)}</p>
              <p>
                {k.edge > 0 ? <span className="text-accent">Better than our price by {Math.round(k.edge * 100)} pts after Kalshi&apos;s fee.</span>
                  : <span className="text-warning">Doesn&apos;t beat our price after Kalshi&apos;s fee.</span>}
              </p>
              <p className="text-muted">Bets multiplied: {parlayX(c.pays)}. Kalshi prices parlays on their own.</p>
            </div>
          )}
          {quote && !quote.ok && <p className="text-[13px] text-muted">{quote.error}</p>}
          {kalshiOn && allKalshi && !quote?.ok && <p data-testid="kalshi-estimate-note" className="text-[13px] text-muted">Estimate: bets multiplied. Kalshi&apos;s own parlay price can be lower.</p>}
        </>
      )}

      <div className="flex flex-wrap gap-2">
        {ready && kalshiOn && allKalshi && (
          <button type="button" onClick={check} disabled={checking} className={btn}>{checking ? "Checking Kalshi…" : "Check Kalshi parlay price"}</button>
        )}
        {ready && trade && <button type="button" onClick={paper} className={btnPrimary}>Trade parlay <span className="rounded-full bg-on-accent/15 px-1.5 text-[11px] font-medium">paper</span></button>}
        <button type="button" onClick={onClear} className={`${btnGhost} ml-auto`}>Clear parlay</button>
      </div>
      {ready && <p className="text-xs text-muted">Bet only what you can afford to lose.</p>}
    </div>
  );
}
