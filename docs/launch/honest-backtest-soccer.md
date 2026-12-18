# Honest backtest, soccer (T-fv2)

Aggregates only. The raw Kalshi and Polymarket data used to compute these stays in gitignored `data/` (Kalshi Developer Agreement 3.1).
Reproduce: `python -m engine honest-backtest --venues kalshi --divs E0,SP1,D1,I1,F1 --stride 2`,
`python -m engine honest-backtest --venues polymarket --tag _pm`, then `python -m engine honest-rebuild`.

## Method

- Fair: de-vigged Pinnacle (Shin) from football-data.co.uk, collection-time odds PSH/PSD/PSA. The CSV has no timestamp; football-data's notes
  say weekend games are collected Friday afternoon and midweek games Tuesday afternoon, so the snapshot time is assumed to be 15:00 UK on that day
  plus a 3 h safety margin. Buys before it are never paired with it. Pinnacle columns stop on 2026-01-08, so the window is May 2025 to Jan 2026.
- Buy price. Kalshi: candle yes_ask at close (no side: 1 - yes_bid); worst-ask check = yes_ask high (no: 1 - yes_bid low).
  Polymarket: BUY prints only. The data-api BUY side includes maker fills (for example a No at 0.01, 1,530 shares, two seconds before a 0.65 print
  at market open), so the PRIMARY Polymarket price is conservative: max(the print, the median of that token's prints in the next 30 minutes).
  The raw print is shown as `polymarket_raw` for comparison; it is not counted in the cells.
- Fee: Kalshi series `fee_type` and `fee_multiplier` (quadratic, via engine.venues.kalshi_fee_total); Polymarket market `feesEnabled` / `feeSchedule`
  (soccer markets in this window had fees off), charged at the conservative price.
- A pick is the first buy at or after the snapshot, at most 72 h stale, at or before scheduled start, with edge (fair - price - fee) >= 2 pts.
  No buyable price = not scored. t is event-clustered (engine.backtest.clustered_t) and shown as "-" when there is only one event.
- The fair model has no fitted parameters, so walk-forward is one time split: the last 25% of time is out of sample, in-sample stops 7 days before it.
  Thresholds were fixed before any out-of-sample result was seen and were not changed for the conservative price.
- Gate 1: >= 100 out-of-sample picks, t >= 2, positive.
- Team/date matching is a TEMPORARY matcher (`engine/honest_backtest/teams.py`); replace with engine/match/.
- Not run: closing-line diagnostic (code and leak tests exist, `--closing`; Kalshi's rate limit made the extra 1-minute candle calls unaffordable).

## 50-game pilot (Kalshi, EPL, alphabetical-month sample, so mostly early games)

edge = Pinnacle Shin fair - real Kalshi ask at candle close - fee; first candle with edge >= 2 pts; staleness cap 72 h; 7-day embargo; last 25% of time out of sample (cutoff 1762756200).

Cells tested: 4 of 12 defined. Expected false Gate-1 passes if there is no edge anywhere: about 0.09.

| payout | edge | IS picks | IS events | IS pts | IS t | OOS picks | OOS events | OOS pts | OOS t | OOS pts at worst ask | Gate 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 2 | 2 | -30.61 | -0.99 | 0 | 0 | - | - | - | no |
| 1.1-1.5x | 5-10 | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 1.1-1.5x | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 1.5-3x | 2-5 | 6 | 6 | -20.36 | -1.05 | 1 | 1 | -43.71 | - | -44.72 | no |
| 1.5-3x | 5-10 | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 1.5-3x | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 3-5x | 2-5 | 2 | 2 | -28.38 | -12.96 | 0 | 0 | - | - | - | no |
| 3-5x | 5-10 | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 3-5x | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 5x+ | 2-5 | 0 | 0 | - | - | 1 | 1 | -20.08 | - | -21.12 | no |
| 5x+ | 5-10 | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 5x+ | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |

All cells: in-sample 10 picks, -24.01 pts, t -1.53; out-of-sample 2 picks, -31.89 pts, t -.


## Kalshi (5 leagues: EPL, La Liga, Bundesliga, Serie A, Ligue 1; every 2nd matched game in date order)

edge = Pinnacle Shin fair - real buy price - fee; first buy with edge >= 2 pts; staleness cap 72 h; 7-day embargo; last 25% of time out of sample (cutoff 1762792650).

Cells tested: 6 of 12 defined. Expected false Gate-1 passes if there is no edge anywhere: about 0.14.

| payout | edge | IS picks | IS events | IS pts | IS t | OOS picks | OOS events | OOS pts | OOS t | OOS pts at worst ask | Gate 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 13 | 11 | 8.1 | 0.76 | 7 | 7 | 10.78 | 0.79 | 8.58 | no |
| 1.1-1.5x | 5-10 | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 1.1-1.5x | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 1.5-3x | 2-5 | 33 | 33 | 14.42 | 1.8 | 16 | 15 | -5.62 | -0.49 | -7.69 | no |
| 1.5-3x | 5-10 | 4 | 4 | -21.96 | -0.98 | 0 | 0 | - | - | - | no |
| 1.5-3x | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 3-5x | 2-5 | 17 | 17 | 0.31 | 0.03 | 3 | 3 | -31.47 | -18.72 | -33.52 | no |
| 3-5x | 5-10 | 1 | 1 | -28.38 | - | 0 | 0 | - | - | - | no |
| 3-5x | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 5x+ | 2-5 | 11 | 8 | -14.54 | -13.64 | 3 | 3 | -19.73 | -26.24 | -20.77 | no |
| 5x+ | 5-10 | 0 | 0 | - | - | 0 | 0 | - | - | - | no |
| 5x+ | 10+ | 0 | 0 | - | - | 0 | 0 | - | - | - | no |

All cells: in-sample 79 picks, 3.93 pts, t 0.74; out-of-sample 29 picks, -5.79 pts, t -0.67.

## Polymarket, conservative price (PRIMARY)

edge = Pinnacle Shin fair - real buy price - fee; first buy with edge >= 2 pts; staleness cap 72 h; 7-day embargo; last 25% of time out of sample (cutoff 1761526350).

Cells tested: 12 of 12 defined. Expected false Gate-1 passes if there is no edge anywhere: about 0.27.

| payout | edge | IS picks | IS events | IS pts | IS t | OOS picks | OOS events | OOS pts | OOS t | OOS pts at worst ask | Gate 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 83 | 67 | 5.29 | 1.25 | 82 | 67 | 0.18 | 0.04 | 0.18 | no |
| 1.1-1.5x | 5-10 | 2 | 2 | -19.0 | -0.54 | 1 | 1 | 30.0 | - | 30.0 | no |
| 1.1-1.5x | 10+ | 1 | 1 | -78.0 | - | 0 | 0 | - | - | - | no |
| 1.5-3x | 2-5 | 214 | 197 | 0.33 | 0.1 | 237 | 216 | 4.03 | 1.31 | 4.03 | no |
| 1.5-3x | 5-10 | 11 | 11 | 22.91 | 1.81 | 0 | 0 | - | - | - | no |
| 1.5-3x | 10+ | 2 | 2 | 0.0 | 0.0 | 0 | 0 | - | - | - | no |
| 3-5x | 2-5 | 79 | 77 | -2.19 | -0.45 | 83 | 81 | 9.01 | 1.77 | 9.01 | no |
| 3-5x | 5-10 | 3 | 3 | 8.67 | 0.34 | 0 | 0 | - | - | - | no |
| 3-5x | 10+ | 1 | 1 | -27.0 | - | 0 | 0 | - | - | - | no |
| 5x+ | 2-5 | 43 | 39 | -4.82 | -1.09 | 35 | 32 | -6.24 | -1.31 | -6.24 | no |
| 5x+ | 5-10 | 2 | 2 | -15.5 | -4.87 | 0 | 0 | - | - | - | no |
| 5x+ | 10+ | 1 | 1 | -16.84 | - | 5 | 4 | 52.73 | 3.33 | 52.73 | no |

All cells: in-sample 444 picks, 0.52 pts, t 0.22; out-of-sample 443 picks, 4.05 pts, t 1.67.

## Polymarket, raw BUY print (comparison only)

edge = Pinnacle Shin fair - real buy price - fee; first buy with edge >= 2 pts; staleness cap 72 h; 7-day embargo; last 25% of time out of sample (cutoff 1761526350).

Cells tested: 12 of 12 defined. Expected false Gate-1 passes if there is no edge anywhere: about 0.27.

| payout | edge | IS picks | IS events | IS pts | IS t | OOS picks | OOS events | OOS pts | OOS t | OOS pts at worst ask | Gate 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.1-1.5x | 2-5 | 91 | 71 | 3.65 | 0.84 | 93 | 75 | 0.18 | 0.04 | 0.18 | no |
| 1.1-1.5x | 5-10 | 2 | 2 | -19.0 | -0.54 | 1 | 1 | 30.0 | - | 30.0 | no |
| 1.1-1.5x | 10+ | 1 | 1 | -78.0 | - | 0 | 0 | - | - | - | no |
| 1.5-3x | 2-5 | 238 | 216 | 0.87 | 0.27 | 269 | 243 | 5.14 | 1.79 | 5.14 | no |
| 1.5-3x | 5-10 | 12 | 11 | 23.92 | 2.01 | 1 | 1 | 59.0 | - | 59.0 | no |
| 1.5-3x | 10+ | 1 | 1 | 50.0 | - | 0 | 0 | - | - | - | no |
| 3-5x | 2-5 | 82 | 80 | -3.28 | -0.7 | 90 | 87 | 6.24 | 1.32 | 6.24 | no |
| 3-5x | 5-10 | 3 | 3 | 8.67 | 0.34 | 0 | 0 | - | - | - | no |
| 3-5x | 10+ | 1 | 1 | -27.0 | - | 0 | 0 | - | - | - | no |
| 5x+ | 2-5 | 51 | 45 | -2.64 | -0.52 | 41 | 38 | -7.46 | -1.82 | -7.46 | no |
| 5x+ | 5-10 | 2 | 2 | -15.5 | -4.87 | 0 | 0 | - | - | - | no |
| 5x+ | 10+ | 2 | 1 | -15.92 | - | 10 | 5 | 64.5 | 10.04 | 64.5 | no |

All cells: in-sample 488 picks, 0.64 pts, t 0.27; out-of-sample 505 picks, 4.73 pts, t 2.11.

## Reading it

- Cells: 24 defined (12 per venue, Kalshi and Polymarket-conservative), 18 had picks (6 Kalshi, 12 Polymarket). If there were no edge anywhere,
  about 0.4 Gate-1 passes would be expected by chance.
- No segment passes Gate 1, on either Polymarket price. Best conservative Polymarket cell out of sample (3-5x, 2-5 pts): 83 picks, +9.0 pts, t 1.77,
  under the 100-pick bar; next 1.5-3x 2-5 pts: 237 picks, +4.0, t 1.31.
- Polymarket out-of-sample pooled across cells: conservative 443 picks, +4.1 pts, t 1.67 (raw 505 picks, +4.7, t 2.11). Pooled numbers are not segments,
  and in-sample was about zero (+0.5, t 0.22). The conservative price removed the only pooled t above 2.
- Kalshi, where the ask is what you pay: 108 picks in total, 29 out of sample, -5.8 pts. Far too few for Gate 1 (rate-limited: about 15 candle calls a minute).
- Coverage, Kalshi: 879 matched games in the 5 leagues, 441 scored (every 2nd), 1,323 markets, 1,314 with at least one buyable price.
  Polymarket: 1,028 matched games, 3,084 markets, 2,988 with at least one BUY print.
