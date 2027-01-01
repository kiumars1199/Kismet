// Dec 30: "lakers tonight" on Check a bet, in the header and in My bets said "No open bets match those words", with their game open for tomorrow.
import { expect, it, vi } from "vitest";
import { anyDay, withoutDay } from "@/lib/check/without-day";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));

it("the day goes, the name stays", () => {
  expect(withoutDay("lakers tonight")).toBe("lakers");
  expect(withoutDay("tomorrow chiefs bills")).toBe("chiefs bills");
  expect(withoutDay("lakers tomorrow 7pm")).toBe("lakers");
  for (const q of ["lakers", "nba tonight", "tonight", "nfl week 18"]) expect(withoutDay(q), q).toBeUndefined();
});
it("the route finds the team's next bet", async () => {
  const { GET } = await import("@/app/api/check/search/route");
  const ask = async (q: string) => ((await (await GET(new Request(`https://x.test/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`))).json()) as { markets: { question: string }[] }).markets.map((m) => m.question);
  const named = await ask("barcelona");
  expect(named.length).toBeGreaterThan(0);
  expect(await ask("barcelona tonight")).toEqual(named);
});

it("a sport with no game that day: the sport alone is offered, not listed", async () => {
  expect(anyDay("nfl tonight")).toBe("nfl");
  for (const q of ["nfl", "tonight", "lakers"]) expect(anyDay(q), q).toBeUndefined();
  const { GET } = await import("@/app/api/check/search/route");
  const ask = async (q: string) => (await (await GET(new Request(`https://x.test/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`))).json()) as { markets: unknown[]; any_day?: string };
  const far = await ask("soccer in 1 minute");
  expect(far).toEqual({ markets: [], any_day: "soccer" });
  expect((await ask("soccer")).any_day).toBeUndefined();
  expect(await ask("zzqqxx tonight")).toEqual({ markets: [] });
});
