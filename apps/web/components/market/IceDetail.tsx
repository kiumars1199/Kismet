"use client";

// UI v2 bet detail (docs/design/ui-v2 A-Detail): the top of the drawer and /m/[id]. Chance and payout as the hero, the
// us-vs-price bar with its one sentence, Why, the track-record link, and "How to place it" (3 steps, with the highest
// price where the edge still holds). Every number comes from the data contract (lib/ice-home.ts, betQuote); the
// pro sections stay under "More numbers" in MarketDetail.
import Link from "next/link";
import { betQuote, edgeAbove0 } from "@/lib/betFigures";
import { primaryVenue } from "@/components/trade/VenueButton";
import { shownChance, wholePct } from "@/lib/ice-home";
import { HowToBet } from "@/components/check/HowToBet";
import { venueLinks } from "@/lib/venues/guides";
import type { Market, Side } from "@/lib/types";

const tight = "font-[family-name:var(--font-inter-tight),Inter,sans-serif]";

/** The highest price (0–1) at which the edge still holds: our chance minus the fee, rounded down to a whole percent. */
export const maxPrice = (s: Pick<Side, "win_prob" | "fee">) => Math.floor((shownChance(s) - (Number.isFinite(s.fee) ? s.fee : 0)) * 100) / 100;

/** The one sentence under the bar, in the mockup's words. */
export function gapSentence(s: Pick<Side, "win_prob" | "edge" | "ranges">, price: number | null): string {
  if (price === null) return "We can't price this bet right now.";
  const p = wholePct(price), w = wholePct(shownChance(s));
  return edgeAbove0(s)
    ? `The price treats this as a ${p} shot. We give it ${w}. That gap is your edge.`
    : `The price treats this as a ${p} shot. We give it ${w}. That is not enough to cover the fee, so we don't call it a bet.`;
}

export function IceHero({ m, s }: { m: Market; s: Side }) {
  const q = betQuote(m, s);
  const chance = shownChance(s);
  const price = q.ask;
  return (
    <section aria-label="Chance and payout" data-testid="ice-hero" className="flex flex-col gap-4 rounded-[22px] border border-border bg-surface p-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-[14px] bg-raised p-3">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-faint">Chance to win</p>
          <p data-testid="hero-chance" className={`${tight} mt-1 text-[38px] font-extrabold leading-none text-accent`}>{wholePct(chance)}</p>
        </div>
        <div className="rounded-[14px] bg-raised p-3">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-faint">Payout</p>
          <p data-testid="hero-pays" className={`${tight} mt-1 text-[38px] font-extrabold leading-none text-text`}>{q.paysText ?? "—"}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="relative h-2.5 rounded-full bg-track" role="img" aria-label={`Kismet ${wholePct(chance)}, price ${wholePct(price)}`}>
          <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.round(chance * 100)}%` }} />
          {price !== null && <span className="absolute -inset-y-1 w-0.5 rounded bg-text" style={{ left: `${Math.round(price * 100)}%` }} />}
        </div>
        <div className="flex justify-between text-[13px]">
          <span className="font-semibold text-accent">Kismet {wholePct(chance)}</span>
          <span className="text-muted">Price {wholePct(price)}</span>
        </div>
      </div>
      <p data-testid="gap-sentence" className="text-[15px] leading-snug text-text">{gapSentence(s, price)}</p>
    </section>
  );
}

/** "How to place it": three plain steps; step 3 is the highest price where the edge holds (our chance minus the fee). */
export function HowToPlace({ m, s }: { m: Market; s: Side }) {
  const v = primaryVenue(m, s);
  const max = maxPrice(s);
  const holds = edgeAbove0(s) && max > 0;
  const steps = [
    v ? `Tap the button below to open it in ${v.name}.` : "This bet isn't on Polymarket US. Use the link under the button to see it on Polymarket.",
    `Choose ${s.outcome}.`,
    holds ? `Buy while the price is ${wholePct(max)} or lower. Above that, the edge is gone.` : "At today's price there is no edge, so we don't suggest buying.",
  ];
  return (
    <section aria-labelledby="how-h" data-testid="how-to-place" className="flex flex-col gap-3 rounded-[18px] border border-border bg-surface p-4">
      <h3 id="how-h" className={`${tight} text-lg font-bold`}>How to place it</h3>
      <ol className="flex flex-col gap-3">
        {steps.map((t, i) => (
          <li key={i} className="flex items-start gap-3 text-[15px] text-text">
            <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-full bg-raised text-[13px] font-bold text-accent">{i + 1}</span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
      </ol>
      <HowToBet links={venueLinks(m)} />   {/* the longer guide: pick a venue, its steps and where they come from */}
    </section>
  );
}

export function TrackLink() {
  return (
    <p className="text-[13px] text-muted">
      <Link href="/track-record" className="inline-flex min-h-11 items-center font-semibold text-accent underline-offset-4 hover:underline">See our full track record</Link>
    </p>
  );
}
