# Shadow ledger: Gate 1 on live data

Generated 2026-12-18 07:41 UTC. Rows logged 2026-12-04 to 2026-12-18. Internal evidence only: nothing here is shown to users, and nothing here is
a claim about future returns.

## Status

- ODDSPAPI_KEY is set. Fair prices come from de-vigged Pinnacle boards (engine/fair), refreshed within the
  OddsPapi budget below.
- OddsPapi requests: 6 today (cap 6 a day), 94 this month (hard stop 230).
- Rows logged: 201897 (449 fair-value bets, 201448 venue-only).
- Picks (first crossing of 2 pts per market and side): 326, of which settled 266, open 60.
- Scored out of sample: 89 (settled picks logged before their market closed).
- Fair price age at logging: median 16.3 h; 177 settled picks left out for a fair price older than 12 h (or of unknown age).
- Picks with a book size recorded: 266 of 326 (Kalshi sizes are not available).

## Gate 1 numbers

Same method as `model-audit.md` section 11: edge = fair - real ask - fee, scored at the logged ask after the fee,
t clustered by event, a pick is the first crossing of 2 pts for a market and side. Every row was logged before its
market settled and the fair price has no fitted parameters, so all settled rows are out of sample.

| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |
|---|---|---|---|---|---|---|---|
| All | 89 | 37 | 44.9% | 51.2% | -3.33 | +2.1% | -0.38 |
| Soccer | 28 | 14 | 75.0% | 49.1% | +29.00 | +88.6% | +2.56 |
| US sports | 61 | 23 | 31.1% | 52.1% | -18.17 | -37.5% | -1.93 |

Pts per share = mean of (win - ask - fee) in points; return per $1 = the same per dollar staked at the ask after fee.
If the model were right, the hit rate would sit near the average fair chance.

**n = 89 is below Gate 1's 100 picks. Report the numbers; draw no conclusion.**

## How the ledger works

- Logged on every scan for matched soccer and US-sports sides when fair - best real ask - fee is at least 2 pts; the
  best ask is the cheaper of Polymarket (live book) and Kalshi (when matched).
- Scored only when logged before the scheduled start (or close) and the fair price was at most 12 h old.
- One row per market and side per UTC day (first crossing that day); venue-only rows once per market and side.
- Settled from Gamma when the market resolves. Void or disputed markets stay open.
- Lives on the engine volume as `data/shadow_ledger.jsonl`; this report is written weekly by the scheduler.
