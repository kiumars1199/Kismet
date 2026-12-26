"use client";
// "Check your email" waits for a link that is usually opened in another tab ("Open Gmail" opens one). That tab is then signed in, and
// this one stayed on "Check your email" with a signed-out header for good (Dec 24). When the person comes back to this tab we ask once
// whether they are signed in now, and if so take them where they were going. Only on coming back: nothing is asked on a timer.
import { useEffect } from "react";
import { calmDestination } from "@/lib/auth/calm-destination";
import { fetchEnds } from "@/lib/fetchEnds";

export { calmDestination, onSite } from "@/lib/auth/calm-destination";

const load = (to: string) => window.location.assign(to);   // one function for every render, so the listeners below are set once

export function useSignedInElsewhere(waiting: boolean, next: string, go: (to: string) => void = load) {
  useEffect(() => {
    if (!waiting) return;
    let done = false, asking = false;
    const look = async () => {
      if (done || asking || document.visibilityState !== "visible") return;
      asking = true;
      try {
        const r = await fetchEnds("/api/me", { cache: "no-store" }, 8_000);   // it ends: a phone waking up often loses its first request, and one that never answered blocked every later look
        const me = r.ok ? ((await r.json()) as { user?: unknown }) : null;
        if (!done && me?.user) { done = true; go(calmDestination(next)); }   // a full load: the header and the bars are the signed-in ones
      } catch { /* offline: they can still use the page as it is */ }
      finally { asking = false; }
    };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    window.addEventListener("pageshow", look);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
      window.removeEventListener("pageshow", look);
    };
  }, [waiting, next, go]);
}
