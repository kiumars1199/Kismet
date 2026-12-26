import datetime
import math

import pytest

from engine.estimators import crypto as C

DESC = ("This market will resolve to \"Yes\" if the Binance 1 minute candle for BTC/USDT 12:00 in the ET timezone (noon) "
        "on the date specified in the title has a final \"Close\" price higher than the price specified in the title.")


def ts(y, mo, d, h, mi=0, tz=C.ET):
    return int(datetime.datetime(y, mo, d, h, mi, tzinfo=tz).timestamp())


def test_parse_above_expiry_is_end_of_noon_candle():
    end = ts(2026, 11, 20, 12)
    spec, why = C.parse("Will the price of Bitcoin be above $96,000 on November 20?", DESC, end)
    assert why is None
    assert spec == dict(sym="BTC", kind="above", lo=96000.0, hi=96000.0, expiry=end + 60)


def test_parse_between_less_greater_and_k_suffix():
    end = ts(2026, 11, 20, 12)
    s, _ = C.parse("Will the price of Ethereum be between $3,000 and $3,100 on November 20?", DESC, end)
    assert (s["sym"], s["kind"], s["lo"], s["hi"]) == ("ETH", "between", 3000.0, 3100.0)
    s, _ = C.parse("Will the price of Bitcoin be less than $60k on November 20?", DESC, end)
    assert (s["kind"], s["lo"]) == ("below", 60000.0)
    s, _ = C.parse("Will the price of Bitcoin be greater than $78,000 on November 20?", DESC, end)
    assert s["kind"] == "above"


@pytest.mark.parametrize("q,why", [
    ("Bitcoin Up or Down on November 20?", "up_or_down"),
    ("Will Bitcoin reach $100,000 on November 20?", "touch"),
    ("Will the price of Bitcoin dominance be above $60 on November 20?", "asset"),
    ("Will the price of Foo be above $5 on November 20?", "asset"),
    ("Who wins the election?", "no_template"),
])
def test_parse_skips(q, why):
    assert C.parse(q, DESC, ts(2026, 11, 20, 12)) == (None, why)


def test_parse_rejects_date_far_from_end_date():
    assert C.parse("Will the price of Bitcoin be above $96,000 on November 20?", DESC, ts(2026, 12, 25, 12)) == (None, "expiry")


def test_parse_hourly_uses_clock_in_question():
    end = ts(2026, 12, 1, 15)
    s, why = C.parse("Bitcoin above 62,400 on December 1, 3PM ET?", "", end)
    assert why is None and s["expiry"] == end + 60 and s["lo"] == 62400.0


def test_year_ambiguity_picks_the_year_matching_end_date():
    end = ts(2025, 11, 20, 12)
    s, _ = C.parse("Will the price of Bitcoin be above $96,000 on November 20?", DESC, end)
    assert s["expiry"] == end + 60


def test_t5_cdf_known_values():
    assert C.t5_cdf(0) == pytest.approx(0.5)
    assert C.t5_cdf(2.5706) == pytest.approx(0.975, abs=1e-4)   # tabulated t(5) 97.5% quantile
    assert C.t5_cdf(-1.4759) == pytest.approx(0.1, abs=1e-4)
    assert C.t5_cdf(60) > 0.99999


def test_unit_t5_is_fatter_in_the_tail_than_normal():
    assert 1 - C.unit_t5_cdf(4.0) > 1 - C.phi(4.0)
    assert C.unit_t5_cdf(0.0) == pytest.approx(0.5)


def test_p_above_at_the_money_is_about_half_and_monotone():
    p = C.p_above(100.0, 100.0, 0.6, 1 / 365)
    assert 0.49 < p < 0.5
    assert C.p_above(100, 90, 0.6, 1 / 365) > p > C.p_above(100, 110, 0.6, 1 / 365)


def test_p_above_expired_or_flat_vol_is_a_step():
    assert C.p_above(101, 100, 0.5, 0) == 1.0 and C.p_above(99, 100, 0.5, 0) == 0.0
    assert C.p_above(101, 100, 0.0, 1) == 1.0


def test_between_equals_difference_and_below_is_complement():
    spec = dict(sym="BTC", kind="between", lo=95000.0, hi=97000.0, expiry=10_000)
    a = C.prob(dict(spec, kind="above", hi=95000.0), 96000, 0.5, 0)
    b = C.prob(dict(spec, kind="above", lo=97000.0, hi=97000.0), 96000, 0.5, 0)
    assert C.prob(spec, 96000, 0.5, 0) == pytest.approx(a - b)
    below = dict(spec, kind="below", hi=95000.0)
    assert C.prob(below, 96000, 0.5, 0) == pytest.approx(1 - a)


def test_realized_vol_annualizes_hourly_returns():
    closes = [100.0]
    for i in range(48):
        closes.append(closes[-1] * math.exp(0.01 if i % 2 else -0.01))
    v = C.realized_vol(closes)
    assert v == pytest.approx(0.01 * math.sqrt(8760), rel=0.05)
    assert C.realized_vol(closes[:10]) is None


def test_kurtosis_of_alternating_returns_is_negative_and_of_spiky_positive():
    alt = [100.0]
    for i in range(48):
        alt.append(alt[-1] * math.exp(0.01 if i % 2 else -0.01))
    assert C.excess_kurtosis(alt) < 0
    spiky = [100.0]
    for i in range(96):
        spiky.append(spiky[-1] * math.exp(0.1 if i == 50 else 0.001 * (1 if i % 2 else -1)))
    assert C.excess_kurtosis(spiky) > 3


def test_fair_points_are_complementary_contract_objects():
    spec = dict(sym="BTC", kind="above", lo=96000.0, hi=96000.0, expiry=7200)
    yes, no = C.fair_points(spec, 96000.0, 0.5, 0)
    assert yes.source == "crypto-spot" and yes.method == "lognormal" and yes.market == "binary"
    assert yes.prob + no.prob == pytest.approx(1.0)
    assert 0.0 <= yes.prob <= 1.0
    hash(yes)
    t, _ = C.fair_points(spec, 96000.0, 0.5, 0, method="student-t5")
    assert t.method == "student-t5"


def test_cluster_is_per_expiry_date():
    a = dict(expiry=ts(2026, 11, 20, 12, tz=datetime.timezone.utc))
    b = dict(expiry=ts(2026, 11, 20, 12, 1, tz=datetime.timezone.utc))
    assert C.cluster(a) == C.cluster(b)
