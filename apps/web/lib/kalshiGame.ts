import type { Market } from "@/lib/types";

/** A Kalshi bet on a real game: its series is a game, spread or total market (KXNBAGAME, KXSERIEAGAME, KXNFLSPREAD...), not fantasy
 *  (KXNFLFFWEEK...), not esports (KXCS2GAME, KXLOLGAME...). Polymarket rows have no kalshi_ticker and are never "games" here. */
const ESPORTS = /CS2|CSGO|LOL|DOTA|VALORANT|ESPORT/;
export function isKalshiGame(m: Pick<Market, "kalshi_ticker" | "niche">): boolean {
  const series = (m.kalshi_ticker ?? "").split("-")[0]!.toUpperCase();
  return /^KX[A-Z0-9]+(GAME|SPREAD|TOTAL)$/.test(series) && !ESPORTS.test(series) && !/esport/i.test(m.niche ?? "");
}
