// Dec 30: "nfl upsets" and "upset picks" asked for nothing: All bets found no Kalshi bet and Today listed every one.
import { expect, it } from "vitest";
import { parse } from "@/lib/search/parse";

it("upsets are the underdogs", () => {
  for (const q of ["upsets", "nfl upsets", "upset picks", "upset alert", "nba upsets tonight"]) expect(parse(q), q).toMatchObject({ side: "underdog", text: [] });
});
it("one team upsetting another is who wins", () => {
  for (const q of ["bills upset chiefs", "colts upset"]) expect(parse(q).side, q).toBeUndefined();
});
