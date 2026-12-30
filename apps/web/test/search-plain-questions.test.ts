// Dec 30: a question as people ask it. "when do the lakers play", "next chiefs game" and "what's on tonight" looked for "when", "next" and "what's" in the
// bets' titles, and "best picture" lost its "best".
import { expect, it } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { describe as line, parse } from "@/lib/search/parse";
import type { KalshiIndexFile } from "@/lib/types";

const now = 1_800_000_000, read = (q: string) => { const p = parse(q, { now: now * 1000, tz: "America/New_York" }); return [line(p), p.text.join(" ")]; };

it.each([
  ["when do the lakers play", "Lakers", "lakers"], ["when's the lakers game?", "Lakers", "lakers"], ["lakers next game", "Lakers", "lakers"], ["next chiefs game", "Chiefs", "chiefs"], ["next real madrid match", "Real Madrid", "real madrid"],
  ["what's on tonight", "Closes tonight", ""], ["whats on tonight", "Closes tonight", ""], ["nba picks tonight", "NBA · Closes tonight", ""],
  ["best picture", "Best Picture", "best picture"], ["oscars best actor", "Oscars · Best Actor", "oscars best actor"],
])("%s", (q, label, words) => expect(read(q)).toEqual([label, words]));

it("what these words meant elsewhere stays", () => {
  expect(read("next president")[1]).toBe("next presidential election");
  expect(read("next pope")[1]).toBe("next pope");
  expect(read("best bets tonight")[0]).toBe("Best return first · Closes tonight");
  expect(read("nba next week")[0]).toMatch(/^NBA · Closes next week$/);
});
it("All bets finds them", () => {
  const row = (t: string, title: string, side: string, topic: string) => [t, title, side, topic, t.split("-")[0], 40, 41, null, 1000, now + 90_000, now + 9000];
  const rows = [row("KXNBAGAME-27JAN15LACLAL-LAL", "Los Angeles C at Los Angeles L", "Los Angeles L", "sports.nba"), row("KXOSCARPIC-27-A", "Oscar for Best Picture?", "One Battle", "culture"), row("KXOSCARACT-27-B", "Oscar for Best Actor?", "Somebody", "culture")];
  const list = indexFromFile({ meta: { fetched_at: now }, rows } as unknown as KalshiIndexFile), found = (q: string) => searchKalshi(list, { q, page: 1, page_size: 50 }, now).rows.map((r) => r.subtitle);
  for (const q of ["when do the lakers play", "lakers next game", "next lakers game"]) expect(found(q), q).toEqual(["Los Angeles Lakers"]);
  expect(found("best picture")).toEqual(["One Battle"]);
});
