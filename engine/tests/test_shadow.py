"""T-mdl2b: the shadow ledger (engine/shadow.py) and the crypto estimator (engine/est_crypto.py)."""
import json
import math

import pytest

from engine import est_crypto as ec
from engine import scan, shadow
from engine.config import Config
from pipeline.common import jl_read, parse_ts

NOON = "closing at 12:00 in the ET timezone (noon) on the date specified in the title"


# ---- parsing ----

@pytest.mark.parametrize("q,kind,lo,hi", [
    ("Will the price of Bitcoin be above $68,000 on November 20?", "above", 68000, 68000),
    ("Will the price of Bitcoin be greater than $78,000 on November 20?", "above", 78000, 78000),
    ("Will the price of Bitcoin be less than $60,000 on November 20?", "below", 60000, 60000),
    ("Will the price of Bitcoin be between $60,000 and $62,000 on November 20?", "between", 60000, 62000),
    ("Will the price of XRP be between $1.30 and $1.40 on November 20?", "between", 1.3, 1.4),
    ("Will the price of Ethereum be above $2.1k on November 20?", "above", 2100, 2100),
])
def test_parse_daily_ladders(q, kind, lo, hi):
    spec, why = ec.parse(q, NOON, parse_ts("2026-11-20T17:00:00Z"))
    assert why is None and spec["kind"] == kind and spec["lo"] == pytest.approx(lo) and spec["hi"] == pytest.approx(hi)
    assert spec["expiry"] == parse_ts("2026-11-20T17:00:00Z")   # noon EST


def test_parse_expiry_follows_daylight_saving_and_the_question_clock():
    spec, _ = ec.parse("Will the price of Solana be above $95 on October 30?", NOON, parse_ts("2026-10-30T16:00:00Z"))
    assert spec["sym"] == "SOL" and spec["expiry"] == parse_ts("2026-10-30T16:00:00Z")   # noon EDT
    spec, _ = ec.parse("Bitcoin above 62,400 on December 1, 3PM ET?", "1 hour candle", parse_ts("2026-12-01T20:00:00Z"))
    assert spec == dict(sym="BTC", kind="above", lo=62400, hi=62400, expiry=parse_ts("2026-12-01T20:00:00Z"))


@pytest.mark.parametrize("q,desc,why", [
    ("Will Bitcoin reach $78,000 November 16-22?", "", "touch"),
    ("Will Bitcoin dip to $62,000 November 16-22?", "", "touch"),
    ("Bitcoin Up or Down - November 17, 12:00PM-12:05PM ET", "", "up_or_down"),
    ("Will Bitcoin dominance be greater than 62.00% on November 20?", NOON, "no_template"),
    ("Will NVIDIA (NVDA) finish week of November 16 above $190?", "", "no_template"),
    ("Will the price of Bitcoin be above $68,000 on November 20?", "no time here", "expiry"),
    ("Will the price of Bitcoin be above $68,000 on November 23?", NOON, "expiry"),   # 3 days from endDate
    ("Will the price of Unobtainium be above $5 on November 20?", NOON, "asset"),
])
def test_parse_skips_what_it_cannot_price(q, desc, why):
    assert ec.parse(q, desc, parse_ts("2026-11-20T17:00:00Z")) == (None, why)


# ---- probability math ----

def test_lognormal_known_value_and_identities():
    assert ec.p_above(100, 110, 0.5, 1.0) == pytest.approx(0.32975, abs=1e-4)
    assert ec.p_above(100, 100, 0.5, 1.0) < 0.5                      # zero drift in price: median below spot
    spec = dict(kind="above", lo=100, hi=100, expiry=3600 * 24 * 365)
    below = dict(spec, kind="below")
    assert ec.prob(spec, 100, 0.6, 0) + ec.prob(below, 100, 0.6, 0) == pytest.approx(1)
    a = ec.prob(dict(spec, lo=90), 100, 0.6, 0) - ec.prob(dict(spec, lo=110), 100, 0.6, 0)
    assert ec.prob(dict(spec, kind="between", lo=90, hi=110), 100, 0.6, 0) == pytest.approx(a)
    ps = [ec.p_above(100, k, 0.6, 0.01) for k in (90, 95, 100, 105, 110)]
    assert ps == sorted(ps, reverse=True)
    assert ec.p_above(100, 99, 0.6, 0) == 1.0 and ec.prob(spec, 100, 0.6, spec["expiry"] + 1) == 0.0


def test_realized_vol():
    assert ec.realized_vol([100 * 1.001 ** i for i in range(50)]) == pytest.approx(0, abs=1e-9)
    closes = [100 * (1.01 if i % 2 else 1.0) for i in range(169)]
    r = math.log(1.01)
    sd = math.sqrt(sum((x - 0) ** 2 for x in [r, -r] * 84) / 167)    # mean 0 over 168 returns
    assert ec.realized_vol(closes) == pytest.approx(sd * math.sqrt(8760), rel=1e-3)
    assert ec.realized_vol([100, 101]) is None


def test_spot_vol_falls_back_to_kraken():
    now = parse_ts("2026-12-01T19:30:00Z")
    hour = int(now // 3600) * 3600
    calls = []

    def get(url, **p):
        calls.append(url)
        if "coinbase" in url:
            raise RuntimeError("down")
        if "Ticker" in url:
            return {"result": {"XXBTZUSD": {"c": ["60000.0", "1"]}}}
        rows = [[hour - (170 - i) * 3600, "0", "0", "0", str(60000 * (1.002 if i % 2 else 1)), "0", "0", 1]
                for i in range(171)]
        return {"result": {"XXBTZUSD": rows, "last": 0}}

    spot, sigma, src = ec.spot_vol("BTC", now, get=get, log=lambda *a: None)
    assert (spot, src) == (60000.0, "kraken") and sigma > 0
    assert any("coinbase" in u for u in calls)


def test_coinbase_vol_uses_closed_hours_only():
    now = parse_ts("2026-12-01T19:30:00Z")
    hour = int(now // 3600) * 3600
    seen = {}

    def get(url, **p):
        if url.endswith("ticker"):
            return {"price": "100"}
        seen.update(p)
        return [[hour - k * 3600, 0, 0, 0, 100 * (1.01 if k % 2 else 1), 0] for k in range(0, 172)]   # newest first

    spot, sigma = ec.coinbase_spot_vol("BTC", now, get=get)
    assert spot == 100.0 and sigma > 0
    assert seen["end"] == "2026-12-01T18:00:00Z"   # the 18:00 candle closes at 19:00 <= now; 19:00 is still open


# ---- the shadow ledger ----

NOW = parse_ts("2026-11-19T17:00:00Z")


def market(i, q, bid, ask, end="2026-11-20T17:00:00Z", **kw):
    return dict(id=str(i), question=q, description=NOON, endDate=end, outcomes='["Yes","No"]',
                clobTokenIds=json.dumps([f"y{i}", f"n{i}"]), bestBid=str(bid), bestAsk=str(ask), **kw)


EV = dict(id="ev1", title="Bitcoin above ___ on November 20?")


def cfg(tmp_path, **kw):
    return Config(data_dir=str(tmp_path / "data"), output_dir=str(tmp_path / "out"), flag_min_edge=0.02,
                  shadow=dict(min_edge=0.02), **kw)


def fake_crypto(p_by_id):
    def fn(live, now, log):
        return [dict(id=str(m["id"]), p=p_by_id[str(m["id"])], cluster="crypto:2026-11-20", spot=1.0, sigma=0.5,
                     src="test") for e, m, c, n in live if str(m["id"]) in p_by_id], {"touch": 1}
    return fn


def test_run_logs_picks_once_and_estimates_per_horizon(tmp_path):
    c = cfg(tmp_path)
    ms = [market(1, "Will the price of Bitcoin be above $68,000 on November 20?", 0.40, 0.42),
          market(2, "Will the price of Bitcoin be above $70,000 on November 20?", 0.20, 0.22),
          market(3, "Started game", 0.5, 0.52, gameStartTime="2026-11-19T16:00:00Z")]
    opened = [(EV, m, "crypto", "bitcoin", []) for m in ms]
    est = {"crypto": fake_crypto({"1": 0.50, "2": 0.10, "3": 0.9})}
    assert shadow.run(c, opened, [], NOW, log=lambda *a: None, estimators=est) == 2
    picks = jl_read(c.path("output", "shadow_ledger.jsonl"))
    by = {(p["id"], p["side_index"]): p for p in picks}
    assert set(by) == {("1", 0), ("2", 1)}                   # market 3 is in progress: skipped
    p = by[("1", 0)]
    assert p["ask"] == 0.42 and p["mid"] == 0.41 and p["win_prob"] == 0.5 and p["est"] == "crypto"
    assert p["edge"] == round(0.5 - 0.42 - p["fee"], 4) and p["band"] == "5-10" and p["token"] == "y1"
    assert by[("2", 1)]["ask"] == 0.8 and by[("2", 1)]["token"] == "n2" and by[("2", 1)]["cluster"] == "crypto:2026-11-20"
    # the next scan adds no duplicate picks; a new horizon adds an estimate row
    shadow.run(c, opened, [], NOW + 120, log=lambda *a: None, estimators=est)
    assert len(jl_read(c.path("output", "shadow_ledger.jsonl"))) == 2
    ests = jl_read(str(tmp_path / "data" / "shadow" / "estimates.jsonl"))
    assert sorted((e["id"], e["h"]) for e in ests) == [("1", 24), ("2", 24)]
    shadow.run(c, opened, [], NOW + 18 * 3600, log=lambda *a: None, estimators=est)
    ests = jl_read(str(tmp_path / "data" / "shadow" / "estimates.jsonl"))
    assert sorted((e["id"], e["h"]) for e in ests) == [("1", 6), ("1", 24), ("2", 6), ("2", 24)]


def test_model_shadow_logs_the_raw_superset(tmp_path):
    c = cfg(tmp_path)
    m = market(5, "A vs B", 0.60, 0.62)
    rows = [dict(id="5", sides=[dict(side_index=0, win_prob=0.70, model_level="nmt"),
                                dict(side_index=1, win_prob=0.30, model_level="nmt")])]
    shadow.run(c, [(EV, m, "sports", "soccer", [])], rows, NOW, log=lambda *a: None, estimators={})
    (p,) = jl_read(c.path("output", "shadow_ledger.jsonl"))
    assert (p["est"], p["side_index"], p["win_prob"], p["cluster"], p["model_level"]) == ("model", 0, 0.7, "ev:ev1", "nmt")


def test_run_never_raises_and_is_off_without_config(tmp_path):
    c = cfg(tmp_path)
    boom = {"crypto": lambda live, now, log: 1 / 0}
    logs = []
    assert shadow.run(c, [(EV, market(1, "x", 0.4, 0.42), "crypto", "b", [])], [], NOW, logs.append, boom) == 0
    assert any("shadow: skipped" in x for x in logs)
    off = Config(data_dir=str(tmp_path / "d2"), output_dir=str(tmp_path / "o2"))
    assert shadow.run(off, [], [], NOW) == 0


def test_grade_and_summary(tmp_path):
    c = cfg(tmp_path)
    ms = [market(i, f"m{i}", 0.40, 0.42) for i in range(1, 5)]
    opened = [(dict(EV, id=f"ev{i}"), m, "crypto", "bitcoin", []) for i, m in enumerate(ms)]
    shadow.run(c, opened, [], NOW, lambda *a: None, {"crypto": fake_crypto({"1": .5, "2": .5, "3": .5, "4": .3})})
    yes = {"1": 1, "2": 1, "3": 0, "4": 0}
    gm = lambda mid: dict(id=mid, closed=True, outcomePrices=json.dumps(["1", "0"] if yes[mid] else ["0", "1"]),  # noqa: E731
                          endDate="2026-11-20T17:00:00Z")
    s = shadow.grade(c, log=lambda *a: None, now=NOW + 2 * 86400, get_market=gm, get_history=lambda t: [])
    cr = s["estimators"]["crypto"]
    a = cr["bands"]["all"]
    assert a["graded"] == 4 and a["clusters"] == 1
    assert sum(cr["bands"][b].get("graded", 0) for _, _, b in shadow.BANDS) == 4
    fee = taker_fee_crypto(0.42)
    exp = (1 - 0.42 - fee) * 2 + (0 - 0.42 - fee) + (1 - 0.60 - taker_fee_crypto(0.60))
    assert a["realized"] == pytest.approx(100 * exp / 4, abs=0.02)
    cal = cr["calibration"]
    assert cal["n"] == 4 and cal["brier_mkt"] == pytest.approx(((0.41 - 1) ** 2 * 2 + 0.41 ** 2 * 2) / 4, abs=1e-4)
    assert cr["graduation"]["passes"] is False and cr["graduation"]["checks"]["picks"] is False
    on_disk = json.load(open(c.path("output", "shadow_summary.json")))
    assert on_disk["estimators"]["crypto"]["bands"]["all"]["graded"] == 4


def taker_fee_crypto(p):
    from pipeline.common import taker_fee
    return round(taker_fee("crypto", p), 4)


def test_shrink_and_graduation():
    rows = [dict(win_prob=0.80, mid=0.70, ask=0.71, fee=0.0, edge=0.09),     # gap 10: band 10-15
            dict(win_prob=0.75, mid=0.70, ask=0.70, fee=0.0, edge=0.05)]     # gap 5: band 5-10
    out = shadow.shrink(rows, {"5-10": 0.5, "10-15": 0.3}, 0.02)
    assert [r["win_prob"] for r in out] == [0.73, 0.725] and [r["edge"] for r in out] == [0.02, 0.025]
    assert shadow.shrink(rows, shadow.DEFAULT_K, 0.02) == []
    day = 86400
    good = dict(graded=250, realized=1.0, t=2.5, first_at=0, last_at=30 * day)
    bands = {b: dict(graded=50, realized=0.5) for _, _, b in shadow.BANDS}
    assert shadow.graduation(dict(bands, all=good))["passes"] is True
    assert shadow.graduation(dict(bands, all=dict(good, last_at=10 * day)))["checks"]["days"] is False
    bands["15+"] = dict(graded=5, realized=-3.0)
    assert shadow.graduation(dict(bands, all=good))["checks"]["every_band"] is False


def test_clustered_t_matches_the_backtest():
    import numpy as np
    from engine.backtest import clustered_t
    pnl = [0.1, -0.2, 0.3, 0.05, -0.1, 0.2]
    cl = ["a", "a", "b", "c", "c", "c"]
    assert shadow.clustered_t(pnl, cl) == pytest.approx(clustered_t(np.array(pnl), np.array([0, 0, 1, 2, 2, 2])))


class _Model:
    vocab = dict(cat=[], niche=[], mt=[])
    hl = 60


def test_scan_outputs_are_identical_with_the_shadow_on(tmp_path, monkeypatch):
    ms = [dict(market(1, "Will the price of Bitcoin be above $68,000 on November 20?", 0.40, 0.42), acceptingOrders=True)]
    monkeypatch.setattr(scan.Model, "from_json", classmethod(lambda cls, c, d: _Model()))
    monkeypatch.setattr(scan, "fetch_open", lambda c, log: [(EV, m, "crypto", "bitcoin", []) for m in ms])
    monkeypatch.setattr(scan, "attach_us", lambda rows, log, fetch=None: dict(ok=False, markets=0, matched=0))
    monkeypatch.setattr(shadow, "_crypto", fake_crypto({"1": 0.6}))
    monkeypatch.setattr(scan.time, "time", lambda: NOW)
    outs = {}
    for on in (False, True):
        c = Config(data_dir=str(tmp_path / f"d{on}"), output_dir=str(tmp_path / f"o{on}"), instance="t",
                   platform="polymarket", flag_min_edge=0.02, price_min=0.05, price_max=0.95, edge_tier={},
                   **({"shadow": {"min_edge": 0.02}} if on else {}))
        json.dump({}, open(c.path("output", "model.json"), "w"))
        scan.run(c, log=lambda *a: None)
        outs[on] = {n: open(c.path("output", n)).read() for n in ("markets.json", "flags.json", "events.json")}
    assert outs[True] == outs[False]
    assert [p["id"] for p in jl_read(str(tmp_path / "oTrue" / "shadow_ledger.jsonl"))] == ["1"]
