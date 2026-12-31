"use client";
import { useSyncExternalStore } from "react";
import { DEMO_MODE, getRepo, isRepoReady, storeState } from "./index";
import { DEFAULT_PROFILE, type CollectionName, type Collections, type Profile } from "./types";

const EMPTY: never[] = [];
const subscribe = (cb: () => void) => getRepo().subscribe(cb); // stable ref: no resubscribe per render

/** #22: true once the store is picked (account or guest), so a profile field read now is the real one. Server: false. */
export function useRepoReady(): boolean {
  return useSyncExternalStore(subscribe, isRepoReady, () => false);
}

/** "loading" | "ready" | "failed": say "none yet" only when ready (components/auth/StoreNotice.tsx says the other two). */
export function useStoreState() {
  return useSyncExternalStore(subscribe, storeState, () => (DEMO_MODE ? "ready" as const : "loading" as const));
}

/** Live rows of a user collection. Server render sees []; the client hydrates from storage. */
export function useCollection<K extends CollectionName>(name: K): Collections[K][] {
  return useSyncExternalStore(
    subscribe,
    () => getRepo().snapshot(name),
    () => EMPTY,
  );
}

/** One thing read from a collection (a row, a yes or no), so a component that shows only that is drawn again only when it changes. All bets has
 *  a star on each of its hundred bets, and one tap drew every one of them again (Dec 31). `pick` gives a row or a plain value, never a new object. */
export function usePicked<K extends CollectionName, T>(name: K, pick: (rows: Collections[K][]) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => pick(getRepo().snapshot(name)),
    () => pick(EMPTY),
  );
}

/** Live profile + display prefs. Server render sees DEFAULT_PROFILE. Write via getRepo().profile.patch(). */
export function useProfile(): Profile {
  return useSyncExternalStore(
    subscribe,
    () => getRepo().profileSnapshot(),
    () => DEFAULT_PROFILE,
  );
}
