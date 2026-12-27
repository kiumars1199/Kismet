"use client";
// Back to All bets from a page a card opened (Check a bet) is at that card (Dec 28). The phone's list guesses the height of the cards it has not
// drawn yet (.card-offscreen), and the browser puts back a distance from the top: 1,500 px down was a card or two further on than before.
import { useEffect, useRef } from "react";

let left: { href: string; id: string; top: number } | null = null;
let backAt = -Infinity;
if (typeof window !== "undefined") window.addEventListener("popstate", () => { backAt = performance.now(); });

/** How long the card's place is held after the list is back: the browser puts its own distance back in this time, and the cards around it are drawn. */
const HOLD_MS = 500;
const TOUCHED = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/** Put on the list of cards ([data-market-id]). Remembers the card a link was tapped in, and where it was on the screen. */
export function useBackToCard<T extends HTMLElement>() {
  const list = useRef<T>(null);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const card = (id: string) => el.querySelector<HTMLElement>(`[data-market-id="${CSS.escape(id)}"]`);
    const was = left;
    left = null;
    let raf = 0;
    const stop = () => { cancelAnimationFrame(raf); for (const e of TOUCHED) window.removeEventListener(e, stop); };
    const now = performance.now();
    if (was && was.href === window.location.href && now - backAt < 2_000) {
      const hold = () => {
        const at = card(was.id)?.getBoundingClientRect();
        if (at?.height && Math.abs(at.top - was.top) > 1) window.scrollBy({ top: at.top - was.top, behavior: "instant" });
        if (performance.now() - now < HOLD_MS) raf = requestAnimationFrame(hold); else stop();
      };
      for (const e of TOUCHED) window.addEventListener(e, stop, { passive: true });   // they are scrolling already: leave it to them
      hold();
    }
    const tap = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const link = target?.closest("a");
      // only a link to another page of ours: the bet itself opens over the list, which stays where it is
      const c = link && link.origin === window.location.origin && link.pathname !== window.location.pathname ? link.closest<HTMLElement>("[data-market-id]") : null;
      if (c?.dataset.marketId) left = { href: window.location.href, id: c.dataset.marketId, top: c.getBoundingClientRect().top };
    };
    el.addEventListener("click", tap, true);
    return () => { stop(); el.removeEventListener("click", tap, true); };
  }, []);
  return list;
}
