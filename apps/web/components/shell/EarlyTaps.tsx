"use client";
// A page is drawn before its code has loaded: a second or two on a slow phone. A tap on a button in that time did nothing at all, and had to be made
// again (Dec 28: "Kalshi" and "More filters" on All bets, "+ Add" on Parlay). Links and forms work without code; buttons don't. A few lines in the
// page itself (EARLY_TAPS, app/layout.tsx) keep the last such tap, and it is made again here, once, as soon as its button works.
import { useLayoutEffect } from "react";

type Early = { tap: { el: HTMLElement; at: number; e: Event } | null; stop: () => void };
declare global { interface Window { __early?: Early } }

/** A tap older than this is not made again: the person has moved on. */
const KEEP_MS = 6_000;
/** React has taken this button over (it marks every element it does). Parts of a page can be ready later than the rest. */
const ready = (el: HTMLElement) => Object.keys(el).some((k) => k.startsWith("__reactProps$"));

export function EarlyTaps() {
  // a layout effect: it runs in the same step as the page becomes live, so no tap falls between "kept" and "handled"
  useLayoutEffect(() => {
    let forget = () => {};
    /** Makes the tap again once its button works. A newer tap counts instead. */
    const keep = (el: HTMLElement, at: number) => {
      const go = () => {
        if (Date.now() - at > KEEP_MS || !el.isConnected) return forget();
        if (!ready(el)) return;
        forget();
        el.click();
      };
      const timer = window.setInterval(go, 50), soon = window.setTimeout(go, 0);
      forget = () => { clearInterval(timer); clearTimeout(soon); };
    };
    const newer = () => forget();
    // The rest of a page can be ready a second after its top (Today's cards on a slow phone): a star tapped then did nothing (Dec 31).
    const late = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.("button");
      if (!e.isTrusted || !b || b.type !== "button" || ready(b)) return;
      const at = Date.now();
      forget();
      const seen = window.setTimeout(() => { if (!ready(b)) keep(b, at); }, 0);   // ready by now: this very tap woke it, and React handed it over
      forget = () => clearTimeout(seen);
    };
    document.addEventListener("pointerdown", newer, true);
    window.addEventListener("click", late, true);   // on the window: before React, which listens on the document
    const early = window.__early;
    window.__early = undefined;
    early?.stop();
    if (early?.tap && window.event !== early.tap.e) keep(early.tap.el, early.tap.at);   // the same event: this very tap woke the page, and React hands it to the button itself
    return () => { forget(); document.removeEventListener("pointerdown", newer, true); window.removeEventListener("click", late, true); };
  }, []);
  return null;
}
