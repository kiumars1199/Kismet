// Jan 2: My bets added up what every open bet pays back "if they all win", also over bets of which only one can.
import { expect, it } from "vitest";
import { mostBack } from "@/lib/mostBack";

const bet = (market_id: string, side_index: 0 | 1, shares: number, question = "", outcome = side_index ? "No" : "Yes") => ({ market_id, side_index, shares, question, outcome });
const game = "kalshi:KXNFLGAME-27JAN03LVARI-", sb = "Pro Football Champion";

it("bets that can all win: the sum, as before", () => {
  expect(mostBack([bet("0xa", 0, 20), bet("0xb", 1, 30), bet("0xa", 0, 5)])).toEqual({ back: 55, all: true });
  expect(mostBack([bet(`${game}ARI`, 0, 30, "Las Vegas vs Arizona", "Arizona"), bet(`${game}LV`, 1, 14, "Las Vegas vs Arizona", "Not Las Vegas")])).toEqual({ back: 44, all: true });
  expect(mostBack([bet("kalshi:KXSB-27-BUF", 0, 50, sb, "Buffalo"), bet("kalshi:KXNFLMVP-27-JALL", 0, 40, "NFL MVP", "Josh Allen")])).toEqual({ back: 90, all: true });
});

it("both sides of one bet, two teams in one game, two champions: the most that can come back", () => {
  expect(mostBack([bet("0xa", 0, 30), bet("0xa", 1, 14), bet("0xb", 0, 10)])).toEqual({ back: 40, all: false });
  expect(mostBack([bet(`${game}ARI`, 0, 30, "Las Vegas vs Arizona", "Arizona"), bet(`${game}LV`, 0, 14, "Las Vegas vs Arizona", "Las Vegas")])).toEqual({ back: 30, all: false });
  expect(mostBack([bet("kalshi:KXSB-27-BUF", 0, 50, sb, "Buffalo"), bet("kalshi:KXSB-27-KC", 0, 80, sb, "Kansas City"), bet("kalshi:KXSB-27-SF", 1, 11, sb, "Not San Francisco")])).toEqual({ back: 91, all: false });
});

it("600 open bets and a long list of champions stay quick; past 14 in each other's way, no amount", () => {
  const many = Array.from({ length: 600 }, (_, i) => bet(`kalshi:KXNBAGAME-${i}-A`, 0, 1, `Game ${i}`, "A"));
  const champs = (n: number) => Array.from({ length: n }, (_, i) => bet(`kalshi:KXSB-27-T${String.fromCharCode(65 + i)}`, 0, 10 + i, sb, `Team ${i}`));
  const t = performance.now();
  expect(mostBack([...many, ...champs(14)])).toEqual({ back: 623, all: false });
  expect(mostBack([...many, ...champs(20)])).toEqual({ back: null, all: false });
  expect(performance.now() - t).toBeLessThan(500);
});
