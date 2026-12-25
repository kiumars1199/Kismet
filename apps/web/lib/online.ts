"use client";
// Dec 24: with no signal a failed load blamed "the data server", and stayed failed after the signal came back until someone tapped Try again.
import { useEffect, useRef } from "react";

/** The phone itself says it has no connection. */
export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Runs `retry` when the connection comes back, while `on`. */
export function useBackOnline(on: boolean, retry: () => void) {
  const latest = useRef(retry);
  useEffect(() => { latest.current = retry; });
  useEffect(() => {
    if (!on) return;
    const go = () => latest.current();
    window.addEventListener("online", go);
    return () => window.removeEventListener("online", go);
  }, [on]);
}

/** Away this long, and what is on the screen is worth asking for again: a scan lands every 15 to 30 minutes. */
export const AWAY_MS = 10 * 60_000;

/** Runs `fn` when someone comes back to a Kismet left open for a while. A phone keeps the page as it was for hours, so the morning opened on
 *  last night's bets and prices until it was reloaded (Dec 25). No signal yet on waking: it waits for it. */
export function useCameBack(fn: () => void) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  useEffect(() => {
    let left: number | null = null, waiting = false;
    const run = () => { waiting = false; window.removeEventListener("online", run); latest.current(); };
    const look = () => {
      if (document.visibilityState === "hidden") { left ??= Date.now(); return; }
      const away = left === null ? 0 : Date.now() - left;
      left = null;
      if (away < AWAY_MS || waiting) return;
      if (!isOffline()) return run();
      waiting = true;
      window.addEventListener("online", run);
    };
    document.addEventListener("visibilitychange", look);
    return () => { document.removeEventListener("visibilitychange", look); window.removeEventListener("online", run); };
  }, []);
}
