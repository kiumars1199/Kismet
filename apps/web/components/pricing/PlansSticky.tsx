"use client";
// /pricing's phone-first call to action (docs/design/ui-v2/Plans): fixed above the tab bar, the chosen plan and period, the same
// checkout as that card's own button, the full disclaimer. It shows only once the chosen card's button has scrolled above the screen,
// so it never covers the cards on the first screen. Loaded on its own (next/dynamic in Plans.tsx): the landing, which also shows
// Plans, never downloads it (the `/` JS budget).
import { useEffect, useState, type RefObject } from "react";
import { usd } from "@/lib/format";
import { DISCLAIMER_LINE, TIERS, PlanButton, money2, type PlanCtx } from "./Plans";

export function PlansSticky({ cards, chosen, annual, ctx }: { cards: RefObject<HTMLDivElement | null>; chosen: "pro" | "premium"; annual: boolean; ctx: PlanCtx }) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = cards.current?.querySelector(`[data-plan-button="${chosen}"]`);
      setPast(!!el && el.getBoundingClientRect().bottom < 0);   // the card's own button is above the screen
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    check();
    addEventListener("scroll", onScroll, { passive: true });
    return () => { removeEventListener("scroll", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [cards, chosen]);
  if (!past) return null;
  const sel = TIERS.find((p) => p.id === chosen)!;
  return (
    <div data-testid="plans-sticky" className="fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background px-5 pb-3 pt-3.5 lg:bottom-0 lg:pb-5">
      <div className="mx-auto flex max-w-md flex-col gap-2">
        <PlanButton id={sel.id} annual={annual} ctx={ctx} featured bar
          label={`Get ${sel.name} · ${usd(annual ? sel.yearly : sel.monthly)}/${annual ? "yr" : "mo"}`} />
        <span className="text-center text-xs leading-normal text-faint">
          {annual ? `That's ${money2(sel.yearly / 12)}/mo. ` : ""}Cancel anytime. {DISCLAIMER_LINE}
        </span>
      </div>
    </div>
  );
}
