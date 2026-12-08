# Shadow ledger: Gate 1 on live data

Generated 2026-12-04 07:20 UTC. Rows logged 2026-12-04 to 2026-12-04. Internal evidence only: nothing here is shown to users, and nothing here is
a claim about future returns.

## Status

- ODDSPAPI_KEY is set. Fair prices come from de-vigged Pinnacle boards (engine/fair), refreshed within the
  OddsPapi budget below.
- OddsPapi requests: 0 today (cap 6 a day), 0 this month (hard stop 230).
- Rows logged: 500 (0 fair-value bets, 500 venue-only).
- Picks (first crossing of 2 pts per market and side): 0, of which settled 0, open 0.
- Scored out of sample: 0 (settled picks logged before their market closed).
- Fair price age at logging: median n/a; 0 settled picks left out for a fair price older than 12 h (or of unknown age).
- Picks with a book size recorded: 0 of 0 (Kalshi sizes are not available).

## Gate 1 numbers

Same method as `model-audit.md` section 11: edge = fair - real ask - fee, scored at the logged ask after the fee,
t clustered by event, a pick is the first crossing of 2 pts for a market and side. Every row was logged before its
market settled and the fair price has no fitted parameters, so all settled rows are out of sample.

| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |
|---|---|---|---|---|---|---|---|
| All | 0 | 0 | n/a | n/a | n/a | n/a | n/a |
| Soccer | 0 | 0 | n/a | n/a | n/a | n/a | n/a |
| US sports | 0 | 0 | n/a | n/a | n/a | n/a | n/a |

Pts per share = mean of (win - ask - fee) in points; return per $1 = the same per dollar staked at the ask after fee.
If the model were right, the hit rate would sit near the average fair chance.

**No settled out-of-sample picks yet, so there is nothing to score.**

## How the ledger works

- Logged on every scan for matched soccer and US-sports sides when fair - best real ask - fee is at least 2 pts; the
  best ask is the cheaper of Polymarket (live book) and Kalshi (when matched).
- Scored only when logged before the scheduled start (or close) and the fair price was at most 12 h old.
- One row per market and side per UTC day (first crossing that day); venue-only rows once per market and side.
- Settled from Gamma when the market resolves. Void or disputed markets stay open.
- Lives on the engine volume as `data/shadow_ledger.jsonl`; this report is written weekly by the scheduler.
