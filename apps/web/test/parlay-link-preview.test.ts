// A shared parlay's link (/check/combo?legs=…) read "Parlay checker. Add 2 or more bets…" in a chat (Dec 31), as if the friend had sent an empty form.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/components/check/ComboClient", () => ({ ComboClient: () => null }));
import { generateMetadata } from "@/app/check/combo/page";
import { metadata as signedOut } from "@/app/signed-out/check/combo/page";
import { comboUrl } from "@/lib/check/comboLegs";
import { PARLAY_METADATA } from "@/lib/check/parlayPreview";

const PLAIN = { ...PARLAY_METADATA, alternates: { canonical: "/check/combo" } };
const at = (url: string) => generateMetadata({ searchParams: Promise.resolve(Object.fromEntries(new URL(url, "http://k").searchParams)) });

describe("a shared parlay's preview", () => {
  it("says it is a parlay, and of how many bets", async () => {
    const m = await at(comboUrl([{ m: "kalshi:KXSB-27-SF", side: 1 }, { m: "123", side: 0 }, { m: "456", side: 0 }], true));
    expect(m.title).toBe("A parlay of 3 bets");
    expect(m.description).toContain("See the 3 bets, the chance they all win");
    expect((await at(comboUrl([{ m: "123", side: 0 }, { m: "456", side: 0 }], true))).description).toContain("See the 2 bets, the chance both win");
    expect(m.alternates?.canonical).toBe("/check/combo");
  });
  it("the plain page, and one with a single bet, keep their own words", async () => {
    for (const u of ["/check/combo", comboUrl([{ m: "123", side: 0 }], false), "/check/combo?legs=,,"]) expect(await at(u), u).toEqual(PLAIN);
    expect(signedOut).toEqual(PLAIN);
  });
});
