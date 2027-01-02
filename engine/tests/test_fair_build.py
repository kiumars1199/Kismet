import dataclasses

import pytest

from engine.fair import build
from engine.fair.contract import Match, OddsSnapshot

T0 = 1_800_000_000


def snap(book="pinnacle", ts=T0 - 600, **kw):
    base = dict(source="oddspapi", book=book, sport="soccer", event_key="e1", home="A", away="B", start_ts=T0 + 7200,
                market="moneyline", line=None, outcomes=("home", "draw", "away"), decimal_odds=(2.0, 3.4, 4.2), ts=ts)
    base.update(kw)
    return OddsSnapshot(**base)


def match(side, token="yes", market="moneyline", line=None, mid="K1", event="e1", venue="kalshi", conf=1.0):
    return Match(venue, mid, token, event, market, line, side, conf, None)


def test_rows_carry_fair_prob_source_method_time_and_books():
    out = build.build([snap(), snap(book="betfair-ex", ts=T0 - 7200, decimal_odds=(2.05, 3.5, 4.0))],
                      [match("home"), match("not:home", "no")], now=T0)
    rows = {r["token"]: r for r in out["rows"]}
    yes, no = rows["yes"], rows["no"]
    assert yes["source"] == "oddspapi" and yes["method"] == "shin" and yes["book"] == "pinnacle"   # the sharp book is used
    assert yes["books"] == ["betfair-ex", "pinnacle"] and yes["snapshot_ts"] == T0 - 600 and yes["stale_s"] == 600
    assert yes["fair_prob"] == pytest.approx(0.48802, abs=1e-4)
    assert no["fair_prob"] == pytest.approx(1 - yes["fair_prob"], abs=1e-9)
    assert yes["agree"] is True and "power_prob" in yes and 0 < yes["z"] < 0.1
    assert out["generated_at"] == T0 and out["counts"]["rows"] == 2


def test_two_way_sides_and_spread_line_lookup():
    s = snap(market="spread", line=-1.5, outcomes=("home", "away"), decimal_odds=(2.1, 1.8))
    out = build.build([s], [match("away", market="spread", line=-1.5, mid="K2")], now=T0)
    assert out["rows"][0]["fair_prob"] == pytest.approx(1.8 ** -1 / (1.8 ** -1 + 2.1 ** -1) , abs=0.02)
    assert out["rows"][0]["line"] == -1.5


def test_stale_closing_and_unmatched_are_dropped_and_counted():
    old = snap(ts=T0 - 3 * 86400)
    closing = snap(closing=True)
    un = Match("kalshi", "K9", None, None, None, None, None, 0.0, "no_odds_event")
    out = build.build([old], [match("home")], now=T0)
    assert out["rows"] == [] and out["counts"]["stale"] == 1
    out = build.build([closing], [match("home")], now=T0)
    assert out["rows"] == [] and out["counts"]["no_snapshot"] == 1
    out = build.build([snap()], [un], now=T0)
    assert out["rows"] == [] and out["counts"]["unmatched"] == 1


def test_started_games_are_dropped():
    out = build.build([snap(start_ts=T0 - 60)], [match("home")], now=T0)
    assert out["rows"] == [] and out["counts"]["started"] == 1


def test_json_serialisable_and_atomic_write(tmp_path):
    import json
    out = build.build([snap()], [match("home")], now=T0)
    p = tmp_path / "fair.json"
    build.write(out, p)
    assert json.loads(p.read_text())["rows"][0]["market_id"] == "K1"
