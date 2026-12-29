"use client";
// Was this page reached by Back or Forward? One listener for everyone who asks (Dec 29).
// It has to run before the framework's own: that one draws the page we go back to before any later listener is called, so a list that asked while it
// mounted was told "no" on a slow phone, and opened at the top or a card off instead of where it was left. `true` (capture) puts it first.
let at = -Infinity;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => { at = performance.now(); }, true);
  // whatever opens after a tap or a key was asked for by it, not by the Back before
  for (const e of ["click", "keydown"]) window.addEventListener(e, () => { at = -Infinity; }, true);
}

/** Long enough for a page the server has to send again on a slow connection. */
const RECENT_MS = 10_000;

/** When Back or Forward was last pressed, if that is what is opening this page; else null. The same press gives the same number. */
export const wentBack = (): number | null => (performance.now() - at < RECENT_MS ? at : null);
