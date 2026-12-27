// Odds typed after a name (Dec 27): "lakers 60", "spurs +150" and "lakers 0.61" found nothing, each number read as a word the bet's title
// must hold, while "lakers 60%" found the bet. When a search finds nothing, it is tried once more without the odds.
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/check/search/route";
import { withoutOdds } from "@/lib/check/typed-odds";

describe("withoutOdds", () => {
  it.each([
    ["lakers 60", "lakers"], ["lakers 60c", "lakers"], ["lakers 61¢", "lakers"], ["spurs +150", "spurs"], ["celtics -110", "celtics"],
    ["celtics −110", "celtics"], ["lakers 0.61", "lakers"], ["lakers .61", "lakers"], ["60 lakers", "lakers"], ["super bowl 60", "super bowl"],
    ["lakers  at   55", "lakers at"], ["chiefs +120 broncos", "chiefs broncos"],
    // a stake, a payout, the site's name
    ["lakers $10", "lakers"], ["$25 on the lakers", "on the lakers"], ["10 dollars on lakers", "on lakers"], ["lakers 20 bucks", "lakers"],
    ["lakers 2x", "lakers"], ["lakers 1.5x", "lakers"], ["kalshi lakers", "lakers"], ["Lakers Kalshi", "Lakers"], ["polymarket election", "election"],
    ["btc $95", "btc"],
  ])("%s → %s", (q, rest) => expect(withoutOdds(q)).toBe(rest));
  // not odds: part of a name, a line, a year, a price; and nothing to search for once they are gone
  it.each(["lakers", "76ers", "49ers nfl", "lakers over 220.5", "president 2028", "bitcoin 92,000", "bitcoin 92000", "bitcoin $92,000", "btc $92.5k", "nba 55%", "60", "+150", "55 60", "a 60", "ufc 300", "kalshi", "$10", "2x", "xbox"])(
    "%s: left as typed", (q) => expect(withoutOdds(q)).toBeUndefined());
});

const hits = async (q: string) => {
  const r = await GET(new Request(`http://localhost/api/check/search?q=${encodeURIComponent(q)}`));
  expect(r.status).toBe(200);
  return ((await r.json()) as { markets: { id: string; question: string }[] }).markets;
};

describe("GET /api/check/search with odds typed in", () => {
  it.each(["texans", "celtics"])("%s: odds after the name find what the name alone finds", async (name) => {
    const plain = await hits(name);
    expect(plain.length).toBeGreaterThan(0);
    // no title in the sample data holds these, and no bet about the team pays 100x: the search as typed finds nothing
    for (const odds of ["97", "0.03", ".03", "+9900", "$10", "99x", "kalshi"]) expect((await hits(`${name} ${odds}`)).map((m) => m.id), `${name} ${odds}`).toEqual(plain.map((m) => m.id));
  });
  it("a number the title does hold is matched as typed, not dropped", async () => {
    const typed = await hits("texans 34");   // "Texans to score 34 or fewer points"
    expect(typed).toHaveLength(1);
    expect(typed[0]!.question).toContain("34");
    expect((await hits("texans")).length).toBeGreaterThan(1);
  });
  it("the parlay checker's search (kalshi=first) is left as it was", async () => {
    const r = await GET(new Request("http://localhost/api/check/search?q=texans%2097&kalshi=first"));
    expect(((await r.json()) as { markets: unknown[] }).markets).toEqual([]);
  });
  it("odds beside only filler words find nothing: the filler words alone find nothing either", async () => {
    expect(await hits("who will win 0.03")).toEqual([]);
    expect(await hits("who will win")).toEqual([]);
  });
});
