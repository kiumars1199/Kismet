// Jan 2: "bitcoin above 100k" in Check a bet offered $54,000 with $75,000 open. Only the first 200 rows were looked at, each bet on its likelier side.
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { buildStore } from "@/lib/data/store";
import type { StoreMarket } from "@/lib/types";

const read = (f: string) => JSON.parse(readFileSync(`test/fixtures/${f}.json`, "utf8"));
const file = read("markets"), base = file.markets[0];
const bet = (n: number): StoreMarket => {
  const ask = Math.max(0.01, 1 - n / 260), m = { ...base, id: `p${n}`, event_id: `e${n % 9}`, slug: `p${n}`, niche: "bitcoin", category: "crypto", tags: ["ends-dec-31-2026", "bitcoin", "yearly", "hit-price", "crypto-prices", "crypto", "earn-4"], event: "Bitcoin price", market_type: "yes/no",
    question: `Will Bitcoin reach $${(50_000 + n * 100).toLocaleString("en-US")} in January?`, closes_at: file.meta.scanned_at + 72000, hours_to_close: 20,
    sides: base.sides.map((s: object, i: number) => ({ ...s, outcome: ["Yes", "No"][i], ask: i ? 1 - ask : ask, win_prob: i ? 1 - ask : ask })) };
  return { ...m, best: m.sides[1] };
};
const list = Array.from({ length: 251 }, (_, n) => bet(n));
vi.useFakeTimers({ now: file.meta.scanned_at * 1000, toFake: ["Date"] });
const store = buildStore({ markets: { ...file, markets: list }, flags: { meta: file.meta, flags: [] }, model: read("model"), backtest: read("backtest") } as never);
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
vi.mock("@/lib/data/store", async (real) => ({ ...(await real<object>()), getStoreFor: async () => store }));

it("the nearest of every bet, on the side typed", async () => {
  const { GET } = await import("@/app/api/check/search/route");
  const ask = async (q: string) => ((await (await GET(new Request(`https://x.test/api/check/search?q=${encodeURIComponent(q)}&kalshi=1`))).json()) as { markets: { id: string; side_index: number }[] }).markets;
  expect((await ask("bitcoin above 100k")).map((m) => `${m.id} ${m.side_index}`)).toEqual(["p250 0", "p249 0", "p248 0", "p247 0"]);
  expect((await ask("bitcoin below 40k"))[0]).toMatchObject({ id: "p0", side_index: 1 });
});
