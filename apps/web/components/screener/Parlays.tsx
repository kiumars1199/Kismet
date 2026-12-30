"use client";

// Built parlays on Best bets (owner, Dec 1 2026): with a payout range chosen ("2–3x"), up to 3 parlays of 2–3 games
// whose payouts multiply into it, next to the single bets. Pro and Premium; Free sees one upgrade card.
// Legs and math: lib/data/parlays.ts. Every number's basis is one tap away (Details).
import { fetchTwice } from "@/lib/ask";
import Link from "next/link";
import { useEffect, useState } from "react";
import { chancePct } from "@/lib/chance";
import { multiplyLine } from "@/lib/combos";
import type { Parlay, ParlaysResponse } from "@/lib/data/parlays";
import type { FilterState } from "@/lib/filters/state";
import { drawerHref, useOpenDrawer } from "@/components/market/drawer";
import { queryFor } from "./useScreener";
import { legName } from "@/lib/legName";

const x = (pays: number) => `${pays.toFixed(2)}x`;
const trim = (n: number) => String(Math.round(n * 10) / 10);

/** "2–3x", "5x+", "under 1.5x": the range as the filter bar names it. */
export function rangeLabel(lo?: number, hi?: number): string {
  if (lo && hi) return `${trim(lo)}–${trim(hi)}x`;
  if (lo) return `${trim(lo)}x+`;
  return hi ? `under ${trim(hi)}x` : "";
}

function ParlayCard({ p, i }: { p: Parlay; i: number }) {
  const value = p.items.filter((l) => l.value).length;
  const why = multiplyLine(p.items);
  const { open } = useOpenDrawer();
  return (
    <li data-testid="parlay" className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">Parlay {i + 1} · {p.legs} games</h3>
        <span className="text-lg font-semibold text-accent">{x(p.pays)}</span>
      </div>
      <p className="text-sm text-muted">
        Wins about {chancePct(p.q_low)} of the time · {value === p.legs ? "every bet is a best bet" : value ? `${value} of ${p.legs} bets are best bets` : "fair-priced games"}
      </p>
      <ol className="flex flex-col divide-y divide-border text-sm">
        {p.items.map((l) => (
          <li key={`${l.market_id}:${l.side_index}`}>
            <a href={drawerHref(l.market_id, l.side_index)} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); open(l.market_id, l.side_index); }} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:text-accent-hover">
              <span className="flex flex-col">
                <span className="line-clamp-2">{legName(l)}</span>
                <span className="text-xs text-muted">{l.value ? "Best bet · " : ""}wins about {chancePct(l.q_low)}</span>
              </span>
              <span className="flex-none font-medium">{x(1 / (l.ask + l.fee))}</span>
            </a>
          </li>
        ))}
      </ol>
      <details className="text-[13px] text-muted">
        <summary className="flex min-h-11 cursor-pointer items-center text-accent-hover">Why this parlay?</summary>
        <p className="mt-1">{p.items.map((l) => x(1 / (l.ask + l.fee))).join(" × ")} ≈ {x(p.pays)} after fees.</p>
        {why && <p className="mt-1">{why}</p>}
        <p className="mt-1">Every game is a different match, so one result doesn&apos;t move another. Place each bet on its own and put the winnings on the next, or use a parlay where your book offers one.</p>
      </details>
    </li>
  );
}

export function Parlays({ state }: { state: FilterState }) {
  const lo = state.pays_min, hi = state.pays_max;
  const on = (lo ?? 0) > 1 || hi !== undefined;
  const qs = on ? queryFor({ ...state, page: 1 }, "flags") : "";
  const [res, setRes] = useState<{ qs: string; body: ParlaysResponse } | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    fetchTwice(`/api/parlays${qs}`).then((r) => (r.ok ? r.json() : null)).then((body: ParlaysResponse | null) => {
      if (live && body) setRes({ qs, body });
    }).catch(() => {});
    return () => void (live = false);
  }, [on, qs]);
  if (!on || !res || res.qs !== qs) return null;
  const range = rangeLabel(lo, hi);
  if (res.body.locked) {
    return (
      <section aria-labelledby="parlays-h" data-testid="parlays-locked" className="flex flex-col gap-2 rounded-xl border border-accent-border bg-accent-bg p-4">
        <h2 id="parlays-h" className="text-lg font-semibold">Parlays that pay {range}</h2>
        <p className="text-sm text-soft">Pro and Premium build parlays for you: 2–3 games from different matches whose payouts multiply to {range}, best bets first.</p>
        <Link href="/pricing" className="inline-flex min-h-11 w-fit items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">Get parlays with Pro</Link>
      </section>
    );
  }
  if (!res.body.parlays.length) return null;
  return (
    <section aria-labelledby="parlays-h" className="flex flex-col gap-3">
      <h2 id="parlays-h" className="text-xl font-semibold">Parlays that pay {range}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {res.body.parlays.map((p, i) => <ParlayCard key={p.items.map((l) => l.market_id).join("-")} p={p} i={i} />)}
      </ul>
    </section>
  );
}
