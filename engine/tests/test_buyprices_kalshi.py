import pytest

from pipeline.buyprices import kalshi

C = [
    {"end_period_ts": 1000, "yes_ask": {"open": "0.80", "high": "0.90", "low": "0.70", "close": "0.75"},
     "yes_bid": {"open": "0.10", "high": "0.30", "low": "0.05", "close": "0.20"}},
    {"end_period_ts": 1060, "yes_ask": {"close": None, "high": None}, "yes_bid": {"close": "0.30", "low": "0.30"}},
    {"end_period_ts": 1120, "yes_ask": {"close": "1.0000", "high": "1.0000"}, "yes_bid": {"close": "0.0000", "low": "0.0000"}},
]


def test_yes_uses_ask_close_and_high():
    c = kalshi.buy_prices("T", "yes", C)
    assert [(b.ts, b.price, b.kind) for b in c] == [(1000, 0.75, "kalshi_ask_close")]
    h = kalshi.buy_prices("T", "yes", C, high=True)
    assert h[0].price == 0.90 and h[0].kind == "kalshi_ask_high"


def test_no_is_one_minus_bid():
    c = kalshi.buy_prices("T", "no", C)
    assert [(b.ts, b.price) for b in c] == [(1000, 0.8), (1060, 0.7)]       # 1.0 (bid 0) is not buyable
    h = kalshi.buy_prices("T", "no", C, high=True)
    assert h[0].price == 0.95


def test_fee_comes_from_series_fields():
    a = kalshi.buy_prices("T", "yes", C, "quadratic", 1.0)[0]
    b = kalshi.buy_prices("T", "yes", C, "quadratic", 0.5)[0]
    assert 0 < b.fee < a.fee


def test_candlestick_range_guard():
    with pytest.raises(ValueError):
        kalshi.candlesticks(None, "S", "T", 0, 10 ** 9, 60)
