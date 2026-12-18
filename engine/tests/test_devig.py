import math

import pytest

from engine.fair.contract import FairPoint, OddsSnapshot
from engine.fair.devig import devig, fair_points, power_devig, shin_devig


def test_two_way_even_book():
    p, z = shin_devig([1.9, 1.9])
    assert p == pytest.approx([0.5, 0.5])
    assert z == pytest.approx(0.0526, abs=1e-3)
    q, k = power_devig([1.9, 1.9])
    assert q == pytest.approx([0.5, 0.5])
    assert k > 1


def test_shin_known_three_way_value():
    # 2.00 / 3.40 / 4.20: overround 1.0277; Shin z and probabilities computed with the `shin` package, 1e-12 tolerance
    p, z = shin_devig([2.0, 3.4, 4.2])
    assert sum(p) == pytest.approx(1.0)
    assert p == pytest.approx([0.48802, 0.28377, 0.22821], abs=1e-4)
    assert z == pytest.approx(0.01614, abs=1e-4)


def test_shin_removes_more_from_longshots_than_proportional():
    odds = [1.1, 8.0]
    p, _ = shin_devig(odds)
    raw = [1 / o for o in odds]
    prop = [r / sum(raw) for r in raw]
    assert p[1] < prop[1]            # favourite-longshot: longshot loses more
    assert sum(p) == pytest.approx(1.0)


def test_power_known_value():
    # Power method: find k with sum((1/o)^k)=1. 1.5/2.6 two-way: raw .6667/.3846 (sum 1.0513)
    q, k = power_devig([1.5, 2.6])
    assert sum(q) == pytest.approx(1.0, abs=1e-9)
    assert q[0] == pytest.approx((1 / 1.5) ** k)
    assert q[0] == pytest.approx(0.6459, abs=2e-3)


def test_no_vig_book_passes_through():
    p, z = shin_devig([2.0, 2.0])
    assert p == pytest.approx([0.5, 0.5]) and z == pytest.approx(0, abs=1e-9)
    q, k = power_devig([4.0, 4.0, 2.0])
    assert q == pytest.approx([0.25, 0.25, 0.5]) and k == pytest.approx(1.0)


def test_bad_inputs():
    for bad in ([1.0, 2.0], [0.5, 3.0], [2.0], [], [float("nan"), 2.0], [2.0, None]):
        with pytest.raises(ValueError):
            devig(bad)
    with pytest.raises(ValueError):
        devig([2.2, 2.2])   # under-round (arbitrage): sum of 1/o < 1


def test_devig_cross_check_flags_disagreement():
    r = devig([1.9, 1.9])
    assert r.max_diff < 1e-9 and r.agree
    r = devig([1.05, 11.0])
    assert r.max_diff > 0 and r.method == "shin"
    assert r.shin.probs[0] > r.power.probs[0] - 1  # sanity: both returned


def snap(**kw):
    base = dict(source="oddspapi", book="pinnacle", sport="soccer", event_key="e1", home="A", away="B", start_ts=2000,
                market="moneyline", line=None, outcomes=("home", "draw", "away"), decimal_odds=(2.0, 3.4, 4.2), ts=1000)
    base.update(kw)
    return OddsSnapshot(**base)


def test_fair_points_from_snapshot():
    pts = fair_points(snap())
    assert [p.side for p in pts] == ["home", "draw", "away"]
    assert all(isinstance(p, FairPoint) and p.method == "shin" for p in pts)
    assert sum(p.prob for p in pts) == pytest.approx(1.0)
    d = pts[0].detail
    assert d["book"] == "pinnacle" and d["books"] == 1 and "z" in d and "power_prob" in d
    assert pts[0].ts == 1000 and pts[0].event_key == "e1" and pts[0].line is None


def test_fair_points_refuses_closing_and_bad_prices():
    assert fair_points(snap(closing=True)) == []        # closing lines are never usable as buy-time fair values
    assert fair_points(snap(closing=True), allow_closing=True)
    assert fair_points(snap(decimal_odds=(2.0, None, 4.2))) == []
    assert fair_points(snap(decimal_odds=(1.0, 3.0, 3.0))) == []
