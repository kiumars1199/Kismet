// Jan 1: "over 30 points" on Check a bet began with "10 or more points". The 30 was taken for a price, as in "lakers 60", and dropped before the nearest lines were looked for.
import { expect, it, vi } from "vitest";
import { lineTyped } from "@/lib/filters/nearLines";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));

it("a number beside over, under or a stat is a line; beside a name alone it is a price", () => {
  for (const q of ["over 30 points", "threes under 3", "saquon 90 yards", "norway over 5"]) expect(lineTyped(q), q).toBe(true);
  for (const q of ["lakers 60", "spurs +150", "overtime 60"]) expect(lineTyped(q), q).toBe(false);
});
it("the route answers with the nearest line", async () => {
  const { GET } = await import("@/app/api/check/search/route");
  const ask = async (q: string) => ((await (await GET(new Request(`https://x.test/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`))).json()) as { markets: { question: string }[] }).markets.map((m) => m.question);
  // every row is a total beside the number: none of the other goals bets these words hold ("over goals")
  const rows = await ask("denmark norway over 6 goals");
  expect(rows[0]).toMatch(/: 5 or more goals/);
  for (const r of rows) expect(Number(/(\d+) or more/.exec(r)?.[1]), r).toBeGreaterThanOrEqual(5);
});
