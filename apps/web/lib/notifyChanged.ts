"use client";
import { useEffect, useRef } from "react";

/** Runs `look` when the browser's answer about notifications may have changed (Dec 29): when someone comes back to the page (a phone's settings are
 *  another app), and when the browser says so (a computer asks beside the address, so the page never goes away). */
export function useNotifyChanged(look: () => void) {
  const latest = useRef(look);
  useEffect(() => { latest.current = look; });
  useEffect(() => {
    const go = () => { if (document.visibilityState !== "hidden") latest.current(); };
    let asked: PermissionStatus | null = null, here = true;
    void navigator.permissions?.query({ name: "notifications" }).then((p) => { if (here) { asked = p; p.addEventListener("change", go); } }, () => {});
    document.addEventListener("visibilitychange", go);
    return () => { here = false; asked?.removeEventListener("change", go); document.removeEventListener("visibilitychange", go); };
  }, []);
}
