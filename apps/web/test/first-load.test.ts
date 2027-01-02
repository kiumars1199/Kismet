// Dec 26: /api/meta says how long this server took to get its bets the first time, so a slow first visit can be read off the live site.
import { beforeEach, expect, it } from "vitest";
import { _forgetSteps, firstLoadHeader, step } from "@/lib/data/firstLoad";

beforeEach(_forgetSteps);

it("each step's duration and start, the first time only", () => {
  step("get-markets-prev", 400, 1650.4);
  step("get-markets-prev", 90_000, 95_000);   // a later refresh is not the first load
  step("parse markets", 1651, 1800);
  expect(firstLoadHeader()).toBe('get-markets-prev;dur=1250;desc="at 400", parse_markets;dur=149;desc="at 1651"');
});
it("never grows past a couple of dozen steps", () => {
  for (let i = 0; i < 100; i++) step(`s${i}`, 0, 1);
  expect(firstLoadHeader().split(", ")).toHaveLength(24);
});
it("/api/meta sends it", async () => {
  const { GET } = await import("@/app/api/meta/route");
  const res = await GET();
  expect(res.status).toBe(200);
  expect(res.headers.get("Server-Timing")).toMatch(/parse-markets;dur=\d+.*first-answer;dur=\d+/);
});
