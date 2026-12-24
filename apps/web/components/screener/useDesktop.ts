"use client";
import { useSyncExternalStore } from "react";

const Q = "(min-width: 768px)";
const sub = (cb: () => void) => {
  const m = window.matchMedia(Q);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/** md breakpoint and up: rows; below: cards. null on the server and during hydration: the caller renders both
 *  layouts and lets CSS pick (`hidden md:block` / `md:hidden`), so a phone gets cards from the first HTML.
 *  `phone`: the server knows the request came from a phone (lib/phone.ts), so it draws the cards alone and the phone never sets up the
 *  hidden table (Dec 24). A phone turned sideways past 768 px still gets the table, from the browser.
 *  The table stays in the page's own code on purpose: as a separate download, a computer's first click did nothing, or the page jumped. */
export const useDesktop = (phone = false): boolean | null => useSyncExternalStore(sub, () => window.matchMedia(Q).matches, () => (phone ? false : null));
