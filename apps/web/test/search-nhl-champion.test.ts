// Dec 30, Kalshi's own bets: "nhl champion" listed the Super Bowl's teams on Today and nothing on All bets, with 32 Stanley Cup bets open.
import { expect, it } from "vitest";
import { kalshiWordHits } from "@/lib/check/kalshi-find";
import { buildKalshiHomeStore } from "@/lib/data/kalshi-home";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { buildStore } from "@/lib/data/store";

const NOW = Math.floor(Date.now() / 1000), tz = "America/New_York";
const row = (t: string, title: string, name: string, topic: string) => [t, title, name, topic, t.split("-")[0], 18, 19, 19, 500, NOW + 70_000_000, NOW + 14_000_000];
const CUP = "2026-27 Stanley Cup® Final Winner";
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: [
  row("KXNHL-27-CAR", CUP, "Carolina Hurricanes", "sports.nhl"), row("KXNHL-27-EDM", CUP, "Edmonton Oilers", "sports.nhl"),
  row("KXSB-27-SF", "Pro Football Champion", "San Francisco", "sports.nfl"), row("KXNCAAF-27-UGA", "College Football National Championship Winner", "Georgia", "sports.cfb"),
  row("KXNHLGAME-27JAN03CBJNYR-CBJ", "Columbus vs New York R", "Columbus", "sports.nhl"),
] } as never);
const ks = buildKalshiHomeStore(ix, buildStore({ markets: { meta: { scanned_at: NOW, rule: {} }, markets: [] }, flags: { meta: {}, flags: [] }, model: {}, backtest: {}, ledgerSince: null } as never));
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 50, tz }, NOW).rows.map((r) => r.ticker).sort();

it.each(["nhl champion", "NHL Championship", "nhl champions", "nhl title", "hockey champion", "nhl championship winner", "stanley cup"])("%s: the Stanley Cup", (q) => {
  expect(all(q)).toEqual(["KXNHL-27-CAR", "KXNHL-27-EDM"]);
  const box = kalshiWordHits(ks, q, { tz }).map((h) => h.question);
  expect(box.length).toBe(2);
  for (const b of box) expect(b).toContain("Stanley Cup");
});
it("one team's, and the other sports' titles, are as before", () => {
  expect(all("oilers nhl champion")).toEqual(["KXNHL-27-EDM"]);
  expect(all("nfl champion")).toEqual(["KXSB-27-SF"]);
  expect(all("college football championship")).toEqual(["KXNCAAF-27-UGA"]);
});
