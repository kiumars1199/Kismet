"use client";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

const Q = "(min-width: 768px)";
const sub = (cb: () => void) => {
  const m = window.matchMedia(Q);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/** The wide table with its two libraries (about 25 kB): only where it is drawn. A phone never asks for it. */
export const MarketTable = dynamic(() => import("./MarketTable").then((m) => m.MarketTable));

/** md breakpoint and up: rows; below: cards. null on the server and during hydration: the caller renders both
 *  layouts and lets CSS pick (`hidden md:block` / `md:hidden`), so a phone gets cards from the first HTML.
 *  `phone`: the server knows the request came from a phone (lib/phone.ts), so it draws the cards alone. It used to send the hidden table
 *  too, so a phone downloaded the table's code and set it up before throwing it away (Dec 24). A phone turned sideways past 768 px still
 *  gets the table, from the browser. */
export const useDesktop = (phone = false): boolean | null => useSyncExternalStore(sub, () => window.matchMedia(Q).matches, () => (phone ? false : null));
