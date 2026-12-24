// The light half of lib/api.ts (T-295): the fetch helper, the Free pending state and /api/meta. No filter schemas, no
// zod, so components on every page (components/header/FreshnessPill.tsx) can import it. lib/api.ts re-exports it all.
import type { MetaResponse } from "./api";
import { behindWords } from "@/lib/format";

/** 503 `code` when Free has no delayed scan yet (lib/data/store.ts DelayedPending). */
export const DELAYED_PENDING = "delayed_pending";
export const delayedPendingLine = (min: number) => `Free prices run ${behindWords(min)}; the first update is on its way.`;
/** Error-message prefix the screeners read to show the honest pending state instead of "Couldn't load". */
export const PENDING_PREFIX = "pending: ";

/** Marc, Dec 10 (20-30 s a filter): the last list request's timing, when the server sent it (admins only: lib/data/timing.ts).
 *  `ms` is the whole wait in the browser, `server` the Server-Timing steps, `instance` the server's age, count and memory. */
export interface ListTiming { path: string; ms: number; server: string; instance: string }
let lastTiming: ListTiming | null = null;
const timingSubs = new Set<() => void>();
export const timingStore = {
  get: (): ListTiming | null => lastTiming,
  subscribe: (fn: () => void) => { timingSubs.add(fn); return () => { timingSubs.delete(fn); }; },
};

/** No answer after this long: ask once more. A phone's connection can stall for good while a new request gets straight through. */
export const AGAIN_MS = 6_000;
/** Then stop waiting, so the page can say so and offer "Try again". It waited for ever: grey boxes and no word (Dec 24). */
export const GIVE_UP_MS = 25_000;

/** fetch for reading, with an end. The first answer wins and the other request is dropped. `finish` once the answer has been read. */
async function ask(path: string, init?: RequestInit): Promise<{ res: Response; finish: () => void }> {
  const outer = init?.signal;
  const tries: AbortController[] = [];
  const drop = (reason?: unknown) => tries.forEach((t) => t.abort(reason));
  const onOuter = () => drop(outer?.reason);
  let again: ReturnType<typeof setTimeout> | undefined;
  const end = setTimeout(() => drop(new Error(`${path}: no answer`)), GIVE_UP_MS);
  const finish = () => { clearTimeout(again); clearTimeout(end); outer?.removeEventListener("abort", onOuter); };
  outer?.addEventListener("abort", onOuter);
  try {
    const res = await new Promise<Response>((resolve, reject) => {
      let waiting = 0, won = false;
      const start = () => {
        const mine = new AbortController();
        tries.push(mine); waiting++;
        if (outer?.aborted) mine.abort(outer.reason);
        fetch(path, { ...init, signal: mine.signal }).then((r) => {
          if (won) return;
          won = true;
          clearTimeout(again);
          tries.forEach((t) => t !== mine && t.abort());
          resolve(r);
        }, (e) => { if (--waiting === 0 && !won) { clearTimeout(again); reject(e); } });
      };
      start();
      // the live price is asked for again every 5 s anyway, and is slow when the venue is: a second request would only add to that
      if (!path.startsWith("/api/book")) again = setTimeout(start, AGAIN_MS);
    });
    return { res, finish };
  } catch (e) { finish(); throw e; }
}

export async function get<T>(path: string, init?: RequestInit): Promise<T> {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const { res, finish } = await ask(path, init);
  try {
    const server = res.headers.get("server-timing");
    if (server && /^\/api\/(flags|markets)\b/.test(path)) {
      lastTiming = { path, ms: performance.now() - t0, server, instance: res.headers.get("x-kismet-instance") ?? "" };
      timingSubs.forEach((fn) => fn());
    }
    if (res.status === 503) {
      const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      if (body?.code === DELAYED_PENDING) throw new Error(PENDING_PREFIX + (body.error ?? ""));
    }
    if (!res.ok) {
      void res.body?.cancel().catch(() => {});   // an unread error body keeps the request open (the 5 s price check stacked up while Polymarket was down)
      throw new Error(`${path}: HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally { finish(); }
}

export const fetchMeta = (init?: RequestInit) => get<MetaResponse>("/api/meta", init);
