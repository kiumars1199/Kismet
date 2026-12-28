"use client";
import { useCallback, useState, type SetStateAction } from "react";

/** What was typed in the calculators, until the page is loaded again. Switching to another one, or going to a bet for its price and back, put the
 *  starting numbers in again (Dec 28). Written only from a tap or a key, so never on the server, where everyone would share it. */
const kept = new Map<string, unknown>();
export const forgetKept = () => kept.clear();

/** useState under a name: it starts from what it last was. */
export function useKept<T>(name: string, start: T | (() => T)): [T, (v: SetStateAction<T>) => void] {
  const [value, setValue] = useState<T>(kept.has(name) ? () => kept.get(name) as T : start);
  const set = useCallback((v: SetStateAction<T>) => setValue((was) => {
    const next = typeof v === "function" ? (v as (was: T) => T)(was) : v;
    kept.set(name, next);
    return next;
  }), [name]);
  return [value, set];
}
