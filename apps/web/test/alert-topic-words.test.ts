// Dec 31: alerts and the weekly email began with our own code for the topic, in capitals ("CFB", "NCAAB", "OTHER · US real GDP growth", "NFL · NFL MVP"), a price
// move said the new price twice, and a side nobody sells said "Pays — · Kalshi price: 100%".
import { expect, test } from "vitest";
import { message, title } from "@/lib/alerts";
import type { Market, Side } from "@/lib/types";

const side = (ask: number): Side => ({ side_index: 0, outcome: "Texas", ask, bid: ask - 0.01, win_prob: ask } as unknown as Side);
const bet = (category: string, niche: string, question: string, tags: string[] = [niche]) =>
  ({ id: "kalshi:KXX-1", us: true, best: 0, category, niche, tags, market_type: "", question, closes_at: null, sides: [side(0.4), side(0.6)] } as unknown as Market);

test("an alert says the topic as the cards do", () => {
  expect(title(bet("sports", "cfb", "College Football: Orange Bowl"))).toBe("College Football: Orange Bowl");
  expect(title(bet("sports", "cfb", "BYU to beat Georgia"))).toBe("College football · BYU to beat Georgia");
  expect(title(bet("sports", "ncaab", "LIU vs Florida"))).toBe("College basketball · LIU vs Florida");
  expect(title(bet("sports", "nba", "Heat vs Celtics"))).toBe("NBA · Heat vs Celtics");
  expect(title(bet("sports", "nfl", "NFL MVP"))).toBe("NFL MVP");
  expect(title(bet("sports", "darts", "Luke Humphries vs Ryan Joyce"))).toBe("Darts · Luke Humphries vs Ryan Joyce");
  expect(title(bet("sports", "other", "Luke Humphries vs Ryan Joyce"))).toBe("Luke Humphries vs Ryan Joyce");
  expect(title(bet("finance", "other", "US real GDP growth in Q4 2026"))).toBe("Finance · US real GDP growth in Q4 2026");
  expect(title(bet("other", "other", "Something else"))).toBe("Something else");
});

test("a moved price is said once, and a side nobody sells has no price", () => {
  const m = bet("sports", "cfb", "BYU to beat Georgia");
  expect(message(m, side(0.46), "UTC", null, "percent", 0.39)).toMatch(/^Pays [\d.]+x · price 39→46%$/);
  expect(message(m, side(0.46), "UTC")).toMatch(/^Pays [\d.]+x · Kalshi price: 46%$/);
  expect(message(m, side(1), "UTC")).toBe("Nobody is selling this side on Kalshi right now");
});
