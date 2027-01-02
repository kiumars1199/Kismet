// Dec 26: the "first visit to Best bets" stamp is written once per account, but the database was asked to write it on every render of that
// page, and the bottom tabs load that page behind every other one: a database write for every page a signed-in visitor opened.
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ writes: [] as { id: string; at: string }[], result: { error: null as null | { message: string } }, throws: false, admin: true, later: [] as (() => Promise<void>)[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => void h.later.push(fn) }));
vi.mock("@/lib/auth/server", () => ({
  adminEnabled: () => h.admin,
  supabaseAdmin: () => ({ from: () => ({ update: (row: { first_bets_at: string }) => ({ eq: (_c: string, id: string) => ({ is: async () => { if (h.throws) throw new Error("fetch failed"); h.writes.push({ id, at: row.first_bets_at }); return h.result; } }) }) }) }),
}));
const { markFirstBetsVisit, _forgetAsked } = await import("@/lib/activation");
const settle = async () => { for (const fn of h.later.splice(0)) await fn(); };
beforeEach(() => { _forgetAsked(); Object.assign(h, { writes: [], result: { error: null }, throws: false, admin: true, later: [] }); });

it("ten page loads by one account: the database is asked once", async () => {
  for (let i = 0; i < 10; i++) { markFirstBetsVisit("u1", new Date("2026-12-26T10:00:00Z")); await settle(); }
  expect(h.writes).toEqual([{ id: "u1", at: "2026-12-26T10:00:00.000Z" }]);
});
it("each account is still asked for", async () => {
  for (const id of ["u1", "u2", "u1", "u3", "u2"]) markFirstBetsVisit(id);
  await settle();
  expect(h.writes.map((w) => w.id)).toEqual(["u1", "u2", "u3"]);
});
it.each([
  ["the database refuses it (the column is not there yet)", () => { h.result = { error: { message: "column does not exist" } }; }, 2],   // the refused ask, then one that is taken
  ["the database does not answer", () => { h.throws = true; }, 1],
] as const)("%s: the next visit asks again, as before, and then no more", async (_n, fail, asks) => {
  fail();
  markFirstBetsVisit("u1"); await settle();
  h.result = { error: null }; h.throws = false;
  markFirstBetsVisit("u1"); await settle();
  markFirstBetsVisit("u1"); await settle();
  expect(h.writes).toHaveLength(asks);
});
it("no admin access: nothing is asked, and nothing is remembered", async () => {
  h.admin = false;
  markFirstBetsVisit("u1"); await settle();
  h.admin = true;
  markFirstBetsVisit("u1"); await settle();
  expect(h.writes).toHaveLength(1);
});
it("never throws into the page", () => {
  h.throws = true;
  expect(() => markFirstBetsVisit("u1")).not.toThrow();
});
