# Launch decisions (Dec 2026 run)

Lead log for the launch-readiness run (model → coverage → UI v2 → admin share). Newest first.

## Dec 1 — Q: zero-cost data only
- Never sign up for or recommend a paid plan. This replaces the "budget check first" step.
- Backtest sources: football-data.co.uk (soccer, free CSVs from 2005/06; Pinnacle collection-time `PS*` and closing `PSC*` columns only in the seasons that carry them, so check each file);
  free US archives for NFL/NBA/NHL lines: **none usable yet** (aussportsbetting.com answers a Cloudflare 403 here; sportsbookreviewsonline.com is gone, 404);
  OddsPapi free historical endpoint for gaps only (250 requests/month, one request = one fixture board).
- Live sources: OddsPapi batched by league (one call per league, about once a day, pre-game only); The Odds API free
  tier (500 credits/month) as backup; Kalshi vs Polymarket cross-prices as an extra signal; NOAA (api.weather.gov)
  for weather; Coinbase and Kraken public feeds for crypto. Open-Meteo is out (non-commercial licence).
- Request counts per source per month are logged in STATUS.md. Each fetcher stops before its limit
  (OddsPapi at 230, The Odds API at 450).
- Each source's commercial-use terms are recorded below as the lanes check them. A source that can't be used once
  Kismet charges is flagged and kept out of the live product.

### Source terms (filled in as checked; full clauses in `match-report.md` §terms)
| Source | Use | Commercial use once Kismet charges | Clause |
|---|---|---|---|
| football-data.co.uk | backtest | **No.** Research and calibration only; nothing from it feeds the paid product. | "intended for private individuals only, NOT commercial" (football-data.co.uk/data.php) |
| aussportsbetting.com | backtest | **Unknown.** Cloudflare blocks this environment; terms unread, not used. | |
| sportsbookreviewsonline.com | backtest | **Unusable.** Site returns 404. | |
| OddsPapi free tier | live + gaps | **Probably yes** for derived fair chances; never show their odds. Get a written OK before launch. | "You may not resell, repackage, or redistribute our data as a standalone product." (oddspapi.io/en/legal/terms) |
| The Odds API free tier | live backup | **Unknown.** Terms unread; off until read. | |
| Kalshi API | prices | **No without a written data agreement** (already the plan, docs/16 §2). Fetched for research only (`--research` or `KALSHI_DATA_PERMISSION`). | Developer Agreement 3.1: no "collecting, caching, aggregating, or storing data … except for … your own trading" |
| Polymarket API | prices | **Unclear; get a written OK.** Terms bar scraping and API use by market-data distributors "unless otherwise agreed to in writing". | polymarket.com/tos |
| NOAA api.weather.gov | weather | pending | |
| Coinbase / Kraken public data | crypto | pending | |

## Dec 1 — Q: fair-value model replaces the price-only model; launch held
- Hold the launch rather than ship a product with no picks. Stop re-fitting the old model.
- Fair value comes from:
  - sharp sportsbook odds (OddsPapi), de-vigged with Shin, with power as a cross-check;
  - crypto spot price and volatility;
  - weather forecasts.
- Each venue market is matched to the sportsbook event, market and line.
- Honest backtest:
  - Edge = fair − real buy price (Kalshi candle ask, or a Polymarket BUY trade) − fee.
  - Walk-forward, 7-day embargo.
  - Reported by sport × payout × edge size.
- Validation rule: ≥100 flags, event-clustered t ≥ 2, positive, out of sample.
- The shown chance is the fair value.
- Combos only from validated legs, priced with Kalshi's combo pricing.
- UI v2 continues in parallel.
- The session ended in a handoff before the new lanes started (`handoff.md`).

## Dec 1 — Q adds payout-range coverage and an in-game guardrail
- Coverage by payout range (1.1–1.5x, 1.5–3x, 3–5x, 5x+): T-pay1 reports seen/scored/edge per range and the causes.
  It fixes pipeline or filter causes only, never a gate the evidence backs.
- Pre-game model vs in-game price is a fake edge. T-grd1 measures in-play ledger bets and hides in-progress events
  unless a live-state estimate backtests well. Every hidden bet is logged with its reason
  (`output/guardrail_log.jsonl`) and graded. A news check is built only if a reachable timestamped source backtests well.
- #164 merged: the backtest scores only buyable rows, and the scan fails closed (no Best bets, no edge tier, no
  US-native picks when nothing validates). Production will show zero picks until a model passes.
- T-mdl2: book logging plus a shadow ledger for new estimators (crypto spot+vol, weather forecasts, the shrunk model).
  Never shown. An estimator graduates after ≥200 graded shadow picks over ≥3 weeks with event-clustered t ≥ 2 at the ask.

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

## M4: Kalshi's combo price loads on a tap (2026-12-04)
The combo detail shows "Kalshi's combo price takes about N% more than the legs do" only after the person taps "Check Kalshi's combo price", never on open or in the list. Each check is two or more Kalshi requests, rate-limited (`/api/combos/kalshi`), and Kalshi's data permission is a flag: a list of 20 combos would spend 40+ requests a view. The line shows only when every leg is priced on Kalshi and its yes/no is confirmed by its outcome label.
