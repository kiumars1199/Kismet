// Dec 31, on Kalshi's real bets: Chicago's temperature "on Dec 31" closes at 1 AM on Jan 1 in New York. "chicago weather today" found nothing on All bets, and "tomorrow" listed it.
import { expect, test } from "vitest";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";

const at = (iso: string) => Date.parse(iso) / 1000, NOW = at("2026-12-31T15:00:00Z");   // 10 AM in New York
const CITIES = [["NY", "New York", 0], ["CHI", "Chicago", 1], ["LAX", "Los Angeles", 3]] as const;
const ROWS = CITIES.flatMap(([k, city, later]) => ([["31", "2027-01-01T04:59:00Z", "Dec 31, 2026"], ["01", "2027-01-02T04:59:00Z", "Jan 1, 2027"]] as const).map(([d, end, on]) =>
  [`KXHIGH${k}-D${d}-T44`, `Highest temperature in ${city} on ${on}?`, "43° or below", "weather.highest-temperature", `KXHIGH${k}`, 40, 42, 41, 9, at(end) + later * 3600, null]));
const ix = indexFromFile({ meta: { fetched_at: NOW }, rows: ROWS } as never);
const found = (q: string, tz: string, now = NOW) => searchKalshi(ix, { q, tz, page: 1, page_size: 50 } as never, now).rows.map((r) => r.ticker.slice(6, -4)).sort();
const D31 = ["CHI-D31", "LAX-D31", "NY-D31"], D1 = ["CHI-D01", "LAX-D01", "NY-D01"];

test.each(["America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Beirut"])("a day is each city's own day, read from %s", (tz) => {
  expect(found("weather today", tz)).toEqual(D31);
  expect(found("weather tonight", tz)).toEqual(D31);
  expect(found("weather tomorrow", tz)).toEqual(D1);
});
test("one city, and a day by its name", () => {
  expect(found("chicago weather today", "America/New_York")).toEqual(["CHI-D31"]);
  expect(found("chicago temperature tomorrow", "America/New_York")).toEqual(["CHI-D01"]);
  expect(found("weather friday", "America/New_York")).toEqual(D1);
});
test("hours typed are hours", () => {
  expect(found("weather in 2 hours", "America/New_York", at("2027-01-01T03:30:00Z"))).toEqual(["NY-D31"]);
});
