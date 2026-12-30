// @vitest-environment jsdom
// Dec 27: an alert made from All bets with "Kalshi" picked never fired in an open tab. It asked /api/markets, which sends Kalshi's bets
// beside its rows (`kalshi`), and the alert reads the rows. /api/flags has them as rows, like the daily run's list.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runAlertsNow } from "@/components/alerts/AlertRunner";
import { parse } from "@/lib/filters/url";
import { getRepo } from "@/lib/repo";

let asked: string[] = [];
beforeEach(() => {
  asked = [];
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => {
    asked.push(String(url));
    return new Response(JSON.stringify({ rows: [], total: 0, page: 1, page_size: 50, pages: 1 }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

it("asks the list that has the view's bets among its rows", async () => {
  const add = (name: string, qs: string) => getRepo().alert_rules.insert({
    name, enabled: true, kind: "preset_match", query: { ...parse(qs), _view: "mine", _view_name: name }, market_id: null, side_index: null, threshold: 1,
    cooldown_minutes: 60, channels: [], webhook_url: null, quiet_hours: null, last_fired_at: null,
  });
  await add("Lakers on Kalshi", "ven=kalshi&q=lakers");
  await add("Lakers on Polymarket", "ven=polymarket&q=lakers");
  await add("Lakers, no site picked", "q=celtics");   // Dec 30: that search lists both sites' bets, so its alert asks for both
  await runAlertsNow();
  const list = (venue: string) => asked.filter((u) => u.includes(`ven=${venue}`)).map((u) => u.replace(/^.*\/api\//, "").split("?")[0]);
  expect(list("kalshi")).toEqual(["flags", "flags"]);
  expect(list("polymarket")).toEqual(["markets"]);
  expect(asked.filter((u) => u.includes("q=celtics")).map((u) => `${u.replace(/^.*\/api\//, "").split("?")[0]} ${/ven=(\w+)/.exec(u)?.[1] ?? "all"}`).sort()).toEqual(["flags kalshi", "markets all"]);
});
