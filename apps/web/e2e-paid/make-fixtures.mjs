// Paid-e2e data: test/fixtures plus one open Politics market (the fixture has none, and F5's e2e picks NFL + Politics).
// Writes test-results/paid-fixtures; the unit tests keep reading test/fixtures untouched, so their counts don't move.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const out = "test-results/paid-fixtures";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync("test/fixtures", out, { recursive: true });

const file = `${out}/markets.json`;
const data = JSON.parse(readFileSync(file, "utf8"));
const base = data.markets.find((m) => m.category === "geopolitics");
data.markets.push({
  ...base,
  id: "f05-politics-1",
  question: "Will the incumbent win the 2026 governor race?",
  event: "2026 governor race",
  event_id: "f05-politics-event",
  slug: "f05-governor-race",
  url: "https://polymarket.com/event/f05-governor-race",
  category: "politics",
  niche: "politics",
  tags: ["politics", "elections"],
});
writeFileSync(file, JSON.stringify(data));

// Step 8 (Live page): two games in progress, as of this build. A start in the past and a close in the future make them live; their Kalshi
// prices come from the in-app stand-in (app/e2e-mock/[...path]/route.ts KALSHI_QUOTES). The home list and search drop started games, so no
// other spec sees them. The older game is written first on purpose: the page must still show the newer start first.
{
  const kf = `${out}/kalshi.json`;
  const k = JSON.parse(readFileSync(kf, "utf8"));
  const now = Math.floor(Date.now() / 1000);
  const close = new Date((now + 3 * 86_400) * 1000).toISOString();
  const mk = (ticker, title, subtitle, topic, start) => {
    const series = ticker.split("-")[0];
    return { ticker, event_ticker: ticker.slice(0, ticker.lastIndexOf("-")), series_ticker: series, title, subtitle, topic, start_ts: start,
      yes_bid_cents: 40, yes_ask_cents: 42, volume: 1000, close_time: close, url: `https://kalshi.com/markets/${series.toLowerCase()}`, source: "Kalshi" };
  };
  k.markets.push(
    mk("KXNHLGAME-26DEC08BOSTOR-TOR", "Boston at Toronto", "Toronto", "sports.nhl", now - 7_200),
    mk("KXNHLGAME-26DEC08BOSTOR-BOS", "Boston at Toronto", "Boston", "sports.nhl", now - 7_200),
    mk("KXNBATOTAL-26DEC08SACDEN-225", "Sacramento at Denver: Total Points", "Over 225.5 points", "sports.nba", now - 3_600),
    mk("KXNBAGAME-26DEC08SACDEN-DEN", "Sacramento at Denver", "Denver", "sports.nba", now - 3_600),
    mk("KXNBAGAME-26DEC08SACDEN-SAC", "Sacramento at Denver", "Sacramento", "sports.nba", now - 3_600),
  );
  writeFileSync(kf, JSON.stringify(k));
}
