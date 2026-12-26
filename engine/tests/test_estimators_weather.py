import datetime
import math
import random

import pytest

from engine.estimators import weather as W


def test_kalshi_spec_strike_types():
    assert W.kalshi_spec({"strike_type": "greater", "floor_strike": 64}) == dict(lo=65, hi=W.INF)
    assert W.kalshi_spec({"strike_type": "less", "cap_strike": 57}) == dict(lo=-W.INF, hi=56)
    assert W.kalshi_spec({"strike_type": "between", "floor_strike": 63, "cap_strike": 64}) == dict(lo=63, hi=64)
    assert W.kalshi_spec({"strike_type": "custom"}) is None


def test_event_date():
    assert W.event_date("KXHIGHNY-26NOV30") == datetime.date(2026, 11, 30)
    assert W.event_date("KXHIGHNY") is None


def test_polymarket_spec_us_and_celsius_and_station():
    d = "highest temperature reported at LaGuardia Airport (KLGA) on 25 Nov '26."
    s, _ = W.polymarket_spec("Will the highest temperature in New York City be between 40-41°F on November 25?", d)
    assert (s["lo"], s["hi"], s["unit"], s["station"]) == (40, 41, "F", "KLGA")
    s, _ = W.polymarket_spec("Will the highest temperature in New York City be 39°F or below on November 25?", d)
    assert (s["lo"], s["hi"]) == (-W.INF, 39)
    s, _ = W.polymarket_spec("Will the highest temperature in London be 11°C or higher on November 25?", "")
    assert (s["lo"], s["hi"], s["unit"], s["station"]) == (11, W.INF, "C", None)
    s, _ = W.polymarket_spec("Will the highest temperature in London be 6°C on November 25?", "")
    assert (s["lo"], s["hi"]) == (6, 6)
    assert W.polymarket_spec("Will it rain?", "") == (None, "no_template")


def test_bucket_probs_partition_and_peak_at_forecast():
    mu, s = 60.2, 2.5
    edges = [(-W.INF, 55)] + [(a, a + 1) for a in range(56, 66, 2)] + [(66, W.INF)]
    ps = [W.bucket_prob(mu, s, lo, hi) for lo, hi in edges]
    assert sum(ps) == pytest.approx(1.0)
    assert max(ps) == ps[3]                       # the 60-61 bucket
    assert W.bucket_prob(60, 2, 60, 60) == pytest.approx(0.1974, abs=1e-3)   # P(59.5 < X < 60.5), sigma 2
    assert W.bucket_prob(60, 0.1, 60, 60) < 0.5   # spread floors at 1 F, so a point forecast is never certain


def test_lead_buckets():
    assert W.lead_bucket(5) == 0 and W.lead_bucket(18) == 1 and W.lead_bucket(40) == 2 and W.lead_bucket(500) == 3


def test_error_model_recovers_bias_and_spread_and_shrinks():
    rng = random.Random(1)
    rows = []
    for _ in range(600):
        f = rng.uniform(30, 80)
        rows.append(("KNYC", 10.0, f, f + 1.5 + rng.gauss(0, 2.0)))
        rows.append(("KMIA", 40.0, f, f - 0.5 + rng.gauss(0, 4.0)))
    m = W.ErrorModel().fit(rows)
    b, s = m.params("KNYC", 10)
    assert b == pytest.approx(1.5, abs=0.3) and s == pytest.approx(2.0, abs=0.3)
    assert m.params("KMIA", 40)[1] == pytest.approx(4.0, abs=0.4)
    # unknown station falls back to the pooled bias; empty lead bucket to the pooled spread
    assert m.params("KZZZ", 25)[0] == pytest.approx(m.pooled_bias)
    # a station with 2 rows barely moves off the pooled bias
    m2 = W.ErrorModel().fit(rows + [("KDEN", 10.0, 50.0, 60.0), ("KDEN", 10.0, 50.0, 60.0)])
    assert abs(m2.params("KDEN", 10)[0] - m2.pooled_bias) < 1.0


def test_empty_model_is_usable_but_wide():
    m = W.ErrorModel().fit([])
    assert m.params("KNYC", 12) == (0.0, 3.0)


def test_fair_points_complement_and_contract():
    m = W.ErrorModel().fit([("KNYC", 10.0, 60.0, 60.0 + d) for d in (-2, 2, -1, 1, 0, 0, 3, -3)])
    yes, no = W.fair_points(dict(lo=60, hi=61), 60.0, m, "KNYC", 10.0, 1000, "KXHIGHNY-26NOV30-B60.5", issued=900)
    assert yes.source == "noaa" and yes.method == "noaa-normal" and yes.side == "yes" and yes.line == 60.0
    assert yes.prob + no.prob == pytest.approx(1.0) and 0 < yes.prob < 1
    assert yes.detail["issued"] == 900
    low = W.fair_points(dict(lo=-W.INF, hi=50), 60.0, m, "KNYC", 10.0, 1000, "k")[0]
    assert low.line is None and low.prob < 0.05
