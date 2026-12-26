// Dec 23: the account loaded oldest first and the database stops at 1,000 rows, so the newest bets and alerts were left out;
// and a list that couldn't be read came back empty ("no bets yet").
import { expect, it, vi } from "vitest";
import { readPages } from "@/lib/pages";

type R = Record<string, unknown>;
const tables: Record<string, R[]> = {};
let broken = "";
const from = (t: string) => {
  let slice = [0, 999], desc = false;
  const run = () => {
    if (t === broken) return { data: null, error: { message: "timeout" } };
    const rows = [...(tables[t] ?? [])];
    if (desc) rows.reverse();   // stored oldest first
    return { data: rows.slice(slice[0], Math.min(slice[1]!, slice[0]! + 999) + 1), error: null };
  };
  const b = {
    select: () => b, range: (x: number, y: number) => { slice = [x, y]; return b; },
    order: (_k: string, o?: { ascending?: boolean }) => { desc = o?.ascending === false; return b; },
    maybeSingle: async () => (t === broken ? run() : { data: null, error: null }),
    then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
  };
  return b;
};
vi.mock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), authEnabled: () => true,
  supabaseServer: async () => ({ from, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }), getSession: async () => ({ data: { session: null } }) } }) }));
const { GET } = await import("@/app/api/data/route");
const load = () => GET(new Request("http://t/api/data"));

it("loads every bet and the newest 500 alerts (Dec 26, test/account-load.test.ts), oldest first, with the newest there", async () => {
  tables.journal = Array.from({ length: 2300 }, (_, i) => ({ id: `j${i}`, user_id: "u1" }));
  tables.alert_events = Array.from({ length: 1000 }, (_, i) => ({ id: i, user_id: "u1" }));
  const all = await (await load()).json() as { journal: R[]; alert_events: R[] };
  expect(all.journal).toHaveLength(2300);
  expect([all.journal[0]!.id, all.journal.at(-1)!.id]).toEqual(["j0", "j2299"]);
  expect([all.alert_events.length, all.alert_events.at(-1)!.id]).toEqual([500, "999"]);
});

it("a list or profile that can't be read is an error, never an empty account", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (broken of ["journal", "profiles"]) expect((await load()).status, broken).toBe(503);
  broken = "";
  expect((await load()).status).toBe(200);
});

it("stops at maxPages", async () => {
  const page = vi.fn(async (a: number, b: number) => ({ data: Array.from({ length: b - a + 1 }, (_, i) => a + i), error: null }));
  expect(await readPages(page, "x", 2)).toHaveLength(2000);
  expect(page).toHaveBeenCalledTimes(2);
});
