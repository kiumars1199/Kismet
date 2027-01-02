"use client";
// /pricing's phone-first call to action (docs/design/ui-v2/Plans): fixed above the tab bar, the chosen plan and period, the same
// checkout as that card's own button, the full disclaimer. It shows only once the chosen card's button has scrolled above the screen,
// so it never covers the cards on the first screen. Loaded on its own (next/dynamic in Plans.tsx): the landing, which also shows
// Plans, never downloads it (the `/` JS budget).
import { useEffect, useState, type RefObject } from "react";
import { usd } from "@/lib/format";
import { DISCLAIMER_LINE, TIERS, PlanButton, alreadyHas, money2, trialOffered, type PlanCtx } from "./Plans";

/** The bar's button and the line under it. A visitor who gets the free trial read "Get Pro · $119.99/yr" here while the cards above said
 *  "Start trial": it looked like a charge today (Dec 24). With the trial on offer the button says so and the price moves to the line under it,
 *  as what comes after. No trial (used already, or billing off): as before. */
export function stickyText(plan: string, price: string, perMonth: string | null, trial: boolean): { button: string; note: string } {
  const monthly = perMonth ? `That's ${perMonth}/mo. ` : "";
  return trial
    ? { button: `Start ${plan} trial · 7 days free`, note: `Then ${price}. ${monthly}Cancel anytime.` }
    : { button: `Get ${plan} · ${price}`, note: `${monthly}Cancel anytime.` };
}

export function PlansSticky({ cards, chosen, annual, ctx }: { cards: RefObject<HTMLDivElement | null>; chosen: "pro" | "premium"; annual: boolean; ctx: PlanCtx }) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = cards.current?.querySelector(`[data-plan-button="${chosen}"]`);
      // the card's own button is above the screen, and the page's footer is not on it yet. At the very bottom the bar sat over the
      // footer's last rows (Terms, Privacy, Refunds, Contact; at 320 px Results and Status too) and no scrolling could bring them out
      // from under it (Dec 27). Once the footer shows, the bar steps aside; scroll up and it is back.
      const footer = document.querySelector("footer");
      setPast(!!el && el.getBoundingClientRect().bottom < 0 && !(footer && footer.getBoundingClientRect().top < innerHeight));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    check();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);   // a turned phone, or the address bar folding away, moves the footer too
    return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [cards, chosen]);
  // Dec 27: for a member who already has the chosen plan (or a bigger one) the bar was a big bright "Your plan" button over the page, with
  // "That's $10/mo. Cancel anytime." under it: a call to buy what they have. No bar then. Choosing the other paid card still brings its bar.
  if (!past || alreadyHas(ctx, chosen)) return null;
  const sel = TIERS.find((p) => p.id === chosen)!;
  const price = `${usd(annual ? sel.yearly : sel.monthly)}/${annual ? "yr" : "mo"}`;
  const perMonth = annual ? money2(sel.yearly / 12) : null;
  const bar = stickyText(sel.name, price, perMonth, trialOffered(ctx));
  return (
    // Not on a short screen (Dec 28): on a phone held sideways (390 px high) this bar and the tab bar under it covered half the screen,
    // and the other plans, the table and the questions were read through a 185 px strip. Each plan card has its own button.
    // `after:`: the tab bar under it is shorter than the 82px this bar stands off by (Dec 28): a strip of the page showed through between
    // the two, with the compare table's words cut in half. The strip is filled with the page's own colour, behind the tab bar.
    <div data-testid="plans-sticky" className="fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background px-5 pb-3 pt-3.5 after:absolute after:inset-x-0 after:top-full after:h-5 after:bg-background after:content-[''] lg:after:hidden lg:bottom-0 lg:pb-5 [@media(max-height:520px)]:hidden">
      <div className="mx-auto flex max-w-md flex-col gap-2">
        <PlanButton id={sel.id} annual={annual} ctx={ctx} featured bar label={bar.button} />
        <span className="text-center text-xs leading-normal text-faint">
          {bar.note} {DISCLAIMER_LINE}
        </span>
      </div>
    </div>
  );
}
