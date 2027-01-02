// Dec 31, on Kalshi's real bets: "golf" typed on Today began with Akshay Bhatia at 0.9%, then Alex Fitzpatrick and Alex Noren, by the letters of their tickers.
import { afterEach, expect, it, vi } from "vitest";
import { FilterState } from "@/lib/filters/state";
import type { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;   // the fixtures' scan
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows: state.rows, fetchedAt: SCAN }) }));
const { kalshiListBody } = await import("@/lib/data/respond");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
afterEach(() => _resetKalshiHome());

const masters = (code: string, name: string, ask: number) => [`KXPGATOUR-MAST27-${code}`, "2027 The Masters Champion", name, "sports.golf", "KXPGATOUR", ask - 1, ask, ask, 1000, SCAN + 100 * 86_400] as unknown as Tuple;
const game = (day: string, code: string, title: string, name: string, ask: number, hours: number) => [`KXNBAGAME-${day}-${code}`, title, name, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + hours * 3600] as unknown as Tuple;
const typed = async (q: string) => (await kalshiListBody(await getStore(), FilterState.parse({ q, view: "flags", venue: "kalshi" }), "pro", "u"))!.rows.map((r) => r.side.outcome);

it("a topic typed on Today lists a question's names by chance", async () => {
  state.rows = [masters("ABHA", "Akshay Bhatia", 2), masters("ANOR", "Alex Noren", 3), masters("RMCI", "Rory McIlroy", 30), masters("SSCH", "Scottie Scheffler", 45)];
  const names = await typed("golf");
  expect(names.indexOf("Rory McIlroy")).toBeLessThan(names.indexOf("Alex Noren"));
  expect(names.indexOf("Alex Noren")).toBeLessThan(names.indexOf("Akshay Bhatia"));
  expect(names[0]).toMatch(/Scottie Scheffler|Rory McIlroy/);
});
it("the next game still comes before a likelier one later", async () => {
  state.rows = [game("26DEC24LALBOS", "BOS", "Los Angeles L at Boston", "Boston", 85, 30), game("26DEC23DENUTA", "DEN", "Denver at Utah", "Denver", 60, 6)];
  expect((await typed("nba"))[0]).toBe("Denver");
});
