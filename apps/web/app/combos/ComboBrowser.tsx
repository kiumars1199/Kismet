"use client";
// UI v2 Combos (docs/design/ui-v2 A-Combos, ComboDetail). Payout tabs (?pays=2|3|5|10: ~2x, 3–5x, 5–10x, 10x+), each with its count;
// rows with the combined chance (ours, cautious, in Ice) and the price, the legs, the payout; a tap opens the combo's detail. Combos are
// built from validated picks, or (M4) while nothing validates from the honest list's real bets: each combo shows the chance all legs win, its
// payout and, for Kalshi, what Kalshi's combo price adds (lib/comboHonest.ts). Never called good value unless every leg is a validated pick.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RiskNote } from "@/components/trade/RiskNote";
import { aboutPct, basisLine, honestComboLine, honestExplain, kalshiExtraLine, kalshiLegSide, kalshiPricedLegs } from "@/lib/comboHonest";
import { CHANCE_BASIS_LABEL } from "@/lib/ice-home";
import { useCombo } from "@/components/combo/useCombo";
import { fetchCombos } from "@/lib/api";
import { chancePct } from "@/lib/chance";
import { kalshiPaysText } from "@/lib/kalshiHome";
import { multX, plainTitle } from "@/lib/card";
import type { Leg } from "@/lib/combos";
import { COMBO_PAYS, comboX, rangeLine, type ComboPays } from "@/lib/combos";
import type { CombosResponse, SuggestedCombo } from "@/lib/data/combos";
import { noLiveRecord } from "@/lib/proof";
import { softNav } from "@/lib/softNav";
import { COMBO_TABS } from "@/lib/combo-tabs";

const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";
const inTab = (t: (typeof COMBO_TABS)[number]) => (c: SuggestedCombo) => c.pays >= t.pays && c.pays < t.max;
const combosOf = (r: CombosResponse | undefined) => (r?.groups ?? []).flatMap((g) => g.combos).sort((a, b) => b.q_low - a.q_low);
/** A leg in plain words ("Denmark vs. Norway: both teams score"); a leg carries no market type, so the question's own rules decide. */
const legTitle = (l: Leg) => plainTitle({ question: l.question, event: l.event, category: "other", niche: "", market_type: "yes/no" } as never, { outcome: l.outcome, side_index: l.side_index });
const plural = (n: number) => `${n > 99 ? "99+" : n} ${n === 1 ? "combo" : "combos"}`;   // every pair and triple counts, so a busy day runs to thousands: the tab says 99+
const keyOf = (c: SuggestedCombo) => c.items.map((l) => `${l.market_id}:${l.side_index}`).join("-");

export function ComboBrowser({ lists, counts }: { lists?: Record<ComboPays, CombosResponse>; counts?: number[] }) {
  // The payout is the URL's (?pays=, the first value if repeated), so Back and Forward show the payout the address says.
  const params = useSearchParams();
  const pathname = usePathname();
  const asked = Number(params.get("pays"));
  const pays: ComboPays = COMBO_PAYS.includes(asked as ComboPays) ? (asked as ComboPays) : 2;
  const tab = COMBO_TABS.find((t) => t.pays === pays)!;
  const [res, setRes] = useState<{ pays: ComboPays; data?: CombosResponse; error?: boolean } | null>(null);   // only when the server did not send the lists
  const [open, setOpen] = useState<SuggestedCombo | null>(null);

  useEffect(() => {
    if (lists) return;
    const ac = new AbortController();
    fetchCombos({ signal: ac.signal }, pays).then((data) => setRes({ pays, data }), () => !ac.signal.aborted && setRes({ pays, error: true }));
    return () => ac.abort();
  }, [pays, lists]);

  const loading = !lists && res?.pays !== pays;
  const count = (t: (typeof COMBO_TABS)[number]) => (counts ? counts[COMBO_TABS.indexOf(t)] ?? 0 : null);   // counted on the server, per bucket, on every combo (a list is capped)
  const shown = (lists ? combosOf(lists[pays]) : combosOf(res?.data)).filter(inTab(tab));
  const none = !!counts && counts.every((n) => n === 0);
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Payout" className="grid grid-cols-4 gap-1.5 rounded-2xl border border-border bg-surface p-1">
        {COMBO_TABS.map((t) => {
          const on = t.pays === pays;
          const n = count(t);
          return (
            <button key={t.pays} type="button" aria-pressed={on} data-testid={`combo-tab-${t.pays}`}
              onClick={() => softNav(`${pathname}?pays=${t.pays}`, { replace: true })}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl ${on ? "bg-accent text-on-accent" : "text-text hover:bg-raised"}`}>
              <span className={`${tight} text-base font-bold`}>{t.label}</span>
              <span className={`text-xs font-semibold ${on ? "text-on-accent" : "text-faint"}`}>{n === null ? " " : plural(n)}</span>
            </button>
          );
        })}
      </div>

      {loading && !shown.length ? (
        <p aria-busy="true" className="min-h-[50svh] text-sm text-muted">Loading combos…</p>
      ) : res?.error ? (
        <p role="alert" className="text-sm text-muted">Couldn&apos;t load combos. Try again in a moment.</p>
      ) : !shown.length ? (
        <CombosEmpty none={none} label={tab.label} />
      ) : (
        <>
          <p data-testid="combos-range" className="text-[13px] text-muted">
            {rangeLine(shown)}{shown.some((c) => c.honest) ? ", built from the most likely bets in different games" : ""}. {noLiveRecord("combos")}
          </p>
          <ul aria-label="Combos" className="flex flex-col gap-2.5 md:grid md:grid-cols-2 xl:grid-cols-3">
            {shown.map((c) => <ComboRow key={keyOf(c)} c={c} onOpen={() => setOpen(c)} />)}
          </ul>
        </>
      )}
      {open && <ComboDetail c={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** No combos (today, or in this tab): said plainly, with the ways forward. Also on /combos for plans without the combo browser, on a
 *  zero-picks day (Gate 2: Pro saw only an upsell), above its upsell. */
export function CombosEmpty({ none, label }: { none: boolean; label?: string }) {
  return (
  <section data-testid="combos-empty" className="flex flex-col items-center gap-2.5 px-1 pb-4 pt-4 text-center">
    <h2 className={`${tight} text-[22px] font-extrabold leading-tight`}>{none ? "No combos today" : `No ${label} combos today`}</h2>
    <p className="max-w-[34ch] text-[15px] text-muted">
      {none
        ? "There aren't enough open bets in different games to build a combo right now. You can still check any combo you build."
        : "No combo in this range is available right now. We check every 2 minutes."}
    </p>
    <Link href="/alerts" className="mt-1 inline-flex min-h-12 w-full items-center justify-center rounded-[14px] bg-accent px-4 text-[15px] font-bold text-on-accent hover:bg-accent-hover">Alert me when one shows up</Link>
    <Link href="/check/combo" className="inline-flex min-h-12 w-full items-center justify-center rounded-[14px] border border-border px-4 text-[15px] font-bold text-text hover:bg-raised">Check a combo</Link>
  </section>
  );
}

/** One combo: our combined chance (cautious) in Ice with the price under it, the legs, the payout. */
function ComboRow({ c, onOpen }: { c: SuggestedCombo; onOpen: () => void }) {
  const pay = c.honest ? comboX(c.pays) : multX(c.pays);
  return (
    <li data-testid="combo-card" data-pays={c.pays.toFixed(3)} className="relative flex items-center gap-3.5 rounded-[18px] border border-border bg-surface px-4 py-3">
      <span className={`flex ${c.honest ? "w-[88px]" : "w-[74px]"} flex-none flex-col items-start`}>
        <span data-testid="combo-row-chance" className={`${tight} ${c.honest ? "text-[20px]" : "text-[30px]"} font-extrabold leading-none text-accent`}>{c.honest ? aboutPct(c.q_low) : chancePct(c.q_low)}</span>
        <span className="mt-1 text-xs text-faint">{c.honest ? "all win" : `price ${chancePct(c.price)}`}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {c.items.map((l) => <span key={l.market_id} data-testid="combo-row-leg" className={`${tight} line-clamp-2 text-[14px] font-bold leading-tight text-text before:mr-1 before:text-faint before:content-["•"]`}>{legTitle(l)}</span>)}
        {c.honest && <span data-testid="combo-plain" className="text-xs text-muted">{honestComboLine(c.legs, c.q_low, c.pays)}</span>}
      </span>
      <span className="flex-none text-right">
        <span data-testid="combo-row-pays" className={`${tight} block text-xl font-bold text-text`}>{pay}</span>
        <span className="text-xs text-faint">payout</span>
      </span>
      <button type="button" onClick={onOpen} aria-label={`Open the ${c.legs}-leg combo paying ${pay}`} className="absolute inset-0 rounded-[18px]" />
    </li>
  );
}

let kalshiOnP: Promise<boolean> | null = null;
/** Whether the Kalshi combo-price check is on for this person (Premium and KALSHI_DATA_PERMISSION; the server decides, the browser can't read the env). */
function useKalshiOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    kalshiOnP ??= fetch("/api/combos/kalshi").then((r) => (r.ok ? r.json() : { enabled: false })).then((b) => !!b.enabled, () => false);
    kalshiOnP.then((v) => live && setOn(v));
    return () => { live = false; };
  }, []);
  return on;
}

/** The third number, for a combo whose legs all trade on Kalshi: what Kalshi's own combo price adds over the legs' prices. One tap (each check is
 *  two Kalshi requests); nothing shows unless Kalshi quotes the combo. */
function KalshiExtra({ legs, legsPay, onPrice }: { legs: Leg[]; legsPay: string; onPrice: (ask: number | null) => void }) {
  const enabled = useKalshiOn();
  const [state, setState] = useState<{ ask?: number; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sides = legs.map(kalshiLegSide);
  if (!enabled || !kalshiPricedLegs(legs) || sides.some((x) => !x)) return null;   // only Kalshi-priced legs whose yes/no the labels confirm
  const check = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/combos/kalshi", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ legs: legs.map((l, i) => ({ ticker: l.kalshi_ticker, side: sides[i] })) }),
      });
      const q = r.ok ? await r.json() : null;
      setState(q?.ok ? { ask: q.ask } : { error: q?.error ?? "Couldn't check Kalshi right now." });
      onPrice(q?.ok ? q.ask : null);
    } catch {
      setState({ error: "Couldn't check Kalshi right now." });
      onPrice(null);
    } finally {
      setBusy(false);
    }
  };
  const line = kalshiExtraLine({ enabled, askCents: state?.ask === undefined ? undefined : state.ask * 100, legs });
  return (
    <section aria-labelledby="kalshi-h" data-testid="kalshi-extra" className="flex flex-col gap-1.5">
      <h3 id="kalshi-h" className={`${tight} text-lg font-bold`}>Kalshi&apos;s combo price</h3>
      {state?.ask !== undefined && (
        <>
          <p data-testid="kalshi-parlay-price" className="text-[15px] font-semibold text-text">Kalshi&apos;s price for this parlay: {kalshiPaysText(state.ask)}</p>
          <p className="text-[13px] text-muted">Legs multiplied: {legsPay}. Kalshi prices parlays on their own.</p>
        </>
      )}
      {line ? <p data-testid="kalshi-extra-line" className="text-[15px] text-text">{line}.</p>
        : state?.error ? <p className="text-[15px] text-muted">{state.error}</p>
        : <p className="text-[15px] text-muted">Kalshi sells this combo as one bet. Its price can be higher than buying each leg on its own.</p>}
      {!line && <button type="button" onClick={check} disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center rounded-[14px] border border-border px-4 text-[15px] font-bold text-text hover:bg-raised">{busy ? "Checking Kalshi…" : "Check Kalshi's combo price"}</button>}
      {state?.ask === undefined && <p data-testid="kalshi-estimate-note" className="text-[13px] text-muted">Estimate: legs multiplied. Kalshi&apos;s own parlay price can be lower.</p>}
      <p className="text-[13px] text-muted">Compared with the legs&apos; own prices multiplied together, both before fees.</p>
    </section>
  );
}

/** ComboDetail (docs/design/ui-v2 ComboDetail): the hero, the legs (each opens its bet), how the chance and the payout are worked out in plain
 *  sentences with where each chance comes from one tap away, Kalshi's extra cost where it quotes the combo, where to place it. */
function ComboDetail({ c, onClose }: { c: SuggestedCombo; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const both = c.legs === 2 ? "Both have" : `All ${c.legs} have`;
  const build = () => { useCombo.setState({ legs: c.items, open: true }); onClose(); };
  const honest = !!c.honest;
  const [kAsk, setKAsk] = useState<number | null>(null);   // Kalshi's own parlay ask (dollars), once checked
  const legsPay = honest ? comboX(c.pays) : multX(c.pays);
  const pay = kAsk !== null ? kalshiPaysText(kAsk) : legsPay;
  const why = honestExplain(c.items, c.q_low, c.pays);
  return (
    <dialog ref={ref} aria-label="Combo details" data-testid="combo-detail" onClose={onClose}
      className="m-0 h-full max-h-none w-full max-w-none overflow-y-auto bg-surface p-5 text-text backdrop:bg-black/50 md:ml-auto md:w-[460px]">
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">Combo · every leg has to win</p>
            <h2 className={`${tight} mt-1 text-[24px] font-extrabold leading-tight`}>{c.legs}-leg combo paying {pay}</h2>
            {honest && <p data-testid="combo-plain" className="mt-1 text-[14px] text-muted">{honestComboLine(c.legs, c.q_low, c.pays)}</p>}
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="flex size-11 flex-none items-center justify-center rounded-input bg-muted-bg text-muted hover:text-text">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <section aria-label="Chance and payout" className="flex items-end justify-between gap-3 rounded-[22px] border border-border p-5">
          <div>
            <p className="text-[13px] text-muted">Chance all win</p>
            <p data-testid="combo-chance-hero" className={`${tight} text-[44px] font-extrabold leading-none text-accent`}>{honest ? aboutPct(c.q_low) : chancePct(c.q_low)}</p>
            {!honest && <p className="mt-1 text-[13px] text-muted">price {chancePct(c.price)}</p>}
          </div>
          <div className="text-right">
            <p className="text-[13px] text-muted">Payout</p>
            <p data-testid="combo-pays-hero" className={`${tight} text-[44px] font-extrabold leading-none`}>{pay}</p>
            <p className="mt-1 text-[13px] text-muted">after fees</p>
          </div>
        </section>
        <section aria-labelledby="legs-h" className="flex flex-col gap-2">
          <h3 id="legs-h" className={`${tight} text-lg font-bold`}>The {c.legs} bets</h3>
          <ul className="flex flex-col gap-2">
            {c.items.map((l) => (
              <li key={l.market_id} data-testid="combo-leg">
                <Link href={`/m/${l.market_id}${l.side_index ? `?side=${l.side_index}` : ""}`} className="flex min-h-14 items-center gap-3 rounded-[14px] border border-border px-3 py-2 hover:bg-raised">
                  <span className={`${tight} w-12 flex-none text-xl font-extrabold text-accent`}>{chancePct(l.q_low)}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold">{legTitle(l)}</span>
                    <span className="text-[13px] text-muted">pays {multX(1 / (l.ask + l.fee))} after the fee</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="how-h" className="flex flex-col gap-1.5">
          <h3 id="how-h" className={`${tight} text-lg font-bold`}>{honest ? "What the numbers mean" : `How we got ${chancePct(c.q_low)}`}</h3>
          {honest ? (
            <>
              <p data-testid="combo-how" className="text-[15px] text-text">{why.chance}</p>
              <p data-testid="combo-how-pays" className="text-[15px] text-text">{why.pays}</p>
              <details data-testid="combo-why" className="rounded-[14px] border border-border px-3 py-2">
                <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold">Why these numbers?</summary>
                <div className="flex flex-col gap-1.5 pb-1 text-[14px] text-muted">
                  <p data-testid="combo-basis">Where each chance comes from: {basisLine(c.items)}.</p>
                  {(["sharp", "market"] as const).some((b) => c.items.some((l) => (l.basis ?? "market") === b)) && (
                    <p>
                      {c.items.some((l) => l.basis === "sharp") && <>{CHANCE_BASIS_LABEL.sharp} is what sharp sportsbooks give the bet, with their margin taken out. </>}
                      {c.items.some((l) => (l.basis ?? "market") === "market") && <>{CHANCE_BASIS_LABEL.market} is the market&apos;s own chance after fees. </>}
                    </p>
                  )}
                  <p>No bet here beats its price. These are the most likely winners, so a combo of them is still a long shot. {noLiveRecord("combos")}</p>
                </div>
              </details>
            </>
          ) : (
            <>
              <p data-testid="combo-how" className="text-[15px] text-text">
                {both} to win, so the chances multiply: {c.items.map((l) => chancePct(l.q_low)).join(" × ")} ≈ {chancePct(c.q_low)}. The price for {c.legs === 2 ? "both" : "all of them"} together is {chancePct(c.price)}.
              </p>
              <p className="text-[13px] text-muted">These are our cautious chances, from bets that passed our checks. {noLiveRecord("combos")}</p>
            </>
          )}
        </section>
        <KalshiExtra legs={c.items} legsPay={legsPay} onPrice={setKAsk} />
        <section aria-labelledby="where-h" className="flex flex-col gap-1.5">
          <h3 id="where-h" className={`${tight} text-lg font-bold`}>Where to place it</h3>
          <p className="text-[15px] text-text">Polymarket doesn&apos;t sell combos, so place each bet on its own. They are in different games, so we treat each result as separate.{honest ? "" : " The combo tray tracks them together."}</p>
        </section>
        <div className="sticky bottom-0 -mx-5 border-t border-border bg-surface/95 px-5 pb-3 pt-3">
          {/* the tray scores a combo against its price ("beats it"); a combo of legs nothing validated is not scored, so it has no tray button */}
          {!honest && <button type="button" onClick={build} className="inline-flex min-h-12 w-full items-center justify-center rounded-[14px] bg-accent px-4 text-[15px] font-bold text-on-accent hover:bg-accent-hover">Build this combo</button>}
          <RiskNote className="mt-1" />
        </div>
      </div>
    </dialog>
  );
}
