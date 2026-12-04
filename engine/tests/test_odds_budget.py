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
    assert b == {"month": "2026-12", "used": 1, "limit": 230, "key": True}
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
    assert scan.odds_budget(now=1796083200) == {"month": "2026-12", "used": None, "limit": 230, "key": True}

    def boom2(now=None):
        raise RuntimeError("clock")
    monkeypatch.setattr(common, "month_key", boom2)
    assert scan.odds_budget() == {"month": None, "used": None, "limit": 230, "key": False}
