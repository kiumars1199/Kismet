import math

from engine.estimators import basis


def test_mismatch_bins_and_dedupe():
    exp = 1_000_000 - 1_000_000 % 300 + 300
    c5 = {exp - 300: 100.0}
    rows = [dict(side="yes", spec_kind="above", market_id="a", expiry=exp, strike=99.99, won=True),     # agree, 0.01% away
            dict(side="yes", spec_kind="above", market_id="b", expiry=exp, strike=99.95, won=False),    # mismatch, 0.05% away
            dict(side="yes", spec_kind="below", market_id="c", expiry=exp, strike=100.6, won=True),     # agree, 0.5% away
            dict(side="no", spec_kind="above", market_id="a", expiry=exp, strike=1, won=True),          # ignored side
            dict(side="yes", spec_kind="above", market_id="a", expiry=exp, strike=99.99, won=True),     # dup market
            dict(side="yes", spec_kind="between", market_id="d", expiry=exp, strike=1, won=True)]       # ignored kind
    out = basis.mismatches(rows, c5)
    assert out["0.00-0.05%"] == dict(markets=1, mismatches=0)
    assert out["0.05-0.10%"] == dict(markets=1, mismatches=1)
    assert out["0.50-1.00%"] == dict(markets=1, mismatches=0)


def test_venue_gap_stats():
    cb = {0: 100.0, 3600: 101.0, 7200: 102.0}
    kr = {0: 100.0, 3600: 100.9, 7200: 102.0, 10800: 5.0}
    g = basis.venue_gap(cb, kr)
    assert g["n"] == 3 and g["max_abs_bps"] == round(math.log(101 / 100.9) * 1e4, 2)
    assert basis.venue_gap({}, kr) == {}
