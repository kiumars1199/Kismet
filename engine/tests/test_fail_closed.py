"""T-fc1: scan fails closed. A missing, unreadable or malformed backtest.json used to leave `has_bt` false and open the
gate (Best bets shown unvalidated). It now means no picks, in every tier."""
import json

from engine import scan
from engine.tests.test_us_native import run_scan


def scan_with(tmp_path, monkeypatch, write_backtest, validates=False):
    """The US-native fixture. `validates` stands in for a backtest record that validates every row; without it no row
    validates, so with no readable backtest only the gate decides (before T-fc1 it opened and showed them anyway)."""
    write_backtest(tmp_path / "backtest.json")
    if validates:
        monkeypatch.setattr(scan, "is_validated", lambda *a: True)
    return run_scan(tmp_path, monkeypatch, on=True)


def assert_no_picks(cfg, meta):
    assert meta["markets_scanned"] == 4
    assert meta["tiers"] == {"best": 0, "edge": 0}
    assert json.load(open(cfg.path("output", "flags.json")))["flags"] == []


def test_a_backtest_that_validates_gives_picks(tmp_path, monkeypatch):
    """The control: the same fixture with a readable backtest gives picks, so the tests below are about the file."""
    cfg, meta = scan_with(tmp_path, monkeypatch, lambda p: p.write_text(json.dumps({"results": {}, "chosen_half_life_days": 90})),
                          validates=True)
    assert meta["tiers"] == {"best": 1, "edge": 1}


def test_a_missing_backtest_json_means_no_picks(tmp_path, monkeypatch):
    cfg, meta = scan_with(tmp_path, monkeypatch, lambda p: None)
    assert not (tmp_path / "backtest.json").exists()
    assert_no_picks(cfg, meta)


def test_an_unreadable_backtest_json_means_no_picks(tmp_path, monkeypatch):
    cfg, meta = scan_with(tmp_path, monkeypatch, lambda p: p.write_text("{not json"))
    assert_no_picks(cfg, meta)


def test_a_backtest_json_without_results_means_no_picks(tmp_path, monkeypatch):
    cfg, meta = scan_with(tmp_path, monkeypatch, lambda p: p.write_text(json.dumps({"ran_at": 1})))
    assert_no_picks(cfg, meta)


def test_a_backtest_json_that_is_not_an_object_means_no_picks(tmp_path, monkeypatch):
    cfg, meta = scan_with(tmp_path, monkeypatch, lambda p: p.write_text("[]"))
    assert_no_picks(cfg, meta)
