import os
from collections import Counter
from datetime import datetime, timezone

from engine.honest_backtest import core, footballdata, run

CSV = """Div,Date,Time,HomeTeam,AwayTeam,FTR,PSH,PSD,PSA,PSCH,PSCD,PSCA
E0,16/08/2025,15:00,Man United,Arsenal,A,3.1,3.5,2.3,3.0,3.6,2.35
"""
START = int(datetime(2025, 8, 16, 14, tzinfo=timezone.utc).timestamp())


def market(tick, label, result):
    return {"ticker": tick, "event_ticker": "KXEPLGAME-25AUG16MUNARS", "yes_sub_title": label, "result": result,
            "rules_primary": f"If {label} wins the Manchester United vs Arsenal professional EPL soccer game"}


class Fake:
    def __init__(self):
        self.snap = footballdata.snapshot_ts(START)

    def get_json(self, url, params=None):
        if url.endswith("/series/KXEPLGAME"):
            return {"series": {"fee_type": "quadratic", "fee_multiplier": 1}}
        if url.endswith("/historical/markets"):
            return {"markets": [market("A", "Manchester United", "no"), market("B", "Arsenal", "yes"), market("C", "Tie", "no")]}
        if url.endswith("/markets"):
            return {"markets": []}
        if url.endswith("/candlesticks"):
            t = self.snap + 3600
            # Arsenal yes ask is cheap (0.35) vs Pinnacle fair ~0.42; a candle after the start must be ignored
            ask = {"A": "0.40", "B": "0.35", "C": "0.30"}[url.split("/markets/")[1].split("/")[0]]
            bid = "0.20"
            c = lambda ts, a: {"end_period_ts": ts, "yes_ask": {"close": a, "high": a}, "yes_bid": {"close": bid, "low": bid}}
            return {"candlesticks": [c(t, ask), c(START + 3600, "0.01")]}
        raise AssertionError(url)


def test_run_league_end_to_end(tmp_path):
    d = tmp_path / "footballdata"
    d.mkdir()
    for s in run.SEASONS:
        (d / f"{s}_E0.csv").write_text(CSV if s == "2526" else CSV.split("\n")[0] + "\n")
    cov = Counter()
    picks = run.run_league(Fake(), "E0", "KXEPLGAME", str(tmp_path), cov=cov, log=lambda *_: None)
    assert cov["events_matched"] == 1 and cov["markets_matched"] == 3 and cov["markets_with_buyable_price"] == 3
    assert all(p.buy_ts <= START for p in picks)                # the post-start 0.01 ask is never used
    arsenal = [p for p in picks if p.market_id == "B" and p.side == "yes"]
    assert arsenal and arsenal[0].won == 1 and arsenal[0].price == 0.35
    assert all(p.edge >= core.MIN_EDGE for p in picks)
