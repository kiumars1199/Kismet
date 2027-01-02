import { demoFlag } from "@/lib/config";
import { LocalRepo } from "./local";
import { SaveError, type CollectionName, type Repo } from "./types";

export * from "./types";

/** Browser copy of DEMO_MODE: next.config always sets NEXT_PUBLIC_DEMO_MODE from the server flag (lib/config.ts). */
export const DEMO_MODE = demoFlag(process.env.NEXT_PUBLIC_DEMO_MODE);

// getRepo() returns one stable object; the backing store can switch (LocalRepo → SupabaseRepo after
// sign-in) without hooks re-subscribing: subscribers here are told when the store switches.
let impl: Repo | null = null;
let local: LocalRepo | null = null;
let wired: Repo | null = null;
let off = () => {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
function current(): Repo {
  const r = (impl ??= (local ??= new LocalRepo()));
  if (wired !== r) { off(); off = r.subscribe(emit); wired = r; }
  return r;
}

/** A tap made before AuthBoot has picked the store (the page is there, the account not yet) waits for it; at most this long, then it fails and the
 *  button says so. Dec 22: such a star or "I placed this" went to the browser's own store, looked saved, and was gone from the account's list. */
export const STORE_WAIT_MS = 15_000;
/** Resolves once the account's (or guest's) store is picked, so a profile field read after it is the real one; fails after STORE_WAIT_MS. */
export async function storeReady(): Promise<void> {
  if (isRepoReady()) return;
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([repoReady, new Promise((_, no) => { t = setTimeout(() => no(new SaveError("Your account hasn't loaded yet")), STORE_WAIT_MS); })]).finally(() => clearTimeout(t));
}
const TABLES = new Set<PropertyKey>(["presets", "dashboards", "watchlist", "alert_rules", "alert_events", "journal"] satisfies CollectionName[]);
const WRITES = ["insert", "update", "remove"] as const;
type Write = (...a: unknown[]) => Promise<unknown>;
const waiting = (key: PropertyKey, table: object) => ({
  ...table,
  ...Object.fromEntries(WRITES.map((w) => [w, async (...a: unknown[]) => {
    await storeReady();
    return (current() as unknown as Record<PropertyKey, Record<string, Write>>)[key]![w]!(...a);
  }])),
});

const proxy = new Proxy({} as Repo, {
  get(_, key) {
    if (key === "subscribe") {
      return (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
    }
    const r = current();
    const v = (r as unknown as Record<PropertyKey, unknown>)[key];
    if (typeof window !== "undefined" && !isRepoReady() && TABLES.has(key)) return waiting(key, v as object);
    return typeof v === "function" ? v.bind(r) : v;
  },
});

export function getRepo(): Repo {
  return proxy;
}

/** The browser's local data (demo mode and signed-out visitors); used for the first sign-in import. */
export const getLocalRepo = (): LocalRepo => (local ??= new LocalRepo());

let markReady = () => {};
let ready = false;
/** #22: has AuthBoot picked the store yet (so the profile is the account's, not the default)? Demo mode: always. */
export const isRepoReady = () => DEMO_MODE || ready;
let failed = false;
/** Where the account's rows are: an empty list means "none yet" only when "ready" (Dec 23: My bets said "No bets yet" while loading, and for good after a failed load). */
export const storeState = (): "loading" | "ready" | "failed" => (isRepoReady() ? "ready" : failed ? "failed" : "loading");
/** AuthBoot: every try to load the account failed. */
export function storeFailed() { failed = true; emit(); }
/** Resolves once AuthBoot has picked the store (account or guest). Never resolves in demo mode: race it with a timeout. */
export const repoReady = new Promise<void>((r) => { markReady = r; });

/** Switch the backing store (AuthBoot does this after /api/me). */
export function setRepo(next: Repo) {
  impl = next;
  ready = true;
  current();
  emit();
  markReady();
}
