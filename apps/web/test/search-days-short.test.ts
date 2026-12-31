// Dec 31: "sat nba", "fri night", "next friday" and "next 3 days" were looked for as words in a bet's title and found nothing, and
// "nba today and tomorrow" listed only tomorrow under a label with both days.
import { expect, it } from "vitest";
import { parse } from "@/lib/search/parse";

const NY = "America/New_York", NOW = Date.parse("2026-12-31T17:00:00Z");   // a Thursday, noon in New York
const read = (q: string) => parse(q, { now: NOW, tz: NY });
const at = (ms: number) => new Date(ms).toLocaleString("en-US", { timeZone: NY, weekday: "short", month: "numeric", day: "numeric", hour: "numeric" }).replace(/\s/g, " ");
const when = (q: string) => { const p = read(q); return [p.text.join(" "), p.closes && at(p.closes.from), p.closes && at(p.closes.to)]; };

it.each([
  ["sat nba", "Sat, 1/2, 12 AM", "Sun, 1/3, 12 AM"], ["nfl sun", "Sun, 1/3, 12 AM", "Mon, 1/4, 12 AM"], ["this sat", "Sat, 1/2, 12 AM", "Sun, 1/3, 12 AM"], ["games on fri", "Fri, 1/1, 12 AM", "Sat, 1/2, 12 AM"],
  ["sunday's games", "Sun, 1/3, 12 AM", "Mon, 1/4, 12 AM"], ["tues", "Tue, 1/5, 12 AM", "Wed, 1/6, 12 AM"], ["fri night", "Fri, 1/1, 5 PM", "Sat, 1/2, 4 AM"], ["sat afternoon nba", "Sat, 1/2, 12 PM", "Sat, 1/2, 6 PM"],
  ["next friday", "Fri, 1/8, 12 AM", "Sat, 1/9, 12 AM"], ["nfl next sunday", "Sun, 1/10, 12 AM", "Mon, 1/11, 12 AM"], ["next friday night", "Fri, 1/8, 5 PM", "Sat, 1/9, 4 AM"],
  ["day after tomorrow", "Sat, 1/2, 12 AM", "Sun, 1/3, 12 AM"], ["later today", "Thu, 12/31, 12 PM", "Fri, 1/1, 12 AM"], ["tommorow nba", "Fri, 1/1, 12 AM", "Sat, 1/2, 12 AM"],
  ["next 3 days", "Thu, 12/31, 12 PM", "Sun, 1/3, 12 PM"], ["in the next few days", "Thu, 12/31, 12 PM", "Sun, 1/3, 12 PM"], ["within a week", "Thu, 12/31, 12 PM", "Thu, 1/7, 12 PM"], ["next few hours", "Thu, 12/31, 12 PM", "Thu, 12/31, 3 PM"],
  ["nba today and tomorrow", "Thu, 12/31, 12 PM", "Sat, 1/2, 12 AM"], ["tonight or tomorrow", "Thu, 12/31, 12 PM", "Sat, 1/2, 12 AM"], ["nfl sat and sun", "Sat, 1/2, 12 AM", "Mon, 1/4, 12 AM"], ["today tonight", "Thu, 12/31, 12 PM", "Fri, 1/1, 4 AM"],
  ["this week friday", "Fri, 1/1, 12 AM", "Sat, 1/2, 12 AM"], ["friday this week", "Fri, 1/1, 12 AM", "Sat, 1/2, 12 AM"],
])("%s", (q, from, to) => expect(when(q)).toEqual(["", from, to]));
it("next week's day says which date", () => expect(read("next friday").chips[0]!.label).toBe("Closes Friday, Jan 8"));
it("every game of a league, and what is on now", () => {
  for (const q of ["nba schedule", "every nba game", "nfl slate"]) expect(read(q).text, q).toEqual([]);
  expect(read("nba right now").sort).toEqual({ key: "closes", dir: "asc" });
});
it("a team or a name stays one", () => {
  for (const q of ["sun", "suns", "phoenix suns game", "connecticut sun game", "mon", "monaco game", "sat scores", "wed", "schedule 1 drugs", "over 2 days", "in the bag", "satellite"]) expect(read(q).closes, q).toBeUndefined();
  expect(read("mon night football").chips.map((c) => c.label)).toEqual(["NFL, Monday"]);
  expect(read("nfl week 17 sunday").chips).toHaveLength(3);
});
