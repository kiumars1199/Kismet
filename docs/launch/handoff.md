# Handoff — Dec 1, 2026

The launch is **on hold**. Q's direction: the old price-only model is retired and a **fair-value model** replaces it.
Fair chance = de-vigged sharp sportsbook odds (Shin), plus crypto spot/vol and weather forecasts. A bet shows only if
it validates on an honest backtest (real Kalshi asks / Polymarket BUY trades, walk-forward, 7-day embargo,
≥100 flags, event-clustered t ≥ 2, positive, out of sample). The shown chance becomes the fair value. Combos are built
only from validated legs and include Kalshi's combo pricing. UI v2 continues in parallel. See `decisions.md`.

## Merged to `final`
- bf90711: UI v2 mockups and spec (`docs/design/ui-v2/`, docs only).
- #163 T-cov1: coverage report (`docs/launch/coverage.md`).
- #164 T-mdl1: model audit and backtest leak fix (`docs/launch/model-audit.md`).
  - The backtest scores only buyable rows.
  - Segment spread cost.
  - 7-day horizon embargo.
  - The scan **fails closed**: no Best bets, no edge tier and no US-native picks unless something validates.
  - Production currently publishes **zero picks**.
- Docs: `decisions.md`.

Nothing else was merged in this session. No open PR was both green and independently reviewed at handoff.

## Open PRs (all still useful under the new direction; none closed)
| PR | Base | State at handoff | Next step |
|---|---|---|---|
| [#165](https://github.com/kiumars1199/kismet/pull/165) T-cov2 one ranked list (Bitcoin "0 now" fix) | final | Head 399e55b3, final merged in. Fixed the JS-budget failure (zod leaked into the landing bundle). `check:js` is now 149,965 B against a 150 kB budget, **35 bytes of headroom**. Waiting on CI. | Review, then merge. |
| [#167](https://github.com/kiumars1199/kismet/pull/167) T-cov3 ladders | final | Head fea82b7a, stacked on #165. It brings in #165's budget fix and its own copy of the wt2i test fix (the same idea as #171; drop one when rebasing). Waiting on CI. | Rebase after #165, fix, review. |
| [#166](https://github.com/kiumars1199/kismet/pull/166) T-adm1 /admin/share + /j campaign links | final | Head b8a7ca30. Lint, typecheck and unit pass locally, and the share and admin e2e pass. One CI build failed in `next/font` loading Inter Tight; if it recurs, use `next/font/local`. The screenshots in `docs/screenshots/ui-v2/admin/` need retaking. Mockup differences are listed in the PR. | Merge #171, merge final in, watch CI, review. The owner then applies the migration (below). |
| [#168](https://github.com/kiumars1199/kismet/pull/168) T-hon1 honest claims + zero-picks state | final | Head 550e39d5: final merged in, plus the old-rule headline fix. Lint, typecheck and unit pass locally. Earlier CI failed `overhaul-iphone` "iPhone /" at 390 (footer measurement, possibly this PR) and wt2i (#171). | Check CI, repeat the iPhone test, review. It matters most while there are zero picks. |
| [#169](https://github.com/kiumars1199/kismet/pull/169) T-ui1 Ice tokens, v2 shell, 4 tabs, /kalshi redirect | **ui-v2** | Head 10cfc67c, CI running. It includes #171's commit (merged, not rebased). `ui-v2` was fast-forwarded to final f8c03e37. It also edits CLAUDE.md rule 7 to the Ice accent. | Review, merge into `ui-v2`, then T-ui2+. |
| [#170](https://github.com/kiumars1199/kismet/pull/170) T-mdl2a book log | final | CI running | Keep. It is the private live price log Q wants kept as confirmation. |
| [#171](https://github.com/kiumars1199/kismet/pull/171) Fix wt2i topics fixture | final | CI running | Merge first. It unblocks #166 and others. |
| [#172](https://github.com/kiumars1199/kismet/pull/172) T-grd1 hide in-progress games + guardrail log | final | Head 1e02f3ed, rebased, 234 tests pass. The model-audit §9 text and the PR body are out of date (old `is_in_progress` signature, "0 in play"). | Update §9, review, merge. |

Merge order: #171 → #165 → #167 → #168 → #172 → #170 → #166. #169 merges into `ui-v2`.

Old-model PRs to close: none were opened. T-mdl2b (shadow ledger, shrunk model, re-fit) was stopped before any PR.
Old PRs #1 and #2 (base `main`) are historical; leave them or close them as stale.

## What each lane learned
**Model (live record vs backtest).**
- The live ledger: 5,320 graded picks. We predicted 85.4% and they won 74.7%. That is −3.0 pts per bet, and every
  rating band loses (event-clustered t −4.6).
- The market price is calibrated. The old model ran about 10 pts high.
- The +13.9% backtest entered at book mids nobody could buy at.
- Fail-closed gate: a backtest without the `tradable.of` marker counts as unvalidated.

**Spreads and tradable segments.**
- Most history rows had wide books, so their mids were unbuyable.
- Only these segments pass the 4¢ p90 spread rule, pinned in `config/demo.json` `tradable.segments`:
  - crypto (bitcoin/ethereum/xrp, several horizons);
  - soccer moneyline 6/24/72h;
  - soccer props 24h;
  - NHL totals 24h.
- Weather, NBA, NFL, CFB, NCAAB, tennis, esports, UFC, boxing and F1 cannot pass the rule on CLOB mids.
- Even the passing segments did not validate.

**Coverage** (`coverage.md`, old pipeline).
- 13,530 scored → 466 Best bets (pre-gate).
- Drops: spread 5,009, price 2,961, no edge 2,600, history 1,444, capped 553, fee 398, unproven 91.
- Spread is the biggest filter.

**Bitcoin "0 now".** There were two definitions of "has an edge". The Best-bets count used tier best. Cards and
Search used the raw edge > 0. #165 makes `lib/data/edge.ts hasEdge` the only rule.

**Ladders.** #167 adds one bet per event plus "+N more".
- It is **off by default** (`ld=1`).
- Before turning it on, `engine/precompute.py` must mirror the ladder in `counts.json` and `top.json`, or the counts
  disagree with the list.

**Guardrail (#172).**
- 0 of 6,163 live first flags were placed after game start. The scan's close time is `min(endDate, gameStartTime)`
  and it skips anything under 0.5 h.
- 32 of 135,870 backtest rows are in play, mostly mention markets.
- One suspended soccer game (46 markets) slipped past the clock rule. Only the event status catches it.
- Decision: hide in-progress games. Live state can't be backtested, because Gamma has no score history.
- Hidden bets are logged with a reason to `output/guardrail_log.jsonl`.
- The news hook is built but off: no timestamped news source is reachable (site.api.espn.com is refused).
- Hide vs live state was never tested empirically. `scripts/guardrail/inplay_trades.py` was stopped at market 0 of 510.
- Hiding via `ended` also hides cancelled games. Their ledger bets made +2.1 pts per bet, but on only 17 graded.
- `output/guardrail_log.jsonl` stays empty until the first production scan after #172 merges.
- `refresh.yml` doesn't carry control.jsonl forward between runs. This predates #172.

**Crypto and weather (model-lane-2, parked).**
- Crypto daily ladders resolve on the Binance 1-minute close at 12:00 ET. Hourly markets read "above X on <date>, 3PM ET".
- Gamma offset paging fails with 422 "offset too large". Look markets up by slug instead.
- Weather markets name the ICAO station in their description. Hong Kong uses the HK Observatory.
- **Open-Meteo's free API is for non-commercial use only**, which is a licence problem for a paid product. Its
  historical-forecast API also returned 429. A paid plan or NOAA is needed.
- The parsers, a lognormal spot/vol estimator and the shadow code are pushed, unreviewed, to branch
  `parked/t-mdl2b-crypto-est` (commit da082940). No historical test ran, so there is **no evidence yet** that the
  crypto estimator beats the market.

**Book log (#170).**
- Measures about 16.6k quoted markets per scan, plus depth on 400 CLOB books.
- About 5 MB a day on the Railway volume.
- No egress or Storage change.

## The new direction: what's set up, what isn't
- **Network:** this cloud environment now allows `api.elections.kalshi.com`, `api.oddspapi.io` and `oddspapi.io`.
  `data-api.polymarket.com` was already allowed.
- **API checks:**
  - Kalshi `/historical/markets` works (historical cutoff 2026-10-02) but rate-limits hard (429). Cache and back off.
  - Polymarket `data-api.polymarket.com/v2/trades` returns 200 with side, price, size, timestamp and token_id. The old
    `/trades` path returns 410.
- **Blocker:** `ODDSPAPI_KEY` is in neither this environment nor the repo (OddsPapi returns 401).
  - OddsPapi takes the key as an `apiKey` **query parameter**, so a network secret can't inject it. It must be an
    environment variable, and a new session picks it up.
  - Confirm the plan: the free tier is reported as 250 requests a month, too few for months of history. Check the
    quota before promising the 5-day answer.
  - Never log a URL that carries the key.
- **The lanes were never started** (the worktree spawn failed and the handoff was called). Briefs to reuse:
  1. Odds: `pipeline/odds/`, `engine/fair/devig.py`, `shin` (Shin; power as a cross-check).
  2. Matcher: `engine/match/`, `docs/launch/match-report.md`. Find an open-source pattern first.
  3. Backtest: `pipeline/buyprices/`, `engine/honest_backtest/`. Shared contract in `engine/fair/contract.py`:
     OddsSnapshot, FairPoint, Match, BuyPrice. Commit it first.
  4. Crypto + weather: `engine/estimators/`.
  5. Guardrail: build on #172.
- **Backtest leak rules:**
  - The odds snapshot is the last one at or before the buy time, with a staleness cap. Never the closing line.
  - The Kalshi ask is taken at candle close or high.
  - Polymarket uses BUY trades at or after flag time only.
  - Everything is before the scheduled start.
  - Reuse the engine fee code.
  - t is clustered by event. Report the number of cells tested, and require an out-of-sample hold.
- Run one sport (about 50 games) end to end before scaling.

## Known bugs and loose ends
- `launch-wt2i.spec.ts` "Your topics (3)" fails on final (#171 fixes it).
- WebKit and extension e2e can't run in the cloud container. CI runs them.
- e2e-demo sometimes stalls on `apt install-deps` (an environment issue).
- The web reads backtest.json `even_weeks` as the headline. That is a stale old-rule run. #168 hides its returns
  (fails safe), but `lib/data/model.ts headlineBacktest` should prefer a run marked `tradable.of`. Both e2e backtest
  fixtures have no marker, so Results always shows "old rule" in e2e.
- wt2i root cause: Free users see a random daily sample, so the test's three topics sometimes had no bets.
  #171 fixes the test only; the app was correct.
- The `/admin/share` migration (`supabase/migrations/20261201000000_campaign_links.sql`) is **not applied** to
  production. The owner runs `ops/supabase-setup.sh <project-ref> --yes`.
- The landing page JS budget (150 kB gz) is nearly full. The next addition to `/` will fail `check:js`; budget for UI v2.
- The ladder can't be turned on until precompute mirrors it (above).
- Payout-range coverage (T-pay1): the report was in progress at handoff. Check for its branch or PR.
- The goal's remaining items are open: UI v2 (only the shell, #169), the three fresh walk-throughs, and a validated model.
- Ops reminders:
  - The cloud container's working directory can reset to `/home/user`. `cd /home/user/MarketEdge` before spawning
    worktree agents.
  - Use the shared e2e lock (`flock /tmp/claude-0/kismet-e2e.lock pnpm e2e --workers=2`).
