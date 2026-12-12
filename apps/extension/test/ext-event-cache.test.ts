// Audit, Dec 12: the event cache kept every slug forever (the TTL was only checked on read), so a long session could fill
// chrome.storage.session's quota and break sign-in. Expired entries are dropped before a write; a failed write loses only the cache.
import { beforeAll, expect, it } from "vitest";

const session: Record<string, unknown> = {};
let failSet = false;
let internal: (msg: unknown, sender: unknown, reply: (r: unknown) => void) => boolean;

beforeAll(async () => {
  (globalThis as any).chrome = {
    runtime: {
      id: "me", getManifest: () => ({ version: "0" }), getURL: (p: string) => `chrome-extension://me/${p}`,
      onMessageExternal: { addListener: () => {} }, onMessage: { addListener: (f: typeof internal) => { internal = f; } },
    },
    storage: {
      local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
      session: {
        get: async (k: string | null) => (k === null ? { ...session } : { [k]: session[k] }),
        set: async (o: Record<string, unknown>) => { if (failSet) throw new Error("QUOTA_BYTES quota exceeded"); Object.assign(session, o); },
        remove: async (k: string | string[]) => { for (const x of [k].flat()) delete session[x]; },
      },
      onChanged: { addListener: () => {} },
    },
    sidePanel: { open: async () => {} },
  };
  (globalThis as any).fetch = async (u: string) =>
    String(u).includes("/api/events/by-slug/")
      ? { ok: true, status: 200, json: async () => ({ event: "E", markets: [], flags: [] }) }
      : { ok: false, status: 401, json: async () => ({}) };
  await import("../src/background");
});

const event = (slug: string) => new Promise<any>((resolve) => internal({ type: "event", slug }, { id: "me" }, resolve));

it("drops expired entries before writing a new one", async () => {
  session["ev:old"] = { at: 0, data: null };
  session["ev:fresh"] = { at: Date.now(), data: null };
  expect(await event("new")).toMatchObject({ event: "E" });
  expect(session["ev:old"]).toBeUndefined();
  expect(session["ev:fresh"]).toBeDefined();
  expect(session["ev:new"]).toBeDefined();
});

it("a full session store still answers (the cache write fails quietly)", async () => {
  failSet = true;
  expect(await event("other")).toMatchObject({ event: "E" });
  failSet = false;
});
