"""The scan charges each Polymarket market its own fee (Dec 29), and the topic's rate when Gamma does not give one."""
import pytest

from engine.scan import own_fee


@pytest.mark.parametrize("market,cat,want", [
    (dict(feesEnabled=True, feeSchedule=dict(rate=0.01, exponent=1)), "politics", 0.01 * 0.25),   # not an election: 1%, the topic's rate is 5%
    (dict(feesEnabled=True, feeSchedule=dict(rate=0.05, exponent=1)), "crypto", 0.05 * 0.25),      # Bitcoin 5-minute: 5%, the topic's rate is 1%
    (dict(feesEnabled=False), "sports", 0.0),
    (dict(feesEnabled=True), "sports", 0.05 * 0.25),
    ({}, "sports", 0.05 * 0.25),
])
def test_own_fee(market, cat, want):
    assert own_fee(market, cat, 0.5) == pytest.approx(want)
