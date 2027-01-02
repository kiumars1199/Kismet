# Launch decisions (Dec 2026 run)

Lead log for the launch-readiness run (model → coverage → UI v2 → admin share). Newest first.

## Dec 29 — Polymarket fee table settled
- The rows left "Unverified, kept" on Dec 4 now follow Polymarket's current [Fees](https://docs.polymarket.com/trading/fees) page: crypto 0.01, culture 0.01,
  finance 0.05, politics 0.05, tech 0.05, other 0.05 (`pipeline/common.py`, `apps/web/lib/execution.ts`).
- Why it can be trusted: the November changes page gives the same rates, and so did most real markets' own `feeSchedule` on Dec 1 (`model-audit.md`, "the fee
  table is out of date"). The help-center article with the old rates is older than both. The page was read through a search, not opened: its host is blocked here.
- One rate a category is an approximation. Polymarket charges 0.01 on politics other than elections and on economics (the table overstates the fee), and 0.05 on
  Bitcoin 5- and 15-minute up/down markets (it understates it).
- So the scan now prices every Polymarket market with its own `feesEnabled` and `feeSchedule` (`engine/scan.py` own_fee), and the site reads the rate back from
  the bet's fee when the price moves (`lib/execution.ts` betFeeRate). The table is what is left for a market Gamma gives no fee for, the backtest and the live book check.
- Bets already logged keep the fee they were logged with, so the results record does not change.

## Dec 4 — M3: best price across venues, and the fee table
- **Matching** (`engine/match/cross.py`, no OddsPapi request): a Polymarket token and a Kalshi token are the same bet when the sport and
  both teams agree (`names.team_score`, plus a per-league city/nickname table `names.us_team` for NBA/NFL/NHL: Kalshi "Indiana" =
  Polymarket "Pacers"), the kick-offs are within 15 minutes, the market type is moneyline, spread or total, the line is identical
  (put on the same team) and the selection is the same. Whole-number spreads and totals are not paired (a push can refund on one venue
  and not the other). Props, halves, quarters and team totals are never paired. Doubtful or double matches stay unmatched with a reason.
- **Kalshi kick-off is an estimate (checked live Dec 4: Kalshi time minus Polymarket kick-off has a median of exactly 3.00 h in every sport, so the lead stays).** Kalshi events carry `occurrence_datetime`, 3 to 4 hours after kick-off in the Dec 2026
  samples, not the start time. `engine/match/kalshi.py` uses occurrence minus 3 h (`KICKOFF_LEAD_S`), and gives a game's spread and total
  events the game-winner event's time (they differ by an hour for soccer in the samples). I could not check this against the live API
  from the build container (Kalshi and Polymarket are both blocked), so the 15-minute window may reject true matches; the report
  counts those under `kickoff_gap` so it shows. Change `KICKOFF_LEAD_S` after a live run, not the 15 minutes.
- **Ask size: not available.** Nothing in the repo's Kalshi data (fixtures, `fetch_kalshi.py`) carries an ask size or depth, and the live market object could not be read from here. `engine/match/kalshi.py` reads `yes_ask_size_fp` / `no_ask_size_fp` (or the `_size` forms) when present and drops quotes under 10 contracts, but those field names are a guess: until a live run shows them, the 10-contract rule does nothing and the quotes are top-of-book prices of unknown depth. Asks that round to under 1 or over 99 cents are dropped.
- **Live calibration** runs in CI (web-ci `python` job, best effort, no secrets, `KALSHI_DATA_PERMISSION` set for that step only; the fetch is gated on it or `--research`): per-sport eligible / matched / reasons and the distribution of Kalshi's raw event time minus Polymarket's kick-off, in the job summary.
- **Names:** a women's, youth or "(XX)" marker on exactly one name (`Arsenal Women`, `Brazil U20`, `Miami (OH)`) scores 0. Two Polymarket games of the same teams starting 5 to 30 minutes apart are not paired (doubleheader).
- **Payout** = 1 / (ask + fee) on each venue, shown as a multiplier. The comparison line is
  "Pays more on Kalshi: 1.92x vs 1.85x" (a tie at the printed figure reads "Pays the same on both"). Kalshi quotes ride `side.xvenue`
  (`output/xvenue.json`, written by the `fair` step, attached in the scan, dropped after 15 minutes; the line adds "Kalshi price N min old" past 5). The payout a card, row, filter or sort uses stays the card's own venue's: the comparison is a line and a block, with an "Open on Kalshi" link when Kalshi pays more. Kalshi data stays behind
  `KALSHI_DATA_PERMISSION` (the data-terms row above still applies: no written agreement yet).
- **Fees checked on Dec 4.** `kalshi.com`, `help.kalshi.com` and `docs.polymarket.com` do not resolve from the build container
  (allowed-domain list), so no fee page could be fetched whole. A web search restricted to the venues' own domains returned the following
  summaries, which is the only evidence; nothing was invented.

| Fee | Code value | What the venue's pages said (search summary) | Status |
|---|---|---|---|
| Kalshi taker, event contracts | `ceil(0.07 x C x P x (1-P))` to the cent, times a per-series multiplier M (default 1) | [Fee schedule PDF](https://kalshi.com/docs/kalshi-fee-schedule.pdf), "Fee Schedule for July 2026 - 7.7.26 Update": taker `round-up(M x 0.07 x C x P x (1-P))`; [fee page](https://kalshi.com/fee-schedule) lists M = 1 for most markets. Maker coefficient 0.0175 (resting orders only). | Matches the code. The PDF itself was not opened; series with M != 1 are why the web says "standard fee". |
| Polymarket weather | 0.05 | [Fees](https://docs.polymarket.com/trading/fees): weather 0.01. [Upcoming Fee and Rebate Changes](https://docs.polymarket.com/programs/fee-and-rebate-changes-november-2026): weather 0.01. Older help-center and maker-rebate pages still say 0.05. | **Changed to 0.01** (`pipeline/common.py`, `apps/web/lib/execution.ts`). Agrees with the handoff. |
| Polymarket sports | 0.05 | Fees page: sports 0.05. | Matches the code. |
| Polymarket geopolitics | 0.0 | Fees page and changelog: geopolitics fee-free. | Matches the code. |
| Polymarket crypto | 0.07 | Fees page: other crypto 0.01, BTC 5- and 15-minute up/down 0.05. Help center and maker-rebate pages: 0.07. | **Unverified, kept.** The newest page suggests the code overcharges crypto; fix with the page in hand. |
| Polymarket finance | 0.04 | Upcoming-changes page: finance 0.05. Maker-rebate page: 0.04. | **Unverified, kept.** |
| Polymarket culture, politics, tech, other | 0.05, 0.04, 0.04, 0.05 | Upcoming-changes page: other/general 0.05; the rest not seen. | **Unverified, kept.** |

  Formula both pages give for Polymarket takers: `fee = C x rate x p x (1 - p)`, makers pay nothing. `pipeline/buyprices/fees.py` already
  prices each market from its own `feeSchedule`, which is the exact source; the category table is the fallback (execution checks and
  the web's price checks). Follow-up: allow `docs.polymarket.com` and `kalshi.com` for the session, re-read the fee pages and settle the
  unverified rows.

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
## Dec 4 — M5 shadow ledger: what is logged, the budget, how the weekly report gets out
- **Ledger.** `data/shadow_ledger.jsonl` on the Railway volume (not `output/`, so `ops/upload.py` never publishes it). Written
  by the scan as a best-effort step after the outputs are written (try/except; `BEST_EFFORT` is not on `final`).
  A fair row is any matched soccer or US-sports side with fair − best real ask − fee ≥ 2 pts. Best real ask is the cheaper of
  Polymarket (live CLOB book, with the shares at that ask) and Kalshi (`side.xvenue`, size unknown).
- **Dedupe.** One fair row per market and side per UTC day (the first scan that day that crosses). The report scores only the
  first-ever crossing per market and side, which is Gate 1's definition of a pick and the flag ledger's; later days are kept
  as re-observations. Venue-only rows (no fair price) are logged once per market and side, ever, at most 500 new a scan.
- **No key.** With `ODDSPAPI_KEY` unset there is no fair price, so only venue-only rows are written (`fair` null,
  `fair_status: no_key`) and the report says the key is missing. A matched-nothing side with a key is `no_match`.
- **Grading.** `engine shadow-grade` (hourly, after `grade`) settles rows from Gamma once the scheduled close has passed;
  pnl per share = won − ask − fee, return per $1 = pnl / (ask + fee). Kalshi-venue rows settle on the matched Polymarket
  market (same outcome). 50-50 and disputed markets stay open.
- **OddsPapi budget.** The monthly 230 hard stop already existed (`RequestBudget`, `data/odds/request_log.jsonl` on the
  volume, reconciled to `/v4/account`). M5 adds a 6-a-day cap per UTC day (reconcile top-ups do not count), spent
  one board per league with the least recently fetched league first, so leagues take turns when the cap bites. On a stop
  the refresh loop ends instead of retrying every league.
- **Weekly report path.** The engine cannot open PRs, so: a scheduler job (`shadow_report`, every 7 days, after a scan) runs
  `engine shadow-report` and uploads `data/shadow_report.json` to the `scan` bucket via `ops/upload.py --only`; a weekly
  workflow (`.github/workflows/shadow-ledger.yml`) downloads it with `ops/fetch_shadow_report.py` and opens or updates one PR
  (`bot/shadow-ledger`) that changes `docs/launch/shadow-ledger.md`. The bucket is private (the plan said "public bucket URL"),
  so the workflow reads it with the `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` secrets that `refresh.yml` already uses.
  With no secrets or no report yet, the workflow makes no PR.
- The first `docs/launch/shadow-ledger.md` is built from synthetic fixture rows and says so. The first production report is
  written by the scheduler on its first start after deploy and reaches the repo with the next Monday run.

### M5 review round 1 changes (Dec 4)
- **Grading is bounded.** `shadow-grade` is its own hourly scheduler job after the scan (120 s step timeout), so an
  `engine grade` failure does not skip it and it never blocks another job. It grades fair rows only, makes at most 200 Gamma
  lookups and 90 s of wall clock per run (Gamma `tries=2`, 10 s timeout), and leaves a void or 50-50 market alone for 24 h.
  It applies results to a fresh read of the file under a file lock, so a row appended during grading is not lost, and prunes
  venue-only rows older than 30 days. A failed weekly report is retried at most once an hour.
- **Scan-time CLOB check is bounded.** `/books`: one try, 5 s timeout, 10 s for the whole refine; past that the row keeps
  the Gamma ask with size null. A fair row the live book drops is marked seen for the day.
- **Durability.** The dedupe index is written (atomically) before the rows; a half-written last line is closed before
  appending; nothing is logged (one line a day) when the volume has under 10% free (plain `statvfs`; the scheduler's own
  volume report is separate).
- **Fair age.** Fair rows record `fair_at` and, from fair.json, `start_ts`. The report scores only picks logged before the
  start (else the close) with a fair price at most 12 h old, and states the median age and how many picks the filter left out.
- **Budget lock.** `RequestBudget.spend` and `reconcile` check-and-append under an `flock` on `request_log.jsonl.lock`.
- **Weekly PR, plainly.** The workflow uses `GITHUB_TOKEN`. (1) The repo setting "Allow GitHub Actions to create and approve
  pull requests" must be on, or PR creation fails. (2) A PR opened by Actions does not trigger CI; it changes one markdown
  file, but a person should read it before merging. Every run also uploads the report as a workflow artifact, so there is
  output even when PR creation fails.
- **Without the setting (Dec 26).** The first three runs pushed the report to `bot/shadow-ledger` but opened no PR: two hit
  the setting above, one a GitHub server error. `ops/deliver_shadow_report.sh` now falls back to one issue, updated weekly,
  with the report and a link that opens the PR, and retries other errors before failing. It does not commit to `final`
  itself: every push there deploys, and a person should read the report first.

### M5 review round 2 changes (Dec 4)
- **A failing OddsPapi league cannot burn the daily cap.** Each league's last attempt (success or failure) is kept in
  `data/odds/oddspapi/attempts.json` on the volume; rotation is by least recent attempt, and a league that failed waits
  24 h. A league that 404s is tried once a day; the others still take their turns.
- **Free-disk check is volume-aware.** `pipeline/volume.py` (`free_share`, `dir_bytes`, `VOLUME_BYTES`, `LOW_DISK`) is shared
  by `ops/scheduler.py` and `engine/shadow.py`; statvfs alone reports the host disk on Railway.
- **Grading budget** is 60 s; results are flushed to the ledger every 50 lookups and in a `finally`, so a kill keeps the work.
  Not-closed markets and lookup errors rest 3 h (closed but unresolved: 24 h); lookups go oldest-waiting first, so stuck rows
  cannot starve newer ones.
- Workflow: the artifact is uploaded only from a freshly fetched report; "changed" uses `git status --porcelain`; the push
  uses an `http.extraheader`, not a token in the URL.
- M6 monitor (2026-12-04): the OddsPapi month count rides in the scan meta (`meta.odds_budget`: month, used, limit, key flag; never the key), so the public `/api/meta` serves it and `/api/health` stays {ok} only (RT-14). The scan age is read from the same anonymous /api/meta (Free-delayed copy, 15-32 min old when healthy; 120-min limit). A deploy older than this change reports no `odds_budget`: the check SKIPs instead of failing. The home check needs 200, `data-testid="landing-hero"` and the footer disclaimer; a missing `landing-hero-bet` (no bets listed) is reported but never alarms, because no meta count matches the landing's Best-bets query (review round 2). The job timeout is 10 min to fit the 60 s re-run. The issue open/comment/close decision is `monitor.issue_action` so the workflow and the unit tests share it. stale-alarm.yml (45 min, email) stays; this is the broader hourly check.

## K1: Kalshi first (2026-12-05)
The home list is Kalshi bets when `KALSHI_DATA_PERMISSION=true` (default; a Kalshi / Polymarket switch, `ven=polymarket`), with live Kalshi buy prices and 1 / ask payouts, fee on its own line; see docs/03 "Kalshi bets on the home". Switch off: today's Polymarket home, byte for byte in behaviour. Follow-ups: landing sample cards and FAQ still say Polymarket; no bet detail drawer for Kalshi rows; the "Also on Kalshi" search strip still prices a market with no ask at its last trade (`lib/data/kalshi-index.ts rowOf`); complementary Yes/No markets of one game both appear; per-row state availability line; `side.xvenue` has no yes/no marker (the fair chance goes to the side with the nearer ask).

- List cleanup (2026-12-05, owner): one sort control ("Sort by": most likely to win, biggest payout, closing soonest), the sport only as chips (a "More" chip opens every other sport and topic; the Sport or topic dropdown is gone, t= / c= links unchanged), and sports first server-side in `lib/filters/apply.ts` (`sportsFirstOn`) on the default home list for both Kalshi and Polymarket, with Free's sample following the same preference.

- Landing and signed-out copy name Kalshi (2026-12-05, owner): with `KALSHI_DATA_PERMISSION=true` the landing samples are Kalshi rows (Free-banded sides, Kalshi price, 1 / ask payout, "Bet on Kalshi"; Polymarket samples if no Kalshi data), and the landing steps/FAQ, /about copy, /pricing FAQ and social card say Kalshi, with "Kalshi (or Polymarket)" where both matter (`lib/venueCopy.ts`). Switch off: today's Polymarket wording. /about counters and cards still read the Polymarket store.

- K2 Kalshi bet detail (2026-12-05): tapping a Kalshi row opens `/m/kalshi:<ticker>` (a page, no drawer) with the live Kalshi ask, 1 / ask payout, fee line and "Why this bet?"; Free sees the same live numbers, signed out goes to login, switch off is a 404; no `/api/markets/[id]` Kalshi route.

- /about on Kalshi (2026-12-05): with `KALSHI_DATA_PERMISSION=true` /about's counters ("Kalshi markets checked" = open markets in the Kalshi index, "open Kalshi bets listed" = the Kalshi home list's count) and its three preview cards (the landing's Free sample, `KalshiRowView`, no link) come from Kalshi (`lib/aboutKalshi.ts`); no Kalshi data or switch off: today's Polymarket counters and cards. "live bets settled" is still the live record.

- Direct Kalshi fair chances (2026-12-06): `engine fair` also writes `output/kalshi_fair.json` (Kalshi rows of fair.json, by ticker, Yes and No) and the scheduler uploads it after the fair step; the web prefers it for a Kalshi bet's chance and falls back to the matched Polymarket side (`fairByTicker`). See docs/03 "kalshi_fair.json".

- Kalshi headline payout is after fee (2026-12-06, owner): Kalshi's app shows the payout after its fee (Juventus at 66c: 1.48x, not 1/0.66 = 1.52x; "No" at ~91c: $10 returns $10.92). Every Kalshi payout Kismet shows is `1 / (ask + 0.07 x ask x (1 - ask))` (`kalshiFee` / `kalshiPays`, `lib/kalshiHome.ts`): card, detail, sort, payout ranges, combo tray legs and parlays (product of after-fee legs), Kalshi combo quote, Kalshi board. `side.fee` on Kalshi rows is now that fee (was 0). Polymarket payouts unchanged; the engine's matched-bet `xvenue` (Polymarket cards comparing Kalshi) still uses `engine/venues.py` `kalshi_fee_total` (rounded-up on a $100 order), a separate figure.

- Kalshi parlay price is Kalshi's own (2026-12-06, owner): an all-Kalshi parlay's headline payout is `kalshiPays(combo yes ask)` from the combo market Kalshi returns to the signed `POST /multivariate_event_collections/{collection}` (`lib/kalshiCombo.ts`, `lib/kalshiAuth.ts`; env `KALSHI_API_KEY_ID`, `KALSHI_PRIVATE_KEY`, server only); the legs-multiplied figure is the secondary line, and the headline when Kalshi cannot quote.

- College football and basketball on OddsPapi (2026-12-06, owner): `pipeline/odds/oddspapi.py` `LEAGUES` gains `cfb` (sportId 14) and `ncaab` (sportId 11, men's only). Their tournament ids are not hard-coded: a `Resolver` picks them by name from the cached `/v4/tournaments` list (14-day cache, so about 2 extra metered requests per 2 weeks), at most 5 per odds call, and a league with none is skipped with `no tournament found` and no odds request. The 230 a month stop and 6 a day cap are unchanged; six leagues still take turns. Kalshi's `NCAAMB`/`NCAAF` series already map to these slugs; "St." now reads as "State" in team names so "Ohio St." matches "Ohio State Buckeyes".

- Kalshi is pre-game only (2026-12-07, owner): each `kalshi_index.json` row ends with `start_ts` (the engine's kick-off rule: earliest occurrence time minus 3 h, shared by every event with the game's ticker tail); a started game is never listed (home list for every plan, landing, /about, /markets search) and its detail page says "This game has started. Kismet lists bets before the game only." The Free sample takes Kalshi game winners, spreads and totals before props within each payout range.

- Simple bet card (2026-12-07, owner): every Kalshi bet is one card (`components/screener/KalshiRow.tsx`): plain title ("Juventus to beat Udinese" when the side is exactly one of the two names, else the old title), "66% chance · pays 1.48x", "$10 → $14.80" with the Kalshi button, one muted line "Sport · day · Kalshi · Why this bet?", the risk note. "Where this comes from" is now "Why this bet?" (collapsed) and holds the chance source, payout, fee, quote age, "Check your state" and "Prices from Kalshi"; the visible "Kalshi" credit link stays in the muted line (docs/03 §Kalshi).

- Short front page (2026-12-07, owner): `/` is ONE short page (about 2 phone screens before the footer): headline "Today's bets most likely to win", one sentence, one button "See today's bets, free" (to /signup), 3 real Free-sample bets as `KalshiRowView` cards, "How it works" in 3 one-line steps, one price line with "See plans" (to /pricing; the plan cards and the 5-question FAQ, counters, results link and "No bet beats its price" line are gone from the landing), and 3 collapsed questions. `landingBets`: whole games before quarter/half/period/inning/map/set bets (series and title checked: `lib/kalshiGame.ts` `isPartOfGame`), Kalshi game winners, then full-game spreads/totals, then the rest, one bet per game keyed by the ticker tail (`kalshiGameKey`, the engine `share_kickoff` rule). `/about` is the plain "How it works" explainer only (chance source, payout after fee, never places bets, who can use it, risk note, links to /results, /signup, /pricing); its hero, Google sign-in form, counters, sample bets, proof line and plan cards are removed (`lib/aboutKalshi.ts` deleted); Continue with Google stays on /signup and /login. Campaign links (/j/slug) still land on /about.

- Three tabs and one menu (2026-12-08, owner): signed in the bar (bottom on phones, top from 1024 px) is exactly Today (`/`), Parlay (`/combos`), My bets (`/bets`); `components/shell/nav.ts` TABS. Everything else is in one Menu button at the top right of the header (`AccountMenu`, `MENU_LINKS`: Results "How bets did", Alerts, My list, All bets, Tools, Dashboards, Settings, How it works, Plan and pricing, Account, Log out). /check and /check/combo stopped being tabs: the Parlay page links to both ("Check a bet you found on Kalshi", "Check a parlay you built") and the footer lists them. Signed out the bar is How it works, Pricing, Sign up (Log in stays in the header; Results and Check stay in the footer). After login users land on Today (`/`). Page contents, data and gates unchanged; the Today page redesign is step 3b.
- Today page (2026-12-08, owner: Kismet must be extremely user friendly): the signed-in home at `/` is "Today" (h1, page title; the Today tab). Top to bottom: h1 and one short line (Free: "3 bets per range on Free, with delayed prices. Upgrade to see all."; paid: "Most likely to win first."), the payout range control (1.1–1.5x · 1.5–3x · 3x+ with the bet count small under each), sport chips, one row with the count and ONE "Filters" button ("Filters (2)" when something inside is on, plus a "Clear" link), then the Kalshi cards grouped under small sport headings when All sports is picked (sports with the most bets first; ranking inside a sport unchanged), and on Free one small card after the list ("See every bet in each range. Pro, 7 days free."). The Kalshi / Polymarket switch, Multiplier, Date, Sort, On Polymarket US, saved views and every other filter live in the Filters sheet (`components/screener/TodayFilters.tsx` + `FilterPanel`); each choice applies at once (no Apply button). The big gap under the title was reserved height (min-h on the subline block and the h1); gone. The separate "Track your bets with Pro" note under the list is gone (one upsell).

- Live page (2026-12-08, owner): `/live` (Menu, after Results; no 4th tab) lists games in progress (started, not settled, full-game winner/spread/total markets; start <= now, within 12 h) grouped by game (`kalshiGameKey`), newest start first, at most 8 markets each: who wins, then the spreads and totals traded most (Dec 30), in a neutral order (winner, then ticker), each with Kalshi's Yes price and the after-fee payout (`kalshiPaysText`). Kalshi price only: no sportsbook chance, no model number, no in-game odds feed. Pro and Premium only, enforced in the page and `/api/live` (401 signed out, 403 Free; Free sees one "Live bets are on Pro" card). The server caches the answer 10 s and reads Kalshi through `liveQuotes`; the page polls every 10 s (not while hidden). Never on the signed-out front page. See `lib/live.ts`, `lib/data/live.ts`.

- Parlay checker takes Kalshi bets (2026-12-24, agent's choice; Kalshi is the main platform): search shows both sites' bets while typing, Kalshi first; a pasted Kalshi link adds its bet, or lists the game's. A parlay with a Kalshi bet shows the chance all win, the payout and what $10 pays, and no gap or score (no past results of ours stand behind a Kalshi price). Bets from two sites: a line says a parlay is placed on one.

- Add a bet (2026-12-24, agent's choice under the owner's "do what you think is best"): My bets has "+ Add a bet" (Pro and Premium, like "I placed this"). Search a team or game, pick the bet, then two amounts: what you bet and what you get back if it wins. Its result fills in by itself. "It's a parlay, or I can't find it" types one in: saved as `own-<uuid>`, no chance shown, no page, never asked about by the result check, marked won or lost by hand.

- Parlay page is built around the bettor's own parlay (2026-12-24, owner: "I can't search for a parlay, I can just add from the givens; and I have to scroll down to check a parlay and it's really small"): "Check a parlay" and "Check a bet" are two big buttons on the first screen (they were small links at the bottom since Dec 8), then a search over every open game bet (`GET /api/parlay/search`, Premium), then the parlay, then Today's bets. A parlay stays on one site.

- Who wins the game comes first (2027-01-01, Marc: "yes" to "should Today and Parlay lead with who wins the game?"): Today starts each payout range with a team to win its game, then spreads, totals and player bets, highest chance first inside both (`homeOrder`, `lib/filters/apply.ts`); the daily email, Free's picks and the assistant's `best_bets` follow. The Parlay page lists each game's favorite to win instead of its likeliest bet (`kalshiParlayBets`, `lib/data/parlayBets.ts`).
