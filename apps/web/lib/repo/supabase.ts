// Signed-in user data (docs/03 §3) behind the same Repo interface as LocalRepo. Talks to /api/data,
// which reads and writes Supabase as the user (RLS) with HttpOnly session cookies; no Supabase client here.
import { announceSave } from "@/lib/auth/tab-signal";
import { SIGNED_OUT_EVENT } from "@/lib/signedOut";
import { profileSaved } from "@/lib/pageCache";
import {
  DEFAULT_PROFILE, SaveError, UniqueViolation,
  type CollectionName, type Collections, type Insert, type Patch, type Profile, type Repo, type Table,
} from "./types";

type Fetch = typeof fetch;
const NAMES: CollectionName[] = ["presets", "dashboards", "watchlist", "alert_rules", "alert_events", "journal"];

/** Network errors of writes, for components/auth/SaveFailed.tsx. */
export const unsaved = new WeakSet<object>();

/** 401 on a write: the sign-in ended while the page was open. No retry can work, so SaveFailed offers Log in, whichever button it was. */
export class SignedOut extends SaveError {}
export { SIGNED_OUT_EVENT };

/** 403 with { upgrade: true }: the plan's quota is used up (server-enforced). */
export class QuotaExceeded extends SaveError {
  readonly code = "quota_exceeded";
}

/** The queue's own catch marks `p` as handled, so a caller that ignores a failed save would hide it: a fresh promise lets SaveFailed say so. */
const unhandled = <T>(p: Promise<T>): Promise<T> => p.then((v) => v);

/** The same values, whatever order the server listed them in. */
const same = (a: object, b: object): boolean => {
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && (x[k] === y[k] || JSON.stringify(x[k]) === JSON.stringify(y[k])));
};

/** The unanswered writes to one row: `row` is what the server last confirmed. */
type RowWrites = { row: object | null; pending: object[]; open: number; queue: Promise<unknown> };

export class SupabaseRepo implements Repo {
  private data = new Map<CollectionName, unknown[]>();
  private profileRow: Profile = DEFAULT_PROFILE;
  private listeners = new Set<() => void>();

  constructor(private base = "/api/data", private fetcher: Fetch = (...a) => fetch(...a), private steady: Fetch = fetcher) {}

  /** Load everything once (one request). */
  async load(): Promise<this> {
    const all = (await this.call("GET", "")) as Record<string, unknown> & { profile: Profile };
    for (const n of NAMES) this.data.set(n, (all[n] as unknown[]) ?? []);
    this.confirmed = { ...DEFAULT_PROFILE, ...all.profile };
    this.profileRow = this.confirmed;
    this.recompute();
    this.emit();
    return this;
  }

  private saves = { open: 0, n: 0 };   // unanswered saves, and how many there have been: refresh() must never put an older answer over one
  private saving<R>(run: () => Promise<R>): Promise<R> {
    this.saves.open++; this.saves.n++;
    return run().finally(() => { this.saves.open--; });
  }

  /** The account again, behind what is on screen, for a page someone comes back to: a bet added on the computer, or an alert that went off
   *  meanwhile, showed on the phone only after a reload (Dec 25). A save made while it was asked wins, and it asks once more; a failure changes
   *  nothing. Rows that did not change stay the same objects, so an open "Edit bet" keeps what was typed. */
  async refresh(tries = 3, waitMs = 2_000): Promise<boolean> {
    for (let i = 0; i < tries; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, waitMs));
      if (this.saves.open > 0) continue;
      const n = this.saves.n;
      const all = (await this.call("GET", "").catch(() => null)) as (Record<string, unknown> & { profile?: Profile }) | null;
      if (!all?.profile) return false;
      if (this.saves.n !== n) continue;
      let changed = false;
      for (const name of NAMES) {
        const had = this.snapshot(name) as { id: string }[];
        const was = new Map(had.map((r) => [r.id, r]));
        const now = ((all[name] as { id: string }[]) ?? []).map((r) => { const old = was.get(r.id); return old && same(old, r) ? old : r; });
        if (now.length === had.length && now.every((r, k) => r === had[k])) continue;
        this.data.set(name, now);
        changed = true;
      }
      const profile = { ...DEFAULT_PROFILE, ...all.profile };
      if (!same(profile, this.profileRow)) { this.confirmed = profile; this.recompute(); changed = true; }
      if (changed) this.emit();
      return true;
    }
    return false;
  }

  /** `steady` asks again when no answer comes, and ends (lib/ask.ts): a save lost on the way showed as saved, and nobody was told it wasn't (Dec 24).
   *  Safe to send twice: changes and deletes by nature, a new row because it names its own id (the server gives back the one it has).
   *  An alert event gets its id from the database, so it goes once. */
  private async call(method: string, path: string, body?: unknown): Promise<unknown> {
    const again = !(method === "POST" && path === "/alert_events");
    const text = body === undefined ? undefined : JSON.stringify(body);
    const res = await (again ? this.steady : this.fetcher)(this.base + path, {
      method, credentials: "same-origin",
      headers: text === undefined ? undefined : { "Content-Type": "application/json" },
      body: text,
      // A row's change already shows as saved: leaving the page must not cancel it (browsers cap these at 64 KB). Never the profile: a topic save
      // that outlived the page landed after flushProfile's final list and undid it.
      ...(method !== "GET" && path !== "/profile" && (text?.length ?? 0) < 10_000 ? { keepalive: true } : {}),
    }).catch((e: unknown) => { if (method !== "GET") unsaved.add(e as object); throw e; });   // the same error: the topic saver retries a TypeError
    if (method !== "GET" && res.ok) announceSave();   // this browser's other tabs read the account again
    if (res.status === 204) return null;
    const json = await res.json().catch(() => null);
    if (res.status === 409) throw new UniqueViolation(path.split("/")[1] ?? "row");
    if (res.status === 403 && json?.upgrade) throw new QuotaExceeded(json.error ?? "Plan limit reached");
    if (res.status === 401 && method !== "GET") {
      if (typeof window !== "undefined") window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
      throw new SignedOut(json?.error ?? "Sign in first");
    }
    if (!res.ok) throw new (method === "GET" ? Error : SaveError)(json?.error ?? `HTTP ${res.status}`);
    return json;
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => { this.listeners.delete(cb); };
  };
  private emit() { for (const cb of this.listeners) cb(); }

  snapshot<K extends CollectionName>(name: K): Collections[K][] {
    let v = this.data.get(name);
    if (!v) this.data.set(name, (v = []));
    return v as Collections[K][];
  }
  profileSnapshot(): Profile { return this.profileRow; }

  private set(name: CollectionName, rows: unknown[]) { this.data.set(name, rows); this.emit(); }

  private table<K extends CollectionName>(name: K): Table<Collections[K]> {
    type T = Collections[K];
    const rows = () => this.snapshot(name) as T[];
    return {
      list: async () => rows(),
      get: async (id) => rows().find((r) => r.id === id) ?? null,
      insert: async (input: Insert<T>) => {
        return this.saving(async () => {
          const row = (await this.call("POST", `/${name}`, name === "alert_events" ? input : { id: crypto.randomUUID(), ...input })) as T;
          this.set(name, [...rows(), row]);
          return row;
        });
      },
      // A change or a delete shows on the tap, not after the round trip, and comes back if the server refuses it. Writes to one row go out
      // one at a time in the order made; what shows is the last row the server confirmed with the unanswered changes laid over it.
      update: (id, patch: Patch<T>) => {
        const w = this.writes(name, id);
        w.pending.push(patch);
        this.show(name, id, w);
        return this.inOrder(name, id, w, async () => {
          try {
            const row = (await this.call("PATCH", `/${name}/${encodeURIComponent(id)}`, patch)) as T | null;
            if (row) w.row = row;
            return row;
          } finally {
            w.pending = w.pending.filter((x) => x !== patch);   // answered, either way
            this.show(name, id, w);
          }
        });
      },
      remove: (id) => {
        const w = this.writes(name, id);
        const at = rows().findIndex((r) => r.id === id);
        if (at >= 0) this.set(name, rows().filter((r) => r.id !== id));
        return this.inOrder(name, id, w, async () => {
          try { await this.call("DELETE", `/${name}/${encodeURIComponent(id)}`); }
          catch (e) {
            if (at >= 0 && w.row && !rows().some((r) => r.id === id)) {
              const back = [...rows()];
              back.splice(at, 0, w.row as T);
              this.set(name, back);
              this.show(name, id, w);
            }
            throw e;
          }
        });
      },
    };
  }

  private rowWrites = new Map<string, RowWrites>();
  private writes(name: CollectionName, id: string): RowWrites {
    const key = `${name}/${id}`;
    let w = this.rowWrites.get(key);
    if (!w) this.rowWrites.set(key, (w = { row: (this.snapshot(name) as { id: string }[]).find((r) => r.id === id) ?? null, pending: [], open: 0, queue: Promise.resolve() }));
    return w;
  }
  private show(name: CollectionName, id: string, w: RowWrites) {
    const rows = this.snapshot(name) as { id: string }[];
    if (!w.row || !rows.some((r) => r.id === id)) return;
    const row = w.pending.reduce<object>((r, p) => ({ ...r, ...p }), w.row);
    this.set(name, rows.map((r) => (r.id === id ? row : r)));
  }
  private inOrder<R>(name: CollectionName, id: string, w: RowWrites, run: () => Promise<R>): Promise<R> {
    w.open++;
    const result = this.saving(() => w.queue.then(run)).finally(() => { if (--w.open === 0) this.rowWrites.delete(`${name}/${id}`); });
    w.queue = result.then(() => undefined, () => undefined);
    return unhandled(result);
  }

  presets = this.table("presets");
  dashboards = this.table("dashboards");
  watchlist = this.table("watchlist");
  alert_rules = this.table("alert_rules");
  alert_events = this.table("alert_events");
  journal = this.table("journal");

  // Profile writes are optimistic and ordered (T-wt2j). The snapshot every reader sees (the topic picker, the filter bar) is the
  // last server-confirmed profile with the not-yet-answered patches laid over it, so it changes the moment a patch is made, not
  // after a 150-400 ms round trip. Patches go to the server one at a time in the order made, so a slow earlier answer can't
  // overwrite a later one (and the me_topics cookie, set by each answer, ends on the final list). A failed patch drops out of
  // the overlay (the snapshot rolls back to the confirmed profile) and the queue carries on.
  private confirmed: Profile | null = null;
  private pending: Partial<Profile>[] = [];
  private profileQueue: Promise<unknown> = Promise.resolve();
  private recompute() { this.profileRow = this.pending.reduce<Profile>((p, q) => ({ ...p, ...q }), this.confirmed ?? this.profileRow); }

  /** The page is being left (pagehide): send this profile change once, with keepalive so it survives the navigation. Not queued, not
   *  awaited; the full-list saves still queued or in flight are idempotent, so they can land before or after it. */
  flushProfile(p: Partial<Profile>): void {
    try { void this.fetcher(this.base + "/profile", { method: "PATCH", keepalive: true, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) }).catch(() => {}); } catch { /* best effort */ }
  }

  profile = {
    get: async () => this.profileRow,
    patch: (p: Partial<Profile>): Promise<Profile> => {
      this.confirmed ??= this.profileRow;
      this.pending.push(p);
      this.recompute();
      this.emit();
      const run = async (): Promise<Profile> => {
        try {
          this.confirmed = (await this.call("PATCH", "/profile", p)) as Profile;
          profileSaved();
          return this.confirmed;
        } finally {
          this.pending = this.pending.filter((x) => x !== p);   // answered, either way
          this.recompute();
          this.emit();
        }
      };
      const result = this.saving(() => this.profileQueue.then(run, run));
      this.profileQueue = result.catch(() => undefined);
      return unhandled(result);
    },
  };
}
