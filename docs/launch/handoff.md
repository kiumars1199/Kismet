# Handoff — Dec 2, 2026

## Where things stand
- **Model (Gate 1): nothing validates.** See `model-audit.md` §11. Production publishes **zero picks**, and that is correct.
  - Best segment, soccer on Polymarket: 443 out-of-sample picks, +4.1 pts, t 1.67. The gate needs t ≥ 2 on ≥100 picks.
  - Soccer on Kalshi: 29 picks, −5.8 pts, t −0.67.
  - Crypto: 185 picks, +2.1 pts, t 1.08. Brier 0.04183 vs the market's 0.04184, so no better than the price.
  - Weather: 85 picks, −2.0 pts, t −0.83. It loses.
  - NFL, NBA and NHL can't be tested with free data (no free US historical odds).
  - Model work stopped there, per the gate.
- **Edge counts per topic today:** 0 in every topic: soccer, US sports, crypto, weather and everything else. The scan fails closed, so nothing shows as a Best bet or a combo leg until a segment validates.
- **UI v2:** all 18 screens are built and merged into `ui-v2`. [#195](https://github.com/kiumars1199/kismet/pull/195) merges `ui-v2` into `final`; it is reviewed and green but **not merged**, because it waits on the database step below.
  - An independent final review matched each screen to `docs/design/ui-v2` at 390, 820 and 1440; small differences are logged in `later.md`.
  - Rule checks passed on every page:
    - no cents;
    - the footer disclaimer;
    - "Bet only what you can afford to lose." under every bet button;
    - no backtest return claims;
    - 44px tap targets;
    - 4.5:1 contrast;
    - no horizontal scroll.
- **Walk-throughs (Gate 2):** round 3 passed all three journeys with one tap-target nit, fixed after. Rounds 1 and 2 found real problems, now fixed. The biggest: Best bets judged rows at the international price while showing the US price, so no-edge rows got a TOP PICK. The rule now lives once in `lib/data/edge.ts` and in `engine/precompute.py`.
  - The journeys:
    1. A TikTok visitor via `/j/<slug>`.
    2. A new Free user.
    3. A Pro user on a zero-picks day.
  - They ran on a local production build (`next build` + `next start`) with mock Supabase and Stripe, **not on kismetodds.com**. The production smoke check runs after #195 deploys.
- **/admin/share:** works end to end in the mock environment: scan counted, sign-up counted, full-screen QR, Copy link and New link. In production it needs the migration below.

## Q's steps
1. **Apply three Supabase migrations.** All three add things; none drops or rewrites data. Run `ops/supabase-setup.sh nvyoyqfizghbxzwoycac --yes`, or tell the lead to apply them. Then #195 can merge.
   - `20261201000000_campaign_links`: campaign links and scans, RLS on.
   - `20261202000000_alert_kind_weekly_results`: the weekly results alert.
   - `20261202000100_profile_payout_pref`: the payout preference from onboarding.
2. **5-person real-phone test** after #195 deploys. Use one campaign link per person from /admin/share, so the sign-ups show per link.
3. **Live Stripe keys:** later, only when you choose to charge. Until then checkout stays in test mode.
4. **Data terms before charging** (see `decisions.md`, source terms table):
   - Kalshi needs a data agreement. The Plans page currently mentions Kalshi markets in search and All markets; drop that or get the agreement.
   - OddsPapi and Polymarket need a written OK for commercial use.
   - football-data.co.uk is research-only.

## Open follow-ups
- Small polish items are in `later.md`, none blocking. Two worth doing first:
  - Free users opening a Best bet directly by link can still see "X% / price X%".
  - `counts.json` `meta.tiers.best` uses the engine count from before the US-price rule.
- **Free-data budget** (`STATUS.md`): OddsPapi has used 16 of 250 this month and stops at 230. The Odds API is unused.
- **CI:**
  - Paid shard 3 runs about 17 minutes against a 25-minute limit.
  - `trading-paper` and the WebKit iPhone tests only run in CI, not in the cloud container.
- **Lesson:** a merge into `ui-v2` once silently dropped two screens because it also removed their tests. `test/ui-v2-guard.test.ts` now checks for those modules. Before merging a branch that conflicts, diff the merged tree against each earlier PR.
