# Handoff — Dec 4, 2026

Plan: `PLAN-dec3.md` (M1–M8). Step-by-step log: `progress.md`. The Dec 2 handoff is in git history (`git log -p docs/launch/handoff.md`).

## What shipped (all merged into `final`, CI green, checked on kismetodds.com)
| PR | Merge | What |
|---|---|---|
| #203 | abe34010 | Plan and progress log |
| #195 | a3eb154f | M1: UI v2 live (ice theme, 4 bottom tabs) |
| #205 | bc70f355 | M1: signed-out production check (`e2e-prod/`), tap-target fixes |
| #204 | d34b3d01 | M2a: sharp-sportsbook fair chance on each matched side |
| #207 | fbe1bab8 | M2b: honest home: real open bets per payout range, most likely first, each with its chance source |
| #208 | 050049c9 | M2 follow-up: share-image alt text |
| #209 | 5d4fee0e | dompurify pinned (supply chain) |
| #210 | b202d3b6 | M3: best price across Kalshi and Polymarket |
| #211 | f119dd9a | M3: Kalshi match on the Railway scheduler |
| #212 | a17ff765 | M4: combos built from the honest list |
| #213 | 8c6d62bf | M5: shadow ledger (every listed bet logged, graded hourly, weekly report) |
| #214 | 8975991e | M6: hourly production monitor (`prod-alert` issue) |
| #216 | 4d3ac8a7 | Hotfix: Sport / Multiplier / Date filter bar back on top of the list, always open, More filters (activity) beside the count |
| #217 | b289b01f | M7: launch polish (Free bet page, one Best-bets count, emails on Ice, /account tidy, chance wording) |
| #218 | b799560c | M8: production check and this hand-off |

## Production check (Dec 4, after #217)
- `e2e-prod/prod-check.spec.ts` on kismetodds.com: **3 of 3 passed** (390, 820, 1440 px) over `/`, `/about`, `/pricing`, `/track-record`, a bet page, `/login` and a 404. No cents, no backtest return claims, the footer disclaimer on each, 44 px tap targets, no sideways scroll.
- Signed-out walk-through at 390 px:
  - Home: "Which Polymarket bets are most likely to win?", disclaimer present.
  - Sign up free → `/signup` with Google and email.
  - `/combos` → `/signup?next=/combos` (expected).
  - A bet page `/m/<id>`: market price and a sign-up prompt (chance and payout need an account, by design).
  - `/j/<unknown>` → home.
- `/api/health` ok. Scan 22 minutes old. `tiers.best` 0: nothing validates, so the site lists the most likely bets, not picks (correct).
- TikTok link `kismetodds.com/j/tiktok` (made by Marc Dec 4): a phone visitor gets 307 → `/about`, the 30-day campaign cookie is set, Google and email sign-up on the page, disclaimer present, no sideways scroll. The agent's 3 test visits count as scans on that link.
- **Not checked yet (needs a person):** the signed-in journeys. Use `prod-check.md` (10 minutes on a phone).

## Data and model status
- **Model:** nothing validates (`model-audit.md` §11), so production shows **zero picks** and says so. Unchanged.
- **Shadow ledger (M5):** each scan logs every listed bet to `data/shadow_ledger.jsonl` on the Railway volume; graded hourly; the weekly report goes to `shadow-ledger.md`. The GitHub job (`shadow-ledger.yml`) first runs Monday Dec 7, 14:41 UTC. It reads the same `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` secrets as `refresh.yml`.
- **OddsPapi:** capped at 6 requests a UTC day, stop at 230 a month. Live `/api/meta` today: key set, **0 of 230 used** in December by the new counter. Still 0 on Dec 5: `engine fair` was the last of eleven steps inside the scan job, so any failing step before it stopped it. It is now its own job, run after every scan (`ops/scheduler.py` CMDS["fair"]). If the counter still reads 0 a day after that deploy, read the Railway logs for `engine fair`.
- **Prod monitor (M6):** the forced test opened and closed issue #215 as designed. GitHub hasn't fired the hourly schedule yet (its cron is best effort, and a new schedule can take hours to start). If no `prod-monitor` run shows under Actions by Dec 5, run it once by hand (Actions → prod-monitor → Run workflow); the agent's token can't (403).

## Blocked (who must act)
1. **Marc or Q: "Allow GitHub Actions to create and approve pull requests"** (Settings → Actions → General). Optional since Dec 26: without it, the weekly shadow report arrives as an issue with a link that opens its PR.
2. **Marc and Q: the Kalshi data agreement.** Correction (Dec 5): `KALSHI_DATA_PERMISSION` is already `true` in production (owner decision, Nov 21: live `/api/meta` counts 165,710 open Kalshi markets). What is missing is Kalshi's written permission: its Developer Agreement bars commercial reuse of its data without it (`decisions.md`, terms table). Kalshi becoming the main platform (Dec 5 request) raises that exposure.
3. **Q: the migration-history repair** (below). Nothing in this plan needed a new migration.

## Q's remaining steps
1. **Migration-history repair** (your Supabase account; the agent never touches the database). Production's migration history uses different version numbers from `supabase/migrations/`, so `supabase db push` would try to re-apply them all. First compare:
   ```bash
   supabase migration list
   ```
   then, for each local version already applied in production but shown as missing remotely:
   ```bash
   supabase migration repair --status applied <version>
   ```
   Run `supabase migration list` again until local and remote match. Don't run `db push` before that.
2. **10-minute phone check:** `prod-check.md`.
3. **5-person test:** `5-person-test.md` (one campaign link per person).
4. **Data terms before charging** (`decisions.md`, source terms table):
   - Kalshi needs a data agreement. The Plans page mentions Kalshi markets in search and All markets; drop that or get the agreement.
   - OddsPapi and Polymarket need a written OK for commercial use.
   - football-data.co.uk is research only.
5. **Live Stripe keys:** you paste them yourself, only when you choose to charge. Checklist below.

## Stripe go-live checklist (Q only)
Full detail in `go-live.md`. Test or live is picked by the key: `sk_test_` is test, `sk_live_` is live.

1. **Env vars** (Vercel → Production; mark the secret ones Sensitive), all from **live** mode:
   - `STRIPE_SECRET_KEY` (`sk_live_...`)
   - `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`, `STRIPE_PRICE_PREMIUM_MONTHLY`, `STRIPE_PRICE_PREMIUM_YEARLY` (`node ops/stripe-setup.mjs --yes --live` creates them from `config/site.json`)
   - `STRIPE_WEBHOOK_SECRET` (`whsec_...`)
   - `STRIPE_API_BASE` stays empty.
2. **Webhook:** `https://kismetodds.com/api/stripe/webhook`, sending `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
3. **Payment Links:** not needed when the key and all 4 price IDs are set (Checkout is used). They are only the fallback: fill all 4 in `config/site.json` → `stripe.paymentLinks`, or leave all 4 empty.
4. **Customer Portal:** save a configuration (cancel, switch plans, update card), or "Manage billing" fails.
5. **Receipts:** Settings → Business → Customer emails → Successful payments and Refunds on.
6. `cd apps/web && pnpm preflight --live` shows no blockers. Then redeploy (push to `final`).
7. **$1 live test, then refund:** create a $1 live price (or use Pro monthly), sign up with a real email, pay with a real card, see `/account` turn Pro and the webhook deliveries show 200. Then refund the charge and cancel; `/account` goes back to Free.
8. **Roll back:** put the test key, test price IDs and test webhook secret back, and redeploy.

## Open follow-ups (none blocking)
- M7 review nits: Check's chance stat, the `/m/<id>` chance line without its source label, the SuggestedCombos payout round trip.
- `/api/meta` answers 503 for about 15 minutes after a deploy (Free's delayed copy); the monitor could read that as an outage if a deploy lands just before its run.
- `launch-f13-invite` waits for `networkidle`, which never comes without outbound network; it passes in CI.
