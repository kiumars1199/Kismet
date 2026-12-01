import datetime
import math
import random

import pytest

from engine.estimators import backtest as B

DAY = 86400
T0 = int(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc).timestamp())


def row(i, ts, price=0.5, fee=0.0, won=True, fair=0.6, side="yes", event=None, h=24, **kw):
    r = dict(topic="crypto", venue="polymarket", market_id=f"m{i}", side=side, h=h, buy_ts=ts, price=price, fee=fee, size=1.0,
             kind="pm_buy_trade", expiry=ts + 3600, event=event or f"e{i}", won=won, fair_p=fair,
             fair={"lognormal": fair, "student-t5": fair})
    r.update(kw)
    return r


def test_split_holds_out_last_quarter_with_embargo():
    rows = [row(i, T0 + i * DAY) for i in range(100)]
    cut, dev, oos = B.split(rows)
    assert cut == pytest.approx(T0 + 99 * DAY * 0.75)
    assert min(r["buy_ts"] for r in oos) >= cut
    assert max(r["buy_ts"] for r in dev) < cut - 7 * DAY
    gap = [r for r in rows if cut - 7 * DAY <= r["buy_ts"] < cut]
    assert gap and not set(map(id, gap)) & (set(map(id, dev)) | set(map(id, oos)))


def test_edge_includes_the_markets_own_fee():
    rows = [row(1, T0, price=0.50, fee=0.02, fair=0.55)]          # raw gap 5 pts, after fee 3
    assert len(B.picks_of(rows)) == 1
    assert B.picks_of(rows)[0]["edge"] == pytest.approx(0.03)
    assert B.picks_of([row(1, T0, price=0.50, fee=0.04, fair=0.55)]) == []   # 1 pt after fee: no pick


def test_one_pick_per_market_side_at_the_earliest_qualifying_time():
    rows = [row(1, T0 + 100, price=0.60, fair=0.61, h=24),    # no edge yet
            row(1, T0 + 200, price=0.50, fair=0.60, h=12),    # first qualifying
            row(1, T0 + 300, price=0.40, fair=0.60, h=6),     # later, bigger edge: ignored
            row(1, T0 + 100, price=0.40, fair=0.30, side="no", h=24)]
    pk = B.picks_of(rows)
    assert [(p["side"], p["h"]) for p in pk] == [("yes", 12)]


def test_stats_pnl_and_clustering():
    pk = [dict(won=True, price=0.5, fee=0.0, event="a", edge=0.1), dict(won=False, price=0.5, fee=0.0, event="a", edge=0.1),
          dict(won=True, price=0.5, fee=0.0, event="b", edge=0.1), dict(won=True, price=0.5, fee=0.0, event="c", edge=0.1)]
    s = B.stats(pk)
    assert s["picks"] == 4 and s["events"] == 3
    assert s["pts_per_bet"] == pytest.approx(25.0)             # (+50 -50 +50 +50) / 4
    assert s["win_rate"] == 0.75 and s["t"] > 0
    assert B.stats([]) == {"picks": 0}


def test_cells_band_edges_and_payout():
    mk = lambda price, e: dict(won=True, price=price, fee=0.0, event=str(random.random()), edge=e, payout=1 / price)
    pk = [mk(0.50, 0.03), mk(0.50, 0.05), mk(0.25, 0.12), mk(0.15, 0.07), mk(0.10, 0.2), mk(0.95, 0.03)]
    c = B.cells(pk)
    assert c["1.5-3x | edge 2-5"]["picks"] == 1
    assert c["1.5-3x | edge 5-10"]["picks"] == 1        # edge exactly 5 pts goes to the 5-10 band
    assert c["3-5x | edge 10+"]["picks"] == 1
    assert c["5x+ | edge 5-10"]["picks"] == 1 or c["5x+ | edge 10+"]["picks"] >= 1
    assert c["1.1-1.5x | edge 2-5"]["picks"] == 0        # 0.95 price pays 1.05x: below the lowest band


def test_gate1_needs_picks_t_and_positive():
    assert not B.gate1(dict(picks=99, t=5, pts_per_bet=5))
    assert not B.gate1(dict(picks=100, t=1.9, pts_per_bet=5))
    assert not B.gate1(dict(picks=100, t=3, pts_per_bet=-1))
    assert B.gate1(dict(picks=100, t=2.0, pts_per_bet=0.1))
    assert not B.gate1({"picks": 0})


def test_logloss_and_brier():
    rs = [row(1, T0, fair=0.8, won=True), row(2, T0, fair=0.8, won=False)]
    assert B.brier(rs) == pytest.approx((0.04 + 0.64) / 2)
    assert B.logloss(rs) == pytest.approx((-math.log(0.8) - math.log(0.2)) / 2)


def wrow(i, ts, station="KNYC", fc=60.0, obs=60.0, lo=60, hi=61, price=0.3, won=True, day=None, side="yes"):
    return dict(topic="weather", venue="kalshi", market_id=f"w{i}", side=side, h=28, buy_ts=ts, price=price, fee=0.0, size=None,
                kind="kalshi_ask_close", expiry=ts + 10 * 3600, event=f"weather:{day or i}", won=won, station=station, lo=lo, hi=hi,
                forecast=fc, issued=ts - 4 * 3600, lead_h=14.0, obs=obs, day=str(day or i), obs_ts=ts + 10 * 3600)


def test_weather_walk_forward_only_trains_on_pairs_resolved_before_the_block_minus_embargo():
    rng = random.Random(3)
    rows = []
    for i in range(400):                                   # a day a row, jan 1 .. ; first 300 days well behaved
        ts = T0 + i * DAY
        f = 50 + rng.uniform(-5, 5)
        rows.append(wrow(i, ts, fc=f, obs=f + rng.gauss(0, 2)))
    cut, dev, oos = B.split(rows)
    dev_used, frozen = B.weather_walk_forward(rows, dev, oos, cut)
    assert dev_used and len(dev_used) < len(dev)           # early months lack 150 training pairs and are dropped
    first_block = min(r["buy_ts"] for r in dev_used)
    d = datetime.datetime.fromtimestamp(first_block, datetime.timezone.utc)
    start = int(datetime.datetime(d.year, d.month, 1, tzinfo=datetime.timezone.utc).timestamp())
    assert start - 7 * DAY - T0 >= 150 * DAY - 1           # >= 150 resolved days existed a week before the block
    assert all(0 <= r["fair_p"] <= 1 for r in dev_used + oos)
    # the frozen model uses only pairs resolved before cut - 7 d
    assert frozen.n <= sum(1 for r in rows if r["obs_ts"] <= cut - 7 * DAY)


def test_weather_future_data_cannot_change_past_fair():
    rng = random.Random(5)
    base = []
    for i in range(300):
        f = 50 + rng.uniform(-5, 5)
        base.append(wrow(i, T0 + i * DAY, fc=f, obs=f + rng.gauss(0, 2)))
    poisoned = [dict(r) for r in base] + [wrow(1000 + i, T0 + (300 + i) * DAY, fc=50.0, obs=90.0) for i in range(120)]
    # same early rows scored with and without a wild future: dev fair for the early rows must match
    def early_fair(rows):
        cut, dev, oos = B.split(rows)
        used, _ = B.weather_walk_forward(rows, dev, oos, cut)
        return {r["market_id"]: r["fair_p"] for r in used if r["buy_ts"] < T0 + 250 * DAY}
    a = early_fair([dict(r) for r in base])
    b = early_fair([dict(r) for r in poisoned])
    shared = set(a) & set(b)
    # Early blocks are identical because the poison only enters training for blocks starting 7+ days after it resolves
    early = [k for k in shared if int(k[1:]) < 200]
    assert early and all(a[k] == pytest.approx(b[k]) for k in early)


def test_run_topic_crypto_picks_method_on_dev_only_and_reports_gate():
    rng = random.Random(7)
    rows = []
    for i in range(1200):
        p = rng.uniform(0.2, 0.8)
        won = rng.random() < p
        rows.append(row(i, T0 + (i // 4) * DAY // 2, price=p - 0.05, fee=0.0, won=won, fair=p, event=f"e{i // 6}"))
    rep = B.run_topic("crypto", rows)
    assert rep["method"]["chosen"] in ("lognormal", "student-t5")
    assert rep["out_of_sample"]["all"]["picks"] > 0
    assert set(rep["gate1"]) == set(rep["out_of_sample"]["cells"])
    full = B.run_all({"crypto": rows})
    assert full["cells_tested"] == 12 and "crypto" in full["topics"]
    assert "Out-of-sample" in B.markdown(full)


def test_no_edge_world_does_not_pass_gate1():
    """Truth p; the fair estimate and the price are independent noisy copies of p. Picks select on fair - price, i.e. on
    noise, so realized returns are about zero or worse and Gate 1 must not pass anywhere."""
    rng = random.Random(11)
    rows = []
    for i in range(8000):
        p = rng.uniform(0.1, 0.9)
        price = min(0.97, max(0.03, p + rng.gauss(0, 0.05)))
        fair = min(0.99, max(0.01, p + rng.gauss(0, 0.05)))
        rows.append(row(i, T0 + i * 3600 * 6, price=price, fee=0.0, won=rng.random() < p, fair=fair, event=f"e{i // 8}"))
    rep = B.run_topic("crypto", rows)
    assert rep["out_of_sample"]["all"]["picks"] > 100
    assert not any(rep["gate1"].values())
    assert rep["out_of_sample"]["all"]["pts_per_bet"] < 2.5
