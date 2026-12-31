// A shared bet's link came up in a chat as "Ravens vs. Bengals" (Dec 31): never which team. The link carries the side, and the title, the picture and
// the sign-up page name that bet. Only the link's side: nothing here says which one Kismet lists.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { onSide, otherOutcome, TEASER_LINE, type Teaser } from "@/lib/teaser";

const t = (title: string, first: string, game = title, price: number | null = 0.61): Teaser => ({ kind: "market", id: "1", title, category: "Sports", closes_at: null, price, price_outcome: first, game });

describe("a link that carries a side names the bet", () => {
  it.each([
    ["Ravens vs. Bengals", "Ravens", undefined, "Ravens to beat Bengals", "Bengals to beat Ravens"],
    ["Spread: Ravens (-3.5)", "Ravens", "Ravens vs. Bengals", /^Ravens to win by 4 or more/, /^Bengals to win, or lose by 3/],
    ["Clippers vs. Cavaliers: O/U 245.5", "Over", "Clippers vs. Cavaliers", /over 245\.5|246 or more/i, /under 245\.5|245 or fewer/i],
  ])("%s", (q, first, game, a, b) => {
    const x = t(q, first, game);
    const same = (got: string, want: string | RegExp) => (typeof want === "string" ? expect(got).toBe(want) : expect(got).toMatch(want));
    same(onSide(x, 0).title, a);
    same(onSide(x, 1).title, b);
  });
  it("shows the market's price for that side", () => {
    expect(onSide(t("Ravens vs. Bengals", "Ravens"), 1)).toMatchObject({ price_outcome: "Bengals", price: 0.39 });
    expect(onSide(t("Ravens vs. Bengals", "Ravens"), 0)).toMatchObject({ price_outcome: "Ravens", price: 0.61 });
  });
  it("a link without a side, or a side whose name can't be told, keeps the question", () => {
    const x = t("Ravens vs. Bengals", "Ravens"), odd = t("Game Handicap: JDG (-2.5) vs eStar Pro (+2.5)", "JD");
    expect(onSide(x, null)).toBe(x);
    expect(otherOutcome(odd.title, odd.game!, "JD")).toBeUndefined();
    expect(onSide(odd, 1)).toBe(odd);
  });
  it("says nothing about a verdict: most bets have none", () => expect(TEASER_LINE).not.toMatch(/verdict/i));
});
