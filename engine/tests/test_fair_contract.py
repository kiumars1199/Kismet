from engine.fair.contract import BuyPrice, edge


def test_edge_subtracts_price_and_fee():
    b = BuyPrice(venue="kalshi", market_id="X", token="yes", ts=0, price=0.60, fee=0.02, kind="kalshi_ask_close")
    assert abs(edge(0.70, b) - 0.08) < 1e-9


def test_validation_and_hash():
    import pytest
    from engine.fair.contract import FairPoint
    fp = FairPoint(source="oddspapi", method="shin", event_key="e", market="moneyline", line=None, side="home",
                   prob=0.5, ts=0, detail={"z": 0.01})
    hash(fp)
    with pytest.raises(ValueError):
        BuyPrice(venue="kalshi", market_id="X", token="yes", ts=0, price=0.5, fee=0.0)   # default kind is pm
    with pytest.raises(ValueError):
        FairPoint(source="oddspapi", method="shin", event_key="e", market="moneyline", line=None, side="h", prob=1.2, ts=0)
