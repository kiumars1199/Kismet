# Progress log — PLAN-dec3

One dated line per step: what changed, PR, tests, production check. Newest last.

- 2026-12-03 Step 1: plan saved as docs/launch/PLAN-dec3.md, CLAUDE.md points to it, this log created. Run note: this session runs in a Claude Code cloud container (not Marc's Mac); deploys still only by push to `final`. PR pending.
- 2026-12-03 Step 1 CI: paid shard 2 failed once on launch-wt1d (old-UI home layout shift 0.0136 vs < 0.005); this PR is docs only. Re-run was refused (403), so this line's push starts a fresh run.
- 2026-12-03 Step 1 CI (2): after final gained UI v2, `test/counts.test.ts` failed on the date seed: Free's daily sample was judged on exact numbers in one path and banded in the other. Fixed in `lib/data/respond.ts` (freeSample judges "reads above price" on the banded side). e2e-demo then hit its 25-min limit at about 240/359 with no failure; this line starts a fresh run.
