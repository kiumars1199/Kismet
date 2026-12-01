# Crypto and weather estimators (T-fv3)

Status: built and backtested. **No segment passes Gate 1.** Nothing here should reach users yet.

Code: `engine/estimators/` (crypto, weather, build, backtest, basis), `pipeline/spot/` (Coinbase and Kraken feeds, cached
HTTP), `pipeline/weather/` (NOAA NBM archive, live api.weather.gov). Both estimators emit `FairPoint`
(`engine/fair/contract.py`) and are scored with `BuyPrice` and `edge()`. Raw rows and caches live in the git-ignored
`data/`; this page and `output/estimator_backtest.json` hold aggregates only (no per-market Kalshi or Polymarket data).

## What was kept from the parked branch (da082940)

| Kept | Changed | Dropped |
|---|---|---|
| Question parsers (above, below, between, hourly), the check that the parsed date agrees with `endDate` within 6 h, zero-drift lognormal, 168-hour hourly realized vol | Expiry is the END of the named Binance 1-minute candle (12:00 ET candle closes 12:01). Strict asset binding: the parked fallback to the description's `XXX/USDT` pair bound an unknown name ("Foo") to BTC (found by a test). Vol and spot are computed as of a timestamp so a backtest sees only earlier data. No network inside the estimator. Output is `FairPoint`. | `engine/shadow.py`, the `scan.py` and `__main__.py` hooks and `config/demo.json` edit: they belong to the retired price-only shadow ledger. `crypto_hist.py` (its mid-price test used books that could not be bought at). |

Added: a Student-t (5 degrees of freedom, unit variance) alternative as the fat-tail check. Crypto returns are widely fat-tailed, so
the Student-t was tested rather than assumed away. It is chosen over the
lognormal only if it has the lower log loss on the development part; see the result below.

## Data sources

| Need | Source | Notes |
|---|---|---|
| Crypto spot and vol | Coinbase Exchange `api.exchange.coinbase.com` candles (5-minute for the backtest; ticker live) | Kraken `api.kraken.com` OHLC is the live fallback and a cross-check (it only serves the latest 720 candles, so it cannot rebuild history). |
| Resolution source of the ladders | Binance 1-minute close at 12:00 ET | **Not reachable from our environment.** See basis risk. |
| Weather forecast, live | `api.weather.gov` gridpoint `maxTemperature`, generic `User-Agent: kismet-research` | Serves only the current forecast. |
| Weather forecast, past | NOAA National Blend of Models NBS station bulletins, `noaa-nbm-grib2-pds` on AWS Open Data (hourly cycles since 2020) | The NWS gridpoint forecast is built on the NBM, so this is the same family of forecast. A cycle counts as available 2 h after its nominal time. We use the 00/06/12/18Z cycles. |
| Weather observed | The settled value on the Kalshi market (`expiration_value`) | Kalshi's rules name the station and the NWS climate source. |
| Buy prices | Kalshi candlestick `yes_ask` (No side = 1 - `yes_bid`) at close, and Polymarket `data-api` v2 BUY prints | Fees are each market's own: Polymarket `feesEnabled` and `feeSchedule` (rate x (p(1-p))^exponent; crypto markets carry v2 rate 0.01 exponent 1 or v1 rate 0.25 exponent 2), Kalshi the series' `fee_type` quadratic times `fee_multiplier` (1 for all four series) at the $100 reference order. The category rate is only a fallback; 0 of 17,827 rows needed it. |
| Not used | Open-Meteo (non-commercial only), `mesonet.agron.iastate.edu` (IEM MOS archive) and `ncei.noaa.gov` (daily summaries) are refused by this environment's proxy | Reported, not worked around. |

## Basis risk: Coinbase versus Binance

Daily ladders resolve on the Binance BTC/USDT 1-minute close; we estimate from Coinbase BTC/USD. Binance cannot be
fetched here, so the basis was bounded two ways (`output/estimator_basis.json`, `python -m engine.estimators.basis`):

| Distance of strike from Coinbase noon price | Markets | Outcome disagrees with Coinbase side |
|---|---|---|
| 0.00-0.05% | 8 | 2 |
| 0.05-0.10% | 5 | 1 |
| 0.10-0.20% | 10 | 0 |
| 0.20-0.50% | 33 | 0 |
| 0.50-1.00% | 55 | 0 |
| 1.00-100.00% | 1184 | 0 |

Coinbase vs Kraken BTC hourly closes, last 29 days (693 hours): mean -0.66 bps, median absolute 0.76 bps, 95th percentile 2.79 bps, max 18.68 bps.

Read: the two feeds only disagree when the strike is within about 0.1% of the price at noon. Beyond that the Coinbase
side of the strike always matched the real outcome. Two USD venues differ by under 3 bps at the 95th percentile. The
USDT/USD peg adds to the Binance side and cannot be measured here. **Live guard (not applied in the backtest, because
it was read off all the data including the held-out part): do not flag a threshold market whose strike is within
0.15% of spot.** Hourly markets ("3PM ET") have the same source and the same guard.

## Method (fixed before any outcome was looked at)

* Crypto: P(close above K at T) from the last closed 5-minute Coinbase candle at the buy time, and the stdev of the
  last 168 closed hourly returns (annualized), zero drift. Variants: lognormal and Student-t5. Between and below
  markets follow. Cluster for the t-statistic: expiry date across assets (a ladder and BTC/ETH share one price path).
* Weather: NBM daily max at the latest cycle issued at least 2 h before the buy, plus an error model
  (observed minus forecast): bias per station and spread per lead-time bucket, each shrunk to the pooled value (20 pseudo
  observations), floor 1 deg F. A whole-degree bucket gets `Phi((hi+.5-mu)/s) - Phi((lo-.5-mu)/s)`. Cluster: the day
  (cities share weather systems).
* Buy price: the first BUY print (Polymarket) or first candle ask (Kalshi) at or after fixed grid times before expiry
  (crypto 24, 12, 6, 3, 1 h; weather 40, 28, 16 h before close), within a quarter of the horizon (at most 1 h).
  The grid is set from the expiry, never from prices.
* Pick: edge = fair - price - the market's own fee >= 2 points. One pick per market side, at the earliest grid time that
  qualifies.
* Split: per topic, the last 25% of the buy-time span is held out. A 7-day embargo: rows in the 7 days before the cut are in
  neither set, and no fitting data resolved inside the 7 days before the block it is used for. Weather's error model is
  refit monthly in development and frozen at the cut. The crypto model has no fitted parameters.
* Segments: topic x payout range (1.1-1.5x, 1.5-3x, 3-5x, 5x+) x edge size (2-5, 5-10, 10+ points). Payout is
  1/(price + fee). **Gate 1 per segment: at least 100 held-out picks, event-clustered t of at least 2, positive.**
* Tests that guard the rules: `engine/tests/test_estimators_*.py`, `test_nbm.py`, `test_spot_feeds.py` (poisoned future
  candles and future training pairs must not change any past fair value).

## Backtest

**Gate 1 verdict: no segment passes.** 24 cells tested (2 topics x 4 payout ranges x 3 edge sizes); at
t >= 2 about 0.55 false passes are expected by chance, and none occurred. No cell reached 100 held-out picks.

Cells tested is a count of the segment grid; the overall rows below ("All picks") are extra looks, not extra cells.

**Crypto** (Polymarket daily BTC and ETH "above K" ladders, real BUY prints). Model choice on development log loss only:
lognormal 0.15198, Student-t5 0.14736, so Student-t5 was chosen (the fat-tail
check mattered: it fits the development rows better). For reference only, the lognormal on the held-out part:
210 picks, 4.31 pts per bet, t 2.17. It was not selected and is
not evidence for it.

The market price is as good a forecaster as the model: Brier on the held-out rows is 0.04183 for fair and
0.04184 for the price (development 0.0432 vs 0.04252). With no information advantage, picks
only select noise, and the realized return of the picks is indistinguishable from zero.

**Weather** (Kalshi daily highs: NYC, Chicago, Miami, Austin; NBM forecast). The estimator is worse than the price: held-out
Brier 0.13384 for fair against 0.08251 for the price (development 0.12158 against 0.09434). The
market sees the day's own observations as it unfolds and the NBM we can replay does not. The error model fitted on
340 pairs: pooled bias -0.32 deg F, spread 2.39 deg F (by lead bucket
{'0': 2.2, '1': 2.32, '2': 2.38, '3': 2.75}).

### crypto

Span 2025-11-30 to 2026-11-19; held out from 2026-08-23 (7-day embargo before it). Rows: 10558 development, 3056 held out.

**In-sample (walk-forward development).** All picks: 613 picks, 109 events, -0.36 pts per bet, t -0.31. Brier of fair 0.0432 vs of the price 0.04252.

| Payout | Edge (pts) | Picks | Events | Pts per bet | Win rate | t | Gate 1 |
|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 118 | 62 | 1.58 | 0.839 | 0.49 |  |
| 1.1-1.5x | 5-10 | 106 | 53 | 0.13 | 0.8019 | 0.04 |  |
| 1.1-1.5x | 10+ | 26 | 19 | 7.1 | 0.8462 | 1.1 |  |
| 1.5-3x | 2-5 | 60 | 47 | -3.63 | 0.4833 | -0.64 |  |
| 1.5-3x | 5-10 | 29 | 24 | 2.53 | 0.5517 | 0.34 |  |
| 1.5-3x | 10+ | 5 | 4 | -19.49 | 0.4 | -1.12 |  |
| 3-5x | 2-5 | 8 | 7 | -14.44 | 0.125 | -1.34 |  |
| 3-5x | 5-10 | 9 | 9 | 19.9 | 0.4444 | 1.22 |  |
| 3-5x | 10+ | 3 | 3 | -27.37 | 0.0 | -14.56 |  |
| 5x+ | 2-5 | 67 | 34 | -4.38 | 0.0149 | -3.22 |  |
| 5x+ | 5-10 | 31 | 18 | -3.46 | 0.0645 | -0.84 |  |
| 5x+ | 10+ | 8 | 6 | 13.15 | 0.25 | 1.21 |  |

**Out-of-sample (held out).** All picks: 185 picks, 34 events, 2.13 pts per bet, t 1.08. Brier of fair 0.04183 vs of the price 0.04184.

| Payout | Edge (pts) | Picks | Events | Pts per bet | Win rate | t | Gate 1 |
|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 30 | 17 | -2.69 | 0.8 | -0.32 | no |
| 1.1-1.5x | 5-10 | 13 | 7 | 0.58 | 0.8462 | 0.07 | no |
| 1.1-1.5x | 10+ | 5 | 4 | 27.82 | 1.0 | 23.39 | no |
| 1.5-3x | 2-5 | 14 | 12 | 11.87 | 0.5714 | 1.0 | no |
| 1.5-3x | 5-10 | 18 | 14 | 15.42 | 0.6667 | 1.74 | no |
| 1.5-3x | 10+ | 5 | 5 | 25.81 | 0.8 | 1.39 | no |
| 3-5x | 2-5 | 9 | 7 | -3.67 | 0.2222 | -0.29 | no |
| 3-5x | 5-10 | 3 | 2 | 7.14 | 0.3333 | 0.55 | no |
| 3-5x | 10+ | 2 | 2 | -29.1 | 0.0 | -13.22 | no |
| 5x+ | 2-5 | 26 | 18 | 1.84 | 0.0769 | 0.37 | no |
| 5x+ | 5-10 | 14 | 7 | -5.23 | 0.0 | -13.28 | no |
| 5x+ | 10+ | 4 | 3 | -11.08 | 0.0 | -6.07 | no |

### weather

Span 2026-03-31 to 2026-11-26; held out from 2026-09-27 (7-day embargo before it). Rows: 2166 development, 423 held out.

**In-sample (walk-forward development).** All picks: 239 picks, 13 events, -3.22 pts per bet, t -1.95. Brier of fair 0.12158 vs of the price 0.09434.

| Payout | Edge (pts) | Picks | Events | Pts per bet | Win rate | t | Gate 1 |
|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 15 | 7 | -20.14 | 0.6 | -2.15 |  |
| 1.1-1.5x | 5-10 | 11 | 8 | -19.64 | 0.5455 | -1.28 |  |
| 1.1-1.5x | 10+ | 2 | 2 | 26.6 | 1.0 | 9.7 |  |
| 1.5-3x | 2-5 | 1 | 1 | 33.41 | 1.0 | 0.0 |  |
| 1.5-3x | 5-10 | 12 | 9 | -4.07 | 0.5833 | -0.32 |  |
| 1.5-3x | 10+ | 46 | 12 | 2.76 | 0.5652 | 0.38 |  |
| 3-5x | 2-5 | 5 | 5 | -2.16 | 0.2 | -0.12 |  |
| 3-5x | 5-10 | 4 | 4 | 3.62 | 0.25 | 0.17 |  |
| 3-5x | 10+ | 4 | 4 | -0.01 | 0.25 | -0.0 |  |
| 5x+ | 2-5 | 38 | 12 | -5.87 | 0.0 | -9.14 |  |
| 5x+ | 5-10 | 50 | 13 | -3.21 | 0.04 | -1.16 |  |
| 5x+ | 10+ | 47 | 13 | -1.4 | 0.0638 | -0.42 |  |

**Out-of-sample (held out).** All picks: 85 picks, 4 events, -2.0 pts per bet, t -0.83. Brier of fair 0.13384 vs of the price 0.08251.

| Payout | Edge (pts) | Picks | Events | Pts per bet | Win rate | t | Gate 1 |
|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 5 | 4 | 23.33 | 1.0 | 9.0 | no |
| 1.1-1.5x | 5-10 | 1 | 1 | 17.92 | 1.0 | 0.0 | no |
| 1.1-1.5x | 10+ | 3 | 3 | 26.6 | 1.0 | 11.65 | no |
| 1.5-3x | 2-5 | 2 | 2 | 37.34 | 1.0 | 17.88 | no |
| 1.5-3x | 5-10 | 3 | 2 | 35.04 | 1.0 | 227.28 | no |
| 1.5-3x | 10+ | 19 | 4 | -26.23 | 0.2632 | -4.13 | no |
| 3-5x | 2-5 | 2 | 2 | 26.8 | 0.5 | 0.77 | no |
| 3-5x | 5-10 | 2 | 1 | 25.77 | 0.5 | 0.0 | no |
| 3-5x | 10+ | 1 | 1 | -22.16 | 0.0 | 0.0 | no |
| 5x+ | 2-5 | 14 | 4 | -5.24 | 0.0 | -5.05 | no |
| 5x+ | 5-10 | 10 | 4 | -5.11 | 0.0 | -4.67 | no |
| 5x+ | 10+ | 21 | 4 | -1.77 | 0.0476 | -0.48 | no |


## Coverage caveats (read before trusting a t)

* Crypto rows come from every 3rd day over 2025-12-01 to 2026-11-25 (150 expiry dates, 2,476 markets, 13,976 market-side-time rows,
  BTC and ETH). Held-out picks are in only about 34 expiry dates, so event-clustered t has few clusters and moves a lot; cells
  with a handful of events show t values of 10 or more that mean nothing (a zero-variance win rate). Read picks and events first.
* Weather: Kalshi rate-limited our candlestick fetches heavily (429 for minutes at a time), so only 30 days (692 markets,
  2,589 rows) were priced, spread over 2026-03-31 to 2026-11-26. The held-out part is about 4 days, which is far too few
  for any weather conclusion; error-model training used 340 forecast/observed pairs. Treat the weather tables as a
  smoke test of the machinery and a first sign that the NBM-based fair value is not better than the price.
* Only the first print or ask inside a window after each grid time is used (a quarter of the horizon, at most one hour), so
  fills deeper in the book, or later in the day, are not tested. Polymarket trades were paged up to 12,000 deep per market;
  early grid times on the busiest strikes can be missing.
* Kalshi weather uses the candle ask close. No-side cost is 1 - yes_bid (a No ask is not reported separately); sides with no
  bid are skipped.
* Not covered: Polymarket weather (US and world stations; the parser and station extraction are written and tested, but
  observed highs per ICAO station need a source we could not reach), Kalshi crypto, hourly crypto markets, Kraken as a
  second price source in the backtest, non-US weather (NBM is US only).
* Costs of re-running: `python -m pipeline.spot.fetch BTC,ETH 2025-11-01 2026-12-01 300`, then
  `python -m engine.estimators.build crypto bitcoin 2025-12-01 2026-11-25 3 0` (and ethereum),
  `... build weather 2026-04-01 2026-11-28 1 0 KXHIGHNY,KXHIGHCHI,KXHIGHMIA,KXHIGHAUS`, `... build pairs ...`, then
  `python -m engine.estimators.backtest output/estimator_backtest.json`. Everything is cached under `data/`; Kalshi needs many
  retries (see `pipeline/spot/http.py`).
* Redistribution: the tables here are aggregates. The rows are Kalshi and Polymarket data and stay in `data/` (git-ignored);
  Kalshi's Developer Agreement (3.1) bars sharing its data.

## Terms of use

**Not verified. The pages that hold these terms (`www.coinbase.com`, `www.kraken.com`, `www.weather.gov`, `www.ncei.noaa.gov`)
are refused by this session's network (the proxy returns no route; WebFetch reports the hosts are outside the allowed domains),
so the clauses could not be read and are not quoted here. Nothing below is a legal reading. To finish this item, allow those
hosts and re-run, or have the owner read them.**

| Source | What we know without the page | Risk once Kismet charges |
|---|---|---|
| NOAA / NWS (`api.weather.gov`, NBM on AWS Open Data) | US Government data, generally public domain with no commercial restriction; the API asks for an identifying `User-Agent` and fair use (rate limits are unpublished). | Low, but confirm the weather.gov disclaimer page and keep the generic User-Agent plus a contact in production. |
| Coinbase Exchange public market data | Public REST endpoints need no key. Coinbase's API and market-data terms are the ones that decide commercial use and redistribution, and we have not read them. | **Unknown, likely needs review.** A paid product that displays or redistributes Coinbase prices may need a data license. Using the price only as an internal input to a probability (no display of the quotes) is the lower-risk use. |
| Kraken public market data | Public REST endpoints need no key; Kraken's API terms govern commercial use, not read. | **Unknown.** Same as Coinbase; Kraken is only a fallback so it can be dropped. |
| Kalshi | Per the coordinator: the Developer Agreement (3.1) bars sharing its data. The backtest rows are private research only. | **Blocks**: Kalshi prices cannot be shown or redistributed in a paid product without permission. The backtest is fine if kept internal. |
| Polymarket data-api / gamma | Terms not checked in this task. | Check before relying on trade prints in a paid product. |
| Open-Meteo free API | Non-commercial only (per the handoff). | **Cannot be used** once Kismet charges. Not used here. |
| Binance | Not reachable from our network, so not used. | n/a; it is the resolution source of the crypto ladders, so the basis stays unmeasured directly. |
