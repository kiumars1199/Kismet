import datetime
import json

import pytest

from engine.estimators import build as B, crypto as C, venue_data as V

ET = C.ET
DESC = "Binance 1 minute candle for BTC/USDT 12:00 in the ET timezone (noon)"


def ts(y, mo, d, h, mi=0, tz=ET):
    return int(datetime.datetime(y, mo, d, h, mi, tzinfo=tz).timestamp())


# ---- venue data helpers ----

def test_first_buy_is_the_earliest_buy_of_that_outcome_inside_the_window():
    tr = [dict(side="BUY", outcome_index=0, timestamp=1000, price=0.4), dict(side="SELL", outcome_index=0, timestamp=1100, price=0.9),
          dict(side="BUY", outcome_index=1, timestamp=1050, price=0.6), dict(side="BUY", outcome_index=0, timestamp=1200, price=0.5),
          dict(side="BUY", outcome_index=0, timestamp=900, price=0.1)]
    assert V.first_buy(tr, 0, 1000, 500, 5000)["price"] == 0.4
    assert V.first_buy(tr, 0, 1001, 500, 5000)["price"] == 0.5            # never a print before the flag
    assert V.first_buy(tr, 0, 1001, 100, 5000) is None                     # outside the window
    assert V.first_buy(tr, 0, 1001, 500, 1100) is None                     # nothing at/after expiry
    assert V.first_buy(tr, 1, 1000, 500, 5000)["price"] == 0.6


def candle(end, ya, yb):
    return {"end_period_ts": end, "yes_ask": {"close_dollars": ya}, "yes_bid": {"close_dollars": yb}}


def test_ask_at_yes_no_and_historical_keys():
    cs = [candle(100, "0.30", "0.20"), candle(200, "0.40", "0.35")]
    assert V.ask_at(cs, 150, 100, "yes") == (200, 0.40, "kalshi_ask_close")
    assert V.ask_at(cs, 150, 100, "no") == (200, pytest.approx(0.65), "kalshi_ask_close")
    assert V.ask_at(cs, 150, 10, "yes") is None                             # first candle ending >= flag is too late
    hist = [{"end_period_ts": 200, "yes_ask": {"close": "0.4"}, "yes_bid": {"close": "0.35"}}]
    assert V.ask_at(hist, 150, 100, "yes")[1] == 0.4


def test_ask_at_skips_unquoted_sides():
    assert V.ask_at([candle(200, "1.0000", "0.0000")], 100, 200, "yes") is None   # ask 1.00 is no quote
    assert V.ask_at([candle(200, "0.50", "0.0000")], 100, 200, "no") is None      # no bid for yes: No cost unknown
    assert V.ask_at([candle(200, None, "0.40")], 100, 200, "yes") is None


def test_fees():
    assert V.pm_fee("crypto", 0.5, True) == pytest.approx(0.07 * 0.25)
    assert V.pm_fee("crypto", 0.5, False) == 0.0
    assert 0 < V.kalshi_fee(0.5)[0] <= 0.02


def test_event_markets_falls_back_to_historical():
    calls = []

    def get(url, params, **kw):
        calls.append(url)
        if url.endswith("/historical/markets"):
            return {"markets": [{"ticker": "T", "result": "yes"}, {"ticker": "U", "result": ""}]}
        return {"markets": []}

    assert [m["ticker"] for m in V.kalshi_event_markets("KXHIGHNY-26MAR05", get)] == ["T"]
    assert calls[0].endswith("/markets") and calls[1].endswith("/historical/markets")


def test_event_ticker():
    assert B.event_ticker("KXHIGHNY", datetime.date(2026, 3, 5)) == "KXHIGHNY-26MAR05"


# ---- crypto rows ----

def ladder_market(strike=60000, yes_won=True):
    end = ts(2026, 11, 20, 12)
    return dict(question=f"Will the price of Bitcoin be above ${strike:,} on November 20?", description=DESC,
                endDate=datetime.datetime.fromtimestamp(end, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                outcomes='["Yes", "No"]', outcomePrices='["1", "0"]' if yes_won else '["0", "1"]', conditionId="0xabc",
                feesEnabled=True), end


def flat_candles(t_end, price=60000.0, wiggle=0.001):
    c = {}
    for k, t in enumerate(range((t_end - 8 * 86400) // 300 * 300, t_end + 3600, 300)):
        c[t] = price * (1 + wiggle * (1 if (t // 300) % 2 else -1))
    return c


def test_crypto_rows_use_only_prices_and_candles_available_at_buy_time():
    m, end = ladder_market(61000, yes_won=False)
    exp = end + 60
    flag = exp - 60 - 6 * 3600
    trades = [dict(side="BUY", outcome_index=0, timestamp=flag + 120, price=0.30, size=5.0),
              dict(side="BUY", outcome_index=1, timestamp=flag + 200, price=0.72, size=5.0),
              dict(side="BUY", outcome_index=0, timestamp=flag - 500, price=0.99, size=1.0)]       # before the flag: ignored
    c5 = flat_candles(exp)
    rows = B.crypto_rows_for_market(m, "slug", trades, c5, hours=(6,))
    assert {r["side"] for r in rows} == {"yes", "no"}
    y = next(r for r in rows if r["side"] == "yes")
    n = next(r for r in rows if r["side"] == "no")
    assert y["price"] == 0.30 and y["buy_ts"] == flag + 120 and y["won"] is False and n["won"] is True
    assert y["fee"] == pytest.approx(0.07 * 0.3 * 0.7)
    assert y["fair"]["lognormal"] + n["fair"]["lognormal"] == pytest.approx(1.0)
    assert y["event"] == "crypto:2026-11-20"
    # poison every candle that closes after the buy time: the row must not change
    poisoned = {t: (v * 5 if t + 300 > y["buy_ts"] else v) for t, v in c5.items()}
    again = B.crypto_rows_for_market(m, "slug", trades, poisoned, hours=(6,))
    y2 = next(r for r in again if r["side"] == "yes")
    assert y2["fair"] == y["fair"] and y2["spot"] == y["spot"] and y2["sigma"] == y["sigma"]


def test_crypto_rows_skip_unresolved_or_unparseable():
    m, end = ladder_market()
    c5 = flat_candles(end + 60)
    tr = [dict(side="BUY", outcome_index=0, timestamp=end - 6 * 3600 + 100, price=0.5, size=1)]
    assert B.crypto_rows_for_market(dict(m, outcomePrices='["0.6", "0.4"]'), "s", tr, c5, hours=(6,)) == []
    assert B.crypto_rows_for_market(dict(m, question="Bitcoin Up or Down on November 20?"), "s", tr, c5, hours=(6,)) == []
    assert B.crypto_rows_for_market(m, "s", tr, {}, hours=(6,)) == []                  # no spot data


def test_within_for_caps_at_one_hour():
    assert B.within_for(1) == 900 and B.within_for(24) == 3600


# ---- weather rows ----

def test_weather_rows_take_forecast_issued_before_the_buy_and_real_asks():
    close = ts(2026, 5, 2, 0, 0, tz=datetime.timezone.utc) - 60
    m = dict(ticker="KXHIGHNY-26MAY01-B64.5", event_ticker="KXHIGHNY-26MAY01", close_time="2026-05-01T23:59:00Z", result="yes",
             expiration_value="64.00", strike_type="between", floor_strike=64, cap_strike=65)
    cl = V._ts(m["close_time"])
    flag = cl - 28 * 3600
    candles = [candle(flag + 600, "0.40", "0.35"), candle(cl - 2 * 3600, "0.9", "0.8")]
    seen = []

    def cycles(t):
        seen.append(t)
        issued = t - 3 * 3600
        return {"KNYC": {"txn": [[int(datetime.datetime(2026, 5, 2, tzinfo=datetime.timezone.utc).timestamp()), 63, 2]]}, "_issued": issued}, issued

    rows = B.weather_rows_for_market("KXHIGHNY", m, candles, cycles, hours=(28,))
    assert {r["side"] for r in rows} == {"yes", "no"}
    y = next(r for r in rows if r["side"] == "yes")
    assert y["price"] == 0.40 and y["won"] is True and y["forecast"] == 63.0 and y["obs"] == 64.0
    assert (y["lo"], y["hi"]) == (64, 65) and y["issued"] < y["buy_ts"]
    assert y["lead_h"] == pytest.approx((cl - y["issued"]) / 3600)
    assert y["fee"] > 0 and y["kind"] == "kalshi_ask_close"
    assert all(t == flag + 600 for t in seen)                                         # cycle looked up at the buy time


def test_weather_rows_skip_without_forecast_or_result():
    m = dict(ticker="X", event_ticker="KXHIGHNY-26MAY01", close_time="2026-05-01T23:59:00Z", result="yes",
             expiration_value="64.00", strike_type="greater", floor_strike=60)
    cl = V._ts(m["close_time"])
    cs = [candle(cl - 20 * 3600, "0.4", "0.3")]
    assert B.weather_rows_for_market("KXHIGHNY", m, cs, lambda t: None, hours=(28, 16)) == []
    assert B.weather_rows_for_market("KXHIGHNY", dict(m, result=""), cs, lambda t: ({}, t), hours=(28,)) == []
    assert B.weather_rows_for_market("KXHIGHNY", dict(m, expiration_value=""), cs, lambda t: ({}, t), hours=(28,)) == []
