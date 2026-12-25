"use client";
// Combo builder state (docs/18 §5.1): the user's own legs, 2–6, kept in this browser only. Persisted with
// skipHydration so server and first client render agree; <ComboTray/> rehydrates once on mount.
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { legGone, legProblem, MAX_LEGS, type Leg } from "@/lib/combos";

interface ComboStore {
  legs: Leg[];
  open: boolean;
  /** Adds a leg; returns an error message when it can't (closed, past-dated, or an event already in the combo;
   *  Marc #15, #42). Same market again replaces the side. */
  add: (leg: Leg, now?: number) => string | null;
  /** Drops saved legs that closed or whose date has passed; returns how many went. */
  prune: (now?: number) => number;
  remove: (marketId: string) => void;
  /** Swaps a saved leg for its re-quoted self (same market and side). */
  replaceLeg: (leg: Leg) => void;
  clear: () => void;
  setOpen: (open: boolean) => void;
}

/** Where the legs are kept: this browser's storage, or, when the browser refuses it (Safari with "Block All Cookies", Chrome with site
 *  data blocked, some apps' built-in browsers), a stand-in that lasts for the visit. Without one the persist layer leaves out its
 *  `persist` handle, and <ComboTray/>, which is on every page, called `persist.rehydrate()` on nothing: every page of the site, the
 *  homepage included, showed "Something went wrong on our side" to those visitors (Dec 25). */
export function comboStorage(): StateStorage {
  if (typeof window === "undefined") throw new Error("no browser storage on the server");   // as before: the server keeps nothing
  try {
    const s = window.localStorage;
    s.getItem("me-combo-v1");   // reading is what a blocked browser refuses
    return s;
  } catch {
    const kept = new Map<string, string>();
    return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: (k) => { kept.delete(k); } };
  }
}

export const useCombo = create<ComboStore>()(
  persist(
    (set, get) => ({
      legs: [],
      open: false,
      add: (leg, now = Date.now() / 1000) => {
        const problem = legProblem(leg, get().legs, now);
        if (problem) return problem;
        const legs = get().legs.filter((l) => l.market_id !== leg.market_id);
        if (legs.length >= MAX_LEGS) return `A parlay can have up to ${MAX_LEGS} bets.`;
        set({ legs: [...legs, leg] });
        return null;
      },
      prune: (now = Date.now() / 1000) => {
        const { legs } = get();
        const keep = legs.filter((l) => !legGone(l, now));
        if (keep.length !== legs.length) set({ legs: keep });
        return legs.length - keep.length;
      },
      remove: (id) => set((s) => ({ legs: s.legs.filter((l) => l.market_id !== id) })),
      replaceLeg: (leg) => set((s) => ({ legs: s.legs.map((l) => (l.market_id === leg.market_id && l.side_index === leg.side_index ? leg : l)) })),
      clear: () => set({ legs: [], open: false }),
      setOpen: (open) => set({ open }),
    }),
    {
      name: "me-combo-v1",
      storage: createJSONStorage(comboStorage),
      partialize: (s) => ({ legs: s.legs }),
      skipHydration: true,
    },
  ),
);
