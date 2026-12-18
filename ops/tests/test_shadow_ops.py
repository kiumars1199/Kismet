"""M5: scheduler wiring for the shadow ledger (weekly report, shadow grading) and the report upload."""
import calendar
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import scheduler  # noqa: E402
import upload  # noqa: E402


def test_scheduler_shadow_report_weekly(monkeypatch):
    """The shadow report runs after the scan, once a week, and not when the last run was under a week ago."""
    monkeypatch.setattr(scheduler.os.path, "exists", lambda p: True)
    monkeypatch.setattr(scheduler, "even_due", lambda now, last: False)
    t = calendar.timegm((2026, 12, 4, 7, 20, 0))
    base = {"backtest": t - 600, "fit": t - 600, "shadow_grade": t}
    assert scheduler.plan(t, dict(base)) == ["scan", "shadow_report", "fair"]                      # never ran: due now
    assert scheduler.plan(t, {**base, "shadow_report": t - 6 * 86400}) == ["scan", "fair"]
    assert scheduler.plan(t, {**base, "shadow_report": t - 7 * 86400}) == ["scan", "shadow_report", "fair"]
    # a failed try is offered again only after an hour
    assert scheduler.plan(t, {**base, "shadow_report_try": t - 600}) == ["scan", "fair"]
    assert scheduler.plan(t, {**base, "shadow_report_try": t - 3600}) == ["scan", "shadow_report", "fair"]


def test_shadow_grade_is_its_own_hourly_job_with_a_timeout(monkeypatch):
    monkeypatch.setattr(scheduler.os.path, "exists", lambda p: True)
    monkeypatch.setattr(scheduler, "even_due", lambda now, last: False)
    t = calendar.timegm((2026, 12, 4, 7, 20, 0))
    base = {"backtest": t - 600, "fit": t - 600, "shadow_report": t}
    assert scheduler.plan(t, {**base, "shadow_grade": t - 600}) == ["scan", "fair"]
    assert scheduler.plan(t, {**base, "shadow_grade": t - 3600}) == ["scan", "shadow_grade", "fair"]
    assert scheduler.CMDS["shadow_grade"] == [["-m", "engine", "shadow-grade"]]
    assert ["-m", "engine", "shadow-grade"] not in scheduler.CMDS["grade"]
    assert scheduler.STEP_TIMEOUT_S[("-m", "engine", "shadow-grade")] == 120
    # a failing shadow_grade does not stop the other jobs in the tick, and a failing grade does not skip it
    ran = []
    monkeypatch.setattr(scheduler, "plan", lambda now, last: ["grade", "scan", "shadow_grade", "shadow_report"])
    monkeypatch.setattr(scheduler, "run", lambda job: ran.append(job) or job not in ("grade", "shadow_grade"))
    last = {}
    scheduler.tick(last, save=lambda l: None)
    assert ran == ["grade", "scan", "shadow_grade", "shadow_report"]


def test_failed_weekly_report_is_not_marked_done(monkeypatch):
    monkeypatch.setattr(scheduler, "plan", lambda now, last: ["shadow_report"])
    monkeypatch.setattr(scheduler, "run", lambda job: False)
    last = {}
    scheduler.tick(last, save=lambda l: None)
    assert "shadow_report" not in last and last["shadow_report_try"] > 0
    monkeypatch.setattr(scheduler, "run", lambda job: True)
    scheduler.tick(last, save=lambda l: None)
    assert last["shadow_report"] > 0


def test_scheduler_commands():
    assert scheduler.CMDS["shadow_report"][0] == ["-m", "engine", "shadow-report"]
    assert scheduler.CMDS["shadow_report"][1] == ["ops/upload.py", "--only", "data/shadow_report.json"]
    assert scheduler.CMDS["shadow_grade"][0] == ["-m", "engine", "shadow-grade"]


def test_report_is_a_side_file_upload(tmp_path, monkeypatch):
    """publish_one sends data/shadow_report.json as-is under its own name and never touches the main scan files."""
    p = tmp_path / "shadow_report.json"
    p.write_text(json.dumps({"markdown": "# x"}))
    sent = {}

    class Store:
        def put(self, name, body):
            sent[name] = body

    manifest = {"files": {}}
    monkeypatch.setattr(upload, "_manifest", lambda storage: manifest)
    monkeypatch.setattr(upload, "_put_manifest", lambda storage, m, log: None)
    assert upload.publish_one(str(p), Store(), log=lambda *a: None)
    assert list(sent) == ["shadow_report.json"] and json.loads(sent["shadow_report.json"])["markdown"] == "# x"
