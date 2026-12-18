# Shadow ledger: Gate 1 on live data

> **FIXTURE DATA, NOT REAL.** This report was generated from synthetic rows in
> `engine/tests/fixtures/shadow_ledger_sample.jsonl` to show the layout. None of these numbers describe the
> model or any market. The production report replaces this file.

Generated 2026-12-04 05:58 UTC. Rows logged 2026-10-26 to 2026-12-06. Internal evidence only: nothing here is shown to users, and nothing here is
a claim about future returns.

## Status

- Key status: not applicable to fixture data.
- Rows logged: 105 (90 fair-value bets, 15 venue-only).
- Picks (first crossing of 2 pts per market and side): 90, of which settled 70, open 20.
- Scored out of sample: 70 (settled picks logged before their market closed).
- Fair price age at logging: median 0.2 h; 0 settled picks left out for a fair price older than 12 h (or of unknown age).
- Picks with a book size recorded: 72 of 90 (Kalshi sizes are not available).

## Gate 1 numbers

Same method as `model-audit.md` section 11: edge = fair - real ask - fee, scored at the logged ask after the fee,
t clustered by event, a pick is the first crossing of 2 pts for a market and side. Every row was logged before its
market settled and the fair price has no fitted parameters, so all settled rows are out of sample.

| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |
|---|---|---|---|---|---|---|---|
| All | 70 | 35 | 45.7% | 55.8% | -4.26 | -8.5% | -0.75 |
| Soccer | 46 | 35 | 47.8% | 56.4% | -2.69 | -4.9% | -0.37 |
| US sports | 24 | 24 | 41.7% | 54.5% | -7.28 | -15.3% | -0.76 |

Pts per share = mean of (win - ask - fee) in points; return per $1 = the same per dollar staked at the ask after fee.
If the model were right, the hit rate would sit near the average fair chance.

**n = 70 is below Gate 1's 100 picks. Report the numbers; draw no conclusion.**

## How the ledger works

- Logged on every scan for matched soccer and US-sports sides when fair - best real ask - fee is at least 2 pts; the
  best ask is the cheaper of Polymarket (live book) and Kalshi (when matched).
- Scored only when logged before the scheduled start (or close) and the fair price was at most 12 h old.
- One row per market and side per UTC day (first crossing that day); venue-only rows once per market and side.
- Settled from Gamma when the market resolves. Void or disputed markets stay open.
- Lives on the engine volume as `data/shadow_ledger.jsonl`; this report is written weekly by the scheduler.

