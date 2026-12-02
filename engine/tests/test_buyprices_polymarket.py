from pipeline.buyprices import polymarket as pm

ROWS = [
    {"side": "SELL", "token_id": "T1", "condition_id": "C", "price": 0.40, "timestamp": 100, "size": 5},
    {"side": "BUY", "token_id": "T1", "condition_id": "C", "price": 0.42, "timestamp": 90, "size": 10},
    {"side": "BUY", "token_id": "T2", "condition_id": "C", "price": 0.58, "timestamp": 95, "size": 3},
    {"side": "BUY", "token_id": "T1", "condition_id": "C", "price": 1.0, "timestamp": 99, "size": 3},
]


def test_only_buy_side_and_token_filter():
    out = pm.buy_prices(ROWS, {"feesEnabled": False}, "T1")
    assert [(b.ts, b.price) for b in out] == [(90, 0.42)]
    assert out[0].kind == "pm_buy_trade" and out[0].fee == 0.0
    assert len(pm.buy_prices(ROWS, {"feesEnabled": False})) == 2


def test_fee_from_market_fields_and_unknown_schedule_dropped():
    m = {"feesEnabled": True, "feeSchedule": {"rate": 0.03, "exponent": 1}}
    assert abs(pm.buy_prices(ROWS, m, "T1")[0].fee - 0.03 * 0.42 * 0.58) < 1e-9
    assert pm.buy_prices(ROWS, {"feesEnabled": True}, "T1") == []


class Fake:
    def __init__(self):
        self.calls = []

    def get_json(self, url, params=None):
        self.calls.append(params)
        if not params.get("cursor"):
            return {"data": [{"timestamp": 200, "side": "BUY"}, {"timestamp": 150, "side": "BUY"}], "pagination": {"has_more": True, "next_cursor": "c"}}
        return {"data": [{"timestamp": 50, "side": "BUY"}], "pagination": {"has_more": False}}


def test_fetch_requests_buy_only_and_filters_window():
    c = Fake()
    rows = pm.fetch_buys(c, "C", since_ts=100, until_ts=180)
    assert [r["timestamp"] for r in rows] == [150]
    assert c.calls[0]["side"] == "BUY" and c.calls[0]["condition"] == "C"
