"use client";
import { useEffect, useLayoutEffect, useRef } from "react";

/** Runs `look` when the browser's answer about notifications may have changed (Dec 29): when someone comes back to the page (a phone's settings are
 *  another app), and when the browser says so (a computer asks beside the address, so the page never goes away). */
export function useNotifyChanged(look: () => void) {
  const latest = useRef(look);
  useLayoutEffect(() => { latest.current = look; });   // with what is on screen: an ordinary effect runs a moment after it, and a change in between was missed
  useEffect(() => {
    const go = () => { if (document.visibilityState !== "hidden") latest.current(); };
    let asked: PermissionStatus | null = null, here = true;
    void navigator.permissions?.query({ name: "notifications" }).then((p) => { if (here) { asked = p; p.addEventListener("change", go); } }, () => {});
    document.addEventListener("visibilitychange", go);
    return () => { here = false; asked?.removeEventListener("change", go); document.removeEventListener("visibilitychange", go); };
  }, []);
}
