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

/** A page nobody has touched for this long stops asking; coming back to it or touching it starts again. */
export const IDLE_MS = 10 * 60_000;

/** Prices kept fresh while someone is there: runs `look` every `everyMs` while the page is on screen, and at once when they come back to it or the
 *  signal does. Never twice at a time, never without signal, never on a page left open and untouched. `tick` runs at each of those moments even
 *  when `look` is skipped (a price's age counts on without an answer). `on` false: nothing runs. */
export function useWhileWatched(look: () => Promise<unknown>, everyMs: number, { on = true, tick }: { on?: boolean; tick?: () => void } = {}) {
  const latest = useRef({ look, tick });
  useEffect(() => { latest.current = { look, tick }; });
  useEffect(() => {
    if (!on) return;
    let asking = false, last = Date.now(), touched = Date.now();
    const go = async () => {
      if (document.visibilityState === "hidden") return;
      latest.current.tick?.();
      if (asking || isOffline() || Date.now() - touched > IDLE_MS) return;
      asking = true; last = Date.now();
      try { await latest.current.look(); } catch { /* what is on screen stays */ } finally { asking = false; }
    };
    const back = () => { if (document.visibilityState === "hidden") return; touched = Date.now(); if (Date.now() - last > 5_000) void go(); };
    const touch = () => { const idle = Date.now() - touched > IDLE_MS; touched = Date.now(); if (idle) void go(); };
    const t = setInterval(() => void go(), everyMs);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    window.addEventListener("pointerdown", touch, { passive: true });
    window.addEventListener("scroll", touch, { passive: true });
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back);
      window.removeEventListener("pointerdown", touch); window.removeEventListener("scroll", touch);
    };
  }, [on, everyMs]);
}
