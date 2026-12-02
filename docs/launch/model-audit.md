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
- Not reachable from this environment: `data-api.polymarket.com` (403 at the proxy on Dec 1 morning; that evening
  v1 answered 410, "retired, use /v2/"), so no trade prints. Open-Meteo had no route on Dec 1 morning, but answered 200
  that evening (§9.5).
- Next (T-mdl2):
  - Log bid/ask books on every scan, for the future backtest.
  - A shadow ledger.
  - Per-topic estimators (crypto lognormal from spot and realized vol; weather from a forecast source if reachable), run hidden and graded live, never shown.
- **News guardrail: a hook, switched off (§9).** It ships only once a backtest shows it would have caught losers.
  - There is nothing to protect yet: zero picks ship.
  - The ledger's losses show in every price band of sports and weather (§1), so a filter on a few news-driven events would not explain them.
  - **What it needs:** injury, lineup, ejection and delay news with a published timestamp on each item, covering
    flag times back to Nov 17. The candidate is ESPN's public API at `site.api.espn.com`
    (`/apis/site/v2/sports/{sport}/{league}/news` and `/scoreboard`). The proxy here refuses it, and `news.google.com`
    too. Without an archive, the backtest can only start the day the host is allowed: log each scan's headlines, then
    grade them against the shadow ledger.
  - The hook is in `engine/guardrail.py`: `NEWS_SOURCES`, config `guardrail: {"news": true, "news_source": …}`, log reason
    `news:<kind>`. Its one source, `gamma_status` (Gamma's event `period` is CAN, PPD, POST, ABD, SUS or DEL), is
    reachable but has no evidence behind it (§9.5), so it stays off.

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
9. §10's tables come from `scripts/model-audit/payout.py` (modes `seen`, `scored`, `ledger`, `backtest`).
   - Step 2 needs a fix first: Gamma's `/markets/{id}` stopped returning `events`, so `backfill_ev.py` now maps 0 ids.
   - Ask `/markets?id=…&id=…&closed=true` in batches of 50 instead. That maps 2,291 of 2,291.

The live ledger keeps growing, so the §1 numbers move a little on a rerun. On Dec 1 afternoon it was 5,320 rows, all −3.0 (t −5.38), weather −4.8 (t −6.02).

## 9. In-progress games (guardrail, T-grd1)

**Question (Q):** a pre-game model compared against an in-game price is a fake edge. How often did that happen, and
did it lose?

**Answer:**
- It never happened in the ledger.
- The backtest has almost none of it: 32 rows in 135,870.
- The scan now hides in-progress games anyway, because on Dec 1 one live case got past the clock rule.

### 9.1 The ledger

**Data.** The `live` branch `ledger.jsonl` (Dec 1 evening):
- 10,972 rows; 6,163 first flags per market and side (international); 5,320 graded.
- For every market, Gamma `/markets?id=…&closed=…` gives the event's `startTime`, `live`, `ended`, `period`, `score`
  and `finishedTimestamp`.

**Rule.** A flag is in play when `flagged_at` ≥ the market's `gameStartTime`. For game markets without one, the event's
`startTime` is used. t is event-clustered.

| At flag time | Bets | Graded | Events | Predicted | Won | Ask | Realized | t |
|---|---|---|---|---|---|---|---|---|
| **In play** | **0** | 0 | – | – | – | – | – | – |
| Pre-game (sports with a start time) | 3,769 | 3,322 | 1,328 | 85.7% | 75.7% | 76.9% | −2.0 | −2.67 |
| Sports, no start time | 48 | 26 | 14 | 65.9% | 57.7% | 57.4% | −0.4 | −0.05 |
| Not a game (weather, politics, …) | 2,345 | 1,972 | 899 | 85.2% | 73.4% | 77.2% | −4.7 | −5.92 |
| All | 6,163 | 5,320 | 2,241 | 85.4% | 74.7% | 76.9% | −3.0 | −5.38 |

**Checks:**
- Using the event's `startTime` for every sports market changes nothing. No sports market's `gameStartTime` differs
  from its event's start by more than 10 minutes.
- No flag came less than 1 hour before kickoff. The scan skips anything under 0.5 h to close and runs on a cadence.

**Pre-game sports by lead time** (reported, not acted on). The 1–3 h cell has only 20 events, and the cut was not chosen in advance.

| Lead time | Realized | Detail |
|---|---|---|
| 1–3 h | +12.7 | 65 bets, 20 events, t 2.47 |
| 3–12 h | +0.1 | |
| 12–48 h | −2.2 | |
| 48 h+ | −3.3 | |

**Flags after the game finished.** Only 25 sports rows were flagged after Gamma's `finishedTimestamp`, all on Singapore
vs Brazil (Nov 17). That game was cancelled (`period` CAN), and its timestamp is a 00:00 placeholder. Its 17 graded
first flags made **+2.1**: they won.

**Why zero.** `scan.py` measures time to close as `min(endDate, gameStartTime) − now` and scores nothing under 0.5 h.
So a market with a `gameStartTime` leaves the scan 30 minutes before kickoff and doesn't come back. Every sports
market in the ledger had a start time.

### 9.2 The backtest

`fetch_closed.market_rows` sets `ref = min(closedTime, endDate, gameStartTime)`. History horizons are taken 1, 6, 24,
72 and 168 h before that. So a game market's history rows are pre-game by construction.

Each sample's rows were checked against the event's `startTime` and the market's `gameStartTime`.

**Time-stratified sample.** 365 days in 30-day windows, 12 events per sports tag per window, 11 sports tags. That
gives 27,174 markets and 135,870 row-horizons, Nov 2025 to Dec 2026.
- **32 row-horizons are in play** (all at 1 h or 6 h):
  - 30 are Steelers vs Browns "Will the announcers say X during the game?" markets. They have no `gameStartTime`, and
    `closedTime` falls mid-game, when the word is said.
  - 2 are a Celta Vigo moneyline whose `closedTime` came before a later `gameStartTime`.
- Every month from Dec 2025 on has at most 2 game markets without a `gameStartTime`.
- Rows whose ref is `closedTime` alone are futures and other non-game markets.

**Newest-60-days sample.** 150 events per tag across all 27 tags, 113,747 markets. **0** in-play rows.

The 32 rows are 0.02% of the sample, too few to score. Hiding in-play games changes nothing measurable in the backtest.

### 9.3 Today's open markets (Dec 1, 20:02 UTC)

53,997 open markets were accepting orders (300 events per tag).
- 2,841 are in progress by Gamma's status.
- 2,795 of those are already dropped by the clock.
- **46 get through.** All are one event, *FK Kharkiv vs FK Karpaty Lviv – More Markets*: `live: true`, `period: SUS`,
  score 1–2, start moved to Dec 9.

The game was suspended mid-play and rescheduled. The spreads price a game at 1–2; the model would price 0–0 a week out.
That is the fake edge Q described, and only the event status catches it.

### 9.4 Decision: hide (option b)

**(a) Feed live state into the estimate: rejected.** Gamma serves only the current `score`, `period` and `elapsed`,
not their history. No score history is reachable from here, so a live-state model has nothing to fit or backtest on.

**(b) Hide in-progress bets until they settle: shipped** in `engine/guardrail.py`.

`is_in_progress(market, event=None, now=None)` returns `(bool, evidence)`. It is true when any of these holds:
- the event is `live`, which includes a suspended game;
- the event has `ended` but is not settled;
- the game's start has passed. The start is the market's `gameStartTime`. For game markets without one (`gameId` or
  `sportsMarketType` set), it is the event's `startTime`.
- a sports-tagged event without game fields counts from its `startTime` for 12 h. This covers the mention markets.

Notes on detection:
- It checks the clock itself, so the shadow ledger can call it directly.
- A non-game event's `startTime` is ignored: 4,754 weather ledger rows were flagged after it.

**In the scan.**
- The scan notes each scored row's status and drops hidden rows before tiering.
- They reach none of `markets.json`, `flags.json`, `events.json`, the ledger or the same-payout pool.
- Started games were already missing from those files, so the data contract doesn't change.

**Kalshi.** The engine scores no Kalshi market. A Kalshi price only appears next to a Polymarket row (`venues.json`), so
hiding the row hides the price too. `api.elections.kalshi.com` is refused by the proxy here anyway.

**Guardrail log** (`output/guardrail_log.jsonl`). It gets every hidden bet that would otherwise have been a pick.
- What counts as a pick:
  - tier best or edge, judged before the validation gate, with the gate's state kept as `gate_open`. While zero picks
    ship, the log still fills with candidates;
  - shadow picks, logged through `guardrail.entry`/`append` with `source: "shadow"`.
- Each row holds:
  - the bet: id, side, question, ask, fee, win_prob, edge, token;
  - why: reason (`in_progress` or `news:<kind>`), evidence (start, why, Gamma status) and ts.
- A bet is logged once per market, side, reason and source.
- `python -m engine grade` settles the log with the ledger's grader. It writes `output/guardrail_summary.json`: counts
  and the graded record (won, avg pnl, events, clustered t) by reason, split by gate state, tier and source.
- A hidden set that loses confirms the guard. One that wins means it is hiding real edges.
- `refresh.yml` carries the log forward from the `live` branch, like the ledger. On Railway it lives on the volume.

### 9.5 News guardrail (T-grd2): not shipped

**Large pre-game gaps.** Sports pre-game bets by predicted edge:

| Predicted edge | Realized | t |
|---|---|---|
| 2–5 | −0.9 | −0.91 |
| 5–10 | −2.1 | −1.65 |
| 10–15 | −3.0 | −1.46 |
| 15+ | −3.4 | −1.55 |

The bigger the gap, the worse it does, but every band loses. That points to the model's overconfidence (§3), not to
stale news. Whether news explains the 15+ band can't be tested here: no timestamped news source is reachable.

**Game status.** The one status signal the ledger has a history of is cancellations: 17 graded, +2.1. Hiding them would
have hidden winners.

**Reachable from here (Dec 1 evening):**
- `gamma-api.polymarket.com`: status and score, current values only.
- `clob.polymarket.com`.
- `api.open-meteo.com`: weather forecasts, not news.

**Not reachable:**
- `site.api.espn.com` and `news.google.com`: refused by the proxy.
- `api.elections.kalshi.com`: refused by the proxy.
- `data-api.polymarket.com`: v1 is retired (410).

So the hook ships switched off, and §7 says what it needs. There is no T-grd2 PR.

### 9.6 Reproducing

The scripts are in `scripts/guardrail/`. `W` holds `live/ledger.jsonl` and `live/control.jsonl` from the `live` branch.
1. `fetch_meta.py W` pulls Gamma's market and event status for every ledger id.
2. `inplay_ledger.py W` prints §9.1.
3. `bt_inplay.py REPO OUT 365 12` prints §9.2.
4. `open_now.py REPO` prints §9.3.

## 10. Coverage by payout range

This section is documentation only. Q has retired the price-only model, and the sportsbook fair-value lane reports
its own backtest by payout range. This is the record of why the old model rarely showed high-payout bets.

**Long shots rarely showed an edge because the model rated most of them below their price.**
- Nothing in the ledger or the backtest says long shots beat their price.
- The cap and the price floor that drop the rest are backed by both.
- No payout-specific cause is a pipeline or filter artifact.
- Showing more long shots would have shown bets that lost.

**Method.**
- Payout = 1 / ask. Ranges are [lo, hi) on `round(1 / ask, 9)`, as `engine.backtest.pays_band`.
- **The unit is a side.** A two-outcome market offers a cheap bet and a dear bet, and they land in different ranges.
- **Scored onward:** the published scan on `live` (67248b4f, 07:04 UTC Dec 1), the same one coverage.md uses. It ran before #158 and #164.
- **"Old rule" columns** re-predict every side with that scan's `model.json` under the code just before #164: #158's monotone-node rule and longshot cap, then `is_best`, the per-event cap of 2, and tier edge with the published book check.
  - With the cap off, the replay gives the published win chance on all 22,750 sides whose node #158 keeps.
  - The other 4,310 sides sat on nodes #158 now skips as non-monotone. 4,147 of them get a different chance.
  - The replay can't see the ledger's held per-event slots, which can take Best slots in an event. That effect is not measured.
  - The published scan had 4,612 markets with an edge above 0 (coverage.md). The replay without the cap has 4,885, because of the monotone-node change.
- **Seen:** a fresh Gamma pull with the scan's own fetch (Dec 1 20:12 UTC, 72,138 markets). `markets.json` holds only scored rows, so drops before scoring come from a later snapshot. Read them as shares.
  - The pull has 33,378 sides it would score. The 07:04 scan scored 27,060.
  - The model has a node for every one of them, so the gap is the time of day (more games inside the window by evening), not a drop.
- **Under #164 every range shows zero picks,** because nothing validates.

### Headline (sides)

| Payout | Seen | In the model window | Scored | Model edge > 0 (no cap) | Tier best, old rule | Tier edge, old rule | Published best / edge (pre-#158) |
|---|---|---|---|---|---|---|---|
| 1.1–1.5x | 11,570 | 46.1% | 4,408 | 1,862 (2,062) | **303** | 1,021 | 333 / 1,072 |
| 1.5–3x | 14,272 | 64.8% | 7,710 | 944 (944) | **139** | 391 | 66 / 460 |
| 3–5x | 4,677 | 48.0% | 1,698 | 11 (26) | **0** | 3 | 0 / 11 |
| 5x+ | 20,795 | 24.7% | 3,966 | 237 (849) | **5** | 1 | 7 / 363 |
| · 5–10x | 5,342 | 35.1% | 1,486 | 30 (238) | 3 | 1 | 3 / 240 |
| · 10–20x | 5,149 | 32.0% | 965 | 27 (77) | 2 | 0 | 4 / 115 |
| · 20x+ | 10,304 | 15.6% | 1,515 | 180 (534) | 0 | 0 | 0 / 8 |
| under 1.1x | 33,040 | 34.6% | 9,278 | 725 (1,004) | 30 | 28 | 68 / 231 |

- "Model edge > 0" is after the fee at the ask, with the cap; without the cap in brackets.
- The tier columns add up to 477 best and 1,444 edge.
- Another 29,961 markets (59,922 sides) had no two-sided book, so they have no payout.
- Before scoring, the only drop is the window: closes in 0.5 h to 10 days.
- No seen side lacked a model for its category or type, or a model node (checked with `model.predict`).

### Drop reasons (scored sides, old rule)

Each side gets one reason, in the engine's order. The model's own view comes first, before the cap. Then the cap
(#158) acts as a gate.

| Payout | Price filter | Model below price | Gap 0–2 pts | Spread | Fee | Longshot cap | History (`edge_low`) | Unproven | Per-event cap | Best |
|---|---|---|---|---|---|---|---|---|---|---|
| 1.1–1.5x | 10 (0.2%) | 789 (17.9%) | 356 (8.1%) | **1,444 (32.8%)** | 125 (2.8%) | 272 (6.2%) | 545 (12.4%) | 56 (1.3%) | 508 (11.5%) | 303 (6.9%) |
| 1.5–3x | 678 (8.8%) | **4,952 (64.2%)** | 607 (7.9%) | 669 (8.7%) | 174 (2.3%) | 0 | 211 (2.7%) | 14 (0.2%) | 266 (3.5%) | 139 (1.8%) |
| 3–5x | 0 | **1,526 (89.9%)** | 24 (1.4%) | 140 (8.2%) | 4 (0.2%) | 1 (0.1%) | 3 (0.2%) | 0 | 0 | 0 |
| 5x+ | **1,773 (44.7%)** | **1,735 (43.7%)** | 150 (3.8%) | 77 (1.9%) | 31 (0.8%) | 194 (4.9%) | 1 | 0 | 0 | 5 (0.1%) |
| · 5–10x | 0 | **1,155 (77.7%)** | 76 (5.1%) | 57 (3.8%) | 29 (2.0%) | 165 (11.1%) | 1 | 0 | 0 | 3 |
| · 10–20x | 258 (26.7%) | **580 (60.1%)** | 74 (7.7%) | 20 (2.1%) | 2 | 29 (3.0%) | 0 | 0 | 0 | 2 |
| · 20x+ | **1,515 (100%)** | – | – | – | – | – | – | – | – | 0 |

The price filter also drops mids within 0.5 pts of 50¢. That is all 678 of the 1.5–3x drops.

Outside the window before scoring (fresh pull, share of seen sides):

| | 1.1–1.5x | 1.5–3x | 3–5x | 5x+ | of which 20x+ |
|---|---|---|---|---|---|
| closes in more than 10 days | 49.1% | 29.3% | 47.2% | **68.4%** | 75.4% |
| closes in under 0.5 h, or already started | 4.8% | 6.0% | 4.7% | 7.0% | 9.0% |

### Why higher payouts rarely show an edge

1. **The model rated long shots below their price. This was the main cause, and a real lack of edge.**
   - It is the reason for 89.9% of scored 3–5x sides, 77.7% at 5–10x and 60.1% at 10–20x. At 1.1–1.5x it is 17.9%.
   - The mean gap (model minus mid, before the cap) is +6.0 pts at 1.1–1.5x, −4.6 at 1.5–3x and −7.7 at 3–5x.
   - The model is fitted on both sides of every market, so a curve that lifts the 80¢ side lowers the 20¢ side. The favourite lift of §3 is the same error as this long-shot discount.
   - **No sign that long shots beat their price.**
     - The ledger's picks won 74.8% at a 73.1¢ mid (§3.1). So the side opposite each pick won 25.2% at a 26.9¢ mid. That is −1.7 pts before the spread and fee, from a selected sample with no t.
     - On tradable history rows (§5), the market was about right: 74.9% won at a 73.0 mid, and 71.9% at 71.1.
   - **The model's size was wrong.** It put the sides opposite the ledger's picks at 14.6% (1 − 85.4%), about 10 pts too low. That is the §1 overconfidence seen from the other side.
   - Corrected toward the market (§5, k ≈ 0), the price is the estimate. A long shot's edge is then minus the spread and fee.
   - So a calibrated model has no favourite picks. It does not gain long-shot ones.
2. **The long shots the model did like lost.**
   - Ledger, 5x+ (picks from before #158): 104 bets on 72 events. Predicted 16.5%, won 9.6%, at a 10.6¢ ask. That is −1.4 pts per bet (t −0.47), or about −13% of the stake.
   - Backtest `by_pays`, old rule (`live` backtest.json). It is leaky: it scored wide-book mids (§3), which flatters every band.
     - Tier best has **no flag at 2x or more**: the cautious estimate (`edge_low`) never clears the cost there.
     - Tier edge, predicted → won, then pts and t:
       - 2–3x: 39.7% → 36.0%, −0.9 (t −0.29)
       - 3–5x: 31.3% → 28.9%, +0.8 (t 0.48)
       - 5–10x: 19.4% → 16.4%, −0.1 (t −0.07)
       - 10x+: 11.7% → 5.4%, −3.9 (t −1.70)
     - Even with the leak's help, no band at 2x or more made money with any confidence, and every one won less than predicted. Below 2x the same leak shows +4 to +14.
   - So the gates that hold these back are right.
3. **The longshot cap (#158) holds.**
   - It removes the edge on 165 of 1,486 sides at 5–10x (11.1%) and on 272 at 1.1–1.5x (6.2%).
   - Its room is 0.35 × the cheaper side's price, the same for both sides of a market. So it can't favour favourites over long shots.
   - It rules out a 2-pt edge below about 8¢. At a 0.5¢ half-spread and the sports fee, the largest possible edge is 1.0 pts at 5¢, 1.6 at 7¢ and 2.6 at 10¢.
   - Item 2 is the evidence that it should stay.
4. **The price filter holds.** `price_min` 5% on the mid drops all 1,515 sides at 20x+ and 258 of the 965 at 10–20x. Tier edge's floor is 3%. In the backtest, 10x+ won 5.4% against a predicted 11.7%.
5. **The model window is a limit of scope, not a bug.**
   - 68% of 5x+ sides close more than 10 days out, against 29% at 1.5–3x.
   - Another 7% close in under 0.5 h or have started.
   - The model has no horizon past 168 h, so these are never scored.
   - A long-dated model would need its own walk-forward test before it showed anything.
6. **Fee drag is not a cause.**
   - The fee per share is r·p·(1 − p), so in points it is smallest at the tails. The mean is 0.37 pts at 5x+ and 0.98 at 3–5x, against 1.27 at 1.5–3x.
   - As a share of the stake it is larger at long odds: r·(1 − p) is 4.5% at 10¢ against 1% at 80¢ for sports. But the edge rule is in points.
   - Fee alone drops 0.2–2.8% of sides in any range.
   - These figures use the code's fee table, which overcharges weather and crypto (see the last subsection). The real fee is lower still, so the conclusion only gets stronger.
7. **Thin history (`edge_low`) barely matters at 3x+ in the live scan** (0.2%), because earlier gates drop those sides first. It drops 12.4% of sides at 1.1–1.5x. In the backtest it is what keeps tier best empty at 2x+ (item 2).
8. **The spread is smaller at long odds.**
   - It drops 8.2% of sides at 3–5x and 1.9% at 5x+, against 32.8% at 1.1–1.5x.
   - In points, cheap sides have tighter books: mean ask − mid is 5.5¢ at 3–5x and 2.0¢ at 5x+, against 13.3¢ at 1.1–1.5x.
9. **The 4¢ tradable rule (#164) does not target payouts.**
   - It is a backtest rule, applied per category and horizon, not per payout.
   - The 13 pinned segments hold 626 of the live 3x+ sides.
   - Today nothing validates, so every range is zero, not long shots in particular.
10. **The web filters reach every long shot. That is the product rule, not an artifact.**
    - The default 40% chance floor (`win_prob_floor_default`) hides long shots: 9 old-rule tiered rows, all at 3x+. With the cap off it would be 227.
    - Choosing a Pays band of 2x or more lifts the floor (`lib/filters/apply.ts` `liftsFloor`) and searches both tiers (`state.ts` `tierOf`). So each of them is one tap away.

### The live ledger by payout range

First flag per market and side, graded, international venue. t is event-clustered, as in §1.

| Payout | Graded | Events | Predicted | Won | Ask | Predicted edge | Realized pts/bet | t |
|---|---|---|---|---|---|---|---|---|
| under 1.1x | 1,099 | 507 | 96.8% | 91.4% | 92.7% | +3.7 | **−1.6** | −2.13 |
| 1.1–1.5x | 3,252 | 1,838 | 87.2% | 74.9% | 77.7% | +8.7 | **−3.6** | −4.79 |
| 1.5–3x | 865 | 661 | 72.6% | 60.6% | 62.2% | +9.3 | **−2.8** | −1.64 |
| 3–5x | 0 | – | – | – | – | – | – | – |
| 5x+ | 104 | 72 | 16.5% | 9.6% | 10.6% | +5.5 | **−1.4** | −0.47 |
| · 5–10x | 54 | 52 | 17.7% | 13.0% | 12.9% | +4.2 | −0.5 | −0.11 |
| · 10–20x | 50 | 47 | 15.3% | 6.0% | 8.0% | +6.9 | −2.4 | −0.56 |
| all | 5,320 | 2,241 | 85.4% | 74.7% | 76.9% | +7.7 | **−3.0** | −5.38 |

- **Every range loses.** The model's predicted win rate is 5–12 pts too high in each.
- At 5x+ it predicted 1.7 times the win rate it got.
- The 5x+ rows are too few to read a t from (72 events), but nothing in them points the other way.

### What changes

**Nothing in code.**
- No gate is relaxed and no filter is changed.
- Every cause above is either a real lack of edge (items 1–2) or a gate the evidence backs: items 3, 4 and 7, and #164's validation.
- The price-only model is retired, so its pipeline gets no changes.

### Found on the way: the fee table is out of date (not fixed here)

`pipeline/common.py` `FEE_RATE` (copied in `apps/web/lib/execution.ts`), compared with Polymarket's fee page today
(docs.polymarket.com/trading/fees, fee = C × rate × p × (1 − p)) and with each market's Gamma `feeSchedule` in the 20:03 pull (counts from that pull; the 20:12 pull matches):

| Category | Code | Polymarket now | Gamma `feeSchedule.rate` (markets) |
|---|---|---|---|
| sports | 0.05 | 0.05 | 0.05 on 46,462 of 47,038 |
| weather | 0.05 | **0.01** | 0.01 on 2,573 of 2,606 |
| crypto | 0.07 | **0.01** (BTC 5- and 15-minute up/down: 0.05) | 0.01 on 2,777 of 2,863 |
| culture | 0.05 | **0.01** | 0.01 on 4,304 of 4,379 |
| politics | 0.04 | 0.05 elections, 0.01 other | 0.05 on 4,856, 0.01 on 1,556 |
| finance | 0.04 | 0.05 (economics 0.01) | 0.05 on 1,680, 0.01 on 1,246 |
| tech | 0.04 | 0.05 | 0.05 on 1,933, 0.01 on 902, 0 on 580 |

- **Weather is charged five times its fee.**
  - The 194 closed weather ledger markets Gamma returned all carry rate 0.01 today. Whether 0.01 also applied in November is not recorded.
  - At the documented rate the weather ledger is −4.1 pts per bet (t −5.18), not −4.8 (t −6.02). It is still strongly negative.
  - Weather markets with an edge of 2¢ or more go from 321 to 334.
  - Sports, most of the ledger, is unchanged.
- **It does not explain the payout pattern:** in points the fee is small at the tails at any rate.
- **The new fair-value model should take each market's `feeSchedule.rate`,** falling back to the documented table, rather than inherit `FEE_RATE`.

## 11. Gate 1: the fair-value model (Dec 2, 2026)

**Answer: nothing validates. No segment passes Gate 1, so the site keeps showing zero picks.**

Gate 1 (decided before any result): a segment is one topic × payout range (1.1–1.5x, 1.5–3x, 3–5x, 5x+) × edge
size (2–5, 5–10, 10+ pts). It validates with ≥100 out-of-sample picks, event-clustered t ≥ 2 and a positive result,
scored at real buy prices after each market's own fee. Walk-forward, 7-day embargo, last 25% of time held out.

| Topic | Fair value from | Buy prices | Out-of-sample (all cells pooled) | Best cell out of sample | Passes |
|---|---|---|---|---|---|
| Soccer, Polymarket | de-vigged Pinnacle (football-data.co.uk) | BUY prints, scored at max(print, next-30-min median) | 443 picks, +4.1 pts, t 1.67 (in-sample +0.5, t 0.22) | 3–5x, 2–5 pts: 83 picks, t 1.77 | No |
| Soccer, Kalshi | same | candle yes_ask / 1 − yes_bid at close | 29 picks, −5.8 pts, t −0.67 (in-sample +3.9, t 0.74) | 16 picks at most | No |
| Crypto (BTC/ETH daily) | Coinbase spot + Student-t5 vol | Polymarket BUY prints | 185 picks, +2.1 pts, t 1.08. Brier: fair 0.04183, price 0.04184 | none reaches 100 picks | No |
| Weather (Kalshi highs, 4 cities) | NOAA NBM forecast | Kalshi candle asks | 85 picks, −2.0 pts, t −0.83. Brier: fair 0.134, price 0.083 | none reaches 100 picks | No |
| NFL / NBA / NHL | — | — | not tested: no free historical odds (aussportsbetting.com Cloudflare 403; sportsbookreviewsonline.com gone). OddsPapi's 250 requests a month cannot produce 100 out-of-sample picks. | — | Not testable for free |

48 cells were defined (24 soccer, 24 crypto/weather). Soccer: 18 had picks. With no edge anywhere, about one false
pass at t ≥ 2 would be expected by chance across that many cells, so even a single bare pass would have needed a
second holdout.

What this means:
- **Sharp-book fair value does not beat Polymarket or Kalshi prices by enough to cover buying at the ask.** Soccer on
  Polymarket comes closest (+4.1 pts pooled out of sample, t 1.67), but in-sample it is flat (+0.5), so this looks like
  noise, not an edge.
- **Crypto prices are already as accurate as our estimator** (Brier equal to 5 decimals).
- **Weather forecasts lose to the market** by a wide margin; more data would tighten the t, not close the gap.
- Raw Polymarket BUY prints include maker fills nobody could take (e.g. a No at 0.01 two seconds before a 0.65
  print). Scored raw, pooled soccer out of sample reads 505 picks, +4.7, t 2.11. That is the number to distrust.

Caveats: football-data's Pinnacle columns stop on 2026-01-08 (window May 2025 – Jan 2026); its snapshot time is
inferred from its notes (Fri/Tue). Kalshi throttling limited soccer to 5 leagues, every 2nd game. Weather has 30
priced days. Details: `honest-backtest-soccer.md`, `estimators.md`, `match-report.md`.

Per the gate, model work stops here. The scan keeps failing closed (#164, #178).
