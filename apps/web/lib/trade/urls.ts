// Venue links (T-295: own module, so the trade button on every bet card doesn't pull the order schemas and zod).

/** A dated game or day, "KXNBAGAME-26DEC22LALBOS-LAL": series, event (its date and teams), then the market's own last part. */
const DATED = /^([A-Z0-9]+)-(\d\d[A-Z]{3}\d\d[A-Z0-9]*)-[A-Z0-9.]+$/;

/** Kalshi's page for the bet (Dec 22): the game's own page when the ticker names one, else the series page (every game of the league).
 *  Kalshi's event page is /markets/<series>/<any words>/<event ticker>. Its API returns the event ticker only on the full crawl, not in
 *  kalshi_index.json, so it is read off the ticker, for dated tickers only: right for all 11,605 open markets of that shape checked against
 *  Kalshi's API on Dec 22; undated ones (elections, "by 2050") often break the pattern and keep the series page. */
export function kalshiPageUrl(series: string, ticker: string): string {
  const s = series.toLowerCase();
  const m = DATED.exec(ticker.toUpperCase());
  return m && m[1]!.toLowerCase() === s ? `https://kalshi.com/markets/${s}/x/${s}-${m[2]!.toLowerCase()}` : `https://kalshi.com/markets/${s}`;
}

export const kalshiMarketUrl = (ticker: string) => {
  const m = DATED.exec(ticker.toUpperCase());
  return m ? kalshiPageUrl(m[1]!, ticker) : `https://kalshi.com/markets/${encodeURIComponent(ticker.toLowerCase())}`;
};
