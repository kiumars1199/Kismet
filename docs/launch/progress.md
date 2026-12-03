# Progress log — PLAN-dec3

One dated line per step: what changed, PR, tests, production check. Newest last.

- 2026-12-03 Step 1: plan saved as docs/launch/PLAN-dec3.md, CLAUDE.md points to it, this log created. Run note: this session runs in a Claude Code cloud container (not Marc's Mac); deploys still only by push to `final`. PR pending.
- 2026-12-03 Step 1 CI: paid shard 2 failed once on launch-wt1d (old-UI home layout shift 0.0136 vs < 0.005); this PR is docs only. Re-run was refused (403), so this line's push starts a fresh run.
- 2026-12-03 Step 1 CI (2): after final gained UI v2, `test/counts.test.ts` failed on the date seed: Free's daily sample was judged on exact numbers in one path and banded in the other. Fixed in `lib/data/respond.ts` (freeSample judges "reads above price" on the banded side). e2e-demo then hit its 25-min limit at about 240/359 with no failure; this line starts a fresh run.
- 2026-12-03 Step 1 done: #203 merged (abe34010), CI green.
- 2026-12-03 M1 done: UI v2 live (#195, a3eb154f). Prod serves the ice theme and 4 bottom tabs, /kalshi → 308 /, /api/health ok. Signed-out prod check (#205, bc70f355: e2e-prod/prod-check.spec.ts) found 43–36 px footer and breadcrumb tap targets on tablet and desktop; fixed. Re-run on kismetodds.com after deploy: /, /about, /pricing, /track-record, /m/6364436, /login and the 404 are clean at 390, 820 and 1440 (no console errors, failed requests, cents or backtest claims; footer and afford line present; no horizontal scroll; tap targets 44 px touch, 24 px mouse). Screenshots in docs/screenshots/prod/m1/. Reviewer: 1 round, fixes applied.
- 2026-12-03 M2a merged: #204 (d34b3d01) puts the sharp-book fair chance on each matched side (`side.fair`, engine/fair/attach.py). `engine fair` is the last scan step, with a 5-min timeout and about 4 OddsPapi requests a day. No UI change yet. CI green, prod health ok after deploy. M2b (the honest home) is in progress.
