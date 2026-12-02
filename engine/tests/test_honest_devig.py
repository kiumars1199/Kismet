import math

from engine.honest_backtest.devig import DEVIG, power, shin


def test_shin_sums_to_one_and_removes_margin():
    odds = [2.10, 3.40, 3.60]
    p, z = shin(odds)
    assert math.isclose(sum(p), 1.0, abs_tol=1e-9)
    assert 0 < z < 0.2
    assert all(a < 1 / o for a, o in zip(p, odds))     # every raw implied prob shrinks


def test_shin_shrinks_longshots_more_than_proportional():
    odds = [1.30, 5.50, 12.0]
    p, _ = shin(odds)
    raw = [1 / o for o in odds]
    prop = [x / sum(raw) for x in raw]
    assert p[2] < prop[2] and p[0] > prop[0]


def test_no_margin_is_identity():
    p, z = shin([2.0, 4.0, 4.0])
    assert z == 0.0 and math.isclose(p[0], 0.5)


def test_power_cross_check_close_to_shin():
    odds = [2.10, 3.40, 3.60]
    a, _ = shin(odds)
    b, _ = power(odds)
    assert max(abs(x - y) for x, y in zip(a, b)) < 0.01


def test_swap_point_is_one_function():
    assert DEVIG is shin
