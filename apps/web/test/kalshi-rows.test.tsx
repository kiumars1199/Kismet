// Dec 24: a Kalshi row on All bets says the bet in words, what it pays, when the game starts, and opens our own page.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KalshiResults } from "@/components/screener/KalshiResults";
import type { KalshiRow } from "@/lib/data/kalshi-index";
import { closesIn } from "@/lib/format";

const now = Math.floor(Date.now() / 1000);
const row = (p: Partial<KalshiRow>): KalshiRow => ({ ticker: "KXNBAGAME-26DEC30LACSAS-SAS", title: "Clippers at Spurs", subtitle: "Spurs", topic: "sports.nba", price_cents: 63, yes_bid_cents: 62, ask_cents: 63, volume: 500_000,
  closes_at: now + 14 * 86_400, starts_at: now + 5 * 3600 + 60, url: "https://kalshi.com/markets/x", venue: "kalshi", ...p });
const html = (p: Partial<KalshiRow>) => renderToStaticMarkup(<KalshiResults page={{ total: 1, page: 1, page_size: 50, pages: 1, rows: [row(p)] }} />).replace(/<!-- -->/g, "");

describe("a Kalshi row on All bets", () => {
  it("names the bet, its price, its payout after the fee, and the game's start", () => {
    const h = html({ has_page: true });
    expect(h).toContain("Spurs to beat Clippers");
    expect(h).toMatch(/63%.*pays <span[^>]*>1\.5\dx/);
    expect(h).toContain("Starts in 5h");
    expect(h).toContain('href="/m/kalshi%3AKXNBAGAME-26DEC30LACSAS-SAS?side=0"');
    expect(h).not.toContain("¢");
  });
  it("a bet we have no page for still opens on Kalshi; no price means no payout", () => {
    const h = html({ price_cents: null, ask_cents: null, yes_bid_cents: null });
    expect(h).toContain('href="https://kalshi.com/markets/x"');
    expect(h).toContain("No price yet");
    expect(h).not.toContain("pays ");
  });
  it("a last trade with nobody selling is a price but not a payout, and says so (Dec 27)", () => {
    const h = html({ ask_cents: null, has_page: true });
    expect(h).toContain("last price, none for sale");
    expect(html({ has_page: true })).not.toContain("none for sale");
    expect(html({ price_cents: null, ask_cents: null })).not.toContain("none for sale");
    expect(h).toContain("63%");
    expect(h).not.toContain("pays <");
  });
  it("anything but a game keeps its close, and a far one reads in years", () => {
    expect(html({ topic: "politics", starts_at: null, closes_at: now + 26_518 * 86_400 + 60 })).toContain("Closes in 72 years");
    expect(closesIn(now + 400 * 86_400 + 60)).toBe("400 days");
  });
  it("says the order the bets are in: most traded, or with a search the closest matches (Dec 28)", () => {
    expect(html({})).toContain("prices, most traded first.");
    const h = renderToStaticMarkup(<KalshiResults searched page={{ total: 1, page: 1, page_size: 50, pages: 1, rows: [row({})] }} />).replace(/<!-- -->/g, "");
    expect(h).toContain("prices, closest matches first.");
    expect(h).not.toContain("most traded");
  });
});
