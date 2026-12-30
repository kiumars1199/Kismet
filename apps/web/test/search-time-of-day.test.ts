// Dec 30: "7pm games", "nba at 7:30", "friday night nba" and "games this afternoon" looked for the hour or the word in a bet's title and found nothing.
import { expect, it } from "vitest";
import { describe as says, parse } from "@/lib/search/parse";

const NOW = Date.parse("2026-12-30T18:00:00Z");   // a Wednesday, 1 PM in New York
const read = (q: string, now = NOW, tz = "America/New_York") => parse(q, { now, tz });
const at = (ms: number, tz = "America/New_York") => new Date(ms).toLocaleString("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ");
const when = (q: string, now = NOW, tz = "America/New_York") => { const p = read(q, now, tz); return [p.text.join(" "), at(p.closes!.from, tz), at(p.closes!.to, tz)]; };

it.each([
  ["7pm games", "Wed 6:45 PM", "Wed 7:59 PM"],
  ["games at 7", "Wed 6:45 PM", "Wed 7:59 PM"],
  ["nba at 7:30", "Wed 7:15 PM", "Wed 7:45 PM"],
  ["nba 19:30", "Wed 7:15 PM", "Wed 7:45 PM"],
  ["nba 10 a.m. games", "Thu 9:45 AM", "Thu 10:59 AM"],   // this morning's is over
  ["nba tomorrow 7pm", "Thu 6:45 PM", "Thu 7:59 PM"],
  ["7pm nba tomorrow", "Thu 6:45 PM", "Thu 7:59 PM"],
  ["games tonight after 8", "Wed 8:00 PM", "Thu 4:00 AM"],
  ["nba today before 9pm", "Wed 1:00 PM", "Wed 9:00 PM"],
  ["friday night nba", "Fri 5:00 PM", "Sat 4:00 AM"],
  ["games this afternoon", "Wed 1:00 PM", "Wed 6:00 PM"],
  ["this evening", "Wed 5:00 PM", "Thu 4:00 AM"],
  ["sunday morning soccer", "Sun 4:00 AM", "Sun 12:00 PM"],
  ["nba 7pm pt", "Wed 9:45 PM", "Wed 10:59 PM"],
])("%s", (q, from, to) => {
  expect(when(q)).toEqual(["", from, to]);
});
it("the phone's own hours", () => {
  expect(when("7pm games", NOW, "Asia/Beirut")).toEqual(["", "Thu 6:45 PM", "Thu 7:59 PM"]);   // it is 8 PM there
});
it("the chips say it", () => {
  expect(says(read("nba friday night"))).toBe("NBA · Closes Friday night");
  expect(says(read("nba tomorrow 7:30pm"))).toBe("NBA · Closes tomorrow · Around 7:30 PM");
});
it("a number that is no hour stays a word, and a name with a night in it a name", () => {
  for (const q of ["chiefs 7", "lakers over 7", "lakers at 7", "o/u 7", "before 2027", "score 2-1"]) expect(read(q).closes, q).toBeUndefined();
  expect(read("saturday night live").text).toContain("night");
  expect(says(read("monday night football"))).toBe("NFL, Monday");
  expect(read("bitcoin 5pm").topics).toEqual(["crypto.bitcoin"]);
});
it("a list asked for by a word that no title has", () => {
  for (const q of ["top bets", "top 10 picks", "bet of the day", "best bet of the day"]) expect(read(q).text, q).toEqual([]);
  expect(read("new bets").sort).toEqual({ key: "newest", dir: "desc" });
  expect(read("hot bets").sort).toEqual({ key: "volume", dir: "desc" });
  expect(read("new york jets").text).toEqual(["new", "york", "jets"]);
});
