"""ops/deliver_shadow_report.sh against a stub `gh`: PR when allowed, one issue when Actions may not open PRs, retry otherwise."""
import json
import os
import pathlib
import subprocess

SCRIPT = pathlib.Path(__file__).parent.parent / "deliver_shadow_report.sh"
BLOCKED = "pull request create failed: GraphQL: GitHub Actions is not permitted to create or approve pull requests (createPullRequest)"
FLAKY = "pull request create failed: GraphQL: Something went wrong while executing your query"

# Answers from files in $STUB: pr (open PR number), create_N (error of the Nth create), issue (open issue number).
GH = r"""#!/usr/bin/env bash
echo "$*" | tr '\n' ' ' >> "$STUB/calls"; echo >> "$STUB/calls"
case "$1 $2" in
  "pr list") cat "$STUB/pr" 2>/dev/null || true ;;
  "pr create")
    n=$(( $(cat "$STUB/n" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$STUB/n"
    if [ -f "$STUB/create_$n" ]; then cat "$STUB/create_$n" >&2; exit 1; fi
    echo "https://github.com/o/r/pull/7" ;;
  api*) case "$*" in *--input*) cat > "$STUB/sent.json" ;; *) cat "$STUB/issue" 2>/dev/null || true ;; esac ;;
esac
"""


def run(tmp_path, **files):
    (tmp_path / "gh").write_text(GH)
    (tmp_path / "gh").chmod(0o755)
    (tmp_path / "report.md").write_text("# Report\n100% of `rows` \\n kept\n")
    for name, text in files.items():
        (tmp_path / name).write_text(text)
    env = dict(os.environ, PATH=f"{tmp_path}:{os.environ['PATH']}", STUB=str(tmp_path), REPORT=str(tmp_path / "report.md"),
               BRANCH="bot/shadow-ledger", GITHUB_REPOSITORY="o/r", GITHUB_SERVER_URL="https://github.com",
               GITHUB_STEP_SUMMARY=str(tmp_path / "summary.md"), RETRY_WAIT="0")
    r = subprocess.run(["bash", str(SCRIPT)], env=env, capture_output=True, text=True)
    calls = (tmp_path / "calls").read_text().splitlines()
    sent = json.loads((tmp_path / "sent.json").read_text()) if (tmp_path / "sent.json").exists() else None
    assert "# Report" in (tmp_path / "summary.md").read_text()
    return r, calls, sent


def creates(calls):
    return sum(c.startswith("pr create") for c in calls)


def test_opens_the_pr_when_allowed(tmp_path):
    r, calls, sent = run(tmp_path)
    assert r.returncode == 0 and creates(calls) == 1 and sent is None


def test_leaves_an_open_pr_alone(tmp_path):
    r, calls, sent = run(tmp_path, pr="7")
    assert r.returncode == 0 and creates(calls) == 0 and sent is None


def test_blocked_opens_one_issue_with_the_report_and_link(tmp_path):
    r, calls, sent = run(tmp_path, create_1=BLOCKED)
    assert r.returncode == 0, r.stderr
    assert creates(calls) == 1
    assert sent["title"] == "Shadow ledger: weekly Gate 1 report"
    assert "https://github.com/o/r/compare/final...bot/shadow-ledger?expand=1" in sent["body"]
    assert "# Report\n100% of `rows` \\n kept" in sent["body"]


def test_blocked_updates_the_issue_already_open(tmp_path):
    r, calls, sent = run(tmp_path, create_1=BLOCKED, issue="42")
    assert r.returncode == 0, r.stderr
    assert any("-X PATCH repos/o/r/issues/42" in c for c in calls)
    assert set(sent) == {"body"}


def test_a_one_off_error_is_retried(tmp_path):
    r, calls, sent = run(tmp_path, create_1=FLAKY)
    assert r.returncode == 0 and creates(calls) == 2 and sent is None


def test_a_lasting_error_fails_the_run(tmp_path):
    r, calls, sent = run(tmp_path, create_1=FLAKY, create_2=FLAKY, create_3=FLAKY)
    assert r.returncode == 1 and creates(calls) == 3 and sent is None
