import datetime

from engine.estimators import backtest as B, build as BU, venue_data as V
from engine.tests.test_estimators_backtest import DAY, T0, wrow


def test_weather_pairs_have_no_prices_and_use_forecast_before_close():
    m = dict(ticker="T", event_ticker="KXHIGHNY-26MAY01", close_time="2026-05-01T23:59:00Z", expiration_value="64.00")
    cl = V._ts(m["close_time"])
    want = int(datetime.datetime(2026, 5, 2, tzinfo=datetime.timezone.utc).timestamp())

    def cycles(t):
        return {"KNYC": {"txn": [[want, 63, 2]]}}, t - 3 * 3600

    ps = BU.weather_pairs_for_market("KXHIGHNY", m, cycles, hours=(28, 16))
    assert len(ps) == 2 and all(set(p) == {"station", "day", "issued", "lead_h", "forecast", "obs", "obs_ts"} for p in ps)
    assert ps[0]["obs"] == 64.0 and ps[0]["forecast"] == 63.0 and ps[0]["issued"] == cl - 28 * 3600 - 3 * 3600
    assert BU.weather_pairs_for_market("KXHIGHNY", dict(m, expiration_value=""), cycles) == []


def test_extra_training_pairs_unlock_early_blocks_without_changing_leak_rules():
    rows = [wrow(i, T0 + i * DAY * 7, fc=50.0, obs=50.0) for i in range(40)]
    extra = [dict(station="KNYC", day=f"x{i}", issued=T0 + i * DAY, lead_h=14.0, forecast=50.0, obs=51.0, obs_ts=T0 + i * DAY + 36000)
             for i in range(200)]
    cut, dev, oos = B.split(rows)
    plain, _ = B.weather_walk_forward(rows, dev, oos, cut)
    more, frozen = B.weather_walk_forward(rows, dev, oos, cut, extra)
    assert len(more) > len(plain)
    late = [dict(extra[0], day="late", issued=cut, obs_ts=cut - 3600)]     # resolved inside the embargo: never trained on
    _, f2 = B.weather_walk_forward(rows, dev, oos, cut, extra + late)
    assert f2.n == frozen.n
