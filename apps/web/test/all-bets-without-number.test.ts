// Jan 2: "henry 2 tds" and "bills playoffs" found bets in Check a bet and nothing on All bets.
import { expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));

const ask = async (q: string) => { const { GET } = await import("@/app/api/markets/route"); return (await (await GET(new Request(`http://test/api/markets?q=${encodeURIComponent(q)}`))).json()) as MarketsResponse; };

it("the words without the number or playoffs, and it says so", async () => {
  const team = await ask("chiefs");
  expect(team.total).toBeGreaterThan(0);
  for (const q of ["chiefs playoffs", "chiefs $7"]) {
    const got = await ask(q);
    expect(got.total, q).toBe(team.total);
    expect(got.search?.relaxed, q).toBe(`No bet in this list matches “${q}” right now. Showing “chiefs” instead.`);
  }
  expect((await ask("zzqqxx playoffs")).total).toBe(0);
});
