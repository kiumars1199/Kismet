import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import monitor  # noqa: E402

NOW = 1_800_000_000
HOME_OK = f'<html><div {monitor.HOME_MARKER}>x</div><footer>{monitor.DISCLAIMER} Based on past results. 18+.</footer></html>'


def meta_body(age_min=20, budget="default"):
    meta = {"scanned_at": NOW - age_min * 60}
    if budget == "default":
        budget = {"month": "2026-12", "used": 40, "limit": 230, "key": True}
    if budget is not None:
        meta["odds_budget"] = budget
    return json.dumps({"meta": meta})


def fake(monkeypatch, health=(200, '{"ok": true}'), meta=None, home=(200, HOME_OK)):
    meta = meta or (200, meta_body())
    routes = {"/api/health": health, "/api/meta": meta, "/": home}

    def _fetch(url, timeout=20.0):
        path = url.split("kismetodds.com", 1)[1] or "/"
        return routes[path]
    monkeypatch.setattr(monitor, "fetch", _fetch)


def by_name(rows):
    return {n: (s, r) for s, n, r in rows}


def run(monkeypatch, **kw):
    fake(monkeypatch, **kw)
    return by_name(monitor.run_checks("https://kismetodds.com/", now=NOW))


def test_all_pass(monkeypatch):
    r = run(monkeypatch)
    assert [v[0] for v in r.values()] == ["PASS"] * 4


def test_stale_scan_fails(monkeypatch):
    r = run(monkeypatch, meta=(200, meta_body(age_min=121)))
    assert r["scan_age"][0] == "FAIL" and "121 min" in r["scan_age"][1]
    assert run(monkeypatch, meta=(200, meta_body(age_min=119)))["scan_age"][0] == "PASS"


def test_oddspapi_at_230_fails_229_passes(monkeypatch):
    b = {"month": "2026-12", "used": 230, "limit": 230, "key": True}
    assert run(monkeypatch, meta=(200, meta_body(budget=b)))["oddspapi"][0] == "FAIL"
    b["used"] = 229
    assert run(monkeypatch, meta=(200, meta_body(budget=b)))["oddspapi"][0] == "PASS"


def test_oddspapi_unreadable_with_key_fails(monkeypatch):
    b = {"month": "2026-12", "used": None, "limit": 230, "key": True}
    assert run(monkeypatch, meta=(200, meta_body(budget=b)))["oddspapi"][0] == "FAIL"


def test_oddspapi_no_key_skips(monkeypatch):
    b = {"month": "2026-12", "used": None, "limit": 230, "key": False}
    s, why = run(monkeypatch, meta=(200, meta_body(budget=b)))["oddspapi"]
    assert s == "SKIP" and "no key" in why


def test_oddspapi_field_absent_skips(monkeypatch):
    assert run(monkeypatch, meta=(200, meta_body(budget=None)))["oddspapi"][0] == "SKIP"


def test_home_missing_marker_or_disclaimer_fails(monkeypatch):
    r = run(monkeypatch, home=(200, "<html>landing without lists</html>"))
    assert r["home"][0] == "FAIL" and "lists" in r["home"][1]
    r = run(monkeypatch, home=(200, f"<div {monitor.HOME_MARKER}></div>"))
    assert r["home"][0] == "FAIL" and "disclaimer" in r["home"][1]
    assert run(monkeypatch, home=(500, ""))["home"] == ("FAIL", "HTTP 500")


def test_health_down(monkeypatch):
    assert run(monkeypatch, health=(503, ""))["health"] == ("FAIL", "HTTP 503")
    assert run(monkeypatch, health=(None, "URLError"))["health"][0] == "FAIL"
    assert run(monkeypatch, health=(200, '{"ok": false}'))["health"][0] == "FAIL"


def test_meta_down_fails_scan_age_and_skips_oddspapi(monkeypatch):
    r = run(monkeypatch, meta=(502, ""))
    assert r["scan_age"][0] == "FAIL" and r["oddspapi"][0] == "SKIP"


def test_main_exit_code_report_and_no_secrets(monkeypatch, capsys):
    fake(monkeypatch)
    monkeypatch.setattr(monitor.time, "time", lambda: NOW)
    assert monitor.main(["https://kismetodds.com"]) == 0
    out = capsys.readouterr().out
    assert out.count("\n") == 4 and out.startswith("PASS health:")
    assert monitor.main(["https://kismetodds.com", "--force-fail"]) == 1
    assert "FAIL forced:" in capsys.readouterr().out
    fake(monkeypatch, health=(503, ""))
    assert monitor.main(["https://kismetodds.com"]) == 1


def test_issue_action_decisions():
    assert monitor.issue_action(True, None) == ("create", None)
    assert monitor.issue_action(True, 7) == ("comment", 7)
    assert monitor.issue_action(False, 7) == ("close", 7)
    assert monitor.issue_action(False, None) == ("none", None)


def test_issue_action_cli(capsys):
    assert monitor.main(["--issue-action", "fail"]) == 0
    assert capsys.readouterr().out.strip() == "create"
    monitor.main(["--issue-action", "fail", "--open", "9"])
    assert capsys.readouterr().out.strip() == "comment 9"
    monitor.main(["--issue-action", "pass", "--open", "9"])
    assert capsys.readouterr().out.strip() == "close 9"
    monitor.main(["--issue-action", "pass"])
    assert capsys.readouterr().out.strip() == "none"
