"use client";
// Dec 26: a Kalshi bet's page read the price once, when it opened. "Bet on Kalshi", a look around, back to Kismet: the old price still stood there, and
// nothing said it was old (its age was worked out once too). It now asks again while it is on screen, and at once when someone comes back to it.
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchMarket } from "@/lib/api";
import { isOffline } from "@/lib/online";
import type { Market } from "@/lib/types";
import { KalshiBetView } from "./KalshiDetail";

/** Between two looks while the page is on screen (the server asks Kalshi at most every 10 s per bet). */
export const LOOK_MS = 20_000;
/** A page nobody has touched for this long stops asking; the price then says its age. Coming back or touching it starts again. */
export const IDLE_MS = 10 * 60_000;

/** When Kalshi was read for these prices, unix s. No price on either side carries no time: it was just read, so `now`. */
const readAt = (m: Market, now: number): number => { const at = m.sides.flatMap((s) => (s.xvenue ? [s.xvenue.at] : [])); return at.length ? Math.max(...at) : now; };

interface Props { m: Market; sideIndex: 0 | 1; nowS: number; openS?: number; zone?: string }

export function KalshiBetLive({ m, sideIndex, nowS, openS, zone }: Props) {
  const [got, setGot] = useState<{ m: Market; at: number } | null>(null);
  const [passed, setPassed] = useState(0);   // seconds since the server made this page: its clock, not the phone's, decides ages and "started"
  const id = m.id;
  // a tap on the other side brings the page again, with its own prices and clock
  const made = useRef({ at: 0, nowS });
  useEffect(() => { made.current = { at: Date.now(), nowS }; setPassed(0); }, [m, nowS]);

  useEffect(() => {
    let gone = false, asking = false, last = Date.now(), touched = Date.now();
    const since = () => Math.max(0, Math.floor((Date.now() - made.current.at) / 1000));
    const look = async () => {
      if (gone || document.visibilityState === "hidden") return;
      setPassed(since());   // also without an answer: the price's age counts on
      if (asking || isOffline() || Date.now() - touched > IDLE_MS) return;
      asking = true; last = Date.now();
      try {
        const next = (await fetchMarket(id, { cache: "no-store" })).market;
        // Kalshi didn't answer the server: it sends the last crawl's price, which can be older than the one on screen. The newer one stays
        const at = readAt(next, made.current.nowS + since());
        if (!gone) { setPassed(since()); setGot((had) => (had && had.m.id === next.id && at < had.at ? had : { m: next, at })); }
      } catch { /* the price on screen stays, with its age */ } finally { asking = false; }
    };
    const back = () => { if (document.visibilityState === "hidden") return; touched = Date.now(); if (Date.now() - last > 5_000) void look(); };
    const touch = () => { const idle = Date.now() - touched > IDLE_MS; touched = Date.now(); if (idle) void look(); };
    const t = setInterval(() => void look(), LOOK_MS);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    window.addEventListener("pointerdown", touch, { passive: true });
    window.addEventListener("scroll", touch, { passive: true });
    return () => {
      gone = true; clearInterval(t);
      document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back);
      window.removeEventListener("pointerdown", touch); window.removeEventListener("scroll", touch);
    };
  }, [id]);

  const shown = useMemo(() => (got && got.m.id === m.id && got.at >= readAt(m, nowS) ? got.m : m), [got, m, nowS]);
  return <KalshiBetView m={shown} sideIndex={sideIndex} nowS={nowS + passed} openS={openS === undefined ? undefined : openS - passed} zone={zone} />;
}
