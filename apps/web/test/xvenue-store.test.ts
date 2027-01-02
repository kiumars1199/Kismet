// M3 review round 2: the web shows Kalshi's price for a matched bet only while KALSHI_DATA_PERMISSION=true on the web too, and only with a
// kalshi.com market link (lib/data/store.ts withoutXvenue).
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
import { withoutXvenue } from "@/lib/data/store";
import type { Market } from "@/lib/types";

const x = (url = "https://kalshi.com/markets/kxnbagame") => ({ venue: "kalshi" as const, ticker: "K", ask: 0.5, fee: 0.01, mult: 1.96, url, at: 1 });
const mk = (...xs: (ReturnType<typeof x> | undefined)[]) => ({ id: "1", sides: xs.map((xv, i) => ({ side_index: i, ...(xv ? { xvenue: xv } : {}) })) }) as unknown as Market;

describe("withoutXvenue", () => {
  it("drops every Kalshi quote while the web's permission is off", () => {
    expect(withoutXvenue(mk(x(), x()), false).sides.every((s) => !s.xvenue)).toBe(true);
  });
  it("keeps good quotes when on, drops one whose link is not a kalshi.com market page", () => {
    const out = withoutXvenue(mk(x(), x("https://kalshi.com/markets/")), true);
    expect(out.sides[0].xvenue).toBeDefined();
    expect(out.sides[1].xvenue).toBeUndefined();
  });
  it("returns the same object when there is nothing to drop", () => {
    const m = mk(x(), undefined);
    expect(withoutXvenue(m, true)).toBe(m);
  });
});
