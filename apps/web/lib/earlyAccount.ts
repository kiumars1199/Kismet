// Who someone is and their saved things, asked for by the page itself (app/layout.tsx), before its code has loaded. On a slow phone that code took
// about 2.5 s, and only then were they asked for: My bets and My list said "Loading…" for one answer more (Dec 31). Signed-in pages only.
import { AGAIN_MS } from "@/lib/ask";

type Early = { at: number; res: Record<string, Promise<Response | null> | undefined> };
const KEY = "__kismetEarly";
const PATHS = ["/api/me", "/api/data"] as const;
export type EarlyPath = (typeof PATHS)[number];
/** An answer asked for longer ago than this is not used: the page's code came very late, and the account may have changed since. */
export const EARLY_FRESH_MS = 20_000;

export const EARLY_ACCOUNT = `(function(){var e=window.${KEY}={at:Date.now(),res:{}};${JSON.stringify(PATHS)}.forEach(function(p){e.res[p]=fetch(p,{cache:"no-store"}).catch(function(){return null})})})()`;

/** The page's own answer, once; null when there is none, it is old, it was lost, or it takes too long: then ask as usual. */
export async function takeEarly(path: EarlyPath): Promise<Response | null> {
  const early = typeof window === "undefined" ? undefined : (window as unknown as Record<string, Early | undefined>)[KEY];
  const res = early?.res[path];
  if (!early || !res) return null;
  delete early.res[path];
  if (Date.now() - early.at > EARLY_FRESH_MS) return null;
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([res, new Promise<null>((r) => { t = setTimeout(() => r(null), AGAIN_MS); })]).finally(() => clearTimeout(t));
}
