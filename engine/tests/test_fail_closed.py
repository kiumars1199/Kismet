"""T-fc1: scan fails closed. A missing, unreadable or malformed backtest.json used to leave `has_bt` false and open the
gate (Best bets shown unvalidated). It now means no picks, in every tier."""
import json

import pytest

from engine.dataset import HORIZONS
from engine.tests.test_us_native import run_scan

CATEGORIES = ["crypto", "finance", "tech", "sports", "weather", "politics", "culture", "other"]
GOOD = dict(flags=200, pnl_cents_per_share=5.0, t_stat=3.0)   # clears is_validated: 100+ flags, money made, t >= 2


def validating_backtest(path, **over):
    """A real backtest.json whose record validates every category and horizon the fixture uses."""
    r = dict(by_category={c: dict(GOOD) for c in CATEGORIES}, by_horizon={str(h): dict(GOOD) for h in HORIZONS})
    r.update(over)
    path.write_text(json.dumps({"results": {"90": r}, "chosen_half_life_days": 90}))


def scan_with(tmp_path, monkeypatch, write_backtest):
    write_backtest(tmp_path / "backtest.json")
    return run_scan(tmp_path, monkeypatch, on=True)


def assert_no_picks(cfg, meta):
    assert meta["markets_scanned"] == 4
    assert meta["tiers"] == {"best": 0, "edge": 0}
    assert json.load(open(cfg.path("output", "flags.json")))["flags"] == []


def test_a_backtest_that_validates_gives_picks(tmp_path, monkeypatch):
    """The control: the same fixture with a readable, validating backtest gives picks, so the tests below are about the file."""
    cfg, meta = scan_with(tmp_path, monkeypatch, validating_backtest)
    assert meta["tiers"]["best"] >= 1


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


OLD_FORMAT = [{"results": {"90": {}}}, {"results": {"90": {}}, "chosen_half_life_days": 30}]


@pytest.mark.parametrize("body", OLD_FORMAT)
def test_an_old_format_backtest_means_no_picks(tmp_path, monkeypatch, body):
    """results present, but the chosen half-life is missing or points at nothing (an older schema): no record."""
    cfg, meta = scan_with(tmp_path, monkeypatch, lambda p: p.write_text(json.dumps(body)))
    assert_no_picks(cfg, meta)


def _no_horizons(p):
    p.write_text(json.dumps({"results": {"90": {"by_category": {c: dict(GOOD) for c in CATEGORIES}}}, "chosen_half_life_days": 90}))


PARTIAL = [lambda p: validating_backtest(p, by_horizon={}), lambda p: validating_backtest(p, by_category={}), _no_horizons]


@pytest.mark.parametrize("write", PARTIAL)
def test_a_partial_backtest_means_no_picks(tmp_path, monkeypatch, write):
    """A record with categories but no horizons (or the reverse) validates nothing: both must hold."""
    cfg, meta = scan_with(tmp_path, monkeypatch, write)
    assert_no_picks(cfg, meta)
