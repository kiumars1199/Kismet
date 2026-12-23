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
