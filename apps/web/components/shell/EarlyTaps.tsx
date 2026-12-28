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
    const early = window.__early;
    if (!early) return;
    window.__early = undefined;
    early.stop();
    const { tap } = early;
    if (!tap || window.event === tap.e) return;   // this very tap woke the page: React hands it to the button itself
    let timer = 0;
    const end = () => { clearInterval(timer); document.removeEventListener("pointerdown", end, true); };
    const go = () => {
      if (Date.now() - tap.at > KEEP_MS || !tap.el.isConnected) return end();
      if (!ready(tap.el)) return;
      end();
      tap.el.click();
    };
    document.addEventListener("pointerdown", end, true);   // a newer tap counts instead
    timer = window.setInterval(go, 50);
    const soon = window.setTimeout(go, 0);
    return () => { clearTimeout(soon); end(); };
  }, []);
  return null;
}
