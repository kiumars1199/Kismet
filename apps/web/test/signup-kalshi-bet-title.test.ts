// The sign-up page reached from a Kalshi bet (Dec 24). It named a Polymarket bet ("Sign up for the verdict on: …") but for a Kalshi bet said
// only "this bet". It now names the Kalshi bet too: the title from the server's own data by id, worded as the list words it.
import { describe, expect, it, vi } from "vitest";
import { indexFromKalshi } from "@/lib/data/kalshi-index";

const SCAN = 1795111601;   // the fixtures' scan
type Tuple = ReturnType<typeof indexFromKalshi>["rows"][number];
const EVENT = "KXNBAGAME-26DEC22DENUTA";
const rows = vi.hoisted(() => [] as unknown[]);
vi.mock("server-only", () => ({}));
vi.mock("@/lib/kalshiCombo", async (orig) => ({ ...(await orig<typeof import("@/lib/kalshiCombo")>()), kalshiDataEnabled: () => true }));
vi.mock("@/lib/data/store", async (orig) => ({ ...(await orig<typeof import("@/lib/data/store")>()), getKalshiIndex: async () => ({ rows, fetchedAt: SCAN }) }));
const team = (name: string, ask: number) =>
  [`${EVENT}-${name.slice(0, 3).toUpperCase()}`, "Denver at Utah", name, "sports.nba", "KXNBAGAME", ask - 1, ask, ask, 1000, SCAN + 8 * 3600] as unknown as Tuple;
rows.push(team("Utah", 21), team("Denver", 80));

const { signupBetTitle } = await import("@/lib/teaser");
const { BET_LEDE, KALSHI_BET_LEDE } = await import("@/components/auth/BetLine");
const next = (id: string, q = "") => `/m/${encodeURIComponent(id)}${q}`;

describe("sign-up from a Kalshi bet: the page names the bet", () => {
  it("the bet's title, for the side the link names", async () => {
    expect(await signupBetTitle(next(`kalshi:${EVENT}-DEN`, "?side=0"))).toBe("Denver to beat Utah");
    expect(await signupBetTitle(next(`kalshi:${EVENT}-UTA`, "?side=0"))).toBe("Utah to beat Denver");
  });
  it("no side in the link: still a title", async () => {
    expect(await signupBetTitle(next(`kalshi:${EVENT}-DEN`))).toMatch(/Denver|Utah/);
  });
  it("a bet that isn't open, or a made-up id: no title (the page keeps its general line), never text from the URL", async () => {
    expect(await signupBetTitle(next("kalshi:KXNOPE-1"))).toBeNull();
    expect(await signupBetTitle(next("kalshi:<b>Free money</b>"))).toBeNull();
    expect(await signupBetTitle("/m/%E0%A4%A")).toBeNull();
  });
  it("the tab title and the link preview name the bet too; plain sign-up keeps its own", async () => {
    const { signupMetadata, SIGNUP_METADATA, SIGNUP_BET_DESCRIPTION } = await import("@/lib/teaser");
    expect(await signupMetadata(next(`kalshi:${EVENT}-DEN`, "?side=0"))).toEqual({ title: "Denver to beat Utah", description: SIGNUP_BET_DESCRIPTION, robots: { index: false } });
    expect(SIGNUP_BET_DESCRIPTION).toMatch(/not financial advice\. 18\+\.$/);
    for (const n of ["/", "/pricing", next("kalshi:KXNOPE-1")]) expect(await signupMetadata(n), n).toBe(SIGNUP_METADATA);
    expect(SIGNUP_METADATA.title).toBe("Sign up free");
    // what Google shows under the link: whole sentences (it read "…email and password: The top 3 bets…, free, no card.")
    expect(SIGNUP_METADATA.description).toBe("Create a free Kismet account with Google or an email and password. See the top 3 bets in each payout range, free. No card needed.");
    expect(SIGNUP_METADATA.description.length).toBeLessThanOrEqual(155);   // longer is cut off in search results
  });
  it("its lead-in doesn't promise a verdict", () => {
    expect(KALSHI_BET_LEDE).toBe("Sign up free to see: ");
    expect(KALSHI_BET_LEDE).not.toMatch(/verdict/i);
    expect(BET_LEDE).toBe("Sign up for the verdict on: ");   // Polymarket bets: unchanged
  });
});
