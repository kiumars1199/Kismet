"""M5: OddsPapi stays at 6 requests a UTC day and stops at 230 a month, with the counts kept in a file on the volume."""
import json
import os

import pytest

from pipeline.odds import common, oddspapi
from pipeline.odds.common import BudgetExceeded, RequestBudget

D1 = 1796083200 + 3 * 3600          # 2026-12-01 03:00 UTC
D2 = D1 + 86400


def test_production_defaults_are_6_a_day_and_230_a_month(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    c = oddspapi.OddsPapi(key="k")
    assert (c.budget.daily_cap, c.budget.stop_at) == (6, 230) == (oddspapi.DAILY_CAP, oddspapi.STOP_AT)
    assert c.budget.path == tmp_path / "request_log.jsonl"      # data/odds/ unless KISMET_ODDS_DIR: on the volume


def test_seventh_request_in_a_utc_day_is_refused_and_the_next_day_starts_over(tmp_path):
    p = tmp_path / "request_log.jsonl"
    b = RequestBudget("oddspapi", 230, p, daily_cap=6)
    for _ in range(6):
        b.spend(now=D1, endpoint="odds-by-tournaments")
    with pytest.raises(BudgetExceeded, match="daily cap 6"):
        b.spend(now=D1 + 3600, endpoint="odds-by-tournaments")
    assert b.used("2026-12") == 6 and b.used_today(D1) == 6      # the refusal is not logged
    b.spend(now=D2, endpoint="participants")                     # next UTC day
    assert b.used_today(D2) == 1 and b.used("2026-12") == 7
    # the midnight edge is UTC
    edge = RequestBudget("oddspapi", 230, tmp_path / "edge.jsonl", daily_cap=1)
    edge.spend(now=1796169599, endpoint="x")                     # 2026-12-01 23:59:59
    edge.spend(now=1796169600, endpoint="x")                     # 2026-12-02 00:00:00


def test_counts_survive_a_restart(tmp_path):
    p = tmp_path / "request_log.jsonl"
    for _ in range(6):
        RequestBudget("oddspapi", 230, p, daily_cap=6).spend(now=D1, endpoint="x")   # a fresh object each time = a restart
    again = RequestBudget("oddspapi", 230, p, daily_cap=6)
    assert again.used_today(D1) == 6
    with pytest.raises(BudgetExceeded):
        again.spend(now=D1, endpoint="x")


def test_reconcile_tops_up_the_month_but_not_the_day(tmp_path):
    b = RequestBudget("oddspapi", 230, tmp_path / "request_log.jsonl", daily_cap=6)
    b.reconcile(200, now=D1)
    assert b.used("2026-12") == 200 and b.used_today(D1) == 0
    for _ in range(6):
        b.spend(now=D1, endpoint="x")
    assert b.used("2026-12") == 206


def test_month_hard_stop_at_230_holds_with_the_daily_cap(tmp_path):
    b = RequestBudget("oddspapi", 230, tmp_path / "request_log.jsonl", daily_cap=6)
    b.reconcile(229, now=D1)
    b.spend(now=D1, endpoint="x")                                # 230th
    with pytest.raises(BudgetExceeded, match="stop at 230"):
        b.spend(now=D2, endpoint="x")                            # a new day does not lift the month stop
    assert b.used("2026-12") == 230


def test_other_sources_have_no_daily_cap_unless_given(tmp_path):
    b = RequestBudget("oddsapi", 450, tmp_path / "request_log.jsonl")
    for _ in range(20):
        b.spend(now=D1, endpoint="x")
    assert b.used_today(D1) == 20


TOURNAMENTS = {
    14: [{"tournamentId": 31, "tournamentName": "NFL", "categoryName": "USA", "upcomingFixtures": 5},
         {"tournamentId": 9001, "tournamentName": "NCAA Football FBS", "categoryName": "USA", "upcomingFixtures": 40}],
    11: [{"tournamentId": 132, "tournamentName": "NBA", "categoryName": "USA", "upcomingFixtures": 20},
         {"tournamentId": 9002, "tournamentName": "NCAA Men's Basketball", "categoryName": "USA", "upcomingFixtures": 90}],
}


def first_id(sport):
    spec = oddspapi.LEAGUES[sport][1]
    return spec[0] if isinstance(spec, list) else spec.pick(TOURNAMENTS[oddspapi.LEAGUES[sport][0]])[0]


class FakeClient:
    """Stands in for OddsPapi: every board costs one request against the real budget and cap."""
    enabled, key = True, "k"

    def __init__(self, budget):
        self.budget = budget
        self.boards = []

    def markets(self):
        return []

    def participants(self, sid):
        return {}

    def tournaments(self, sid):
        return TOURNAMENTS.get(sid, [])

    def league_odds(self, tids, book="pinnacle"):
        self.budget.spend(now=self.now, endpoint="odds-by-tournaments")
        self.boards.append(tids[0])
        return []


def test_leagues_take_turns_when_the_cap_bites_and_the_loop_stops_asking(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path / "odds"))
    monkeypatch.setattr(oddspapi, "catalogue", lambda m: {})
    # 6 leagues (4 fixed + cfb, ncaab), cap 2 a day: each day serves the two least recently tried, none twice, no day exceeds 2
    b = RequestBudget("oddspapi", 230, tmp_path / "request_log.jsonl", daily_cap=2)
    served = []
    for n, day in enumerate((D1, D2, D2 + 86400)):
        c = FakeClient(b)
        c.now = day
        lines = []
        got = oddspapi.refresh(client=c, force=True, log=lines.append)
        for sport in got:
            os.utime(oddspapi._snap_path(sport), (day + len(served), day + len(served)))
        served.append(list(got))
        assert b.used_today(day) <= 2
        if n < 2:
            assert any("daily cap 2" in m for m in lines)
    assert all(len(x) == 2 for x in served)
    assert set(served[0]).isdisjoint(served[1]) and set(served[2]).isdisjoint(served[0] + served[1])
    assert set(served[0]) | set(served[1]) | set(served[2]) == set(oddspapi.LEAGUES) >= {"cfb", "ncaab"}


def test_rotation_orders_never_fetched_then_oldest(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    for sport, t in (("nba", 1000), ("soccer", 500)):
        oddspapi.save_snapshots(sport, [])
        os.utime(oddspapi._snap_path(sport), (t, t))
    assert oddspapi._rotation(list(oddspapi.LEAGUES)) == ["nfl", "nhl", "cfb", "ncaab", "soccer", "nba"]


def test_budget_log_holds_no_key_or_url(tmp_path):
    p = tmp_path / "request_log.jsonl"
    b = RequestBudget("oddspapi", 230, p, daily_cap=6)
    b.spend(now=D1, endpoint="odds-by-tournaments")
    b.reconcile(10, now=D1)
    text = p.read_text()
    assert "http" not in text and "apiKey" not in text
    assert all(set(json.loads(l)) == {"source", "month", "count", "ts", "endpoint"} for l in text.splitlines())
    assert common.day_key(D1) == "2026-12-01"


class FailingNba(FakeClient):
    nba_tries = 0

    def league_odds(self, tids, book="pinnacle"):
        self.budget.spend(now=self.now, endpoint="odds-by-tournaments")
        if tids[0] == first_id("nba"):
            FailingNba.nba_tries += 1
            raise oddspapi.OddsPapiError("odds-by-tournaments: HTTP 404 not found")
        self.boards.append(tids[0])
        return []


def test_a_failing_league_is_tried_once_a_day_and_the_others_still_get_their_turn(tmp_path, monkeypatch):
    import time as _time
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path / "odds"))
    monkeypatch.setattr(oddspapi, "catalogue", lambda m: {})
    real = _time.time()
    clock = [real]
    monkeypatch.setattr(oddspapi.time, "time", lambda: clock[0])
    b = RequestBudget("oddspapi", 230, tmp_path / "request_log.jsonl", daily_cap=6)
    FailingNba.nba_tries = 0
    tried = []
    for step in range(30):                                   # 30 scans over the first day, 2 minutes apart
        c = FailingNba(b)
        c.now = clock[0]
        oddspapi.refresh(client=c, log=lambda m: None)
        tried += c.boards
        clock[0] += 120
    assert b.used_today(real) == 6                           # nba once (failed) + the five others once each
    att = oddspapi.load_attempts()
    assert att["nba"]["ok"] is False and all(att[s]["ok"] for s in ("soccer", "nfl", "nhl", "cfb", "ncaab"))
    assert sorted(tried) == sorted(first_id(s) for s in ("soccer", "nfl", "nhl", "cfb", "ncaab"))
    # a day later the cooldown is over: nba is tried again, once
    clock[0] = real + 25 * 3600
    assert FailingNba.nba_tries == 1
    for _ in range(5):
        c = FailingNba(b)
        c.now = clock[0]
        oddspapi.refresh(client=c, log=lambda m: None)
        clock[0] += 120
    assert FailingNba.nba_tries == 2
    # attempts decide the order, not snapshot age: the league tried last is last
    att = oddspapi.load_attempts()
    order = oddspapi._rotation(list(oddspapi.LEAGUES))
    assert [att[x]["at"] for x in order] == sorted(att[x]["at"] for x in order)
