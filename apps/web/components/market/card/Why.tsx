"use client";
// "Why this bet?" (docs/OVERHAUL.md §B, rule 3): everything a card used to show on its face, one tap away and in plain
// words. First line is the payout with the stake added back (Polymarket's own sheet says "To win $X" meaning the total
// payout; the card says "$10 wins $5.60" for the profit, so this line spells out both). No banned words (lib/banned.ts):
// no "edge", "spread", "model", "pts"; counts stay under four digits.
import { numberChars, typedNumber } from "@/lib/check/price";
import { VenueAvailability } from "@/components/venues/VenueAvailability";
import { RiskNote } from "@/components/trade/RiskNote";
import { useState, type ReactNode } from "react";
import type { ApiRow } from "@/lib/api";
import { betQuote, quoteStars } from "@/lib/betFigures";
import { chanceLine } from "@/lib/chance-line";
import { backLine, cardVenue, STAKE, INTL_ONLY, NOT_FOR_US, intlNote, usOtherSide } from "@/lib/card";
import { costPct, ESTIMATE_HELP, money, pct, ret } from "@/lib/format";
import type { Proof } from "@/lib/proof";
import type { Execution } from "@/lib/types";
import dynamic from "next/dynamic";
// T-295: the star sits inside the closed "Why this bet?" body, so it loads on its own (keeps the landing under 150 kB)
const WatchStar = dynamic(() => import("@/components/watch/WatchStar").then((m) => m.WatchStar), {
  ssr: false,
  loading: () => <span aria-hidden="true" className="inline-block size-11" />,
});
import { venueOf } from "@/lib/trade/venue";
import { AlertLink } from "../bits";
import { drawerHref, useOpenDrawer } from "../drawer";
import { basisWords, pastBets } from "../labels";
import { useBacktestLoad } from "../TierNote";

/** A count in words that never shows four digits on a card (lib/banned.ts): 240 → "240", 8,312 → "over 8 thousand". */
const countWords = (n: number) => (n >= 1000 ? `over ${Math.floor(n / 1000)} thousand` : `${Math.round(n)}`);

/** The tested record for this bet's payout band, with its sample size (QA-B #14/#51). Under TESTED_MIN bets it says
 *  so instead of showing a return: one tiny band (5 bets, +372%) next to another (−42%) reads as a contradiction. */
export const TESTED_MIN = 30;
/** T-hon1: said wherever a positive test return used to be. */
export const TEST_CAVEAT = "not shown: our backtest used prices you couldn't actually get. The live record below is the real one.";   // the same bar as Results' "Too few bets to tell" (lib/trackRecord paysRead)
export function bandTested(r: { flags?: number; win_rate?: number; roi_pct?: number } | null | undefined): { text: string; lost: boolean } {
  const n = r?.flags ?? 0;
  if (!r || !n || typeof r.roi_pct !== "number") return { text: "no tested bets at this payout yet", lost: false };
  const bets = `${countWords(n)} tested bet${n === 1 ? "" : "s"}`;
  if (n < TESTED_MIN) return { text: `too few tested bets to show a return (${bets})`, lost: false };
  // T-hon1: a test gain is not shown. The test bought at mid prices nobody could get; the live record is the real one.
  if (r.roi_pct >= 0) return { text: TEST_CAVEAT, lost: false };
  const won = typeof r.win_rate === "number" ? `, won ${pct(r.win_rate)}` : "";
  return { text: `${ret(r.roi_pct)} ${n >= 1000 ? "" : "over "}${bets}${won} (lost money)`, lost: true };
}

/** The live record beside it: every best bet, all payouts (the ledger isn't split by payout band), with its count. */
export function liveSoFar(p: Proof | undefined): { text: string; note: string } {
  if (!p || !p.settled || p.liveRoi === null) return { text: "No settled bets yet", note: "Each bet we show is logged then and graded when it is decided." };
  return {
    text: `${ret(p.liveRoi)} ${p.settled >= 1000 ? "" : "over "}${countWords(p.settled)} settled bet${p.settled === 1 ? "" : "s"} we showed`,
    note: `All payouts together; not split by payout yet. ${calibrationNote(p.live)}`.trim(),
  };
}
/** The usual note, only to hold its place while it loads (never visible). */
const HOLD_NOTE = "All payouts together; not split by payout yet.";
/** lib/proof calibration()'s sentence, when the proof line carries one. */
function calibrationNote(live: string): string {
  const why = /Why live trails testing: (.*)$/.exec(live)?.[1];
  return why ? `Why it trails testing: ${why}` : "";
}

/** Quiet price warnings, in plain words (lib/data verdicts; no "spread"). */
function priceNotes(x: Execution | undefined): string[] {
  const out: string[] = [];
  if (x?.verdict === "not worth it") out.push("Price too high right now.");
  else if (x?.verdict === "thin") out.push("The gap between the buy and sell price takes most of the value.");
  if (x && x.book_ok !== false && x.verdict !== "not worth it" && x.capacity_usd != null && x.capacity_usd < 100)
    out.push(`Only about ${money(Math.round(x.capacity_usd))} can be bet at this price.`);
  return out;
}

function Line({ label, children, testid }: { label: string; children: ReactNode; testid?: string }) {
  return (
    <div data-testid={testid} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 border-t border-border/60 py-2 first:border-t-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right text-text">{children}</dd>
    </div>
  );
}

/** First line of "Why this bet?": the payout for the amount the user types (Q, Nov 20: dollars only for their own
 *  stake, the way Kalshi's and Polymarket's bet slips do it). Starts at $10; not the Settings stake, because reading the
 *  profile store here pulls it into the landing bundle (over the 150 kB budget). */
function StakeBack({ q }: { q: { ask: number | null; fee: number | null } }) {
  const [text, setText] = useState(String(STAKE));
  const typed = typedNumber(text), n = typed > 0 ? typed : STAKE;
  return (
    <div data-testid="why-back" className="pb-2 font-medium text-text">
      <label className="flex min-h-11 items-center gap-1.5 text-xs text-muted">If you bet $
        <input type="text" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(numberChars(e.target.value))}
          className="h-11 w-20 rounded-input border border-border bg-raised px-2 text-text" />
      </label>
      <p className="mt-1.5">{backLine(q, n)}</p>
    </div>
  );
}

/** `nonPick`: a closest game that did not pass our checks (T-hon1): no value label, whatever its estimate. */
export function Why({ r, livePrice, nonPick, open: startOpen = false }: { r: ApiRow; livePrice?: ReactNode; nonPick?: boolean; open?: boolean }) {
  const { market: m, side: s } = r;
  const { open } = useOpenDrawer();
  const { bt, failed, again } = useBacktestLoad();
  const v = cardVenue(m, s);
  const banded = !!s.ranges;
  const back = backLine(v) !== null;
  const st = quoteStars(betQuote(m, s), s.model_neff);
  // review round 2 (Dec 2): no tested-band line here any more: a backtest figure is a return claim, and those are banned
  const q = betQuote(m, s);   // the card's one payout and return (QA-B #55/#20/#37/#54)
  const live = bt ? liveSoFar(bt.proof) : null;
  const intl = venueOf(m);
  const notes = priceNotes(m.execution);
  return (
    <details data-testid="why" open={startOpen || undefined} className="group relative z-10 rounded-xl border border-border/70 bg-background/40 open:bg-background/60"
      onClick={(e) => e.stopPropagation()}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-sm font-medium text-soft hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        Why this bet?
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="transition-transform group-open:rotate-180">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="px-3 pb-3 text-[13px] leading-relaxed">
        {back && <StakeBack q={v} />}
        <dl>
          {/* M2b: a bet that isn't a pick (every bet while nothing validates) shows the one plain chance line and where it comes from, never our own estimate */}
          <Line label={nonPick ? "Chance" : "Value"} testid="why-value">{nonPick
            ? <>{chanceLine(m, s)}<span className="block text-xs text-muted">{s.fair ? "What sharp sportsbooks give this bet, with their fee taken out." : "What the market's price says, after fees."} We don&apos;t rate bets.</span></>
            : <>{st ? st.label : "No value at today's price"}</>}</Line>
          {!nonPick && <Line label="Our estimate">Wins {pct(s.win_prob)} of the time{banded ? " (rounded down)" : ""}</Line>}
          <Line label="Pays" testid="why-pays">
            {q.paysText === null
              ? "No Polymarket US price right now"
              : <><span data-testid="why-pays-x">{q.paysText}</span> after the fee
                <span className="block text-xs text-muted">Price {pct(q.ask)} plus {v.kind === "us" ? "Polymarket US's" : "Polymarket's"} {costPct(q.fee, q.ask)} fee</span></>}
            {livePrice}
          </Line>
          {/* T-hon1: a closest game that did not pass our checks shows no estimated return, here or on the card face */}
          {!nonPick && (
            <Line label="Estimated return" testid="why-est">
              <span data-testid="why-return">{q.paysText === null ? "No Polymarket US price right now" : q.retText}</span>
              <span className="block text-xs text-muted">
                {q.math ? <span data-testid="why-math">{q.math}. </span> : banded ? "Free shows a range. " : null}
                {ESTIMATE_HELP} Based on {pastBets(s.model_neff)} in {basisWords(m, s)}.
              </span>
            </Line>
          )}
          {!nonPick && <Line label="Live record so far" testid="why-live">
            {m.tier === "edge"
              ? <span data-testid="band-live">No live record for lower-confidence bets<span className="block text-xs text-muted">Our record counts Best bets only.</span></span>   // docs/03: ledger.jsonl holds tier "best" only
              : live
                ? <span data-testid="live-record">{live.text}<span className="block text-xs text-muted">{live.note}</span></span>
                // the size of the answer from the first paint, or the page below jumps 55 px when it arrives late (Dec 22)
                : <span className="relative block text-muted"><span className="absolute left-0 top-0">{failed
                    ? <>Couldn&apos;t load it. <button type="button" onClick={again} className="relative -my-3 min-h-11 font-semibold text-accent-hover underline">Try again</button></>
                    : "Loading…"}</span>
                    <span aria-hidden="true" data-testid="live-hold" className="invisible">Result over all the settled bets we showed<span className="block text-xs">{HOLD_NOTE}</span></span></span>}
          </Line>}
          {!nonPick && <Line label="How sure we are" testid="why-basis">
            {s.model_neff >= 100 ? "Plenty of history" : "Little history"}: based on {pastBets(s.model_neff)} in {basisWords(m, s)}
          </Line>}
          {m.tier === "edge" && <Line label="Confidence">Lower: the price beats past results by less than our cautious estimate needs.</Line>}
        </dl>
        {notes.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-warning">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {usOtherSide(m, s) && <p className="mt-2 text-xs text-muted">{intlNote(m, s)}</p>}
        {v.kind === "intl-only" && !usOtherSide(m, s) && (
          <p data-testid="why-intl" className="mt-2 text-xs text-muted">
            {INTL_ONLY}.
            <VenueAvailability venue="polymarket_intl" className="mt-1 text-left" />
            <a href={intl.href} target="_blank" rel="noopener noreferrer" data-venue="polymarket-intl"
              className="inline-flex min-h-11 items-center text-soft underline underline-offset-4 hover:text-text">
              Open on international Polymarket
            </a>{" "}
            <RiskNote className="mt-1 text-left" />
            <span className="font-medium text-warning">{NOT_FOR_US}.</span>
          </p>
        )}
        {/* in the bet detail (open) the detail has its own save, alert and details: no second set */}
        {!startOpen && <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-border/60 pt-2">
          <a href={drawerHref(m.id, s.side_index)}
            onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open(m.id, s.side_index); }}
            className="inline-flex min-h-11 items-center rounded-input px-2 text-soft underline underline-offset-4 hover:text-text">
            Full details
          </a>
          <span className="ml-auto flex items-center">
            <WatchStar marketId={m.id} side={s.side_index} market={m} />
            <AlertLink marketId={m.id} side={s.side_index} />
          </span>
        </div>}
      </div>
    </details>
  );
}
