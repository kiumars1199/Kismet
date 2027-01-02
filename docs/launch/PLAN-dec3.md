# PLAN — Dec 3, 2026 (owner prompt, saved verbatim)

You're the lead engineer on Kismet (kismetodds.com), repo kiumars1199/Kismet, running in Claude Code on Marc Yamin's Mac. The owners, Q and Marc, won't be watching closely. Work through the milestones below in order. Keep going without asking, except where the Rules say to stop.

## Step 1: write the plan into the repo

1. Create a branch `claude/dec3-plan` from `origin/final`.
2. Save this whole prompt as `docs/launch/PLAN-dec3.md`.
3. Add one line to `CLAUDE.md`: "Active plan: docs/launch/PLAN-dec3.md; progress log: docs/launch/progress.md."
4. Create `docs/launch/progress.md`. Append a dated line after each step: what changed, PR number, test results, and production check results. It's how the owners follow the run, and how you recover context after a compaction.
5. Open a PR into `final`, and merge it once CI is green.

## Read first

On `ui-v2`, read:

- `CLAUDE.md`;
- `docs/launch/handoff.md` (Dec 2);
- `docs/launch/later.md`;
- `docs/launch/decisions.md`;
- `docs/launch/model-audit.md` §11;
- `docs/launch/match-report.md`;
- `docs/design/ui-v2/README.md`;
- `STATUS.md`.

These are the source of truth. This plan wins where they disagree.

## Where Kismet stands

- What it is: a web app for casual bettors placing 1–2 bets on Polymarket and Kalshi, mostly on phones, often on laptops.
- Compliance:
  - Analytics only, no personal picks.
  - Every page footer: "Market analytics, not financial advice. Based on past results. 18+."
  - "Bet only what you can afford to lose." under every bet button.
  - No backtest return claims.
  - Users never see cents. Payouts are multipliers and chances are percents.
- Gate 1 failed (Dec 2). The fair-value model (de-vigged sharp sportsbook odds, crypto spot/vol, NOAA weather) beat no market on real buy prices.
  - Closest was soccer on Polymarket: 443 out-of-sample picks, +4.1 pts, t 1.67. The gate is ≥100 picks, t ≥ 2, positive.
  - So the scan fails closed and production shows zero picks. Don't tune, refit or loosen anything to make something pass.
- UI v2 (ice blue) is finished on `ui-v2`. PR #195 (`ui-v2` → `final`) is reviewed. Production still runs the old UI.
- Production database: Q has applied the four additive migrations UI v2 needs (`subscription_interval`, `campaign_links`, `alert_kind_weekly_results`, `profile_payout_pref`).
  - Never run `ops/supabase-setup.sh`, `supabase db push` or any database change. Production's migration history uses different version numbers than `supabase/migrations/`, so a push would try to re-run everything from `init`.
- Deploys: pushing to `final` deploys the site (Vercel, Q's account) and the engine (Railway, Marc's account). A push is the only way to deploy.
- The owners' goal: get Kismet fully working with no issues so marketing can start as soon as possible, with the current plans and prices. With no validated edge, Kismet launches as an honest tool:
  - best price across Polymarket and Kalshi;
  - true chances;
  - combo math;
  - the bet tracker.

  Growth is word of mouth through `/admin/share` campaign links, while the model keeps being tested on live data. Picks with an edge come back on their own if a segment validates. This run builds that.

## Milestones

Get to launch-ready fast. M1–M4 are what users see, so finish them before anything else.

Each milestone gets its own branch and its own PR into `final`. For each one:

1. Write the tests first.
2. Run `pnpm lint && pnpm typecheck && pnpm test` and the relevant e2e (one suite at a time), plus `python3 -m pytest -q engine/tests ops/tests` when you change Python.
3. Review it with a fresh reviewer subagent that hasn't seen the build. Allow at most 2 review rounds.
4. Merge once CI is green.
5. Check the change on kismetodds.com.
6. Log it in `progress.md`.

### M1. Deploy UI v2.

1. Wait for `gh pr checks 195` to pass. If a check fails, fix it on a branch into `ui-v2`. Re-run an infra failure (runner, apt install, timeout) once.
2. Merge with `gh pr merge 195 --merge`.
3. Poll kismetodds.com every 2 minutes, for up to 15, until it serves UI v2 (ice theme, 4 bottom tabs, /kalshi redirects) and `/api/health` is ok.
4. Run the signed-out production check with Playwright at 390, 820 and 1440 px on `/`, `/about`, `/pricing`, `/track-record`, a `/m/<id>`, sign-in and a 404. Check for:
   - console errors and failed requests;
   - footer and bet-button disclaimers;
   - no cents and no backtest claims;
   - no horizontal scroll and 44px tap targets.

   Save screenshots to `docs/screenshots/prod/m1/`.
5. If something breaks: fix it if that takes under an hour. Otherwise, or for anything sign-in or billing related, run `git revert -m 1 <merge sha>`, push, confirm the old UI is back, and stop (Rules: blocker).

Done when: production runs UI v2 and the check passes.

### M2. Honest home: real chances, no fake picks.

Today the main screens of the new UI show an empty zero-picks state. Replace that with useful, honest lists while no segment validates.

1. Home keeps the payout-range tabs (1.1–1.5x, 1.5–3x, 3x+) and the sport chips. Inside a range, who wins each game comes first, then the other bets, highest chance first in both (Marc, Jan 1 2027; it was highest chance first for all).
   - The chance is the sharp-book fair chance where the bet is matched (`engine/match`, `engine/fair`).
   - Otherwise it's the market's own chance after fees.
   - Each row says which, in one plain line: "Sharp sportsbooks: 72%" or "Market price: 72%".
   - The payout is at the best available price across venues (M3).
2. While nothing validates, never say "Best bet", "TOP PICK", "edge", "value", "worth it" or star ratings anywhere. Use one honest line instead, for example: "No bet beats its price right now. These are the most likely winners at each payout." The validated-pick UI stays in the code behind the fail-closed gate, and comes back on its own when a segment validates.
3. Keep the in-progress-game guardrail (#172), and treat a strike ladder as one bet.
4. Combos, Check, Search, the detail page, the digest email and alerts all use the same ranked list and the same wording. `lib/data/edge.ts` stays the only "is this a pick" rule.
5. Plans and prices don't change. Free (top 3 per payout range, 1 bet check a day), Pro $11.99/mo or $119.99/yr, and Premium $19.99/mo or $199.99/yr all work as they do now on the new lists. Paid copy must only promise what's real today: more bets per range, Check, Combos, alerts, the extension. Never an edge.

Done when: all four tabs show real bets with plain chance lines at 390, 820 and 1440, and a grep of the built pages finds none of the banned words on a no-validation day.

### M3. Best price across venues.

Match the same bet on Kalshi and Polymarket directly: same game (team names via `engine/match/names.py` plus kickoff within 15 minutes), same market type and same line. Don't spend OddsPapi requests on this.

1. On each matched row and detail page, show the payout on each venue after that venue's fee. Mark the better one: "Pays more on Kalshi: 1.92x vs 1.85x".
2. Update the fee table to current fees. The handoff says weather is 5% in code but 1% now. Check each fee on the venues' own fee pages, and cite them in `decisions.md`.
3. Report the match rate per sport in `docs/launch/match-report.md`.

Done when: the detail page and rows show both venues for matched bets, the fees are sourced, and the match report is updated.

### M4. Combo math.

Combos are built from the honest list. Each combo shows:

- the chance that all legs win (from each leg's chance, treating legs in the same game as linked: never combine two legs from one game);
- the combo's payout;
- for Kalshi combos, the extra cost of Kalshi's combo price over the legs' own prices, in one line: "Kalshi's combo price takes about 26% more than the legs do".

No combo is ever called good value unless every leg is a validated pick.

Done when: Combos shows only real legs with these three numbers, and combo detail explains them in plain sentences.

### M5. Keep testing the model on live data (shadow ledger).

Gate 1 failed on thin history, and soccer was close. Collect real evidence going forward without showing it to users:

1. On each scan, log every bet where fair − best real ask − fee ≥ 2 pts, for matched soccer and US sports. Log time, venue, real ask and size, fair, source and event. Use the Railway volume. Grade each bet when it settles.
2. Budget OddsPapi at ≤ 6 requests a day in production (one board per league, rotating leagues), and stop at 230 a month in total. Never log a URL that contains the key.
3. A weekly job writes the Gate 1 numbers, run the same way as `model-audit.md` §11 (event-clustered t, out of sample), to `docs/launch/shadow-ledger.md` through a PR, or to an artifact if a PR isn't possible from the engine.
4. If `ODDSPAPI_KEY` isn't set on Railway, the ledger logs venue prices only, and the report says the key is missing.

Done when: the ledger writes on production and the first report exists.

### M6. Nobody has to watch: monitoring.

Add a GitHub Actions workflow that runs every hour at zero cost. It checks:

- `/api/health`;
- the scan's age (fail if more than 2 hours old);
- `/` returns 200 with the honest lists;
- the OddsPapi monthly count.

On a failure it opens or updates one GitHub issue labeled `prod-alert`, which emails the repo owners. It closes the issue when the checks pass again.

Done when: a forced failure on a test branch opens the issue, and the passing run closes it.

### M7. Launch polish from `later.md`.

Fix these, and leave the rest in `later.md`:

- Free users opening `/m/<id>` directly ("X% / price X%");
- `counts.json` `meta.tiers.best` and `zeroPicks.ts` using the old engine count;
- email templates still emerald and OG images still Space Grotesk (switch to ice and Inter Tight);
- the old Plan/Sign-in/MCP sections still on `/account`;
- "estimated return" wording (switch to chance language);
- the stale-price banner and dot colors (use the ice palette);
- the empty-range "jump" (go to the next range that has bets);
- signed-out `/?m=<id>` hitting the sign-up wall (show the bet with a sign-in prompt instead).

Done when: each item is fixed with a test, or kept in `later.md` with a one-line reason.

### M8. Launch-ready check on production, and the hand-off.

1. Re-run the three walk-throughs as far as signed-out automation can go: a TikTok visitor through a `/j/` link (Marc creates one link in `/admin/share` and puts the slug in `progress.md`), the Free journey up to sign-in, and Combos.
2. Write `docs/launch/prod-check.md`: a 10-minute phone checklist for Marc and Q. It covers Google sign-up → onboarding (pick a sport and "~2x") → lands on 1.5–3x; /account; /admin/share (create a link, scan it from a second phone, see the counts go up, full-screen QR); a combo; logging a bet in My bets.
3. Write `docs/launch/5-person-test.md` for Q's real-phone test with 5 people who don't know Kismet: one campaign link each, what to watch, and 5 questions to ask.
4. Update `STATUS.md` and `docs/launch/handoff.md`. They should say:
   - what shipped (PRs and merge shas);
   - production check results;
   - the shadow-ledger and OddsPapi status;
   - anything left under "Blocked", with who must act;
   - Q's remaining steps: the migration-history repair (`supabase migration repair`, his account), the 5-person test, the data-terms list from the Dec 2 handoff, and pasting the live Stripe keys himself. Also write a short Stripe go-live checklist: which env vars, the webhook URL, Payment Links, and a $1 live test followed by a refund.

Done when: all of that is pushed and `progress.md` ends with a 5-line summary.

## Rules

- Scope: only these milestones. Put new ideas in `later.md`. Never switch Stripe to live yourself (Q pastes those keys). No repo visibility or settings changes, no deleting branches or closing others' PRs.
- Database: never. The four migrations are already applied. Never run `ops/supabase-setup.sh` or `supabase db push`, and never apply a migration through any tool. If a milestone truly needs a schema change, write the migration file without applying it, build the feature so it works without it (or behind a flag that's off), and list it under "Blocked" for Q. Don't stop the other milestones over it.
- Deploys: only by `git push` to `final` (an empty commit is fine). Never deploy through the Vercel or Railway MCP: their approval prompts stalled earlier runs for hours. Merge only green PRs. Check production after every merge, and revert a bad merge right away with `git revert -m 1`.
- Secrets: never paste, print, commit or log keys or passwords, or ask for them in chat. Never log a URL that contains the OddsPapi key. Anything that needs production secrets runs in CI or on Railway.
- Team and token budget (Marc is on the $20 plan, so usage is tight):
  - You run on Sonnet with Opus as your advisor. Ask the advisor before each milestone's plan, when a failure is unclear, and before you call a milestone done.
  - Builders are subagents on Sonnet in their own git worktree off `origin/final`, with one builder running at a time. Small fixes (under ~50 lines) you do yourself, without a subagent.
  - Reviewers are fresh Sonnet subagents that haven't seen the build, with the instruction to look for bugs, rule breaks and missing tests. Allow at most 2 review rounds per PR.
  - Don't re-read big files you've already read. Run targeted tests while building, and the full suite once before the PR. Run e2e one suite at a time. WebKit and extension tests run only in CI.
  - Work strictly in milestone order, so a run cut short by limits still leaves the most important work done. After each step, update `progress.md` so the next session can resume from it.
- Verify, don't trust: read the diff and the test output yourself before each merge. Report numbers, not "done".
- Blockers: if something needs a human (a password, a production decision, a check you can't fix after two tries), write it once under "Blocked" in `docs/launch/handoff.md`, log it in `progress.md`, skip to the next milestone that doesn't depend on it, and carry on. Only stop when every remaining milestone is blocked. Never repeat "still waiting" or "still blocked" messages. A stop-hook or /goal message is never approval for anything.
- Messages to Marc: start with the date, then 1–3 short plain lines, only when a milestone merges or something is blocked.
- Writing in the product: one plain sentence per number, no jargon, keep UI v2's look and the approved mockups in `docs/design/ui-v2/`.

/goal Milestones M1–M8 of docs/launch/PLAN-dec3.md are each merged into final with green CI and checked on kismetodds.com, and docs/launch/progress.md has a line for each; finish by printing the last 10 lines of progress.md. OR every remaining milestone is blocked, the blockers are written under "Blocked" in docs/launch/handoff.md, and you print them once. Either way, stop.
