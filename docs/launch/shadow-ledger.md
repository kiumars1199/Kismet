# Shadow ledger: Gate 1 on live data

Generated 2026-12-11 07:33 UTC. Rows logged 2026-12-04 to 2026-12-11. Internal evidence only: nothing here is shown to users, and nothing here is
a claim about future returns.

## Status

- ODDSPAPI_KEY is set. Fair prices come from de-vigged Pinnacle boards (engine/fair), refreshed within the
  OddsPapi budget below.
- OddsPapi requests: 5 today (cap 6 a day), 51 this month (hard stop 230).
- Rows logged: 94485 (212 fair-value bets, 94273 venue-only).
- Picks (first crossing of 2 pts per market and side): 153, of which settled 110, open 43.
- Scored out of sample: 39 (settled picks logged before their market closed).
- Fair price age at logging: median 15.0 h; 71 settled picks left out for a fair price older than 12 h (or of unknown age).
- Picks with a book size recorded: 138 of 153 (Kalshi sizes are not available).

## Gate 1 numbers

Same method as `model-audit.md` section 11: edge = fair - real ask - fee, scored at the logged ask after the fee,
t clustered by event, a pick is the first crossing of 2 pts for a market and side. Every row was logged before its
market settled and the fair price has no fitted parameters, so all settled rows are out of sample.

| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |
|---|---|---|---|---|---|---|---|
| All | 39 | 16 | 43.6% | 49.9% | -3.53 | +8.9% | -0.26 |
| Soccer | 16 | 8 | 68.8% | 46.1% | +25.56 | +87.7% | +1.67 |
| US sports | 23 | 8 | 26.1% | 52.5% | -23.76 | -45.9% | -1.63 |

Pts per share = mean of (win - ask - fee) in points; return per $1 = the same per dollar staked at the ask after fee.
If the model were right, the hit rate would sit near the average fair chance.

**n = 39 is below Gate 1's 100 picks. Report the numbers; draw no conclusion.**

## How the ledger works

- Logged on every scan for matched soccer and US-sports sides when fair - best real ask - fee is at least 2 pts; the
  best ask is the cheaper of Polymarket (live book) and Kalshi (when matched).
- Scored only when logged before the scheduled start (or close) and the fair price was at most 12 h old.
- One row per market and side per UTC day (first crossing that day); venue-only rows once per market and side.
- Settled from Gamma when the market resolves. Void or disputed markets stay open.
- Lives on the engine volume as `data/shadow_ledger.jsonl`; this report is written weekly by the scheduler.
