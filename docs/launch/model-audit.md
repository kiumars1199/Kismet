# Model audit (Dec 1, 2026)

The live record loses money in every edge band. The backtest that let those bets through was scoring rows
nobody could buy. Corrected, the backtest finds no edge the model can claim, and the shrunk model makes no picks.
**The honest result today is zero picks (no Best bets, no edge tier).** This PR makes the engine say so.

Follows `docs/research/live-vs-backtest.md` (Nov 20). That note found the model's win chances too high live but
could not say why. This one does.

## 1. The live record

`output/ledger.jsonl` on the `live` branch (Dec 1 07:08 UTC). Method:
- Keep the first flag per (market, side), graded, international venue only.
- Backfill event ids from Gamma `/markets?id=…` (2,241 events).
- t is event-clustered: `engine.backtest.clustered_t`, events as clusters.

The −4.6 quoted earlier came from a different clustering. This method is stated so it can be checked.

5,311 bets have a history price at flag time (5,320 graded). Realized = won − ask − fee, in points per bet.

| Predicted edge | Bets | Events | Predicted | Won | Ask | Realized | t |
|---|---|---|---|---|---|---|---|
| 2–5 | 1,810 | 1,125 | +3.5 | 80.1% | 82.8% | **−3.3** | −3.96 |
| 5–10 | 2,173 | 1,327 | +7.2 | 74.2% | 75.7% | **−2.4** | −2.47 |
| 10–15 | 858 | 637 | +12.1 | 69.2% | 71.9% | **−3.6** | −2.41 |
| 15+ | 470 | 303 | +18.3 | 67.0% | 69.3% | **−3.3** | −1.62 |
| all | 5,311 | 2,238 | +7.7 | 74.8% | 76.9% | **−3.0** | −5.32 |

By topic, realized pts per band (2–5 / 5–10 / 10–15 / 15+ / all):
- **Sports** (3,346 bets): −0.9 / −2.2 / −3.0 / −3.4 / **−2.0** (t −2.69). NBA is −16.7 on 53 bets; soccer is −1.4 on 2,107.
- **Weather** (1,946 bets): −7.0 / −2.9 / −4.3 / −2.8 / **−4.7** (t −5.88).
- **Politics** (19 bets): +4.2, t 0.41. Too few to read.

No band and no topic is positive with any confidence. The bigger the claimed edge, the worse it does relative to
the claim.

## 2. What the backtest said

| Run | Bets | Realized | t | 2–5 | 5–10 | 10–15 | 15+ |
|---|---|---|---|---|---|---|---|
| `live` backtest.json (Nov 17 data, half-life 90) | 16,896 | +10.9 | 34.7 | 3.6→5.7 | 7.2→11.2 | 11.2→15.9 | 16.3→17.2 |
| `even_weeks` (production `/api/backtest`, Nov 21) | 440 | +5.0 | 2.61 | 3.6→3.6 | 7.5→6.1 | 12.2→8.7 | 15.7→−24.6 |

Band cells are predicted → realized, in pts.

**Where the 440 comes from.** `python -m engine backtest-even` runs the same `backtest.run` on `data/even`:
- `EVEN_SAMPLE` = 365 days, 30-day windows, 150 events per tag per window, 300 priced markets per niche and month.
- That gives 53,387 markets and 302,588 bets.
- `pick_half_life` needs ≥ 300 flags. Only "no decay" reached it (half-lives 21/45/90/180 gave 15/53/113/199 flags).
- The run was chosen with 440 flags on 253 events, in 32 of 52 weeks.

The web store serves it as the headline backtest. The production-history run (42,194 flags, +5.2, t 20.2) stays
as `concentrated`. It has the same leak as everything below.

## 3. The leak: the price, not the clock

**A CLOB history price is the book midpoint.** On the ledger's own markets, history minus the live mid at flag time
is 0.0. It is off by more than 3¢ on only 2% of sides.

**Most mids are not prices anyone can buy at.** In one live `markets.json`, in-range sides (n = 6,939):
- Ask − mid averages 15.2¢ (median 7¢).
- Sports: 17.6¢. Weather: 7.4¢. Crypto: 1.5¢.
- 56% of sides have a spread of 10¢ or more.
- Median sports spread is 25¢ a day out, 31¢ three days out, and 38¢ a week out.

**In wide books the mid is compressed toward 50¢, and history "proves" the favourite is underpriced.**
- In a recent soccer probe (200 events, 3,983 markets), the No side at about 76¢ won 95–96% at 72h/168h.
- Almost all of those rows are exact-score lines with placeholder mids (0.25, 0.19). The event's Yes prices sum to a median of 7.64.
- Neg-risk events whose Yes prices sum to ≤ 1.3 are calibrated: 75.6¢ → 76.2% won.
- Weather shows the same pattern: Yes-sum > 1.3 gives 68.3¢ → 90.7% won; Yes-sum ≤ 1.3 gives 75.8¢ → 81.0% won.

**The model learns that lift and applies it everywhere.**
- Fitted curves hit the longshot cap: at a 70¢ price, soccer moneyline 72h gives 0.77 and 168h gives 0.805.
- The backtest scores those wide-book rows at mid + half the niche's median spread, so they keep "winning".
- The live scan charges the real ask. It can only fire where the book is tight, and there the mid is already right.

**Evidence that this is the gap:**
1. *The ledger's own bets lose at the mid, too.*
   - Scored at the backtest's cost rule (mid + fee + half the niche median spread), the 5,311 ledger bets realize −3.1 (t −5.39), against −3.0 at the ask.
   - The market mid was close (73.1¢, 74.8% won). The model said 85.4%.
   - So the live loss is model overconfidence in buyable books, not the spread. The backtest never saw it because it was not scoring buyable books.
2. *The backtest's profit lives on rows nobody could buy.*
   - Setup: a walk-forward on a whole-event sample (§5), with the old rule and the half-life 90 production config.
   - 646 flags are in non-tradable segments: **+5.8, t 3.28**.
   - The 21 flags in tradable segments: **−8.6, t −1.01**.
3. *Production's own model, scored on tradable rows at the real cost, reproduces the ledger.*
   - Aug 4–Nov 16: 477 flags, predicted +7.1, realized **−0.3** (t −0.16). The 5–10 band won 66.5% at a 65.4¢ mid with q = 76.2%.
   - Nov 17+: 44 flags, **−3.3**. That model was fitted Dec 1, so it had seen these outcomes. A leak would favour it.
   - The ledger in the same tradable segments: 444 bets, predicted +6.0, realized **−1.8** (t −1.18).
4. *History-only features can't find the tight books.*
   - Filtering on moves in 24h, flat hours and median move still leaves sets with a 6–10¢ mean half-spread.
   - An outcome-free selection test (one live scan, the backtest's cost rule) gave 1,646 flags. Only 57% keep a 2¢ edge at the real ask.
   - The dropped ones average 25.3¢ ask − mid. Their mean predicted edge is 10.5¢ under the backtest's cost, against 0.8¢ at the ask.

**The clock is not the leak.**
- A 168h test bet is entered up to 7 days before its fold starts, so training on `ts < fold start` can learn outcomes after entry.
- Embargoing 7 days moves the pre-holdout old-rule result from +5.7 to +5.4 (569 vs 578 flags). That is noise.
- The embargo ships anyway because it is correct. Weather closes are the same in scan and backtest (`endDate` 12:00 UTC).

## 4. The fix (this PR)

- `backtest.tradable()` scores a history row only if its segment (niche, market type, horizon) had a tight live
  book:
  - At least 15 quotes, with a 90th-percentile spread ≤ 4¢.
  - For neg-risk events, sibling Yes prices summing to ≤ 1.15.
  - The row is charged the segment's **mean** half-spread (floor 0.5¢).
  - Training still uses every row, as production does.
- **The segments are pinned.** `config/demo.json` → `tradable.segments` lists the 13 segments and their mean
  half-spreads, taken from one live `markets.json` (scanned 2026-12-01 07:04 UTC; spreads only, no outcomes).
  - The backtest uses that list, not the last scan's `spreads.json`, so the tested set doesn't drift with the time of day.
  - Changing it is a reviewed config change. Without `segments`, the same rule applies to the last scan.
  - The thresholds (4¢ p90, n ≥ 15, Yes-sum ≤ 1.15) were set before any outcome was looked at.
- `walk_forward.embargo_days = 7`.
- The scan also writes `"niche|type|horizon"` segments (with `mean`, `p90`) to `spreads.json`, so the pinned list can be reviewed against live books.
- **Fail closed, everywhere.** Once a backtest has run, nothing is called a pick unless that backtest validates it. The rule is the existing one: ≥ 100 flags, t ≥ 2 and a profit per category and horizon.
  - A backtest that validated nothing means no Best bets (before, the scan fell back to "unvalidated").
  - It also means **no "More bets with an edge" tier.** That tier is unvalidated by design, so it is offered only while the backtest validates something.
  - US-native rows go through the same rule.
  - Combos (Best legs only), `top.json` and the flag ledger read these two tiers, so they are empty too.
  - User alerts fire on the user's own filters over markets. They are analytics, not picks, and there is no engine-side pick alert.
- **The gate holds from the first scan after deploy.** With `tradable` on, a `backtest.json` without the `tradable` marker (any run from the old rule) counts as having run and validates nothing. The scan does not keep yesterday's leaky validation until the next daily backtest.
- `dataset.load` carries `nr` (neg-risk) and `ysum` (sibling Yes-sum, first snapshot per market and horizon; a lower bound when the sample lacks siblings).
- **Even-weeks job fix (pipeline).**
  - The scheduler deletes `data/even/markets.jsonl` after each run.
  - `fetch_closed` writes no new rows once every window is checkpointed.
  - So `fetch_prices --extend` crashed on the missing file, daily from about Nov 28–29 (Railway logs). The site's headline stayed on the Nov 21 run.
  - A missing file now means "nothing new", and the job reruns the backtest on the existing even sample.

**Corrected backtest by band.** The committed engine path on the whole-event sample: `backtest.run`, demo config,
per-horizon spreads from one live scan, 17 weekly folds.

| Half-life | Tradable rows | Flags | 2–5 | 5–10 | 10–15 | 15+ | All | t |
|---|---|---|---|---|---|---|---|---|
| 90 | 10,416 of 961,688 (1.1%) | 28 | – | 8.0→2.2 (28) | – | – | +2.2 | 0.27 |
| none | same | 48 | 4.6→17.3 (1) | 7.6→3.3 (47) | – | – | +3.6 | 0.65 |

All flags are sports. Nothing reaches 100 flags or t 2, so nothing validates. Production shows **zero picks**: no
Best bets and no edge tier, from the first scan after deploy (see above). The `even_weeks` headline runs the same
code and is replaced when the weekly even job next succeeds.

**Coverage, plainly.**
- The 13 pinned segments are:
  - crypto (bitcoin, ethereum, xrp, crypto);
  - soccer moneyline at 6/24/72h and soccer props at 24h;
  - NHL totals at 24h.
- They cover 1.1% of history rows, and 444 of the 5,311 ledger bets.
- **With today's live books, nothing else can pass the 4¢ p90 rule.** That includes weather, NBA, NFL, college
  football and basketball, tennis, esports, UFC, boxing, F1, and every other sports market type or horizon.
  - Best p90 spread in any segment with ≥ 15 quotes: weather 20¢, NBA 10¢, NFL 12¢, CFB 6.6¢, tennis 7¢, NCAAB 19.5¢.
  - The closest miss is economy multi-outcome at 168h: p90 4.02¢ on 30 quotes, so it is out. The rule as coded (`scripts/model-audit/wf.py`) gives exactly the 13 pinned segments.
- For those markets, which are most of what live bets on (92% of ledger bets, all weather), the corrected backtest
  **cannot validate**: history has no asks there, only mids of wide books.
  - It abstains; it does not reproduce the live loss there.
  - **There, the live ledger is the only evidence, and it is negative.** Weather is −4.7 per bet (t −5.88). NBA, the largest sports niche outside the pinned list, is −16.7 on 53 bets.
- The "−8.6 on tradable rows" in §3 rests on **21 flags** (t −1.01). It shows where the old profit was not; it does not measure anything by itself.

## 5. Shrinking toward the market, and the gate

q' = p + k(gap)·(q − p), with k per model-gap band. It is fit by log loss on tradable rows from the pre-holdout
folds only (Aug 4–Nov 16, walk-forward out-of-sample predictions, 7-day embargo). It is then judged on the Nov 17+
folds and on the ledger, which it never saw.

| Gap band | Rows | Events | Won | Mid | q | k | 90% bootstrap (by event) |
|---|---|---|---|---|---|---|---|
| 2–5 | 1,243 | 493 | 74.9% | 73.0% | 76.3% | 0.44 | 0.00–0.98 |
| 5–10 | 452 | 227 | 71.9% | 71.1% | 78.1% | 0.14 | 0.00–0.60 |
| 10–15 | 31 | – | – | – | – | 0 (too few) | – |
| 15+ | 0 | – | – | – | – | 0 | – |

k is indistinguishable from 0: the market. Shrunk, the model flags **nothing** in the holdout weeks. On the ledger's
444 tradable-segment bets, 3 survive.

**No fitted k is shipped.** Its interval spans the whole range, and production's q comes from a different fit.

**The gate.** Show an edge band only where both of these hold out of sample, with the existing validation
thresholds (≥ 100 flags, clustered t ≥ 2, realized > 0):
1. The corrected walk-forward.
2. The live ledger in tradable segments.

A missing file or band means hide. Today no band passes either leg.

What ships here enforces the walk-forward leg per category and horizon, for both tiers:
- The backtest scores tradable rows only.
- The scan fails closed on that validation.
- An old-rule `backtest.json` validates nothing.

The per-band ledger leg is proposed as a follow-up. Until then it changes nothing, since there are zero picks either way.

## 6. Holdout discipline

- **Time holdout:** folds from Nov 17 00:00 UTC (the ledger's first day) on. Nothing was tuned on them.
- **What was fixed before outcomes were seen:**
  - Tradable segments come from one live `markets.json`: spreads only, no results. They are pinned in config.
  - The thresholds were 4¢ p90, n ≥ 15 and Yes-sum ≤ 1.15.
  - The bands are 2/5/10/15.
- k was fit on pre-holdout folds only. The gate reads the holdout and the ledger, which were not used to choose anything.
- Nothing was tuned until a table looked monotonic. No table did.
- **Sample:** `pipeline/fetch_closed.py --days 160 --window-days 10 --per-window 50`, whole events.
  - 292,099 markets, resolved 2026-07 to 2026-12, priced with the pipeline's own `history()`/`snapshot()`.
  - Folds Aug 4–Nov 24, 17 weekly.
  - It is not production's history, which could not be rebuilt here. That is why §3.3 also scores production's own `model.json`.

## 7. Limits and next steps

- **History can't recover asks.** The real fix is to log bid/ask on every scan (`markets.json` already has them) and
  backtest on logged books once a few months exist. Until then the backtest can only abstain outside tight segments.
- Not reachable from this environment: `data-api.polymarket.com` (403 at the proxy), so no trade prints, and
  Open-Meteo (no route).
- Next (T-mdl2):
  - Log bid/ask books on every scan, for the future backtest.
  - A shadow ledger.
  - Per-topic estimators (crypto lognormal from spot and realized vol; weather from a forecast source if reachable), run hidden and graded live, never shown.
- **News guardrail: deferred.** It could only be judged by a backtest showing it would have caught losers.
  - There is nothing to protect yet: zero picks ship.
  - The ledger's losses show in every price band of sports and weather (§1), so a filter on a few news-driven events would not explain them.
  - The evidence it would need (timestamped news against flag times) is not in any data we hold.
  - It is revisited once a shadow ledger exists to test it on.

## 8. Reproducing these numbers

The scripts are in `scripts/model-audit/` (python3 + numpy). `REPO` is the repo root. `W` is a work dir holding `live/`, `raw/`, `data/` and `wf_out/`.
1. Copy the `live` branch's `ledger.jsonl`, `markets.json`, `spreads.json`, `backtest.json` and `model.json` into `W/live/`.
2. `python3 scripts/model-audit/backfill_ev.py REPO W`: Gamma event ids for ledger rows that lack one (`W/raw/event_ids.json`).
3. `python3 scripts/model-audit/ledger_stats.py W/live/ledger.jsonl`: the §1 tables (first flag per market and side, event-clustered t).
4. `python3 scripts/model-audit/fetch_ledger_hist.py REPO W N` (N = markets to sample; all were used), then `ledger_ds.py REPO W`: the ledger with the book mid at flag time.
5. `python3 scripts/model-audit/ledger_at_mid.py REPO W`: the ledger at the ask and at the old backtest's cost rule (§3.1).
6. `python3 pipeline/fetch_closed.py --days 160 --window-days 10 --per-window 50` with its data dir at `W/data`, then `python3 scripts/model-audit/price_all.py REPO W/data`: whole events, priced the pipeline's way.
7. `python3 scripts/model-audit/wf.py REPO W --name v0` (old rule), then `--name v1 --embargo --tradable` (corrected). Add `--embargo` alone for the embargo check in §3. Then `bands.py REPO W v0 v1` prints the band tables.
8. `shrink.py REPO W v1` fits k and prints the gate. `prod_model.py REPO W` scores production's `model.json` on tradable rows (§3.3). `engine_path.py REPO W` runs the committed `backtest.run`.

The live ledger keeps growing, so the §1 numbers move a little on a rerun. On Dec 1 afternoon it was 5,320 rows, all −3.0 (t −5.38), weather −4.8 (t −6.02).

## 9. Shadow evidence and how an estimator graduates (T-mdl2)

What is logged: every scan appends the books it saw to `data/books/` (T-mdl2a: best bid/ask, mid, and depth near the
top on a budgeted sample; never uploaded), and hidden estimators write their picks to `output/shadow_ledger.jsonl`
(the first time each estimator picks a market side, at the ask, after fee) and every estimate, once per market and
horizon, to `data/shadow/estimates.jsonl`. The hourly `grade` job settles both exactly like the live ledger and writes
`output/shadow_summary.json`: per estimator, picks by predicted-edge band (2–5/5–10/10–15/15+) with t clustered by
event (crypto: by expiry date, since a strike ladder and BTC/ETH/SOL share one price path), by category, Brier and log
loss against the market mid with a cluster-bootstrap interval, and the checks below. The estimators are `crypto`
(lognormal from Coinbase spot and 7-day realized vol, Kraken fallback), `model` (the production model's raw picks)
and `model_shrunk` (the same rows at q' = mid + k(q − mid), k pinned at the §5 fit), and weather in T-mdl2c.
None of it reaches flags.json, tiers, the ledger or the app. **An estimator graduates, per category, only when all of
these hold on its own shadow record:** ≥ 200 graded picks over ≥ 3 weeks; event-clustered t ≥ 2 at the ask; realized
> 0 in every band it would show; and the same holds on a time holdout (the latest weeks, not used to choose anything,
including its parameters). The summary computes the first three; the holdout is checked by review. Then it may be
gated in for that category through a reviewed config change, and the live ledger keeps grading it.
