// Dec 22: the morning email lists the bets Today lists. Today moved to Kalshi; the email still sent Polymarket's.
import { afterEach, describe, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;   // the fixtures' scan
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const state = vi.hoisted(() => ({ on: true, rows: [] as unknown[] }));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => state.on }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => (state.on ? { rows: state.rows, fetchedAt: SCAN } : undefined) }));

const { digestBets } = await import("@/lib/email/digest-bets");
const { digestEmail } = await import("@/lib/email/digest-templates");
const { _resetKalshiHome } = await import("@/lib/data/kalshi-home");
const { getStore } = await import("@/lib/data/store");
const team = (name: string, ask: number, topic = "sports.nba") =>
  [`KXNBAGAME-26DEC22DENUTA-${name.slice(0, 3).toUpperCase()}`, "Denver at Utah", name, topic, "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + 8 * 3600] as unknown as Tuple;
afterEach(() => { state.on = true; _resetKalshiHome(); });

describe("digestBets with Kalshi on", () => {
  it("never both sides of one bet: the next one takes the place", async () => {
    const golf = (who: string, ask: number) => [`KXPGATOUR-MAST27-${who.slice(0, 4).toUpperCase()}`, "2027 The Masters Champion", who, "sports.golf", "KXPGATOUR", ask - 1, ask, ask, 1000, SCAN + 90 * 86400] as unknown as Tuple;
    state.rows = [golf("Scottie Scheffler", 19), golf("Rory McIlroy", 9)];
    _resetKalshiHome();
    const s = await getStore();
    const titles = (await digestBets({ live: s, free: s }, "pro", "u1", ["sports.golf"])).map((b) => b.title);
    expect(titles.filter((t) => t.includes("Scheffler"))).toEqual(["Golf · 2027 The Masters Champion: not Scottie Scheffler"]);
    expect(titles).toContain("Golf · 2027 The Masters Champion: Rory McIlroy");
  });
  it("lists Kalshi's bet once, titled and priced like its card; the email reads clean", async () => {
    state.rows = [team("Denver", 80), team("Utah", 21)];
    _resetKalshiHome();
    const s = await getStore();
    const bets = await digestBets({ live: s, free: s }, "pro", "u1", ["sports.nba"]);
    const top = bets.find((b) => b.win_prob > 0.5)!;
    expect(bets.filter((b) => b.win_prob > 0.5)).toHaveLength(1);
    expect(top).toMatchObject({ id: "kalshi:KXNBAGAME-26DEC22DENUTA-DEN", title: "NBA · Denver to beat Utah", outcome: "", chance_line: "Kalshi price: 80%" });
    const text = digestEmail({ to: "a@example.com", bets, unsubscribeUrl: "https://x/u", now: SCAN * 1000 }).text;
    expect(text).toContain("NBA · Denver to beat Utah · pays 1.2");
    expect(text).not.toContain("¢");
  });
  it("Kalshi off: Polymarket's bets, as before", async () => {
    state.on = false; _resetKalshiHome();
    const s = await getStore();
    const bets = await digestBets({ live: s, free: s }, "pro", "u1", []);
    expect(bets.length).toBeGreaterThan(0);
    expect(bets.some((b) => b.id.startsWith("kalshi:"))).toBe(false);
  });
});
