// A price ladder stands in Today's list as its likeliest bet, which sits right on the 1.1x edge: one tick of Kalshi's live price took it off the page and
// the whole ladder with it (Dec 29: half the bitcoin bets were gone minutes after a scan). The ladder's next bet takes its place.
import { afterEach, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[], live: {} as Record<string, number>, asked: [] as string[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
vi.mock("@/lib/data/kalshi-live", async (orig) => ({ ...(await orig<typeof import("@/lib/data/kalshi-live")>()), liveQuotesOn: () => true,
  liveQuotes: async (ts: string[]) => { state.asked = ts; return new Map(ts.filter((t) => state.live[t]).map((t) => [t, { yes: state.live[t]! / 100, no: null, at: SCAN }])); } }));

const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const { freeView } = await import("@/lib/data/gate");
const { defaultState } = await import("@/lib/filters/state");

const T = (usd: number) => `KXBTCD-26DEC2217-T${usd}`;
const rung = (usd: number, ask: number): Tuple => [T(usd), "Bitcoin price today at 5pm EST?", `$${usd},000 or above`, "crypto.bitcoin", "KXBTCD", ask - 1, ask, ask, 1000, SCAN + 36000] as unknown as Tuple;
const LADDER = () => [rung(45, 97), rung(47, 90), rung(48, 80), rung(49, 70)];
const list = async (tier: "pro" | "free", rows = LADDER()) => {
  state.rows = rows;
  _resetKalshiHome();
  const s = await getStore();
  const b = (await kalshiListBody(tier === "free" ? freeView(s) : s, { ...defaultState(), view: "flags", strict_tier: true, venue: "kalshi", pays_min: 1.1, pays_max: 1.5, sort: { key: "win_prob", dir: "desc" } }, tier, "s"))!;
  return b.rows.filter((r) => !r.side.outcome.startsWith("Not"));
};
const shown = (rows: Awaited<ReturnType<typeof list>>) => rows.map((r) => [r.market.kalshi_ticker, r.side.ask]);
afterEach(() => { state.live = {}; state.asked = []; });

it.each(["pro", "free"] as const)("%s: the likeliest bet's live price left the range, so the next one is shown at its own live price", async (tier) => {
  state.live = { [T(47)]: 90, [T(48)]: 81 };
  expect(shown(await list(tier))).toEqual([[T(47), 0.9]]);
  state.live = { [T(47)]: 93, [T(48)]: 84 };
  expect(shown(await list(tier))).toEqual([[T(48), 0.84]]);
  state.live = { [T(47)]: 97, [T(48)]: 94 };   // both left: nothing shown at a price that isn't in the range
  expect(shown(await list(tier))).toEqual([]);
});

it("the browser never gets the second bet, and it is asked for only near the edge", async () => {
  const rows = await list("pro");
  expect(rows.every((r) => !("next" in r))).toBe(true);
  expect(state.asked).toContain(T(48));
  await list("pro", [rung(48, 80), rung(49, 70)]);   // pays 1.2x: a tick doesn't take it off
  expect(state.asked).not.toContain(T(49));
});

it("bets at one price move together, so the next one down is the spare", async () => {
  state.live = { [T(46)]: 93, [T(47)]: 93, [T(48)]: 81 };
  expect(shown(await list("pro", [rung(46, 90), rung(47, 90), rung(48, 80)]))).toEqual([[T(48), 0.81]]);
});
