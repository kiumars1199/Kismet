// Dec 26: Check a bet's search offered the likelier side of whatever it found: "joe burrow" gave "Joe Burrow not to score the first touchdown, 1.04x" and
// "taylor over 80 yards" gave "79 or fewer". "nfl today" listed first-touchdown bets on unknown players before the games.
import { expect, it, vi } from "vitest";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";
import { kalshiWordHits } from "@/lib/check/kalshi-find";

const NOW = Date.parse("2026-12-26T14:00:00Z") / 1000, G = "26DEC26CININD", T = "Cincinnati vs Indianapolis";
vi.useFakeTimers({ now: NOW * 1000, toFake: ["Date"] });
const row = (series: string, end: string, title: string, label: string, ask: number, vol: number) => [`${series}-${G}-${end}`, title, label, "sports.nfl", series, ask - 2, ask, ask, vol, NOW + 5 * 86_400, NOW + 8 * 3600];
const rows = [
  row("KXNFLFIRSTTD", "AI", `${T}: 1st Touchdown`, "Andrei Iosivas", 4, 10), row("KXNFLFIRSTTD", "JB", `${T}: 1st Touchdown`, "Joe Burrow", 5, 20),
  row("KXNFLRSHYDS", "JT80", `${T}: Rushing Yards`, "Jonathan Taylor: 80+", 28, 30), row("KXNFLTOTAL", "48", `${T}: Total Points`, "Over 47.5 points scored", 40, 50),
  row("KXNFLGAME", "IND", T, "Indianapolis", 21, 40), row("KXNFLGAME", "CIN", T, "Cincinnati", 80, 90),
];
const store = buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never);
const ks = buildKalshiHomeStore(indexFromFile({ meta: { fetched_at: NOW }, rows } as never), store);
const find = (q: string) => kalshiWordHits(ks, q).map((h) => h.question.replace(`${T}: `, ""));

it("a player's bet is the player doing it; over and under are the side typed", () => {
  expect(find("joe burrow")).toEqual(["Joe Burrow to score the first touchdown"]);
  expect(find("jonathan taylor over 80 yards")).toEqual(["Jonathan Taylor, 80 or more rushing yards"]);
  expect(find("jonathan taylor under 80")).toEqual(["Jonathan Taylor, 79 or fewer rushing yards"]);
  expect(find("colts total points over")).toEqual(["48 or more points"]);
  expect(find("colts total points")).toEqual(["47 or fewer points"]);   // neither typed: the likelier one, as before
});
it("\"against\" and \"versus\" are between two teams, not a no", () => {
  for (const q of ["cincinnati against indianapolis", "bengals versus colts", "bengals against colts"]) expect(find(q).slice(0, 2), q).toEqual(find("bengals vs colts").slice(0, 2));
  expect(find("bengals against colts")).toContain("Cincinnati to beat Indianapolis");
  expect(find("colts not to win")).toContain("Indianapolis not to win");
});
it("words that name no bet list who wins each game first, the most traded first", () => {
  for (const q of ["nfl today", "nfl tonight", "nfl"]) expect(find(q).slice(0, 2), q).toEqual(["Cincinnati to beat Indianapolis", "Indianapolis to beat Cincinnati"]);
});
it("a search for a side or a chance keeps it, and a team is never listed twice before the rest", () => {
  expect(find("nfl favorites tonight")[0]).toBe("Cincinnati to beat Indianapolis");
  expect(find("nfl favorites tonight")).toHaveLength(1);   // the one game's favorite, no longer followed by other bets (Dec 27)
});
