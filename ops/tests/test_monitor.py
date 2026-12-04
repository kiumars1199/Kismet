import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import monitor  # noqa: E402

NOW = 1_800_000_000
HOME_OK = f'<html><div {monitor.HOME_ALWAYS}></div><div {monitor.HOME_MARKER}>x</div><footer>{monitor.DISCLAIMER} Based on past results. 18+.</footer></html>'


def meta_body(age_min=20, budget="default", flags=5):
    meta = {"scanned_at": NOW - age_min * 60, "flags": flags}
    if budget == "default":
        budget = {"month": "2026-12", "used": 40, "limit": 230, "key": True}
    if budget is not None:
        meta["odds_budget"] = budget
    return json.dumps({"meta": meta})


SLEPT = []


def fake(monkeypatch, health=(200, '{"ok": true}'), meta=None, home=(200, HOME_OK)):
    meta = meta or (200, meta_body())
    routes = {"/api/health": health, "/api/meta": meta, "/": home}

    def _fetch(url, timeout=20.0):
        path = url.split("kismetodds.com", 1)[1] or "/"
        return routes[path]
    SLEPT.clear()
    monkeypatch.setattr(monitor, "fetch", _fetch)
    monkeypatch.setattr(monitor, "sleep", SLEPT.append)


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


def test_home_missing_landing_or_disclaimer_fails(monkeypatch):
    r = run(monkeypatch, home=(200, f"<div {monitor.HOME_ALWAYS}></div><footer>{monitor.DISCLAIMER}</footer>"))
    # 5 flags in the scan but none passed the landing's own Best-bets filter: not an outage (review round 2)
    assert r["home"][0] == "PASS" and "no bets listed" in r["home"][1]
    r = run(monkeypatch, home=(200, "<html>nothing</html>"))
    assert r["home"][0] == "FAIL" and "landing" in r["home"][1]
    r = run(monkeypatch, home=(200, f"<div {monitor.HOME_ALWAYS}></div><div {monitor.HOME_MARKER}></div>"))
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


def test_zero_flags_day_is_not_an_outage(monkeypatch):
    page = f"<div {monitor.HOME_ALWAYS}></div><footer>{monitor.DISCLAIMER}</footer>"
    r = run(monkeypatch, meta=(200, meta_body(flags=0)), home=(200, page))
    assert r["home"][0] == "PASS" and "no bets listed" in r["home"][1]
    assert SLEPT == []


def test_failing_check_is_retried_once_after_a_wait(monkeypatch):
    calls = {"n": 0}

    def flaky(url, timeout=20.0):
        if url.endswith("/api/health"):
            calls["n"] += 1
            return (503, "") if calls["n"] == 1 else (200, '{"ok": true}')
        return {"/api/meta": (200, meta_body()), "/": (200, HOME_OK)}[url.split("kismetodds.com", 1)[1] or "/"]
    monkeypatch.setattr(monitor, "fetch", flaky)
    SLEPT.clear()
    monkeypatch.setattr(monitor, "sleep", SLEPT.append)
    rows = by_name(monitor.run_checks("https://kismetodds.com", now=NOW))
    assert rows["health"][0] == "PASS" and calls["n"] == 2 and SLEPT == [monitor.RETRY_WAIT_S]


def test_persistent_failure_retried_once_only(monkeypatch):
    fake(monkeypatch, health=(503, ""))
    rows = by_name(monitor.run_checks("https://kismetodds.com", now=NOW))
    assert rows["health"] == ("FAIL", "HTTP 503") and SLEPT == [monitor.RETRY_WAIT_S]


def _urlopen_seq(codes):
    import io
    import urllib.error
    it = iter(codes)

    def urlopen(req, timeout=0):
        c = next(it)
        if c != 200:
            raise urllib.error.HTTPError("u", c, "x", {}, io.BytesIO(b""))

        class R:
            status = 200

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def read(self, n):
                return b"ok"
        return R()
    return urlopen


def test_fetch_retries_408_425_429_but_not_404(monkeypatch):
    monkeypatch.setattr(monitor, "sleep", lambda s: None)
    for code in (408, 425, 429):
        monkeypatch.setattr(monitor.urllib.request, "urlopen", _urlopen_seq([code, 200]))
        assert monitor.fetch("https://x/") == (200, "ok")
    monkeypatch.setattr(monitor.urllib.request, "urlopen", _urlopen_seq([404, 200]))
    assert monitor.fetch("https://x/") == (404, "")


def test_truncated_meta_is_reported_as_truncated(monkeypatch):
    fake(monkeypatch, meta=(200, "truncated"))
    rows = by_name(monitor.run_checks("https://kismetodds.com", now=NOW))
    assert "truncated" in rows["scan_age"][1]
