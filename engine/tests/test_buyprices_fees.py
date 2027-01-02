import math

from engine.venues import kalshi_contracts, kalshi_fee_total
from pipeline.buyprices.fees import kalshi_fee_per_share, polymarket_fee_per_share


def test_kalshi_standard_matches_engine_formula():
    for p in (0.05, 0.33, 0.5, 0.74, 0.93):
        want = kalshi_fee_total(p) / kalshi_contracts(p)
        assert math.isclose(kalshi_fee_per_share(p, "quadratic", 1.0), want)


def test_kalshi_multiplier_scales_fee():
    full = kalshi_fee_per_share(0.5, "quadratic", 1.0)
    half = kalshi_fee_per_share(0.5, "quadratic", 0.5)
    assert 0.45 * full < half < 0.55 * full


def test_kalshi_fee_is_about_quadratic():
    # 0.07 * 0.5 * 0.5 = 1.75 cents (rounding up a $100 order only nudges it)
    assert 0.0175 <= kalshi_fee_per_share(0.5, "quadratic", 1.0) < 0.0185


def test_kalshi_unknown_fee_type_is_refused():
    try:
        kalshi_fee_per_share(0.5, "flat", 1.0)
    except ValueError:
        return
    raise AssertionError("expected ValueError")


def test_kalshi_no_fee_at_extremes():
    assert kalshi_fee_per_share(1.0, "quadratic", 1.0) == 0.0


def test_polymarket_fee_uses_market_fields():
    # feesEnabled False -> no fee, whatever the old category table says
    assert polymarket_fee_per_share(0.5, {"feesEnabled": False}) == 0.0
    m = {"feesEnabled": True, "feeSchedule": {"rate": 0.03, "exponent": 1}}
    assert math.isclose(polymarket_fee_per_share(0.5, m), 0.03 * 0.5 * 0.5)
    m2 = {"feesEnabled": True, "feeSchedule": {"rate": 0.04, "exponent": 2}}
    assert math.isclose(polymarket_fee_per_share(0.5, m2), 0.04 * (0.25 ** 2))


def test_polymarket_missing_schedule_with_fees_enabled_is_none():
    assert polymarket_fee_per_share(0.5, {"feesEnabled": True}) is None
