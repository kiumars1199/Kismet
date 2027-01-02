"use client";
import { useRef } from "react";

/** The same save while it is still running is ignored: a double tap on "Create alert" made two alerts on a slow connection (Dec 23).
 *  A ref, so a second tap in the same instant is refused too. A failed save rejects as before (SaveFailed says so) and can be tried again. */
export function useOnce<A extends unknown[]>(save: (...a: A) => Promise<unknown>): (...a: A) => Promise<void> {
  const busy = useRef(false);
  return async (...a) => {
    if (busy.current) return;
    busy.current = true;
    try { await save(...a); } finally { busy.current = false; }
  };
}
