// Dec 31, on the real list: "ukraine war" and "will us attack iran" found nothing,
// "make the playoffs" began with Counter-Strike, and "afc champion" with AFC Wrexham.
import { expect, test } from "vitest";
import { buildSearch } from "@/lib/search";
import { parse, relax } from "@/lib/search/parse";
import { asSearched } from "@/lib/search/spelling";

const bet = (id: string, question: string) => ({ id, question, event: question, slug: id, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], niche: "", category: "", market_type: "yes/no", derived: {} });
const today = buildSearch([
  bet("ceasefire", "Russia x Ukraine ceasefire by December 31?"), bet("invade", "Will the U.S. invade Iran before 2027?"),
  bet("tweets", "Will Elon Musk post 260-279 tweets?"),
] as never, new Map());
const read = (q: string) => parse(q, { cities: [], now: Date.UTC(2026, 11, 31) });
const found = (q: string) => [...(today.find(read(q).text.join(" "))?.keys() ?? [])].sort();

test.each([
  ["ukraine war", ["ceasefire"]], ["war in ukraine", ["ceasefire"]], ["will us attack iran", ["invade"]], ["bomb iran", ["invade"]], ["war with iran", ["invade"]],
  ["how many times will elon tweet", ["tweets"]],
])("%s", (q, want) => expect(found(q)).toEqual(want));

test("how many tweets: the topic, and nothing left to look for", () => {
  const r = read("how many tweets");
  expect([r.topics?.length, r.text, r.chips.map((x) => x.kind)]).toEqual([1, [], ["topic"]]);
});
test("the war is left out only next to a country, and a crime of one is its own bet", () => {
  for (const q of ["trade war", "star wars", "ukraine war crimes", "warriors"]) expect(asSearched(q)).toBe(q);
});
test("the playoffs are not esports', and the AFC's champion is the NFL's", () => {
  for (const q of ["make the playoffs", "playoff games"]) expect(read(q).topics).toEqual(["sports.nfl", "sports.nba", "sports.nhl", "sports.mlb", "sports.cfb"]);
  expect(read("nba playoffs").topics).toEqual(["sports.nba"]);
  expect(read("cs2 playoffs").topics).toEqual(["sports.esports.counter-strike-2"]);
  for (const q of ["afc champion", "nfc championship", "afc title"]) expect(read(q).topics).toEqual(["sports.nfl"]);
  expect(read("afc wrexham").topics).toBeUndefined();
});
test("nothing open: it is not \"showing\" what it could not find", () => {
  for (const step of ["return", "pays", "time", "text"] as const) expect(relax(read("afc champion"), step)).toBeNull();
  expect(relax(read("lakers tomorrow"), "text")?.text).toEqual(["lakers"]);
});
test("initials keep their capitals", () => {
  const label = (q: string) => read(q).chips.map((c) => c.label).join(" · ");
  expect(label("afc champion")).toBe("AFC Champion");
  expect(label("ukraine war")).toBe("Ukraine War");
});
