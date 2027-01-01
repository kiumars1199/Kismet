// Owner, Dec 5: on the home list with no topic chosen, sports bets come before every other category, then the rest in the
// highest-chance order. Server side (lib/filters/apply.ts sportsFirstOn), so pages, the Free sample and both venues agree; a topic in
// the URL (t= / c=) still filters and keeps the plain highest-chance order.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";
import { isKalshiBet } from "@/lib/kalshiHome";
import { chanceOf } from "@/lib/ice-home";
import { defaultState } from "@/lib/filters/state";
import { sportsFirstOn } from "@/lib/filters/apply";
import { isKalshiWinner } from "@/lib/kalshiGame";

vi.mock("@/lib/auth/server", () => ({ getMe: async () => ({ user: { id: "u1", email: "u@x.test" }, tier: "premium", beta: false }) }));

const load = async () => {
  vi.resetModules();
  vi.stubEnv("DATA_CLOCK", "scan");
  vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
  return import("@/app/api/flags/route");
};
const get = async (GET: (r: Request) => Promise<Response>, qs: string) => (await (await GET(new Request(`http://test/api/flags?${qs}`))).json()) as MarketsResponse;
/** the bets the home shows: one per game (the group's best), else the rows */
const bets = (p: MarketsResponse) => (p.groups ? p.groups.map((g) => p.rows[g.start]!) : p.rows ?? []);
const key = (r: MarketsResponse["rows"][number]) => `${r.market.id}:${r.side.side_index}`;
/** the chance the list sorts by: the ranked-open-bets list (body.honest, always on Kalshi) uses chanceOf, the validated list the side's win_prob */
const chanceFor = (honest: boolean | undefined) => (r: MarketsResponse["rows"][number]) => (honest ? chanceOf(r.market, r.side).p : r.side.win_prob);
/** every page of a list, joined, at one page size */
async function allPages(GET: (r: Request) => Promise<Response>, qs: string, ps: number) {
  const rows: MarketsResponse["rows"] = [];
  let honest: boolean | undefined;
  for (let pg = 1; pg <= 60; pg++) {
    const page = await get(GET, `${qs}&ps=${ps}&pg=${pg}`);
    honest = page.honest;
    if (!bets(page).length) break;
    rows.push(...bets(page));
    if (pg >= page.pages) break;
  }
  return { rows, honest };
}
const isSport = (r: MarketsResponse["rows"][number]) => r.market.category === "sports";

/** Every sports row first (on Kalshi who wins a game, then its other bets: Dec 29), then the others; each block highest chance first. */
function expectSportsFirst(rows: MarketsResponse["rows"], chance: (r: MarketsResponse["rows"][number]) => number) {
  const firstOther = rows.findIndex((r) => !isSport(r));
  if (firstOther >= 0) expect(rows.slice(firstOther).some(isSport), "a sports bet after a non-sports one").toBe(false);
  const sports = rows.filter(isSport), wins = sports.filter((r) => isKalshiWinner(r.market, r.side));
  expect(sports.slice(0, wins.length).map(key), "a winner after another sports bet").toEqual(wins.map(key));
  for (const block of [wins, sports.slice(wins.length), rows.filter((r) => !isSport(r))]) {
    const cs = block.map(chance);
    expect(cs).toEqual([...cs].sort((a, b) => b - a));
  }
}

describe("sportsFirstOn", () => {
  const home = { ...defaultState(), view: "flags" as const, strict_tier: true, sort: { key: "win_prob", dir: "desc" } as const };
  it("is on for the home with nothing chosen, off for a topic, a category, saved topics, a search, another sort or All markets", () => {
    expect(sportsFirstOn(home)).toBe(true);
    expect(sportsFirstOn({ ...home, topics: ["crypto"] })).toBe(false);
    expect(sportsFirstOn({ ...home, categories: ["weather"] })).toBe(false);
    expect(sportsFirstOn({ ...home, favorites_only: true })).toBe(false);
    expect(sportsFirstOn({ ...home, q: "bitcoin" })).toBe(false);
    expect(sportsFirstOn({ ...home, sort: { key: "pays", dir: "desc" } })).toBe(false);
    expect(sportsFirstOn({ ...home, view: "markets" })).toBe(false);
  });
});

describe.each([
  ["Kalshi", "ven=kalshi", (r: MarketsResponse["rows"][number]) => isKalshiBet(r.market)],
  ["Polymarket", "ven=polymarket", (r: MarketsResponse["rows"][number]) => !isKalshiBet(r.market)],
] as const)("sports first on the %s list", (_name, ven, onVenue) => {
  afterEach(() => vi.unstubAllEnvs());
  const base = `${ven}&x0=1.1&x1=3&s=win_prob.desc&bt=1`;

  it("sports bets come before every other category, highest chance first inside each", async () => {
    const { GET } = await load();
    const body = await get(GET, `${base}&ps=200`);
    expect(bets(body).length).toBeGreaterThan(2);
    expect(bets(body).every(onVenue)).toBe(true);
    expect(bets(body).some(isSport) && bets(body).some((r) => !isSport(r)), "fixture has sports and other bets").toBe(true);
    expectSportsFirst(bets(body), chanceFor(body.honest));
  });

  it("pagination is stable: small pages joined are the one big page, in the same order, with no repeats", async () => {
    const { GET } = await load();
    const big = await allPages(GET, base, 50);
    const joined = await allPages(GET, base, 7);
    expect(big.rows.length).toBeGreaterThan(7);
    expectSportsFirst(big.rows, chanceFor(big.honest));
    expect(joined.rows.map(key)).toEqual(big.rows.map(key));
    expect(new Set(joined.rows.map(key)).size).toBe(joined.rows.length);
  });

  it("a topic in the URL still filters, and keeps the plain highest-chance order", async () => {
    const { GET } = await load();
    const all = await get(GET, `${base}&ps=200`);
    const sports = await get(GET, `${base}&ps=200&c=sports`);
    expect(sports.total).toBeGreaterThan(0);
    expect(bets(sports).every(isSport)).toBe(true);
    const others = [...new Set(bets(all).filter((r) => !isSport(r)).map((r) => r.market.category))];
    if (others.length) {
      const c = others[0]!;
      const one = await get(GET, `${base}&ps=200&c=${c}`);
      expect(one.total).toBeGreaterThan(0);
      expect(bets(one).every((r) => r.market.category === c)).toBe(true);
      const cs = bets(one).map(chanceFor(one.honest));
      expect(cs).toEqual([...cs].sort((a, b) => b - a));
    }
  });
});
