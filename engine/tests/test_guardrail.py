"""Guardrail (engine/guardrail.py, model-audit §9): in-progress detection, the hidden-bet log, its grading, and the
scan never flagging, tiering or ledgering an in-progress market."""
import json
import os
import time

import pytest

from engine import guardrail, ledger, scan
from engine.config import Config
from engine.tests.test_us_native import StubModel
from pipeline import venue_us
from pipeline.common import jl_read

NOW = 1_800_000_000


def ISO(t):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(t))

SPORTS = [{"slug": "sports"}, {"slug": "soccer"}]


def game(start, **ev):
    e = dict(id="e1", startTime=ISO(start), gameId=7, tags=SPORTS, **ev)
    m = dict(id="m1", gameStartTime=ISO(start).replace("T", " ").replace("Z", "+00"), sportsMarketType="moneyline",
             endDate=ISO(start))
    return e, m


# ---- detection ----

def test_a_started_game_is_in_progress():
    ip, ev = guardrail.is_in_progress(*game(NOW - 600)[::-1], now=NOW)
    assert ip and ev["why"] == "started" and ev["start"] == NOW - 600


def test_market_alone_with_its_embedded_event():
    """Gamma /markets rows embed their event (`events[0]`): the backtest and topic lanes pass just the market."""
    e, m = game(NOW - 600, live=True, period="2H")
    assert guardrail.is_in_progress(dict(m, events=[e]), now=NOW)[0]
    assert guardrail.is_in_progress(dict(m, events=[e]))[0]  # now defaults to the clock
    assert guardrail.is_in_progress(dict(game(NOW + 3600)[1], events=[game(NOW + 3600)[0]]), now=NOW) == (False, None)


def test_a_game_not_started_is_not():
    assert guardrail.is_in_progress(*game(NOW + 3600)[::-1], now=NOW) == (False, None)


def test_live_wins_over_a_future_start():
    """Gamma keeps `live` on a game suspended mid-play and moved to a later date (period SUS, start in the future):
    the price knows the score, the model doesn't."""
    ip, ev = guardrail.is_in_progress(*game(NOW + 8 * 86400, live=True, period="SUS", score="1-2")[::-1], now=NOW)
    assert ip and ev["why"] == "live" and ev["status"] == {"live": True, "period": "SUS", "score": "1-2"}


def test_suspended_mid_play_with_live_off():
    """Rayo Vallecano vs Athletic: suspended Oct 10, replay Dec 9; Gamma shows live false, period SUS."""
    ip, ev = guardrail.is_in_progress(*game(NOW + 8 * 86400, live=False, ended=False, period="SUS", score="0-0")[::-1], now=NOW)
    assert ip and ev["why"] == "suspended"
    assert guardrail.is_in_progress(*game(NOW + 86400, live=False, period="POST")[::-1], now=NOW) == (False, None)  # never started


def test_ended_but_not_settled():
    ip, ev = guardrail.is_in_progress(*game(NOW + 60, ended=True, live=False, period="FT")[::-1], now=NOW)
    assert ip and ev["why"] == "ended"


def test_a_non_game_event_start_time_says_nothing():
    """Weather days and elections have an event startTime in the past for their whole life."""
    e = dict(id="w", startTime=ISO(NOW - 3 * 86400), tags=[{"slug": "weather"}])
    m = dict(id="w1", endDate=ISO(NOW + 86400))
    assert guardrail.is_in_progress(m, e, NOW) == (False, None)
    # a sports future (no game fields) started long ago: not a game in progress either
    e2 = dict(id="f", startTime=ISO(NOW - 265 * 3600), tags=SPORTS)
    assert guardrail.is_in_progress(dict(id="f1"), e2, NOW) == (False, None)


def test_a_sports_mention_market_during_the_game():
    """'Will the announcers say X during the game?' has no gameStartTime; the event's start is kickoff."""
    e = dict(id="n", startTime=ISO(NOW - 2 * 3600), tags=[{"slug": "nfl"}])
    ip, ev = guardrail.is_in_progress(dict(id="n1"), e, NOW)
    assert ip and ev["why"] == "event started"


# ---- log ----

def row(mid="m1", side=0, ask=0.4):
    return dict(id=mid, question="A vs B", category="sports", niche="soccer", event_id="e1", tokens=["ta", "tb"],
                closes_at=NOW + 3600,
                best=dict(side_index=side, outcome="A", ask=ask, fee=0.012, win_prob=0.46, edge=0.048))


def test_hide_logs_would_be_picks_once(tmp_path):
    cfg = Config(output_dir=str(tmp_path))
    for t in (NOW, NOW + 600):  # two scans
        g = guardrail.Guard(cfg, t, log=lambda *a: None)
        e, m = game(NOW - 60, live=True, period="1H", score="0-1")
        g.note(row(), e, m)
        g.note(row("m2"), *game(NOW + 3600))
        g.note(row("m3"), e, m)
        kept = g.hide([row(), row("m2"), row("m3")], lambda r: "best" if r["id"] == "m1" else None, gate_open=False)
        assert [r["id"] for r in kept] == ["m2"]
    log = jl_read(guardrail.log_path(cfg))
    assert len(log) == 1  # m3 hidden but no tier: not logged; m1 logged once across both scans
    e = log[0]
    assert (e["id"], e["side_index"], e["side"], e["reason"], e["tier"], e["gate_open"], e["ts"]) == \
        ("m1", 0, "A", "in_progress", "best", False, NOW)
    assert e["evidence"]["status"]["score"] == "0-1" and e["token"] == "ta"
    for k in ("question", "ask", "win_prob", "edge"):
        assert k in e
    s = json.load(open(guardrail.summary_path(cfg)))
    assert s["by_reason"]["in_progress"]["entries"] == 1 and s["by_reason"]["in_progress"]["gate_closed"]["entries"] == 1


def test_shadow_entries_share_the_log(tmp_path):
    cfg = Config(output_dir=str(tmp_path))
    ev = guardrail.is_in_progress(*game(NOW - 60)[::-1], now=NOW)[1]
    assert guardrail.append(cfg, [guardrail.entry(row(), guardrail.IN_PROGRESS, ev, NOW, source="shadow")]) == 1
    assert guardrail.append(cfg, [guardrail.entry(row(), guardrail.IN_PROGRESS, ev, NOW, tier="best")]) == 1
    assert guardrail.append(cfg, [guardrail.entry(row(), guardrail.IN_PROGRESS, ev, NOW, source="shadow")]) == 0
    s = json.load(open(guardrail.summary_path(cfg)))["by_reason"]["in_progress"]
    assert s["by_tier"] == {"-": 1, "best": 1} and s["by_source"]["shadow"]["entries"] == 1


def test_news_hook_is_off_by_default(tmp_path):
    e, m = game(NOW + 3600, period="PPD")
    assert guardrail.news_check(Config(), row(), e, m, NOW) is None
    on = Config(guardrail={"news": True, "news_source": "gamma_status"})
    kind, ev = guardrail.news_check(on, row(), e, m, NOW)
    assert kind == "news:postponed" and ev["status"]["period"] == "PPD"
    assert guardrail.news_check(Config(guardrail={"news": True, "news_source": "nope"}), row(), e, m, NOW) is None


def test_grade_settles_the_log_like_the_ledger(tmp_path):
    cfg = Config(output_dir=str(tmp_path))
    ev = guardrail.is_in_progress(*game(NOW - 60)[::-1], now=NOW)[1]
    guardrail.append(cfg, [guardrail.entry(row(), "in_progress", ev, NOW, tier="best", gate_open=True),
                           guardrail.entry(row("m9", ask=0.7), "in_progress", ev, NOW, tier="edge", gate_open=True)])
    mk = {"m1": dict(closed=True, outcomePrices='["0", "1"]', closedTime="2027-01-15 00:00:00+00"),
          "m9": dict(closed=False)}
    ledger.grade(cfg, get_market=mk.__getitem__, get_history=lambda t: [], now=NOW + 86400, log=lambda *a: None)
    log = {e["id"]: e for e in jl_read(guardrail.log_path(cfg))}
    assert log["m1"]["result"] == "lost" and log["m1"]["pnl"] == pytest.approx(-0.412)
    assert "result" not in log["m9"]
    s = json.load(open(guardrail.summary_path(cfg)))["by_reason"]["in_progress"]
    assert (s["entries"], s["graded"], s["wins"], s["avg_pnl"]) == (2, 1, 0, -0.412)
    assert s["by_tier"] == {"best": 1, "edge": 1}


# ---- the scan ----

def _event(mid, start, **ev):
    e, m = game(start, **ev)
    e = dict(e, id="ev-" + mid, title="A vs B", slug="a-b-" + mid)
    m = dict(m, id=mid, question=f"A vs B ({mid})", outcomes='["A", "B"]', clobTokenIds=f'["{mid}a", "{mid}b"]',
             bestBid=0.395, bestAsk=0.405, slug=mid, volumeNum=1000, liquidityNum=1000, acceptingOrders=True)
    return e, m, "sports", "soccer", ["sports", "soccer"]


def test_scan_never_flags_tiers_or_ledgers_an_in_progress_market(tmp_path, monkeypatch):
    cfg = Config(output_dir=str(tmp_path), instance="t", platform="polymarket", flag_min_edge=0.02,
                 flag_confidence_z=1.28, price_min=0.05, price_max=0.95, edge_tier={})
    json.dump({}, open(cfg.path("output", "model.json"), "w"))
    from engine.tests.test_fail_closed import validating_backtest
    validating_backtest(tmp_path / "backtest.json")   # no readable backtest means no picks (T-fc1)
    model = StubModel()
    model.hl = 60
    monkeypatch.setattr(scan.Model, "from_json", classmethod(lambda cls, c, d: model))
    monkeypatch.setattr(scan.time, "time", lambda: NOW)
    opened = [_event("pre", NOW + 5 * 3600),
              _event("sus", NOW + 5 * 3600, live=True, period="SUS", score="1-2")]  # suspended mid-game, rescheduled
    monkeypatch.setattr(scan, "fetch_open", lambda c, log: opened)
    monkeypatch.setattr(venue_us, "fetch_open", lambda log=print: {})
    from engine import execution

    def enrich(cfg, rows, fee_rates, log=print):
        for r in rows:
            r["execution"] = dict(verdict="worth it", book_ok=True, net_edge=r["best"]["edge"])
        return rows

    monkeypatch.setattr(execution, "enrich", enrich)
    meta = scan.run(cfg, log=lambda *a: None)
    ids = lambda name, key: [r["id"] for r in json.load(open(cfg.path("output", name)))[key]]
    assert ids("markets.json", "markets") == ["pre"]
    assert ids("flags.json", "flags") == ["pre"] and meta["tiers"]["best"] == 1
    assert [e["id"] for e in jl_read(cfg.path("output", "ledger.jsonl"))] == ["pre"]
    ctl = cfg.path("output", "control.jsonl")
    assert all(e["id"] != "sus" for e in (jl_read(ctl) if os.path.exists(ctl) else []))
    assert json.load(open(cfg.path("output", "events.json"))).keys() == {"a-b-pre"}
    log = jl_read(guardrail.log_path(cfg))
    assert [(e["id"], e["reason"], e["tier"], e["gate_open"]) for e in log] == [("sus", "in_progress", "best", True)]
    assert log[0]["evidence"]["why"] == "live" and log[0]["evidence"]["status"]["period"] == "SUS"
