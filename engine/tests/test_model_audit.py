"""Model audit (docs/launch/model-audit.md): the backtest scores only rows whose history price was tradable, charges
that segment's live mean half-spread, and never trains on outcomes that came after a test bet's entry."""
import json

import numpy as np

from engine import backtest, dataset
from engine.model import Model
from engine.scan import spread_stats
from engine.tests.test_engine import DAY, cfg, synthetic


def test_embargo_keeps_training_before_every_entry(tmp_path, monkeypatch):
    seen = []

    class Spy(Model):
        def fit(self, b, asof):
            assert (b.ts < asof - 7 * DAY).all(), "trained on a market resolved after a 168h test bet was entered"
            seen.append(asof)
            return super().fit(b, asof)

    monkeypatch.setattr(backtest, "Model", Spy)
    n = 30_000
    ts = np.random.default_rng(1).uniform(0, 90 * DAY, n)
    c = cfg(tmp_path, walk_forward={"test_days": 7, "folds": 3, "embargo_days": 7})
    bt = backtest.run(c, synthetic(n, ts), half_lives=[None], log=lambda *a: None)
    assert len(seen) == 3 and bt["embargo_days"] == 7


def _two_segments(tmp_path):
    n = 4
    b = synthetic(n, np.zeros(n))
    b.vocab = {"cat": ["sports"], "niche": ["soccer", "nba"], "mt": ["moneyline"]}
    b.niche = np.array([0, 0, 1, 0])
    b.h = np.array([24, 24, 24, 168])
    b.nr = np.array([False, True, False, False])
    b.ysum = np.array([0.0, 7.6, 0.0, 0.0])
    (tmp_path / "spreads.json").write_text(json.dumps({
        "soccer|moneyline|24": {"n": 40, "median": 0.01, "p75": 0.02, "mean": 0.03, "p90": 0.03},
        "nba|moneyline|24": {"n": 40, "median": 0.05, "p75": 0.2, "mean": 0.2, "p90": 0.5},   # wide book
        "soccer|moneyline|168": {"n": 5, "median": 0.01, "p75": 0.01, "mean": 0.01, "p90": 0.01},  # too few quotes
        "soccer|moneyline": {"n": 99, "median": 0.01, "p75": 0.02}}))   # old-style key: ignored here
    return b


def test_tradable_rows_and_their_cost(tmp_path):
    b = _two_segments(tmp_path)
    c = cfg(tmp_path, tradable={"max_p90_spread": 0.04, "min_n": 15, "max_yes_sum": 1.15})
    mask, half = backtest.tradable(c, b)
    # row 0: tight segment; row 1: same segment but its neg-risk siblings sum to 7.6; row 2: wide book; row 3: n < 15
    assert mask.tolist() == [True, False, False, False]
    assert half[0] == 0.015  # the segment's MEAN half-spread, not half the median (0.005)


def test_tradable_off_and_cost_floor(tmp_path):
    b = _two_segments(tmp_path)
    assert backtest.tradable(cfg(tmp_path), b) == (None, None)
    c = cfg(tmp_path, tradable={"max_p90_spread": 0.04}, taker_slippage=0.02)
    assert backtest.tradable(c, b)[1][0] == 0.02


def test_flag_mask_charges_the_given_spread(tmp_path):
    b = synthetic(3, np.zeros(3))
    b.p = np.array([0.7, 0.7, 0.7])
    q = np.array([0.76, 0.76, 0.76])
    fee = 0.05 * 0.7 * 0.3
    slip = np.array([0.005, 0.02, 0.03])
    fm, cost = backtest.flag_mask(cfg(tmp_path), b, q, q, slip=slip)
    assert np.allclose(cost, 0.7 + fee + slip)
    # edges: 0.0445, 0.0295, 0.0195 -> the last falls under the 2c minimum only because of its wider book
    assert fm.tolist() == [True, True, False]


def test_backtest_scores_tradable_rows_only(tmp_path):
    n = 30_000
    rng = np.random.default_rng(2)
    b = synthetic(n, rng.uniform(0, 60 * DAY, n))
    b.vocab = {"cat": ["sports"], "niche": ["soccer", "nba"], "mt": ["moneyline"]}
    b.niche = (rng.uniform(size=n) < 0.5).astype(int)
    (tmp_path / "spreads.json").write_text(json.dumps({
        "soccer|moneyline|24": {"n": 40, "median": 0.01, "p75": 0.02, "mean": 0.02, "p90": 0.03},
        "nba|moneyline|24": {"n": 40, "median": 0.3, "p75": 0.5, "mean": 0.3, "p90": 0.9}}))
    c = cfg(tmp_path, tradable={"max_p90_spread": 0.04, "min_n": 15})
    bt = backtest.run(c, b, half_lives=[None], log=lambda *a: None)
    assert bt["tradable"]["rows"] == int((b.niche == 0).sum())
    assert bt["tested_bets"] <= bt["tradable"]["rows"]


def test_spread_stats_adds_horizon_keys():
    sp = spread_stats({("soccer", "moneyline"): [0.01] * 6, ("soccer", "moneyline", 24): [0.01] * 9 + [0.1],
                       ("nba", "totals", 6): [0.02] * 4})
    assert set(sp) == {"soccer|moneyline", "soccer|moneyline|24"}  # under 5 quotes: dropped
    assert "p90" not in sp["soccer|moneyline"]
    r = sp["soccer|moneyline|24"]
    assert r["n"] == 10 and r["mean"] == 0.019 and r["p90"] == round(float(np.percentile([0.01] * 9 + [0.1], 90)), 4)


def test_dataset_sums_neg_risk_siblings(tmp_path):
    from engine.config import Config
    d = tmp_path / "data"
    d.mkdir()
    mk = lambda i, ev, nr, y: dict(id=str(i), event_id=ev, category="sports", niche="soccer", tags=["soccer"],
                                   market_type="soccer_exact_score", neg_risk=nr, yes_won=y, ref_ts=1000.0)
    (d / "sample.jsonl").write_text("\n".join(json.dumps(m) for m in
                                              [mk(1, "e1", True, 0), mk(2, "e1", True, 1), mk(3, "e2", False, 0)]))
    (d / "snapshots.jsonl").write_text("\n".join(json.dumps(s) for s in [
        dict(id="1", h=24, p=0.25), dict(id="2", h=24, p=0.25), dict(id="1", h=6, p=0.1), dict(id="3", h=24, p=0.4),
        dict(id="1", h=24, p=0.3)]))  # a repeated (id, h) snapshot: ignored here, and must not inflate the sum
    b = dataset.load(Config(data_dir=str(d), output_dir=str(tmp_path)))
    got = {(int(m), int(h), int(s)): (bool(nr), round(float(ys), 4))
           for m, h, s, nr, ys in zip(b.mid, b.h, b.side, b.nr, b.ysum)}
    assert got[(1, 24, 0)] == (True, 0.5) and got[(2, 24, 1)] == (True, 0.5)
    assert got[(1, 6, 0)] == (True, 0.1)
    assert got[(3, 24, 0)] == (False, 0.0)


def test_a_backtest_that_validated_nothing_means_no_best_bets(tmp_path, monkeypatch):
    """Before any backtest, Best bets show unvalidated. Once one has run, an empty record (nothing tradable held up)
    must not fall back to that: it means zero Best bets."""
    from engine.tests.test_us_native import run_scan
    import os
    from pipeline.common import jl_read
    # with no backtest yet the same fixture gives one Best bet (test_us_native.test_scan_run_flag_on_...)
    json.dump({"results": {}, "chosen_half_life_days": 90}, open(tmp_path / "backtest.json", "w"))
    cfg, meta = run_scan(tmp_path, monkeypatch, on=True)
    # every row here is US-native: they go through the same rule as the international venue
    assert meta["markets_scanned"] == 4 and meta["tiers"] == {"best": 0, "edge": 0}
    assert json.load(open(cfg.path("output", "flags.json")))["flags"] == []  # combos and alerts read these
    led = cfg.path("output", "ledger.jsonl")
    assert not os.path.exists(led) or jl_read(led) == []
    from engine import precompute
    precompute.write(os.path.dirname(cfg.path("output", "flags.json")), log=lambda *_: None)  # as the scheduler does
    assert json.load(open(cfg.path("output", "top.json")))["rows"] == []


def test_a_backtest_that_validated_something_keeps_the_edge_tier(tmp_path, monkeypatch):
    from engine import scan
    from engine.tests.test_us_native import run_scan
    json.dump({"results": {}, "chosen_half_life_days": 90}, open(tmp_path / "backtest.json", "w"))
    monkeypatch.setattr(scan, "is_validated", lambda *a: True)  # us_native imports it from scan at call time
    cfg, meta = run_scan(tmp_path, monkeypatch, on=True)
    assert meta["tiers"] == {"best": 1, "edge": 1}  # the same fixture that gives zero of each when nothing validates
    # so the empty flags.json above is the gate (top.json, combos and the ledger are all built from it)
    assert len(json.load(open(cfg.path("output", "flags.json")))["flags"]) == 2


def _old_schema_backtest_that_validates_everything(path):
    good = {"flags": 500, "pnl_cents_per_share": 5.0, "t_stat": 4.0}
    cats = ["sports", "crypto", "finance", "tech", "politics", "culture", "weather", "geopolitics", "economy", "other"]
    json.dump({"chosen_half_life_days": 90, "results": {"90": {
        "by_category": {c: good for c in cats}, "by_horizon": {str(h): good for h in (1, 6, 24, 72, 168)}}}},
        open(path, "w"))


def test_an_old_rule_backtest_still_validates_without_the_tradable_config(tmp_path, monkeypatch):
    from engine.tests.test_us_native import run_scan
    _old_schema_backtest_that_validates_everything(tmp_path / "backtest.json")
    _, meta = run_scan(tmp_path, monkeypatch, on=True)
    assert meta["tiers"]["best"] >= 1


def test_an_old_rule_backtest_validates_nothing_once_the_config_scores_tradable_rows(tmp_path, monkeypatch):
    """Deploy order: the first scan after the fix reads yesterday's backtest.json (no `tradable` marker). It must fail
    closed then, not keep the old validation until the next daily backtest."""
    from engine.config import Config
    from engine.tests.test_us_native import run_scan
    monkeypatch.setattr(Config, "tradable", {"max_p90_spread": 0.04}, raising=False)
    _old_schema_backtest_that_validates_everything(tmp_path / "backtest.json")
    _, meta = run_scan(tmp_path, monkeypatch, on=True)
    assert meta["tiers"] == {"best": 0, "edge": 0}


def test_pinned_segments_override_the_last_scan(tmp_path):
    b = _two_segments(tmp_path)  # spreads.json there says soccer|moneyline|24 is tight and nba|moneyline|24 wide
    c = cfg(tmp_path, tradable={"max_yes_sum": 1.15, "segments": {"nba|moneyline|24": 0.012}})
    mask, half = backtest.tradable(c, b)
    assert mask.tolist() == [False, False, True, False]  # the pinned list alone decides, whatever the last scan saw
    assert half[2] == 0.012
