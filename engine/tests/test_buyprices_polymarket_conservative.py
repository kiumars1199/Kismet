from pipeline.buyprices import polymarket as pm


def row(ts, price, size=10):
    return {"side": "BUY", "token_id": "T", "condition_id": "C", "price": price, "timestamp": ts, "size": size}


def test_conservative_price_ignores_stray_maker_fill():
    rows = [row(1000, 0.01, 1530), row(1002, 0.65), row(1100, 0.66), row(1200, 0.64), row(1000 + 1801, 0.90)]
    m = {"feesEnabled": False}
    raw = pm.buy_prices(rows, m, "T")
    cons = pm.buy_prices(rows, m, "T", conservative=True)
    assert raw[0].price == 0.01                                  # the old, optimistic reading
    assert abs(cons[0].price - 0.645) < 1e-9                     # max(print, median(0.01, 0.65, 0.66, 0.64)); the 0.90 is 31 min out
    assert cons[0].ts == 1000
    assert all(c.price >= r.price for c, r in zip(cons, raw))
    assert cons[-1].price == 0.90                                # last print: nothing after it, own price stands


def test_conservative_never_lowers_a_high_print():
    rows = [row(0, 0.80), row(10, 0.50), row(20, 0.50)]
    assert pm.buy_prices(rows, {"feesEnabled": False}, "T", conservative=True)[0].price == 0.80


def test_conservative_fee_uses_the_conservative_price():
    rows = [row(0, 0.10), row(10, 0.50)]
    m = {"feesEnabled": True, "feeSchedule": {"rate": 0.04, "exponent": 1}}
    c = pm.buy_prices(rows, m, "T", conservative=True)[0]
    assert abs(c.price - 0.30) < 1e-9 and abs(c.fee - 0.04 * 0.3 * 0.7) < 1e-9
