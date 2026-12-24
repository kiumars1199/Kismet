// The search route (Dec 24): two characters with no letter or digit in them ("🏀🏀🏀", "!!!") used to pass and return the first bets of the
// whole list. They are refused like a one-letter search, which every caller already shows as "at least 2 letters" or as no results.
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/check/search/route";

const get = (q: string) => GET(new Request(`http://localhost/api/check/search?q=${encodeURIComponent(q)}`));

describe("GET /api/check/search", () => {
  it.each(["🏀🏀🏀", "!!!", "...", "??", "---", "a!", "🏀 a"])("%s: refused, no bets", async (q) => {
    const r = await get(q);
    expect(r.status).toBe(400);
    expect((await r.json()).markets).toBeUndefined();
  });
  it.each(["ny", "49", "o/u", "🏀 lakers"])("%s: searched", async (q) => {
    expect((await get(q)).status).toBe(200);
  });
});
