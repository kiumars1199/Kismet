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
    base = {"backtest": t - 600, "fit": t - 600}
    assert scheduler.plan(t, dict(base)) == ["scan", "shadow_report"]                      # never ran: due now
    assert scheduler.plan(t, {**base, "shadow_report": t - 6 * 86400}) == ["scan"]
    assert scheduler.plan(t, {**base, "shadow_report": t - 7 * 86400}) == ["scan", "shadow_report"]


def test_scheduler_commands():
    assert scheduler.CMDS["shadow_report"][0] == ["-m", "engine", "shadow-report"]
    assert scheduler.CMDS["shadow_report"][1] == ["ops/upload.py", "--only", "data/shadow_report.json"]
    assert ["-m", "engine", "shadow-grade"] in scheduler.CMDS["grade"]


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
