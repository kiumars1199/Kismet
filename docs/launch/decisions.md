# Launch decisions (Dec 2026 run)

Lead log for the launch-readiness run (model → coverage → UI v2 → admin share). Newest first.

## Dec 1 — The live record overrides the backtest
- The published live ledger (branch `live`, Dec 1 07:08Z) has 5,320 unique graded picks since Nov 17 (first flag per
  market and side, Polymarket intl). We predicted a 85.4% win rate. They won 74.7% at an average ask of 76.9%.
  Realized edge is −3.0 pts per bet.
- Every rating band loses: 2–5 pts −3.2, 5–10 −2.4, 10–15 −3.6, 15+ −3.5. Counted per event (3,969 events), it is
  −2.6 pts with t = −4.6.
- Calibration by ask decile shows the market price is accurate (ask 0.74 → won 0.71). The model sits about 10 pts above it.
- The walk-forward backtest (Nov 17) claims +13.9% ROI, with realized above predicted in every band. It doesn't survive
  live trading, so it is treated as leaking until the Model lane shows otherwise. No band is tuned or shown on
  backtest evidence alone. The live record, on a time holdout, is the gate.
- Q's "15+ band −24.6" is the production Results page's run, which has 6 bets in that band. The problem is every band,
  not only 15+.
- Consequence: the UI v2 redesign is built on branch `ui-v2` and is not merged to `final` until a model passes the gate.
  If no band holds, the honest product shows no picks (or only the topics that hold), and the handoff says so.

## Dec 1 — Repo and process
- The repo was renamed to kiumars1199/kismet. The local remote is re-pointed.
- `design/ui-v2` (docs only) was merged to `final` (bf90711).
- Four lanes run in their own worktrees, each with its own file ownership:
  - Model: engine/, pipeline/
  - Coverage: apps/web/lib/data/*
  - UI: layout/nav/tokens/types.ts, on branch `ui-v2`
  - Admin share: app/admin/share, app/j, supabase migration
- A separate reviewer agent checks each PR before the lead merges it.
