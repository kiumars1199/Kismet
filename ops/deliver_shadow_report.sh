#!/usr/bin/env bash
# M5: hand the pushed weekly report to a person. Called by .github/workflows/shadow-ledger.yml after it pushes $BRANCH.
#
#   BRANCH=bot/shadow-ledger GITHUB_REPOSITORY=owner/repo GH_TOKEN=... bash ops/deliver_shadow_report.sh
#
# Opens the PR (or leaves the open one, whose branch was just updated). When the repo doesn't let GitHub Actions open PRs, it
# opens or updates ONE issue instead, holding the report and a link that opens the PR in one tap. Any other error is tried
# 3 times and then fails the run.
set -euo pipefail

BASE=final
REPORT=${REPORT:-docs/launch/shadow-ledger.md}
TITLE="Shadow ledger: weekly Gate 1 report"
LINK="${GITHUB_SERVER_URL:-https://github.com}/$GITHUB_REPOSITORY/compare/$BASE...$BRANCH?expand=1"
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}

cat "$REPORT" >> "$SUMMARY"

open_pr() { gh pr list --repo "$GITHUB_REPOSITORY" --head "$BRANCH" --base "$BASE" --state open --json number --jq '.[0].number // empty'; }

for try in 1 2 3; do
  # Asked again on each try: a create that answered with an error can still have made the PR.
  pr=$(open_pr)
  if [ -n "$pr" ]; then echo "PR #$pr is open; its branch is updated"; exit 0; fi
  if out=$(gh pr create --repo "$GITHUB_REPOSITORY" --base "$BASE" --head "$BRANCH" --title "$TITLE" \
      --body "Weekly numbers from the engine's shadow ledger (docs/launch/model-audit.md section 11 method). Written by .github/workflows/shadow-ledger.yml from the report the engine uploaded. Numbers only; no claims. CI does not run on PRs opened by Actions; this changes one markdown file." 2>&1); then
    echo "$out"; exit 0
  fi
  echo "$out" >&2
  case "$out" in *"not permitted to create or approve pull requests"*) blocked=1; break ;; esac
  if [ "$try" -lt 3 ]; then sleep "${RETRY_WAIT:-20}"; fi
done
if [ -z "${blocked:-}" ]; then echo "::error::The report is on $BRANCH, but its PR could not be opened."; exit 1; fi

body=$(printf 'This week'\''s report is ready on `%s`. GitHub Actions may not open pull requests in this repo, so [open the pull request here](%s) to put it on `%s`.\n\nThis issue is updated each week.\n\n---\n\n%s\n' \
  "$BRANCH" "$LINK" "$BASE" "$(cat "$REPORT")")
# Only an issue this workflow opened: the repo is public, and anyone can open one with the same title.
issue=$(gh api "repos/$GITHUB_REPOSITORY/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" \
  --jq "[.[]|select(.pull_request|not)|select(.title==\"$TITLE\")]|.[0].number // empty")
if [ -n "$issue" ]; then
  jq -n --arg b "$body" '{body:$b}' | gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/$issue" --input - --jq '"updated #" + (.number|tostring)'
else
  jq -n --arg t "$TITLE" --arg b "$body" '{title:$t, body:$b}' | gh api "repos/$GITHUB_REPOSITORY/issues" --input - --jq '"opened #" + (.number|tostring)'
fi
echo "::notice::GitHub Actions may not open PRs here. Open the report's PR: $LINK"
