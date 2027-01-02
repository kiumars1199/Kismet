// @vitest-environment jsdom
// Dec 22: a star tapped before the account's store was picked went to the browser's store and was missing from My list.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocalRepo } from "./local";

const row = { market_id: "m1", side_index: 0 as const, note: null, target_price: null, snapshot: null };
beforeEach(() => { vi.resetModules(); vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "false"); localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("a write made before the store is picked lands in the account, not the browser", async () => {
  const { getRepo, getLocalRepo, setRepo } = await import("./index");
  const saved: unknown[] = [];
  const account = new LocalRepo();
  account.watchlist = { ...account.watchlist, insert: async (r: never) => { saved.push(r); return r; } } as never;
  const tap = getRepo().watchlist.insert(row);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(saved).toEqual([]);
  setRepo(account);
  await tap;
  expect(saved).toEqual([row]);
  expect(getLocalRepo().snapshot("watchlist")).toEqual([]);
});
it("no account after 15 s: the write fails, so the button can say so", async () => {
  const { getRepo, getLocalRepo } = await import("./index");
  const tap = getRepo().watchlist.insert(row).then(() => "saved", (e: Error) => e.message);
  await vi.advanceTimersByTimeAsync(15_001);
  expect(await tap).toContain("hasn't loaded");
  expect(getLocalRepo().snapshot("watchlist")).toEqual([]);
});
