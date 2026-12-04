# Match report: odds fixtures to Kalshi and Polymarket sports markets

<!-- generated:match -->

_Generated 2026-12-01 20:40 UTC. Odds: 131 fixtures, 2575 snapshots (nba 8, nfl 14, nhl 12, soccer 97). Venues read: polymarket, kalshi._

## Match rate

`Supported` markets are moneyline, spread and total (everything else is a prop or a period market and is counted under its reason). `all` = matched / every market listed. `supported` = matched / supported. `covered` = matched / supported, leaving out sports we load no odds for. `fixture found` = matched / supported markets of games whose odds fixture was found (the line and market-type coverage).

| Sport | Venue | Games | Games matched | Markets | Supported | Matched | Rate (all) | Rate (supported) | Rate (covered) | Rate (fixture found) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| cfb | kalshi | 47 | 0 | 729 | 729 | 0 | 0.0% | 0.0% | n/a | n/a |
| cfb | polymarket | 19 | 0 | 592 | 580 | 0 | 0.0% | 0.0% | n/a | n/a |
| nba | kalshi | 57 | 24 | 694 | 694 | 81 | 11.7% | 11.7% | 11.7% | 15.8% |
| nba | polymarket | 83 | 16 | 4040 | 842 | 88 | 2.2% | 10.5% | 10.5% | 16.7% |
| ncaab | kalshi | 337 | 0 | 2394 | 2394 | 0 | 0.0% | 0.0% | n/a | n/a |
| ncaab | polymarket | 698 | 0 | 3933 | 3933 | 0 | 0.0% | 0.0% | n/a | n/a |
| nfl | kalshi | 57 | 42 | 682 | 682 | 189 | 27.7% | 27.7% | 27.7% | 29.0% |
| nfl | polymarket | 36 | 21 | 9229 | 1624 | 161 | 1.7% | 9.9% | 9.9% | 20.5% |
| nhl | kalshi | 98 | 36 | 412 | 412 | 107 | 26.0% | 26.0% | 26.0% | 59.4% |
| nhl | polymarket | 60 | 12 | 420 | 420 | 95 | 22.6% | 22.6% | 22.6% | 52.8% |
| soccer | kalshi | 276 | 203 | 1120 | 1120 | 496 | 44.3% | 44.3% | 44.3% | 59.5% |
| soccer | polymarket | 500 | 383 | 9849 | 1747 | 423 | 4.3% | 24.2% | 24.2% | 31.0% |
| **all** | **kalshi** | 872 |  | 6031 | 6031 | 873 | 14.5% | 14.5% | 30.0% | 40.1% |
| **all** | **polymarket** | 1396 |  | 28063 | 9146 | 767 | 2.7% | 8.4% | 16.6% | 26.9% |

## Unmatched reasons

| Reason | Count | Meaning | Where (sport/venue) |
|---|---:|---|---|
| `period_unsupported` | 8956 | half, quarter or period market | nfl/polymarket 6013, soccer/polymarket 2097, nba/polymarket 834, cfb/polymarket 12 |
| `prop_unsupported` | 7842 | player or special prop, not moneyline/spread/total | soccer/polymarket 4745, nba/polymarket 2143, nfl/polymarket 954 |
| `sport_not_covered` | 7636 | no odds loaded for this sport (OddsPapi free budget covers 4 sports) | ncaab/polymarket 3933, ncaab/kalshi 2394, cfb/kalshi 729, cfb/polymarket 580 |
| `line_mismatch` | 3391 | fixture found, book prices that market but not at this line | soccer/polymarket 941, nfl/polymarket 623, nfl/kalshi 463, nba/polymarket 438, nba/kalshi 431, soccer/kalshi 337 |
| `no_odds_event` | 2485 | no odds fixture with this kick-off (league not in the odds board, or too far ahead) | nfl/polymarket 840, soccer/polymarket 361, nba/polymarket 316, soccer/kalshi 284, nhl/polymarket 240, nhl/kalshi 232 |
| `team_total_unsupported` | 2119 | single-team total | soccer/polymarket 1260, nfl/polymarket 638, nba/polymarket 221 |
| `team_name_mismatch` | 25 | an odds fixture starts at that time but the team names differ (alias table gap) | soccer/polymarket 22, soccer/kalshi 3 |

### Examples

- `period_unsupported` (8956)
  - nba/polymarket: Pacers vs. Cavaliers | Pacers vs. Cavaliers: 1H Moneyline
  - nba/polymarket: Pacers vs. Cavaliers | 1H Spread: Cavaliers (-1.5)
  - nfl/polymarket: Chiefs vs. Rams | Chiefs vs. Rams: 2H Moneyline
  - nfl/polymarket: Chiefs vs. Rams | Chiefs vs. Rams: Both Teams to Score Points - 1Q
- `prop_unsupported` (7842)
  - nba/polymarket: Pacers vs. Cavaliers | Donovan Mitchell: Points O/U 26.5
  - nba/polymarket: Pacers vs. Cavaliers | Donovan Mitchell: Points O/U 9.5
  - nfl/polymarket: Chiefs vs. Rams | Exact Margin: Chiefs by 25+
  - nfl/polymarket: Chiefs vs. Rams | Exact Margin: Chiefs by 19-24
- `sport_not_covered` (7636)
  - ncaab/polymarket: Stephen F. Austin Lumberjacks vs. SMU Mustangs | Stephen F. Austin Lumberjacks vs. SMU Mustangs
  - ncaab/polymarket: Stephen F. Austin Lumberjacks vs. SMU Mustangs | Spread: SMU Mustangs (-11.5)
  - cfb/polymarket: Jacksonville State vs. Liberty | Jacksonville State vs. Liberty
  - cfb/polymarket: Jacksonville State vs. Liberty | Spread: Jacksonville State (-20.5)
- `line_mismatch` (3391)
  - nba/polymarket: Pacers vs. Cavaliers | Pacers vs. Cavaliers: O/U 232.5
  - nba/polymarket: Pacers vs. Cavaliers | Pacers vs. Cavaliers: O/U 230.5
  - nfl/polymarket: Chiefs vs. Rams | Spread: Chiefs (-5.5)
  - nfl/polymarket: Chiefs vs. Rams | Spread: Chiefs (-6.5)
- `no_odds_event` (2485)
  - nba/polymarket: Grizzlies vs. Pistons | Grizzlies vs. Pistons
  - nba/polymarket: Nuggets vs. 76ers | Nuggets vs. 76ers
  - nfl/polymarket: Vikings vs. Patriots | Vikings vs. Patriots
  - nfl/polymarket: Vikings vs. Patriots | Spread: Vikings (-1.5)
- `team_total_unsupported` (2119)
  - nba/polymarket: Pacers vs. Cavaliers | Cavaliers Team Total: O/U 120.5
  - nba/polymarket: Pacers vs. Cavaliers | Pacers Team Total: O/U 117.5
  - nfl/polymarket: Chiefs vs. Rams | Chiefs Team Total: O/U 10.5
  - nfl/polymarket: Chiefs vs. Rams | Chiefs Team Total: O/U 12.5
- `team_name_mismatch` (25)
  - soccer/polymarket: Racing Club de Lens / FK Bodø/Glimt vs Racing Club De Lens / Bodoe/Glimt
  - soccer/polymarket: Racing Club de Lens / FK Bodø/Glimt vs Racing Club De Lens / Bodoe/Glimt
  - soccer/kalshi: Hamburg / Schalke vs Hamburger SV / Schalke 04
  - soccer/kalshi: Hamburg / Schalke vs Hamburger SV / Schalke 04

<!-- /generated:match -->

## What the numbers mean

- Odds come from OddsPapi's free tier (Pinnacle), one request per league batch: 4 sports, 15 requests in this build. It
  returns only the fixtures Pinnacle has priced (a few days ahead), which is why `no_odds_event` is large for NBA/NHL/NFL
  and for soccer leagues outside the five requested (Premier League, LaLiga, Serie A, Bundesliga, Champions League).
- `line_mismatch` is mostly ladder tails: Kalshi and Polymarket list spreads and totals far from the main line that Pinnacle
  does not post. No interpolation between lines is done here.
- College sports (`ncaab`, `cfb`) and everything else under `sport_not_covered` have no odds loaded. Adding one costs one
  odds request per refresh of its league plus one participants request the first time.
- `team_name_mismatch` is the alias-table gap to fix next; the examples above name the pairs.
- Kalshi was read for this report with `--research` only (see Kalshi in the terms table). `python -m engine fair` without
  `KALSHI_DATA_PERMISSION=true` or `--research` never calls Kalshi.

## Prior art for the matcher

Pattern used: an alias table plus name normalisation, token containment, a fuzzy ratio as the last resort, and a kick-off
window, applied to both teams of the fixture. This is the approach open-source Kalshi/Polymarket arbitrage bots and
odds-aggregator fixture mappers use. Their repositories could not be read from this environment, so none of their code was
copied; the pattern is reimplemented in `engine/match/names.py`. The one library reused is `rapidfuzz`
(`token_sort_ratio`) for the fuzzy step. The Kalshi parts (series per league, `floor_strike`, `yes_sub_title`, city plus
one letter such as "Los Angeles C") and the Polymarket parts (`sportsMarketType`, `line`, outcome order, Yes/No soccer
moneylines) were written from the live APIs.

## Terms of use per source (can Kismet use it once it charges?)

Read on 2026-12-01. This is a reading of the public text, not legal advice.

| Source | Commercial use once Kismet charges? | Clause |
|---|---|---|
| football-data.co.uk | **No.** Private individuals only. Research and calibration here only; nothing from it may feed the paid product. | "its use is intended for private individuals only, NOT commerical or data training products using automated bots/scrapers/AI" ([data.php](https://football-data.co.uk/data.php)) |
| aussportsbetting.com | **Unknown, and the site cannot be reached.** It answers 403 with a Cloudflare challenge from this environment, so neither the data nor its terms could be read. Not worked around. | Terms unread. Ask the site owner before use. |
| sportsbookreviewsonline.com | **Unusable.** The site returns 404 on every path (gone). | n/a |
| OddsPapi free (v4) | **Probably yes for derived fair values, confirm in writing.** The terms ban reselling the data as a standalone product; they do not mention plan tiers or commercial use. Showing a probability derived from their prices inside an app is not reselling the feed, but Kismet should not expose their odds, and should ask support to confirm. | "You may not resell, repackage, or redistribute our data as a standalone product. We may revoke your access if we detect any misuse or unauthorized distribution." ([terms](https://oddspapi.io/en/legal/terms)). The fair-use clause also covers "exceeding limits, sharing API keys, or scraping". |
| The Odds API free | **Unknown.** `the-odds-api.com` is refused by this environment's egress proxy (HTTP 403 on CONNECT), so its terms could not be read. No key exists and the client is off. | Terms unread. Read before turning it on. |
| Kalshi API | **No, not without written permission.** The Developer Agreement limits API use to the member's own trading and bars collecting, caching or sharing its data. Reading Kalshi for research (this report's `--research` run) is also outside the "own trading" clause, so it is a one-off analysis, not something to schedule; the repo's test fixtures are synthetic, no Kalshi data is committed. | "Use of Kalshi APIs is expressly limited to facilitating a members own trading on the Exchange" and 3.1 "Collecting, caching, aggregating, or storing data or content accessed via the API except for purposes of facilitating your own trading on Kalshi. You may not share such data or content with third parties in any manner without prior written authorization from Kalshi." ([Developer Agreement](https://kalshi-public-docs.s3.amazonaws.com/Kalshi-Developer-Agreement.pdf)). Matches docs/16 section 2. |
| Polymarket Gamma API | **Unclear, lean no without a written OK.** The API is documented for developers, but the Terms of Use bar scraping and bar API data use by capital-markets professionals and market-data distributors, "unless otherwise agreed to in writing". A retail analytics app is probably outside those two groups; the scraping clause is the risk at volume. | "Use any data mining tools, robots, crawlers, or similar data gathering and extraction tools to scrape or otherwise remove data from the Site, any other Interface, or Features" and "Access or use any data ... directly or through an API ... if you are (i) a non-retail, professional entity that engages in capital markets activities ... or (ii) a market data distributor" ([Terms of Use](https://polymarket.com/tos)) |

Flags: Kalshi (needs a data agreement, already the plan in docs/16), football-data.co.uk (research only), aussportsbetting
(unreachable). OddsPapi and Polymarket need a written OK before launch; The Odds API needs its terms read.

## Polymarket vs Kalshi, directly (M3)

<!-- generated:cross -->

_Generated 2026-12-04 01:46 UTC offline from `output/markets.json` (Polymarket scan of 2026-11-17 05:58 UTC). **No Kalshi listing was available, so Matched is not measured.** Run `python -m engine xvenue --research --report docs/launch/match-report.md` (or set `KALSHI_DATA_PERMISSION=true`) from a machine that reaches Kalshi and Polymarket to fill it in._

| Sport | Polymarket markets | Pairable type (moneyline, spread, total) | Kalshi lists this sport | Matched |
|---|---:|---:|---|---|
| cfb | 4072 | 4026 | yes | not measured |
| soccer | 1607 | 316 | yes | not measured |
| nfl | 1505 | 1405 | yes | not measured |
| tennis | 892 | 576 | no | not measured |
| nba | 822 | 381 | yes | not measured |
| nhl | 445 | 445 | yes | not measured |
| esports | 320 | 128 | no | not measured |
| ncaab | 268 | 268 | yes | not measured |
| ufc | 217 | 46 | no | not measured |
| f1 | 70 | 0 | no | not measured |
| cricket | 27 | 27 | no | not measured |
| golf | 7 | 7 | no | not measured |
| sports | 2 | 2 | no | not measured |
| **all sports** | 10254 | 7627 | | |

<!-- /generated:cross -->

### Reading the M3 numbers (written by hand, kept when the block above is regenerated)

- **Status: the live match rate is not measured yet.** The build container reaches neither Kalshi nor Polymarket (both answer 403 at the
  egress proxy), and no real Kalshi listing is committed (Kalshi's terms, see above). The table is therefore the offline count of what the
  committed Polymarket scan (`output/markets.json`, Nov 17) could be paired on: markets of a type the matcher pairs, in a sport Kalshi lists.
  "Matched" fills in on the first run from a machine that can reach both: `python -m engine xvenue --research --report docs/launch/match-report.md`,
  or automatically from the `fair` step when `KALSHI_DATA_PERMISSION=true` (it writes this block from the same run).
- **What the matcher is checked against.** `engine/tests/test_cross.py` (15 cases) on synthetic Kalshi and Polymarket events: city versus
  nickname names (Indiana/Pacers, Los Angeles C/Clippers), reversed team order, the 15-minute window (14 and 15 minutes pair, 16 does not), a different
  game and a different sport never pair, spreads at -9.5 pair while -10.5 does not, the same line on the other team is the complement (Kalshi NO),
  whole-number lines are refused, props and halves are never paired, no Kalshi ask means no pair, two Kalshi events for one game is ambiguous. On the
  sample game files: soccer 7 of 7 eligible markets pair (moneyline for both teams and the draw, spreads, totals at lines Kalshi lists); NBA 2 of 5
  (the moneyline and one spread; Kalshi's sample spreads and totals sit at other lines).
- **Why misses will happen** (from the Dec 1 live listing counts earlier in this report, which saw 6,031 Kalshi and 9,146 Polymarket supported markets):
  1. *Line ladders.* Both venues list spreads and totals far from the main line; a Polymarket rung pairs only when Kalshi lists the same half-point
     (`line_mismatch`). This was the largest supported-market miss against the odds fixtures too (3,391).
  2. *Different market lists.* Polymarket lists many markets the matcher does not pair (player props, exact score, halves, quarters, team totals: about
     18,900 in the Dec 1 listing), none of which are paired by design.
  3. *Sports Kalshi does not list* (tennis, esports, UFC, F1, cricket, golf in the table above).
  4. *Whole-number lines* (`whole_line`), refused because a push can refund on one venue only.
  5. *Kick-off estimate.* Kalshi gives an end-ish time, not a start; the 3-hour lead is a guess until checked live. If `kickoff_gap` is large in the
     first live run, the lead is wrong, not the window.
  6. *Team names outside the tables.* NBA, NFL and NHL go through `names.us_team`; soccer, NCAA and the rest use the alias table and fuzzy match
     (`no_kalshi_game`). The Dec 1 run found 25 soccer pairs that failed on names (Hamburg/Hamburger SV, Bodoe/Glimt).

