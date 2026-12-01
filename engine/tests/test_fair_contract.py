from engine.fair.contract import BuyPrice, edge


def test_edge_subtracts_price_and_fee():
    b = BuyPrice(venue="kalshi", market_id="X", token="yes", ts=0, price=0.60, fee=0.02, kind="kalshi_ask_close")
    assert abs(edge(0.70, b) - 0.08) < 1e-9
