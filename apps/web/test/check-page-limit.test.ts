// /check?m=<id>: the page asks the day's counter first and loads the store only when the free check is used up (a cold server took 3.4 s, Dec 23).
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ limited: false as boolean | null, awaited: 0, deferred: [] as (() => Promise<void>)[], open: true }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: (f: () => Promise<void>) => { h.deferred.push(f); } }));
const who = vi.hoisted(() => ({ auth: true, user: null as { id: string } | null }));
vi.mock("@/lib/auth/server", () => ({ getMe: async () => ({ tier: "free", user: who.user }), authEnabled: () => who.auth }));
vi.mock("@/lib/check/limit", () => ({ checkWouldLimit: async () => h.limited }));
vi.mock("@/lib/check/open", () => ({ isOpenIn: () => h.open }));
vi.mock("@/lib/data/store", () => ({ getStoreFor: async () => { h.awaited++; return { byId: new Map([["m1", { id: "m1", sides: [{ side_index: 0 }, { side_index: 1 }] }]]), flagsById: new Map() }; } }));
vi.mock("@/components/check/CheckClient", () => ({ CheckClient: () => null }));

const { default: Page } = await import("@/app/check/page");
/** The `limitedNow` the page hands to CheckClient. */
const find = (n: unknown): boolean | undefined => {
  if (Array.isArray(n)) return n.map(find).find((x) => x !== undefined);
  const props = (n as ReactElement<{ limitedNow?: boolean; children?: unknown }> | null)?.props;
  return props ? (props.limitedNow ?? find(props.children)) : undefined;
};
const limitedNow = async (sp: Record<string, string>) => find(await Page({ searchParams: Promise.resolve(sp) }));
/** The `limitedOut` beside it: the card is for a signed-out visitor, known from its first paint (review, Jan 1). */
const findOut = (n: unknown): boolean | undefined => {
  if (Array.isArray(n)) { for (const c of n) { const v = findOut(c); if (v !== undefined) return v; } return undefined; }
  const props = (n as ReactElement<{ limitedOut?: boolean; children?: unknown }> | null)?.props;
  return props ? (props.limitedOut ?? findOut(props.children)) : undefined;
};
const limitedOut = async (sp: Record<string, string>) => findOut(await Page({ searchParams: Promise.resolve(sp) }));

beforeEach(() => { h.limited = false; h.awaited = 0; h.deferred.length = 0; h.open = true; });

describe("/check?m=: the limit state in the first HTML", () => {
  it("check not used (or the counter can't say): no limit card, the store is left for after the page", async () => {
    for (const v of [false, null]) {
      h.limited = v; h.deferred.length = 0; h.awaited = 0;
      expect(await limitedNow({ m: "m1", side: "0" })).toBe(false);
      expect(h.awaited).toBe(0);
      expect(h.deferred).toHaveLength(1);
      await h.deferred[0]!();
      expect(h.awaited).toBe(1);
    }
  });
  it("check used up: the limit card, but only for a bet the API would refuse for the limit", async () => {
    h.limited = true;
    expect(await limitedNow({ m: "m1", side: "1" })).toBe(true);
    expect(await limitedNow({ m: "gone" })).toBe(false);
    h.open = false;
    expect(await limitedNow({ m: "m1" })).toBe(false);
  });
  it("whose card it is, known with the card: signed out only with sign-in on and nobody signed in", async () => {
    h.limited = true;
    expect(await limitedOut({ m: "m1" })).toBe(true);
    who.user = { id: "u1" };
    expect(await limitedNow({ m: "m1" })).toBe(true);
    expect(await limitedOut({ m: "m1" })).toBe(false);
    who.user = null; who.auth = false;   // the demo: no accounts to offer
    expect(await limitedOut({ m: "m1" })).toBe(false);
    who.auth = true; h.limited = false;
    expect(await limitedOut({ m: "m1" })).toBe(false);
  });
  it("no bet in the link: neither is asked", async () => {
    h.limited = true;
    expect(await limitedNow({})).toBe(false);
    expect(h.awaited + h.deferred.length).toBe(0);
  });
});
