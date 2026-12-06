# Coverage

Where the scan's markets go, and why most never become a Best bet. The lead folds this section into model-audit.md.

**Source:** the published `live` branch, commit `67248b4f` ("live data 2026-12-01T07:08Z"), scan `scanned_at`
1796108682. Files: markets.json, flags.json, counts.json, top.json, events.json, spreads.json and venues.json.
The script that builds the tables is in the T-cov1 PR body. It gives each market exactly one reason and asserts that
the reasons add up.

## Headline

| | markets |
|---|---|
| Seen: two-outcome Polymarket markets with a two-sided book, at any horizon (proxy, see below) | 38,560 |
| Scored by the model (markets.json) | 13,530 |
| Model's estimated edge after fee is above 0 | 4,612 |
| Tier "edge" ("lower confidence": at least 2¢ after fee, live book, no confidence or record gate) | 2,137 |
| Tier "best" (flags.json) | 474 |
| **On the Best bets list** (tier best, price check "worth it" or "thin", chance at least 40%, open) | **466** (sports 273, weather 189, politics 4) |
| counts.json `best_bets.total` for the same scan | 86 (all sports). See "Two counts for one scan" below |

Why the other 13,064 scored markets are not Best bets. Each market gets the first gate it fails, in the engine's
order (engine/scan.py `is_best`, then `cap_per_event`), followed by the web's Best bets filters (lib/data/counts.ts
`bestBetsQuery`):

| reason | markets | where |
|---|---|---|
| price filter: best side's mid outside [5%, 95%), or within 0.5 pts of 50% | 2,961 | scan.py:127 |
| no edge: the model's chance beats the mid by under 2¢, before any cost | 2,600 | scan.py:128 (`edge >= flag_min_edge`) |
| spread: 2¢+ at the mid, under 2¢ once you pay the ask | 5,009 | scan.py:69-73 (edge is priced at the ask) |
| fee: 2¢+ at the ask, under 2¢ after the taker fee | 398 | scan.py:68-72, pipeline/common.py:43-53 |
| too little history: the cautious chance (z = 1.28) doesn't beat the cost (`edge_low <= 0`) | 1,444 | scan.py:128 |
| unproven: the category or horizon has no positive walk-forward record (`validated` false) | 91 | scan.py:79-82, 129 |
| capped: passed `is_best`, but the event already has 2 Best bets | 553 (= meta.capped) | scan.py:94-113, 253 |
| price check "not worth it" (web) | 1 | lib/filters/state.ts `BEST_BETS_VERDICTS` |
| under the 40% chance floor (web default) | 7 | lib/filters/state.ts `win_prob_floor_default` |

These rows plus 466 listed add up to the 13,530 scored. "No model" happens before scoring and is the gap between seen
and scored (38,560 → 13,530; see "What isn't published").

## By venue

| venue | seen | scored | with an edge | on Best bets | why the rest dropped |
|---|---|---|---|---|---|
| Polymarket (international) | 38,560 (proxy) | 13,530 | 474 tier best, 2,137 tier edge | 466 | table above |
| Polymarket US: twins of international markets | 53,250 US listings (meta.us.markets) | 3,623 matched (venues.json n = 3,623; 3,622 sports, 1 finance) | 939 with a US edge ≥ 2¢ after the US fee | 86 of the 466 also pass `onUs` | not matched: the twin matcher needs the same slug or question (scan.py:132-159) |
| Polymarket US: US-only markets | (in the 53,250) | **0** | 0 | 0 | **venue off**: `us_native_scan: false` in config, and `US_NATIVE_SCAN` is unset (engine/us_native.py:34-38; meta.us.native = 0) |
| Kalshi | not published (kalshi_index.json is not on `live`) | **0** | 0 | 0 | **no model path** (see below). Price matches are 0 too: venues.json `meta.kalshi = false`, so the matcher ran without a Kalshi index |

## By topic

Topic is the engine's niche (pipeline/common.py `NICHE_TAGS`). "Seen" is the spreads.json proxy per niche, all
market types. spreads.json keys "seen" by niche only, so the 3,118 `elections` markets are counted once, on the
politics / elections row; the geopolitics / elections row points there instead of counting them again. "edge > 0" is what All markets painted as "Better price than usual" before T-cov2.

| topic | seen | scored | edge > 0 | tier edge | tier best | **listed** | price | no edge | spread | fee | history | unproven | capped | check | <40% |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sports / soccer | 5,519 | 1,666 | 1,057 | 420 | 179 | **172** | 400 | 160 | 467 | 44 | 4 | 0 | 412 | 0 | 7 |
| sports / ncaab | 2,447 | 2,289 | 433 | 223 | 23 | **23** | 68 | 508 | 1,377 | 90 | 221 | 0 | 2 | 0 | 0 |
| sports / nhl | 1,924 | 390 | 132 | 41 | 27 | **27** | 11 | 132 | 150 | 30 | 38 | 0 | 2 | 0 | 0 |
| sports / nfl | 4,622 | 1,604 | 565 | 417 | 16 | **16** | 137 | 329 | 671 | 55 | 390 | 0 | 6 | 0 | 0 |
| sports / nba | 3,170 | 1,866 | 663 | 455 | 10 | **10** | 155 | 195 | 993 | 76 | 433 | 0 | 4 | 0 | 0 |
| sports / f1 | 104 | 73 | 20 | 8 | 8 | **8** | 26 | 4 | 27 | 0 | 7 | 0 | 1 | 0 | 0 |
| sports / sports (no niche tag) | 241 | 16 | 14 | 0 | 6 | **6** | 5 | 2 | 2 | 1 | 0 | 0 | 0 | 0 | 0 |
| sports / ufc | 650 | 274 | 19 | 8 | 4 | **4** | 86 | 17 | 154 | 5 | 8 | 0 | 0 | 0 | 0 |
| sports / esports | 1,236 | 480 | 59 | 32 | 3 | **3** | 158 | 204 | 68 | 15 | 32 | 0 | 0 | 0 | 0 |
| sports / cfb | 928 | 589 | 120 | 56 | 2 | **2** | 45 | 193 | 281 | 14 | 52 | 0 | 2 | 0 | 0 |
| sports / tennis | 520 | 412 | 56 | 2 | 1 | **1** | 108 | 242 | 54 | 6 | 1 | 0 | 0 | 0 | 0 |
| sports / golf | 21 | 13 | 6 | 0 | 1 | **1** | 7 | 3 | 2 | 0 | 0 | 0 | 0 | 0 | 0 |
| sports / boxing | 174 | 128 | 0 | 0 | 0 | **0** | 114 | 5 | 9 | 0 | 0 | 0 | 0 | 0 | 0 |
| sports / cricket | 56 | 22 | 1 | 0 | 0 | **0** | 4 | 11 | 7 | 0 | 0 | 0 | 0 | 0 | 0 |
| sports / mlb | 54 | 0 | | | | **0** | | | | | | | | | |
| weather | 1,276 | 1,041 | 575 | 130 | 189 | **189** | 465 | 16 | 223 | 18 | 6 | 0 | 124 | 0 | 0 |
| politics / elections | 3,118 (all elections) | 23 | 19 | 1 | 5 | **4** | 14 | 0 | 3 | 0 | 1 | 0 | 0 | 1 | 0 |
| politics / politics | 324 | 6 | 4 | 2 | 0 | **0** | 2 | 0 | 1 | 1 | 2 | 0 | 0 | 0 | 0 |
| crypto / bitcoin | 327 | 203 | 121 | 54 | 0 | **0** | 104 | 21 | 17 | 7 | 23 | 31 | 0 | 0 | 0 |
| crypto / ethereum | 242 | 176 | 99 | 34 | 0 | **0** | 106 | 11 | 18 | 7 | 16 | 18 | 0 | 0 | 0 |
| crypto / solana | 206 | 158 | 60 | 35 | 0 | **0** | 114 | 3 | 5 | 1 | 19 | 16 | 0 | 0 | 0 |
| crypto / xrp | 607 | 569 | 47 | 33 | 0 | **0** | 253 | 276 | 7 | 0 | 19 | 14 | 0 | 0 | 0 |
| crypto / other | 1,294 | 34 | 2 | 2 | 0 | **0** | 30 | 3 | 0 | 0 | 1 | 0 | 0 | 0 | 0 |
| finance / finance | 1,283 | 545 | 100 | 9 | 0 | **0** | 158 | 111 | 258 | 9 | 9 | 0 | 0 | 0 | 0 |
| finance / economy | 1,269 | 195 | 116 | 29 | 0 | **0** | 75 | 34 | 47 | 10 | 28 | 1 | 0 | 0 | 0 |
| finance / fed | 84 | 10 | 10 | 1 | 0 | **0** | 9 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
| culture | 2,937 | 586 | 249 | 113 | 0 | **0** | 242 | 107 | 116 | 8 | 105 | 8 | 0 | 0 | 0 |
| tech | 2,763 | 146 | 51 | 26 | 0 | **0** | 57 | 11 | 51 | 1 | 26 | 0 | 0 | 0 | 0 |
| geopolitics / geopolitics | 1,164 | 8 | 7 | 3 | 0 | **0** | 3 | 2 | 1 | 0 | 2 | 0 | 0 | 0 | 0 |
| geopolitics / elections | (in politics / elections) | 8 | 7 | 3 | 0 | **0** | 5 | 0 | 0 | 0 | 1 | 2 | 0 | 0 | 0 |

## Why non-soccer sports are near zero

NFL, NBA, NCAAB, NHL, CFB, tennis and UFC have 7,424 scored markets and 83 Best bets between them (NCAAB: 2,289
and 23). Soccer has 1,666 scored
and 172 Best bets. Three gates do it, and the table shows which one bites for each sport:

1. **Spread** (NBA 993, NCAAB 1,377, NFL 671, CFB 281, UFC 154). The scan scores the mid but prices the edge at the
   ask (engine/scan.py:63-75: `edge = q - (ask + fee)`). Most of these markets are props, totals and spreads with
   very wide books. Median spread on scored markets: NBA 28¢, NFL 21¢, NCAAB 32¢, UFC 72¢ (soccer 2¢, weather 3¢).
   Against the mid the model looks generous (median gap 5.5-7 pts), but that gap is half a wide spread and is gone
   once you pay the ask. This is the right answer. It is not a bug.
2. **Too little history** (NBA 433, NFL 390, NCAAB 221, CFB 52, NHL 38). `is_best` needs `edge_low > 0`
   (scan.py:128). The cautious chance is the model node's lower bound at z = 1.28, and these nodes are thin: median
   `model_neff` is 42 for NBA and 100 for NFL, against 4,991 for soccer and 3,696 for weather. The median interval
   width (q − q_low) is 13 pts for NBA and 11 for NFL, against 1.3 for soccer. A 3-5¢ edge can't clear that.
3. **No edge** (tennis 242 of 412, CFB 193, NHL 132). Where books are tight and the node is big, the curve agrees
   with the price: tennis's median gap at the mid is 0.5 pts.

Before scoring, most season-long markets (Super Bowl, MVP, championship futures) sit outside the model's window of
0.5 h to 10 days (scan.py:22-25, 197) and are never scored. That accounts for most of NFL's 4,622 seen against 1,604
scored. MLB has 54 seen (offseason) and none scored. Horizon 1 h has no walk-forward flags (backtest `by_horizon["1"]`
has 0), so `is_validated` fails at h = 1 for every category (scan.py:81). That covers the 128 sports rows with
`validated: false`.

Soccer wins on all three: tight books, huge nodes, and enough capped rows (412) that the per-event cap of 2 is its
main limit.

## Why crypto, weather, finance and politics read "0 now" on Best bets but show edges in All markets

These are two separate effects.

**(a) Crypto, finance, culture, tech and geopolitics have no tier-best market at all.** This is not a display bug.
`is_best` requires `validated` (scan.py:129). `validated` needs the category's walk-forward record to have at least
100 flags, positive P&L and t ≥ 2 (scan.py:79-82). The chosen backtest (half-life 90) has crypto at 1 flag, finance
at 199 flags and −0.05¢ (t −0.02), and no entry at all for culture, tech or geopolitics. So every market in those
categories is `validated: false` and can be tier "edge" at most. Crypto has 158 tier-edge markets and 0 tier-best.
Only 79 crypto markets fail on `validated` alone; the rest fail earlier, mostly on price (607) and no edge (314). The
Best bets topic dropdown counts with the Best bets query (lib/filters/apply.ts facets, counted with the tier and
price-check bits; components/screener/FilterBar.tsx:118 prints "(0 now)"). So 0 is the honest count.

**(b) All markets called a market an edge on a different rule.** The card's label "Better price than usual" came from
`edgeAbove0(side)` (lib/betFigures.ts:16, 52-53): the model's edge after fee is above 0. That holds for 4,612 scored
markets, against 474 tier-best ones. On the same rule the drawer, the Check score (lib/check/score.ts: 50 + 250 ×
edge), search suggestions (app/api/suggest `best_roi` over every row) and the parlays' non-value legs all spoke for
markets the engine had refused. Crypto: 329 crypto markets have edge > 0 (121 Bitcoin, among them "Will Bitcoin reach
$64,000 November 30-December 6?" at +21¢ predicted, tier edge), and none are Best bets. T-cov2 makes every surface
read one predicate from the store.

**Weather and politics are not zero under `final`'s defaults** on this scan: weather has 189 Best bets and politics 4.
They read 0 while "On Polymarket US" was on by default (until T-us1, 2026-12-01 12:34 UTC, after this scan). With it
on, Best bets keeps only `onUs` rows (lib/filters/us.ts), and Polymarket US lists almost nothing but sports: 3,622 of
3,623 twins are sports, and 939 of them have a US edge. That left 86 Best bets, all sports, and weather and politics
read 0.

## Why no Kalshi market gets a win chance

There is no code path that scores one.

- The scan only fetches Polymarket (engine/scan.py:28-46, `GAMMA/events`) and, when switched on, Polymarket US
  (us_native.py). The model is fitted on Polymarket's own settled history (pipeline/), at Polymarket's fee
  (pipeline/common.py:43-53).
- Kalshi enters only as a price. engine/venues.py matches a Kalshi row to an already-scored Polymarket market and
  writes its price and multiplier, with no `win_prob` (venues.py:211-223). The web shows it beside the Polymarket
  quote (lib/data/store.ts `venuesOf`). kalshi_index.json rows are title, price and close (venues.py:78-81), and
  `/api/markets?ven=kalshi` returns them with no model fields (lib/data/respond.ts:302, "Kalshi rows (no model
  chance: never flags)").
- In this snapshot even the price match is empty. venues.json has `meta.kalshi: false` and no Kalshi quote on any of
  its 3,623 rows, so the matcher ran without a Kalshi index (kalshi_index.json is not published to `live` either).
- The matcher is strict on purpose (`MIN_SCORE` 0.9, same numbers, closes within 48 h; venues.py:25-75). A Kalshi-only
  market (most of Kalshi's weather, economics and index ladders) has no Polymarket twin and could never inherit a
  chance.

Giving Kalshi a chance needs either (1) a model fitted on Kalshi's own settled history, with Kalshi's fee, or (2)
pricing a matched Kalshi row with the matched Polymarket market's chance and Kalshi's ask and fee. Option 2 is cheap,
but it is only valid for the matched, same-outcome pairs. Both belong to the Model lane.

## Two counts for one scan

counts.json says `best_bets.total` 86 (all sports). top.json from the same scan has 466 rows. All 86 are top.json
rows that pass `on_us`, matching `meta.us.best_us_edge` 87 less one under the 40% floor. counts.json was written
while engine/precompute.py `US_DEFAULT` was still True. T-us1 flipped it to False at 12:34 UTC on Dec 1, after this
07:08 UTC scan. The next scan on the new engine will agree with the web's count (466-ish). Nothing in the web reads
`best_bets` from counts.json (it reads `scanned_at` only), so no page showed 86 from this file.

## What isn't published, and what would make this exact

- **Markets seen, and reasons before scoring.** The scan drops markets that aren't two-outcome, have no two-sided
  book, sit outside the 0.5 h-10 d window, or have a category or market type the model doesn't know
  (scan.py:187-198). None of these is counted. spreads.json `n` is the closest proxy: two-outcome, two-sided, any
  horizon, groups of 5 or more only, and per niche rather than per category.
- **Kalshi seen.** kalshi_index.json is not on `live`, and venues.json says the index was absent.
- **Tier "edge" in the cascade.** Tier edge (2,137) cuts across the reasons above: a market can be tier edge and
  still fail `confidence` or `unproven` for tier best. The column is shown, but not as a reason.

Requested from the Model lane: a `coverage` block in scan meta, `{seen, scored, dropped: {not_binary, no_book,
horizon, no_model, price, no_edge, spread, fee, confidence, unproven, capped}}` per category, niche and venue,
counted in this order. This table would then come straight from the scan instead of being rebuilt.
