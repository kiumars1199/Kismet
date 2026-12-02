import math

from engine.fair.contract import BuyPrice, FairPoint, OddsSnapshot
from engine.honest_backtest import core
from engine.honest_backtest.core import Pick, eligible, edge_band, fair_points, find_pick, payout_band, report, split, stats

H = 3600
START = 100 * H


def fp(ts, closing=False, prob=0.60):
    return FairPoint(source="football-data", method="shin", event_key="e", market="moneyline", line=None, side="home", prob=prob,
                     ts=ts, detail={"closing": closing})


def bp(ts, price, fee=0.0):
    return BuyPrice(venue="kalshi", market_id="M", token="yes", ts=ts, price=price, fee=fee, kind="kalshi_ask_close")


def test_fair_points_from_snapshot():
    s = OddsSnapshot(source="football-data", book="pinnacle", sport="soccer", event_key="e", home="a", away="b", start_ts=START,
                     market="moneyline", line=None, outcomes=("home", "draw", "away"), decimal_odds=(2.0, 3.5, 4.0), ts=10)
    f = fair_points(s)
    assert math.isclose(sum(x.prob for x in f.values()), 1.0, abs_tol=1e-9) and f["home"].ts == 10


def test_buy_before_snapshot_is_not_paired():
    f = fp(50 * H)
    assert not eligible(f, bp(49 * H, 0.5), START, "collect")
    assert eligible(f, bp(50 * H, 0.5), START, "collect")


def test_staleness_cap():
    f = fp(10 * H)
    assert eligible(f, bp(10 * H + core.STALE_CAP_S, 0.5), START, "collect")
    assert not eligible(f, bp(10 * H + core.STALE_CAP_S + 1, 0.5), START, "collect")


def test_nothing_after_scheduled_start():
    f = fp(50 * H)
    assert not eligible(f, bp(START + 1, 0.5), START, "collect")
    assert eligible(f, bp(START, 0.5), START, "collect")


def test_closing_fair_never_pairs_with_early_buys():
    c = fp(START, closing=True)
    assert not eligible(c, bp(START - 16 * 60, 0.5), START, "closing")
    assert eligible(c, bp(START - 15 * 60, 0.5), START, "closing")
    assert not eligible(c, bp(START - 60, 0.5), START, "collect")          # never a buy-time snapshot
    assert not eligible(fp(50 * H), bp(START - 60, 0.5), START, "closing")  # a collection fair is not a closing fair


def test_first_flag_after_fee_and_no_buyable_price_means_no_pick():
    f = fp(10 * H, prob=0.60)
    buys = [bp(11 * H, 0.59, 0.01), bp(12 * H, 0.55, 0.01), bp(13 * H, 0.50, 0.01)]
    p = find_pick(0.60, f, buys, [], START, "collect", sport="soccer", league="E0", event_key="e", market_id="M", side="yes", won=1)
    assert p.buy_ts == 12 * H and math.isclose(p.edge, 0.04)
    assert find_pick(0.60, f, [], [], START, "collect", sport="soccer", league="E0", event_key="e", market_id="M", side="yes", won=1) is None


def test_bands():
    assert payout_band(0.8) == "1.1-1.5x" and payout_band(0.5) == "1.5-3x" and payout_band(0.25) == "3-5x" and payout_band(0.1) == "5x+"
    assert payout_band(0.95) is None
    assert edge_band(0.02) == "2-5" and edge_band(0.05) == "5-10" and edge_band(0.12) == "10+" and edge_band(0.01) is None


def mk(ev, start, won, price=0.5):
    return Pick(sport="soccer", league="E0", event_key=ev, market_id=ev, side="yes", start_ts=start, buy_ts=start - H, fair=price + 0.05,
                price=price, fee=0.0, edge=0.05, won=won)


def test_split_embargo_and_oos_fraction():
    d = 86400
    ps = [mk(f"e{i}", i * d, 1) for i in range(0, 101)]
    ins, oos, cut = split(ps)
    assert cut == 75 * d
    assert min(p.start_ts for p in oos) == 75 * d
    assert max(p.start_ts for p in ins) < 68 * d            # 7-day embargo before the cutoff


def test_stats_cluster_by_event():
    # 10 picks in one event all lose together: the clustered t must be far weaker than 10 independent bets
    one = [mk("same", 0, 0) for _ in range(10)] + [mk(f"x{i}", 0, 1) for i in range(10)]
    many = [mk(f"y{i}", 0, 0) for i in range(10)] + [mk(f"z{i}", 0, 1) for i in range(10)]
    assert stats(one)["events"] == 11 and stats(many)["events"] == 20
    lose_one = [mk("same", 0, 0) for _ in range(8)] + [mk(f"w{i}", 0, 1) for i in range(12)]
    lose_many = [mk(f"y{i}", 0, 0) for i in range(8)] + [mk(f"z{i}", 0, 1) for i in range(12)]
    assert stats(lose_one)["t"] < stats(lose_many)["t"]


def test_gate1_needs_100_t2_positive_out_of_sample():
    good = {"picks": 100, "t": 2.0, "pts": 1.0}
    assert core.passes_gate1(good)
    assert not core.passes_gate1({**good, "picks": 99})
    assert not core.passes_gate1({**good, "t": 1.99})
    assert not core.passes_gate1({**good, "pts": -0.1})
    assert not core.passes_gate1({"picks": 0, "t": None, "pts": None})


def test_report_counts_cells_and_requires_oos():
    d = 86400
    ps = [mk(f"e{i}", i * d, i % 2) for i in range(0, 200)]
    r = report(ps)
    assert r["cells_defined"] == 12 and r["cells_tested"] == 1
    assert r["gate1_passing"] == []
