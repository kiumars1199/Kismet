// Dec 23: one imported bet with an id no market can have made /api/settle refuse the whole list, so no bet on My bets got its result.
import { expect, it, vi } from "vitest";
const asked = vi.fn(async (_id: string) => ({ resolved: true, winner_side_index: 0, closing_prices: [null, null] }));
vi.mock("@/lib/settle", () => ({ settleOne: asked, settleTogether: async () => new Set() }));
const { POST } = await import("@/app/api/settle/route");
const ask = (ids: unknown[]) => POST(new Request("http://t/api/settle", { method: "POST", headers: { origin: "http://t", host: "t", "content-type": "application/json" }, body: JSON.stringify({ ids }) }));

it("leaves odd ids out, never sends them on, and answers for the rest", async () => {
  const res = await ask(["kalshi:KXNFLGAME-26DEC23-KC", "my bet #1", "../../etc", "kalshi:../x", "123"]);
  expect(res.status).toBe(200);
  expect(Object.keys(await res.json())).toEqual(["123", "kalshi:KXNFLGAME-26DEC23-KC"]);
  expect(asked.mock.calls.map(([id]) => id)).toEqual(["kalshi:KXNFLGAME-26DEC23-KC", "123"]);
  expect((await ask([1])).status).toBe(400);
});
