// The light half of lib/api.ts (T-295): the fetch helper, the Free pending state and /api/meta. No filter schemas, no
// zod, so components on every page (components/header/FreshnessPill.tsx) can import it. lib/api.ts re-exports it all.
import type { MetaResponse } from "./api";
import { ask } from "@/lib/ask";
import { behindWords } from "@/lib/format";
export { AGAIN_MS, GIVE_UP_MS } from "@/lib/ask";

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

let metaNow: Promise<MetaResponse> | null = null;
/** The header and the page both ask as a page opens: one request between them while it is on its way (Dec 25). One with its own `init` is its own. */
export const fetchMeta = (init?: RequestInit): Promise<MetaResponse> =>
  init ? get<MetaResponse>("/api/meta", init) : (metaNow ??= get<MetaResponse>("/api/meta").finally(() => { metaNow = null; }));
