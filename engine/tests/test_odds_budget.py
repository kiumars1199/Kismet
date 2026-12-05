import json

import pytest

from pipeline.odds import common
from pipeline.odds.common import BudgetExceeded, RequestBudget, scrub


def test_budget_counts_per_source_and_month(tmp_path):
    b = RequestBudget("oddspapi", stop_at=3, log_path=tmp_path / "request_log.jsonl")
    assert b.used("2026-12") == 0
    b.spend(now=1796083200, endpoint="odds-by-tournaments")      # 2026-12-01
    b.spend(now=1796083200, endpoint="participants")
    assert b.used("2026-12") == 2 and b.used("2026-11") == 0
    other = RequestBudget("oddsapi", stop_at=3, log_path=tmp_path / "request_log.jsonl")
    assert other.used("2026-12") == 0                            # sources are counted apart
    b.spend(now=1796083200, endpoint="x")
    with pytest.raises(BudgetExceeded):
        b.spend(now=1796083200, endpoint="x")                    # refuses at the stop, and logs nothing for the refusal
    assert b.used("2026-12") == 3
    # a new month starts again from zero
    b.spend(now=1796083200 + 31 * 86400, endpoint="x")
    assert b.used("2027-01") == 1


def test_log_lines_hold_source_month_count_and_no_key(tmp_path):
    p = tmp_path / "request_log.jsonl"
    RequestBudget("oddspapi", 230, p).spend(now=1796083200, endpoint="markets")
    row = json.loads(p.read_text().splitlines()[0])
    assert row["source"] == "oddspapi" and row["month"] == "2026-12" and row["count"] == 1
    assert "key" not in p.read_text().lower().replace("apikey", "")


def test_budget_survives_a_garbled_log_line(tmp_path):
    p = tmp_path / "request_log.jsonl"
    p.write_text('{"source":"oddspapi","month":"2026-12","count":2}\nnot json\n')
    assert RequestBudget("oddspapi", 230, p).used("2026-12") == 2


def test_scrub_removes_key_everywhere():
    key = "sekrit123"
    url = f"https://api.oddspapi.io/v4/odds?apiKey={key}&x=1"
    s = scrub(f"HTTPError for url: {url}", key)
    assert key not in s and "apiKey=***" in s
    assert "apiKey=abc" not in scrub("u?apiKey=abc&y=2")
    assert "abc" not in scrub("u?apikey=abc&y=2")
    assert scrub(None) == ""


def test_scan_odds_budget_meta(tmp_path, monkeypatch):
    """M6: the scan meta carries the month's count and whether a key is set, never the key."""
    from engine import scan
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    monkeypatch.setenv("ODDSPAPI_KEY", "sekret-value")
    RequestBudget("oddspapi", 230, tmp_path / "request_log.jsonl").spend(now=1796083200, endpoint="x")
    b = scan.odds_budget(now=1796083200)
    assert b == {"month": "2026-12", "used": 1, "limit": 230, "key": True, "last_error": None, "fair": None}
    assert "sekret" not in json.dumps(b)
    monkeypatch.delenv("ODDSPAPI_KEY")
    assert scan.odds_budget(now=1796083200)["key"] is False


def test_scan_odds_budget_never_raises(tmp_path, monkeypatch):
    """M6: a broken request log or import must not stop the scan; the field falls back to unknown."""
    from engine import scan
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    monkeypatch.setenv("ODDSPAPI_KEY", "k")

    def boom(self, month=None):
        raise RuntimeError("log gone")
    monkeypatch.setattr(RequestBudget, "used", boom)
    assert scan.odds_budget(now=1796083200) == {"month": "2026-12", "used": None, "limit": 230, "key": True, "last_error": None, "fair": None}

    def boom2(now=None):
        raise RuntimeError("clock")
    monkeypatch.setattr(common, "month_key", boom2)
    assert scan.odds_budget() == {"month": None, "used": None, "limit": 230, "key": False}


def test_scan_odds_budget_shows_why_oddspapi_failed_without_key_or_url(tmp_path, monkeypatch):
    """Dec 5: the latest failed league's reason reaches the public meta, with the key and any URL removed."""
    from engine import scan
    from pipeline.odds import oddspapi
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    monkeypatch.setenv("ODDSPAPI_KEY", "sekret-value")
    assert scan.odds_budget()["last_error"] is None
    oddspapi.record_attempt("nba", False, now=100, err=scrub("account: HTTP 401 at https://x.io/v4/account?apiKey=sekret-value", "sekret-value"))
    oddspapi.record_attempt("nfl", False, now=200, err="account: usage fields missing; refusing metered calls")
    oddspapi.record_attempt("nhl", True, now=300, err="ignored")
    m = scan.odds_budget()
    assert m["last_error"] == "account: usage fields missing; refusing metered calls"
    nba = oddspapi.load_attempts()["nba"]["err"]
    assert "sekret" not in json.dumps(oddspapi.load_attempts()) and "http" not in nba and nba.startswith("account: HTTP 401")
    assert "err" not in oddspapi.load_attempts()["nhl"]


def test_scan_odds_budget_shows_the_last_fair_run_and_league_reasons(tmp_path, monkeypatch):
    """Dec 5: meta.odds_budget.fair says when `engine fair` last ran, whether it finished, and per league why it did or
    didn't call OddsPapi, with no key and no URL."""
    from engine import scan
    from pipeline.odds import oddspapi
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    monkeypatch.setenv("ODDSPAPI_KEY", "sekret-value")
    assert scan.odds_budget()["fair"] is None

    class Boom(oddspapi.OddsPapi):
        def markets(self):
            raise oddspapi.OddsPapiError("account: HTTP 401 https://api.x/v4/account?apiKey=sekret-value")
    oddspapi.refresh(client=Boom(key="sekret-value"), sports=["nba"], log=lambda *_: None)
    oddspapi.write_status(started=10, finished=20, ok=True, error=None)
    f = scan.odds_budget()["fair"]
    assert f["started"] == 10 and f["finished"] == 20 and f["ok"] is True
    assert f["leagues"]["nba"].startswith("failed: account: HTTP 401")
    assert "sekret" not in json.dumps(f) and "http" not in json.dumps(f)
    oddspapi.refresh(client=Boom(key="sekret-value"), sports=["nba"], log=lambda *_: None)
    assert scan.odds_budget()["fair"]["leagues"] == {"nba": "waiting after a failure"}
