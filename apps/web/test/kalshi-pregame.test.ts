// Dec 7: Kismet lists Kalshi bets before the game only. A row carries an estimated game start (kalshi_index.json, 11th element);
// a started game is never a bet, a search hit or a Free sample row, and its detail page says so.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index";
import { kalshiBetMarket } from "@/lib/data/kalshi-home";
import { gameStarted } from "@/lib/data/kalshi-detail";
import { freeTopRows } from "@/lib/data/respond";
import { isKalshiGame } from "@/lib/kalshiGame";
import { KalshiDetail } from "@/components/market/KalshiDetail";
import { isClosed } from "@/components/watch/MyList";
import { gameTime, timeIsStart } from "@/lib/format";
import type { KalshiIndexFile } from "@/lib/types";
import type { Row } from "@/lib/filters/apply";

vi.mock("@/lib/auth/server", () => ({ getMe: async () => ({ user: { id: "u1", email: "u@x.test" }, tier: "premium", beta: false }) }));

const SCAN = 1795111601;
type Tuple = KalshiIndexFile["rows"][number];
const row = (ticker: string, over: Partial<Record<number, unknown>> = {}): Tuple =>
  Object.assign([ticker, "Colts at Texans", "Houston", "sports.nfl", ticker.split("-")[0], 82, 84, 83, 1000, SCAN + 86_400], over) as Tuple;

describe("games that have started are not bets", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("a bet with no start time (weather, prices) that has closed says so and has no button (Dec 24)", () => {
    const m = kalshiBetMarket(row("KXHIGHNY-26DEC00-X", { 9: SCAN + 600 }), new Map(), SCAN)!;
    const html = (openS: number) => renderToStaticMarkup(createElement(KalshiDetail, { m, sideIndex: 0, nowS: SCAN, openS }));
    expect(html(600)).toContain("venue-button");
    expect(html(600)).not.toContain("This bet has closed.");
    expect(html(-1)).toContain("This bet has closed.");
    expect(html(-1)).not.toContain("venue-button");
  });

  it("kalshiBetMarket drops a row whose start is at or before the scan; later, unknown and 10-element rows stay", () => {
    expect(kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: SCAN - 3600 }), new Map(), SCAN)).toBeNull();
    expect(kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: SCAN }), new Map(), SCAN)).toBeNull();
    expect(kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: SCAN + 3600 }), new Map(), SCAN)!.starts_at).toBe(SCAN + 3600);
    expect(kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: null }), new Map(), SCAN)).not.toBeNull();
    expect(kalshiBetMarket(row("KXNFLGAME-26DEC00-X"), new Map(), SCAN)!.starts_at).toBeUndefined();   // an old file
    expect(kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: SCAN - 60 }), new Map(), SCAN, undefined, true)!.starts_at).toBe(SCAN - 60);   // detail page
  });

  it("the index schema reads rows of 10 and 11 elements; a search hides a started game", () => {
    const rows: Tuple[] = [row("A-1"), row("B-1", { 10: SCAN + 100 }), row("C-1", { 10: SCAN - 100 })];
    const ix = indexFromFile({ meta: { source: "Kalshi", attribution: "", fetched_at: SCAN, n: 3, columns: [] }, rows });
    expect(searchKalshi(ix, { page: 1, page_size: 10 }, SCAN).rows.map((r) => r.ticker).sort()).toEqual(["A-1", "B-1"]);
  });

  it("a game under way reads Started at its start, not Closed at Kalshi's deadline two days on, and is over in My list (Jan 2)", () => {
    const t = row("KXNFLGAME-26DEC06INDHOU-HOU", { 9: SCAN + 47 * 3600, 10: SCAN - 3600 }), m = kalshiBetMarket(t, new Map(), SCAN, undefined, true)!;
    expect(m.closes_at).toBe(SCAN - 3600);
    expect(timeIsStart(m)).toBe(true);
    expect(isClosed(m as never, null, SCAN * 1000)).toBe(true);
    const html = renderToStaticMarkup(createElement(KalshiDetail, { m, sideIndex: 0, nowS: SCAN, zone: "America/New_York" }));
    expect(html).toContain(`Started ${gameTime(SCAN - 3600, SCAN * 1000, "America/New_York", true)}`);
    expect(html).not.toContain("Closed");
    // a golf tournament under way is no game: its real close
    expect(kalshiBetMarket(row("KXPGATOUR-THMA27-SSCH", { 3: "sports.golf", 9: SCAN + 47 * 3600, 10: SCAN - 3600 }), new Map(), SCAN, undefined, true)!.closes_at).toBe(SCAN + 47 * 3600);
  });

  it("the detail page says the game has started and has no bet button", () => {
    const m = kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: SCAN - 60 }), new Map(), SCAN, undefined, true)!;
    expect(gameStarted(m, SCAN)).toBe(true);
    const html = renderToStaticMarkup(createElement(KalshiDetail, { m, sideIndex: 0, nowS: SCAN }));
    expect(html).toContain("This game has started. Kismet lists bets before the game only.");
    expect(html).not.toContain("venue-button");
    expect(html).toContain("Bet only what you can afford to lose.");
    const open = kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: SCAN + 600 }), new Map(), SCAN)!;
    const live = renderToStaticMarkup(createElement(KalshiDetail, { m: open, sideIndex: 0, nowS: SCAN }));
    expect(live).not.toContain("This game has started");
    expect(live).toContain("venue-button");
  });

  it("with no sportsbook chance the page shows the Kalshi price once, not a second 'Kalshi price:' line", () => {
    const m = kalshiBetMarket(row("KXNFLGAME-26DEC00-X", { 10: SCAN + 600 }), new Map(), SCAN)!;
    const html = renderToStaticMarkup(createElement(KalshiDetail, { m, sideIndex: 0, nowS: SCAN }));
    expect(html).toContain("chance (Kalshi price)");   // the card says "82% chance": the page calls the same number the same thing
    expect(html).toMatch(/data-slot="stake"[^>]*>\$(<!-- -->)?10(<!-- -->)? → (<!-- -->)?\$1\d\.\d\d</);
    expect(html).not.toContain("Kalshi price: ");
    expect(html).not.toContain('data-slot="chance-line"');
    const fair = { ...m, sides: m.sides.map((x, i) => (i === 0 ? { ...x, fair: { prob: 0.9, books: 2 } } : x)) } as typeof m;
    const sharp = renderToStaticMarkup(createElement(KalshiDetail, { m: fair, sideIndex: 0, nowS: SCAN }));
    expect(sharp).toContain('data-slot="chance-line"');
    expect(sharp).not.toContain("chance (Kalshi price)");   // the chance is the sportsbooks' then, on its own line
  });
});

describe("the Free sample takes real games first", () => {
  const bet = (ticker: string, ask: number) => {
    const m = kalshiBetMarket(row(ticker, { 5: ask - 2, 6: ask }), new Map(), SCAN)!;
    return { market: m, side: m.sides[0]! } as Row;
  };
  it("within a payout range Kalshi games come before props and fantasy; chance order holds inside each group", () => {
    const rows = [bet("KXNFLPASSYDS-26DEC00-A", 90), bet("KXNFLFFWEEK-26DEC00-B", 89), bet("KXNFLGAME-26DEC00-C", 80), bet("KXNBASPREAD-26DEC00-D", 85), bet("KXNBAGAME-26DEC00-E", 70)];
    expect(rows.map((r) => isKalshiGame(r.market))).toEqual([false, false, true, true, true]);
    const ids = (n: number) => { const s = freeTopRows(rows, true); return [...s].slice(0, n); };
    const top = ids(3).map((id) => id.replace("kalshi:", "")).sort();
    expect(top).toEqual(["KXNBAGAME-26DEC00-E", "KXNBASPREAD-26DEC00-D", "KXNFLGAME-26DEC00-C"]);
  });
  it("without any game in the range, props keep their chance order", () => {
    const rows = [bet("KXNFLPASSYDS-26DEC00-A", 90), bet("KXNFLFFWEEK-26DEC00-B", 89)];
    expect(freeTopRows(rows, true).size).toBe(2);
  });
});
