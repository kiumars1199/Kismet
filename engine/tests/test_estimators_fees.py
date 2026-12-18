import pytest

from engine.estimators import refee, venue_data as V


def test_pm_market_schedule_is_used_not_the_category_rate():
    m = dict(feesEnabled=True, feeSchedule=dict(exponent=2, rate=0.25, takerOnly=True))
    fee, src = V.pm_fee_market(m, 0.5, "crypto")
    assert fee == pytest.approx(0.25 * 0.25 ** 2) and src == "market"
    v2 = dict(feesEnabled=True, feeSchedule=dict(exponent=1, rate=0.01))
    assert V.pm_fee_market(v2, 0.5, "crypto")[0] == pytest.approx(0.0025)


def test_pm_fees_off_is_zero_and_missing_schedule_falls_back_and_is_flagged():
    assert V.pm_fee_market(dict(feesEnabled=False), 0.5, "crypto") == (0.0, "market")
    fee, src = V.pm_fee_market(dict(feesEnabled=True), 0.5, "crypto")
    assert fee == pytest.approx(0.07 * 0.25) and src == "category"


def test_kalshi_series_fee_multiplier_and_fallback():
    base, src = V.kalshi_fee(0.5)
    assert src == "category" and 0 < base <= 0.02
    assert V.kalshi_fee(0.5, ("quadratic", 1.0)) == (base, "market")
    assert V.kalshi_fee(0.5, ("quadratic", 0.5))[0] == pytest.approx(base * 0.5)
    assert V.kalshi_fee(0.5, ("flat", 1.0))[1] == "category"


def test_series_fee_reads_series_object():
    got = lambda *a, **k: {"series": {"fee_type": "quadratic", "fee_multiplier": 1}}
    assert V.kalshi_series_fee("KXHIGHNY", got) == ("quadratic", 1.0)
    assert V.kalshi_series_fee("X", lambda *a, **k: {"series": {}}) is None


def test_refee_rewrites_rows_and_counts_sources():
    rows = [dict(venue="polymarket", market_id="c1", price=0.5, topic="crypto", fee=0.0),
            dict(venue="polymarket", market_id="c2", price=0.5, topic="crypto", fee=0.0),
            dict(venue="kalshi", market_id="KXHIGHNY-26MAY01-T60", price=0.5, topic="weather", fee=0.0)]
    pm = {"c1": dict(feesEnabled=True, feeSchedule=dict(exponent=1, rate=0.01)), "c2": dict(feesEnabled=True)}
    n = refee.refee_rows(rows, pm, {"KXHIGHNY": ("quadratic", 1.0)})
    assert rows[0]["fee"] == pytest.approx(0.0025) and rows[0]["fee_src"] == "market"
    assert rows[1]["fee_src"] == "category" and rows[2]["fee_src"] == "market"
    assert n[("crypto", "market")] == 1 and n[("crypto", "category")] == 1 and n[("weather", "market")] == 1
