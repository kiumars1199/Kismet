"use client";

// Segment win-chance curve vs the fair diagonal, with this bet's price marked (F-04 § Why).
import type { Curve } from "@/lib/api";
import { pct, price } from "@/lib/format";
import { PlainChart } from "./PlainChart";

export function CurveChart({ curve, ask, winProb }: { curve: Curve; ask: number; winProb: number }) {
  const won = curve.points.map((p) => ({ x: p.price, y: p.win_prob }));
  return (
    <figure className="m-0">
      {/* docs/17 fix 12: legend above the chart, so it is never cut off at the bottom of the drawer */}
      <figcaption className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-4 bg-accent" />How often similar bets won</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0 w-4 border-t border-dashed border-market-bar" />Fair price</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-full bg-accent-soft" />This bet</span>
      </figcaption>
      <div className="h-[200px] w-full" role="img" aria-label={`Chart: at a ${price(ask)} price, similar bets won ${pct(winProb)} of the time. A fair price would win ${pct(ask)}.`}>
        <PlainChart lines={[{ pts: won, stroke: "var(--accent)" }, { pts: won.map((p) => ({ x: p.x, y: p.x })), stroke: "var(--market-bar)", dashed: true }]} from={0} to={1}
          ticks={[0, 0.25, 0.5, 0.75, 1].map((x) => ({ x, label: price(x) }))} yTick={pct} dot={{ x: ask, y: winProb }}
          tip={(p) => [`Price ${price(p.x)}`, `Similar bets won: ${pct(p.y)}`, `Fair (price = chance): ${pct(p.x)}`]} />
      </div>
    </figure>
  );
}
