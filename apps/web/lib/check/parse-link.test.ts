import { describe, expect, it } from "vitest";
import { linkIn, parseLink, resolveLink, unreadLinkText } from "./parse-link";
import type { StoreMarket } from "@/lib/types";

const mk = (o: Partial<StoreMarket> & { id: string; slug: string }) => ({ venue: undefined, ...o }) as unknown as StoreMarket;
const markets = [
  mk({ id: "101", slug: "nfl-ind-hou-2026-11-20", market_slug: "nfl-ind-hou-2026-11-20-moneyline", us: { slug: "aec-nfl-101", url: "", side: 0, ask: 0.5, fee: 0.01, edge: 0, roi_pct: 0 }, kalshi_ticker: "KXNFLGAME-26NOV20INDHOU-HOU" }),
  mk({ id: "102", slug: "nfl-ind-hou-2026-11-20", market_slug: "nfl-ind-hou-2026-11-20-spread" }),
  mk({ id: "103", slug: "nba-lal-bos-2026-11-21", market_slug: "nba-lal-bos-2026-11-21-moneyline", kalshi_matched_ticker: "KXNBAGAME-26NOV21LALBOS-LAL" }),
  mk({ id: "us-7", slug: "aec-nba-7", market_slug: "aec-nba-7-lal", venue: "us" }),
];
const store = { markets, bySlug: new Map([["nfl-ind-hou-2026-11-20", [markets[0]!, markets[1]!]], ["aec-nba-7", [markets[3]!]]]) };
const id = (u: string) => { const p = parseLink(u); return p ? resolveLink(p, store)?.id ?? null : null; };

// Dec 24: a Polymarket game page's address (what the browser shows with a game open) was refused as "doesn't go to a bet".
describe("Polymarket game pages (polymarket.com/sports/…)", () => {
  it("the game page: league, then the game's slug", () => {
    expect(parseLink("https://polymarket.com/sports/nfl/nfl-ind-hou-2026-11-20")).toEqual({ venue: "polymarket", parts: ["nfl-ind-hou-2026-11-20"] });
    expect(parseLink("polymarket.com/sports/nba/nba-hou-mem-2026-12-18?tid=17")?.parts).toEqual(["nba-hou-mem-2026-12-18"]);
    expect(parseLink("https://www.polymarket.com/sports/nba/nba-lal-den-2026-12-19/")?.parts).toEqual(["nba-lal-den-2026-12-19"]);
  });
  it("the older shape with the week in it", () => {
    expect(parseLink("https://polymarket.com/sports/nba-2026/games/week/3/nba-bos-phi-2025-10-31")).toEqual({ venue: "polymarket", parts: ["nba-bos-phi-2025-10-31"] });
  });
  it("it is the same bet as the game's /event/ link", () => {
    expect(id("https://polymarket.com/sports/nfl/nfl-ind-hou-2026-11-20")).toBe("101");
    expect(id("https://polymarket.com/sports/nfl/nfl-ind-hou-2026-11-20")).toBe(id("https://polymarket.com/event/nfl-ind-hou-2026-11-20"));
  });
  it("pasted from a share sheet, with the title in front", () => {
    expect(id("Colts vs. Texans https://polymarket.com/sports/nfl/nfl-ind-hou-2026-11-20")).toBe("101");
  });
  it("a list of games names no game: still unread, with the line that says so", () => {
    for (const u of ["https://polymarket.com/sports/nba/games", "https://polymarket.com/sports/nba/hub", "https://polymarket.com/sports/basketball/games/live",
      "https://polymarket.com/sports/nba/games?week=5", "https://polymarket.com/sports/nba-2026/games/week/3", "https://polymarket.com/sports", "https://polymarket.com/sports/2026-12-18",
      "https://polymarket.com/sports/nba/props"]) {
      expect(parseLink(u), u).toBeNull();
      expect(unreadLinkText(u), u).toBe("That Polymarket link doesn't go to a bet. Open the bet on Polymarket and copy its link.");
    }
  });
  it("a game page is no longer called unreadable", () => {
    expect(unreadLinkText("https://polymarket.com/sports/nba/nba-hou-mem-2026-12-18")).toBeNull();
  });
  it("only on Polymarket", () => {
    expect(parseLink("https://example.com/sports/nba/nba-hou-mem-2026-12-18")).toBeNull();
    expect(parseLink("https://kalshi.com/sports/nba/nba-hou-mem-2026-12-18")).toBeNull();
    expect(parseLink("https://polymarket.us/sports/nba/nba-hou-mem-2026-12-18")?.venue).toBe("polymarket-us");
  });
});

describe("parseLink", () => {
  it("polymarket.com event link", () => expect(parseLink("https://polymarket.com/event/nfl-ind-hou-2026-11-20")).toEqual({ venue: "polymarket", parts: ["nfl-ind-hou-2026-11-20"] }));
  it("polymarket.com event + market slug, www and query string", () =>
    expect(parseLink("https://www.polymarket.com/event/a/b?tid=1")).toEqual({ venue: "polymarket", parts: ["a", "b"] }));
  it("polymarket.us event and market links", () => {
    expect(parseLink("https://polymarket.us/event/aec-nfl-101")?.venue).toBe("polymarket-us");
    expect(parseLink("polymarket.us/market/aec-nfl-101")?.parts).toEqual(["aec-nfl-101"]);
  });
  it("kalshi.com market link, with and without ticker segment", () => {
    expect(parseLink("https://kalshi.com/markets/kxnflgame")).toEqual({ venue: "kalshi", parts: ["kxnflgame"] });
    expect(parseLink("https://kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou")?.parts).toHaveLength(3);
  });
  it("rejects other hosts, other paths, junk and non-http", () => {
    expect(parseLink("https://example.com/event/x")).toBeNull();
    expect(parseLink("https://polymarket.com/profile/x")).toBeNull();
    expect(parseLink("https://polymarket.com/event/")).toBeNull();
    expect(parseLink("lakers vs celtics")).toBeNull();
    expect(parseLink("")).toBeNull();
    expect(parseLink("javascript:alert(1)")).toBeNull();
    expect(parseLink("https://evilpolymarket.com/event/x")).toBeNull();
  });
});

describe("resolveLink: the market id the card uses", () => {
  it("polymarket.com market slug → that market; event slug alone → first market of the event", () => {
    expect(id("https://polymarket.com/event/nfl-ind-hou-2026-11-20/nfl-ind-hou-2026-11-20-spread")).toBe("102");
    expect(id("https://polymarket.com/event/nfl-ind-hou-2026-11-20")).toBe("101");
  });
  // Jan 1: the first bet of an event had closed and its link answered "couldn't find an open bet", with the others open
  it("event slug alone, told which bets are open → the first open one; the first of all when none is, or when not told", () => {
    const p = parseLink("https://polymarket.com/event/nfl-ind-hou-2026-11-20")!;
    expect(resolveLink(p, store, (m) => m.id !== "101")?.id).toBe("102");
    expect(resolveLink(p, store, () => true)?.id).toBe("101");
    expect(resolveLink(p, store, () => false)?.id).toBe("101");   // the caller says it is closed, as before
    // a link that names one bet is that bet, open or not: the person asked about it
    expect(resolveLink(parseLink("https://polymarket.com/event/nfl-ind-hou-2026-11-20/nfl-ind-hou-2026-11-20-moneyline")!, store, (m) => m.id !== "101")?.id).toBe("101");
  });
  it("polymarket.us twin slug → the international market's id; a US-only market → its us- id", () => {
    expect(id("https://polymarket.us/event/aec-nfl-101")).toBe("101");
    expect(id("https://polymarket.us/event/aec-nba-7")).toBe("us-7");
    expect(id("https://polymarket.us/market/aec-nba-7-lal")).toBe("us-7");
  });
  it("kalshi ticker (any case) → the matched market", () => {
    expect(id("https://kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou")).toBe("101");
  });
  it("kalshi_matched_ticker (kalshi_ticker unset) resolves from its kalshi.com link; kalshi_ticker still works", () => {
    expect(id("https://kalshi.com/markets/kxnbagame/nba-game/kxnbagame-26nov21lalbos-lal")).toBe("103");
    expect(id("https://kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou")).toBe("101");
  });
  it("unknown links resolve to null", () => {
    expect(id("https://polymarket.com/event/nope")).toBeNull();
    expect(id("https://kalshi.com/markets/zzz")).toBeNull();
    expect(id("https://polymarket.us/event/nope")).toBeNull();
  });
});

describe("a pasted link we can't read gets a straight answer, not a word search", () => {
  it("another site: names the two we read", () => {
    for (const l of ["https://www.fanduel.com/x", "www.draftkings.com/bet/1", "sportsbook.fanduel.com/nba", "https://notkalshi.com/markets/kxnbagame/x"])
      expect(unreadLinkText(l), l).toBe("We can only read Kalshi and Polymarket links. Try the team or topic instead.");
  });
  it("Kalshi or Polymarket, but not a bet: says where to copy the link", () => {
    for (const l of ["https://kalshi.com/", "https://kalshi.com/portfolio", "kalshi.com/sports", "https://kalshi.com/markets"])
      expect(unreadLinkText(l), l).toBe("That Kalshi link doesn't go to a bet. Open the bet on Kalshi and copy its link.");
    expect(unreadLinkText("https://polymarket.com/sports")).toMatch(/^That Polymarket link/);
  });
  it("links we read, and words, are left alone", () => {
    for (const q of ["https://kalshi.com/markets/kxnbagame/x/KXNBAGAME-1", "polymarket.com/event/fed-decision", "Lakers", "utah jazz", "49ers", "St. Louis", "crypto.com", "Crypto.com Arena", "BTC/USD", "U.S. election", ""])
      expect(unreadLinkText(q), q).toBeNull();
  });
});

// Dec 24: a phone's share sheet pastes the title with the link, and that was searched as words and found nothing.
describe("a link pasted with words around it", () => {
  const EVENT = { venue: "polymarket", parts: ["nfl-ind-hou-2026-11-20"] };
  it("the share sheet's \"title + link\" is read as the link", () => {
    for (const t of [
      "Colts vs. Texans https://polymarket.com/event/nfl-ind-hou-2026-11-20",
      "Check this out: https://polymarket.com/event/nfl-ind-hou-2026-11-20.",
      "https://polymarket.com/event/nfl-ind-hou-2026-11-20 what do you think?",
      "Colts vs. Texans\npolymarket.com/event/nfl-ind-hou-2026-11-20?tid=1",
      "Colts vs. Texans (https://www.polymarket.com/event/nfl-ind-hou-2026-11-20)",
    ]) expect(parseLink(t), t).toEqual(EVENT);
    expect(parseLink("Bet on this https://kalshi.com/markets/kxnflgame/nfl-game/kxnflgame-26nov20indhou-hou!")).toEqual({ venue: "kalshi", parts: ["kxnflgame", "nfl-game", "kxnflgame-26nov20indhou-hou"] });
    expect(id("Colts vs. Texans https://polymarket.com/event/nfl-ind-hou-2026-11-20/nfl-ind-hou-2026-11-20-spread")).toBe("102");
  });
  it("words stay words: no address, another site's address, or two addresses", () => {
    for (const t of ["colts texans", "will the texans win", "see https://example.com/event/x now", "polymarket or kalshi",
      "https://polymarket.com/event/a and https://polymarket.com/event/b"]) expect(parseLink(t), t).toBeNull();
    expect(linkIn("colts  texans")).toBe("colts  texans");
  });
  it("a venue page that isn't a bet, pasted with words, still gets the plain note", () => {
    expect(unreadLinkText("look at this https://polymarket.com/sports")).toMatch(/^That Polymarket link/);
    expect(unreadLinkText("colts texans")).toBeNull();
  });
  it("one token is untouched", () => {
    expect(linkIn(" https://polymarket.com/event/a ")).toBe("https://polymarket.com/event/a");
    expect(linkIn("texans")).toBe("texans");
  });
});

describe("polymarket.com/market/<slug>", () => {
  it("one bet's own address finds that bet", () => {
    expect(parseLink("https://polymarket.com/market/nfl-ind-hou-2026-11-20-spread")).toEqual({ venue: "polymarket", parts: ["nfl-ind-hou-2026-11-20-spread"] });
    expect(id("https://polymarket.com/market/nfl-ind-hou-2026-11-20-spread")).toBe("102");
    expect(id("https://polymarket.com/market/not-a-bet")).toBeNull();
    expect(parseLink("https://polymarket.com/market/")).toBeNull();
  });
});

// Dec 27: Polymarket's pages in another language put it first in the address. Copied from there, the link was "doesn't go to a bet".
describe("a Polymarket link from a page in another language", () => {
  it("is the same bet as the plain link", () => {
    for (const lang of ["es", "zh", "fr", "ko", "pt-BR", "zh-Hant"]) {
      expect(parseLink(`https://polymarket.com/${lang}/event/nfl-ind-hou-2026-11-20`), lang).toEqual(parseLink("https://polymarket.com/event/nfl-ind-hou-2026-11-20"));
      expect(parseLink(`polymarket.com/${lang}/event/some-event/some-market?tid=1`), lang).toEqual({ venue: "polymarket", parts: ["some-event", "some-market"] });
      expect(parseLink(`https://polymarket.com/${lang}/market/some-market`), lang).toEqual({ venue: "polymarket", parts: ["some-market"] });
      expect(parseLink(`https://polymarket.com/${lang}/sports/nba/nba-hou-mem-2026-12-18`), lang).toEqual({ venue: "polymarket", parts: ["nba-hou-mem-2026-12-18"] });
      expect(unreadLinkText(`https://polymarket.com/${lang}/event/nfl-ind-hou-2026-11-20`), lang).toBeNull();
    }
  });
  it("only in front of a page we read: a language's front page, a list, or a longer first part is still not a bet", () => {
    for (const u of ["https://polymarket.com/es", "https://polymarket.com/es/", "https://polymarket.com/es/event", "https://polymarket.com/es/sports/nba/games", "https://polymarket.com/es/leaderboard/x",
      "https://polymarket.com/esp/event/some-event", "https://polymarket.com/e/event/some-event", "https://polymarket.com/es/fr/event/some-event"]) {
      expect(parseLink(u), u).toBeNull();
    }
  });
  it("Kalshi has no such pages: its addresses are read as before", () => {
    expect(parseLink("https://kalshi.com/es/markets/kxnbagame/x/KXNBAGAME-1")).toBeNull();
    expect(parseLink("https://kalshi.com/markets/kxnbagame/x/KXNBAGAME-1")).toEqual({ venue: "kalshi", parts: ["kxnbagame", "x", "KXNBAGAME-1"] });
  });
});

// Dec 27: "kalshi.com" typed on its own has no path, so it was searched as words and answered with four unrelated bets.
describe("a site's name on its own", () => {
  it("is a link to no bet, said the same way as any other", () => {
    for (const l of ["kalshi.com", "Kalshi.com", "kalshi.com/", "www.kalshi.com", "trading.kalshi.com", " kalshi.com "])
      expect(unreadLinkText(l), l).toBe("That Kalshi link doesn't go to a bet. Open the bet on Kalshi and copy its link.");
    for (const l of ["polymarket.com", "polymarket.us", "polymarket.com/"])
      expect(unreadLinkText(l), l).toBe("That Polymarket link doesn't go to a bet. Open the bet on Polymarket and copy its link.");
    expect(unreadLinkText("kismetodds.com")).toBe("That Kismet link doesn't go to a bet. Open the bet and copy its link.");
  });
  it("words stay words: a site's name without its ending, or inside a sentence", () => {
    for (const w of ["kalshi", "polymarket", "kalshi nfl", "kalshi.com lakers", "notkalshi.com", "kalshi.co", "lakers"])
      expect(unreadLinkText(w), w).toBeNull();
  });
});

describe("more than one link in a paste (Jan 1)", () => {
  it("a share text that repeats its own link is one link; two different bets are two", async () => {
    const { linkIn, venueLinks } = await import("./parse-link");
    const a = "https://kalshi.com/markets/kxnflgame/kxnflgame-26dec06indhou", b = "https://polymarket.com/event/nba-hou-mem-2026-12-18";
    expect(venueLinks(`Look: ${a}. Again: ${a}`)).toEqual([a]);
    expect(linkIn(`Look: ${a}. Again: ${a}`)).toBe(a);
    expect(venueLinks(`${a} ${b}`)).toEqual([a, b]);
    expect(venueLinks(`${a}\n${b})`)).toEqual([a, b]);
    expect(venueLinks("colts texans")).toEqual([]);
    // one bet written two ways is one link, the way it was first written
    expect(venueLinks("polymarket.com/event/x https://www.polymarket.com/event/x?tid=1")).toEqual(["polymarket.com/event/x"]);
    expect(venueLinks(`${a}/ ${a.toUpperCase().replace("HTTPS", "https")}`)).toEqual([`${a}/`]);
    expect(venueLinks(a)).toEqual([a]);
  });
  it("two of our own links are two, though they differ only after the '?'", async () => {
    const { kismetBet, kismetParlay, linkIn, venueLinks } = await import("./parse-link");
    const bet = (m: string, more = "") => `https://kismetodds.com/check?m=kalshi%3A${m}${more}`, legs = (l: string) => `https://kismetodds.com/check/combo?legs=${l}`;
    for (const two of [[bet("KXNFLGAME-27JAN03NEDEN-DEN"), bet("KXNBAGAME-27JAN02LALBOS-LAL")], [bet("A-1-B", "&side=0"), bet("A-1-B", "&side=1")], [legs("a:0,b:1"), legs("a:0,c:1")]]) {
      const typed = two.join(" and ");
      expect(venueLinks(typed)).toEqual(two);
      expect(linkIn(typed)).toBe(typed);   // not the first one, silently
      expect(kismetBet(typed) ?? kismetParlay(typed)).toBeNull();
    }
    // the same one twice, with a tracking tail or "&side=0", is one
    expect(venueLinks(`${bet("A-1-B")} ${bet("A-1-B", "&side=0&utm_source=x")}.`)).toEqual([bet("A-1-B")]);
    expect(kismetBet(`${bet("A-1-B")} ${bet("A-1-B")}`)).toEqual({ m: "kalshi:A-1-B", side: 0 });
  });
});
