// A link pasted alone into Check a bet, with what a sentence or a mail app left around it. The full stop after it became part of the
// bet's name, so the bet was never found; "<https://…>" was searched as a word (Dec 25).
import { describe, expect, it } from "vitest";
import { kismetBet, linkIn, parseLink, unreadLinkText } from "@/lib/check/parse-link";

const KALSHI = "https://kalshi.com/markets/kxnbagame/professional-basketball-game/kxnbagame-26nov19lacsas";
const READ = { venue: "kalshi", parts: ["kxnbagame", "professional-basketball-game", "kxnbagame-26nov19lacsas"] };

describe("a lone link with something around it", () => {
  it.each([".", ",", "!", "?", ")", ">", '"', "'", "”", ").", "...", "?utm_source=share."])("after it: %s", (tail) => {
    expect(parseLink(KALSHI + tail)).toEqual(READ);
  });
  it.each([["<", ">"], ["(", ")"], ['"', '"'], ["'", "'"], ["“", "”"], ["[", "]"], ["<", ">."]])("around it: %s…%s", (a, b) => {
    expect(parseLink(a + KALSHI + b)).toEqual(READ);
    expect(unreadLinkText(a + KALSHI + b)).toBeNull();
  });
  it("without https://, and a Polymarket link, and one of ours", () => {
    expect(parseLink("kalshi.com/markets/kxnbagame/x/kxnbagame-26nov19lacsas.")).toEqual({ venue: "kalshi", parts: ["kxnbagame", "x", "kxnbagame-26nov19lacsas"] });
    expect(parseLink("<https://polymarket.com/event/nfl-ind-hou-2026-11-20>")).toEqual({ venue: "polymarket", parts: ["nfl-ind-hou-2026-11-20"] });
    expect(kismetBet("(https://kismetodds.com/m/kalshi:KXNBAGAME-26NOV19LACSAS-LAC?side=1).")).toEqual({ m: "kalshi:KXNBAGAME-26NOV19LACSAS-LAC", side: 1 });
  });
  it("another site's link still gets its own line, not a word search", () => {
    expect(unreadLinkText("<https://draftkings.com/event/123>")).toBe("We can only read Kalshi and Polymarket links. Try the team or topic instead.");
  });
});

describe("what does not change", () => {
  it("a clean link", () => {
    expect(linkIn(KALSHI)).toBe(KALSHI);
    expect(linkIn(`${KALSHI}?utm_source=share#trade`)).toBe(`${KALSHI}?utm_source=share#trade`);
  });
  it("one word that is not an address keeps its punctuation: it is searched as typed", () => {
    for (const w of ["lakers.", "vs.", "(lakers)", '"chiefs"', "u.s.", "49ers!", "st.louis"]) expect(linkIn(w)).toBe(w);
  });
  it("a link among words, as a share sheet pastes it", () => {
    expect(linkIn(`Check this out: ${KALSHI}.`)).toBe(KALSHI);
    expect(linkIn(`See <${KALSHI}> now`)).toBe(KALSHI);
  });
});
