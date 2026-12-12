import { describe, expect, it } from "vitest";
import { timingLine } from "@/components/screener/AdminTiming";
import { StepTimer } from "@/lib/data/timing";

describe("admin timing line (Marc, Dec 10: 20-30 s a filter)", () => {
  it("names the slow step and a fresh server", () => {
    const line = timingLine({ ms: 22_140, server: "auth;dur=120.0, guard;dur=40.0, data;dur=20900.0, kalshi;dur=310.0, list;dur=2.0, prices;dur=180.0, rest;dur=1.0", instance: "age=3s; n=1; rss=910MB; heap=600MB" });
    expect(line).toBe("Admin · last list 22.1 s · server 21.6 s: sign-in 0.12 s, limits 0.04 s, data load 20.9 s, Kalshi build 0.31 s, Kalshi prices 0.18 s · fresh server (up 3 s, request 1, 910 MB)");
  });
  it("a warm server", () => {
    expect(timingLine({ ms: 300, server: "data;dur=1.0, kalshi;dur=200.0", instance: "age=900s; n=40; rss=700MB; heap=1MB" })).toContain("warm server (up 900 s, request 40, 700 MB)");
  });
  it("the page's own line: the browser's first byte, then the server's steps (Marc, Dec 10: a refresh took 15-20 s)", () => {
    const page = { server: "auth;dur=150.0, kalshi-on;dur=9000.0, pref;dur=80.0, data;dur=3000.0, list;dur=300.0, budget;dur=1.0, nudge;dur=60.0", instance: "age=12s; n=1; rss=1100MB; heap=800MB" };
    expect(timingLine({ ms: 15_200, ...page }, "page load")).toBe(
      "Admin · page load: first byte 15.2 s · server 12.6 s: sign-in 0.15 s, Kalshi + settings check 9.00 s, payout setting 0.08 s, data load 3.00 s, list 0.30 s, onboarding check 0.06 s · fresh server (up 12 s, request 1, 1100 MB)");
    expect(timingLine({ ms: null, ...page }, "page load")).toMatch(/^Admin · page load · server 12.6 s: /);
  });
  it("StepTimer adds a repeated step and writes Server-Timing", () => {
    const t = new StepTimer();
    t.mark("a"); t.mark("b"); t.mark("a");
    expect(t.steps.map(([n]) => n)).toEqual(["a", "b"]);
    expect(t.header()).toMatch(/^a;dur=[\d.]+, b;dur=[\d.]+$/);
  });
});
