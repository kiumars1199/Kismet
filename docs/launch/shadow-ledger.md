# Shadow ledger: Gate 1 on live data

Generated 2026-12-25 07:48 UTC. Rows logged 2026-12-04 to 2026-12-25. Internal evidence only: nothing here is shown to users, and nothing here is
a claim about future returns.

## Status

- ODDSPAPI_KEY is set. Fair prices come from de-vigged Pinnacle boards (engine/fair), refreshed within the
  OddsPapi budget below.
- OddsPapi requests: 6 today (cap 6 a day), 136 this month (hard stop 230).
- Rows logged: 305120 (664 fair-value bets, 304456 venue-only).
- Picks (first crossing of 2 pts per market and side): 531, of which settled 491, open 40.
- Scored out of sample: 166 (settled picks logged before their market closed).
- Fair price age at logging: median 16.7 h; 325 settled picks left out for a fair price older than 12 h (or of unknown age).
- Picks with a book size recorded: 417 of 531 (Kalshi sizes are not available).

## Gate 1 numbers

Same method as `model-audit.md` section 11: edge = fair - real ask - fee, scored at the logged ask after the fee,
t clustered by event, a pick is the first crossing of 2 pts for a market and side. Every row was logged before its
market settled and the fair price has no fitted parameters, so all settled rows are out of sample.

| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |
|---|---|---|---|---|---|---|---|
| All | 166 | 65 | 47.0% | 51.0% | -1.10 | +3.4% | -0.19 |
| Soccer | 46 | 20 | 65.2% | 50.0% | +18.20 | +57.5% | +2.02 |
| US sports | 120 | 45 | 40.0% | 51.4% | -8.50 | -17.3% | -1.25 |

Pts per share = mean of (win - ask - fee) in points; return per $1 = the same per dollar staked at the ask after fee.
If the model were right, the hit rate would sit near the average fair chance.

## Same limit, counted from when we last checked the price

Not Gate 1, and never a pass: a second reading, decided after the first results were seen. Gate 1 above counts a price's age
from when the bookmaker last changed it, so a price that didn't move is left out even if it was confirmed minutes earlier.
Known for 27 settled picks (logged since Dec 23, 2026).

| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |
|---|---|---|---|---|---|---|---|
| Checked within 12 h | 15 | 3 | 53.3% | 50.6% | +5.81 | +18.4% | +0.64 |

## Reading Gate 1

n = 166 reaches Gate 1's 100-pick floor pooled; Gate 1 itself is per segment (topic x payout range x edge size)
and needs t >= 2 with a positive result. Pooled t is -0.19. Segment cells are not split here: re-run the honest-backtest cell split on the ledger before reading this as a pass.

## How the ledger works

- Logged on every scan for matched soccer and US-sports sides when fair - best real ask - fee is at least 2 pts; the
  best ask is the cheaper of Polymarket (live book) and Kalshi (when matched).
- Scored only when logged before the scheduled start (or close) and the fair price was at most 12 h old.
- One row per market and side per UTC day (first crossing that day); venue-only rows once per market and side.
- Settled from Gamma when the market resolves. Void or disputed markets stay open.
- Lives on the engine volume as `data/shadow_ledger.jsonl`; this report is written weekly by the scheduler.
