"""Dec 6: college football (cfb) and men's college basketball (ncaab) on the OddsPapi side. Tournament ids are looked up by
name from /v4/tournaments (not guessed), so the picking, the budget and the match to a Kalshi game are tested on fakes."""
import json

import pytest

from engine.fair import build as fair_build
from engine.match import kalshi, matcher
from pipeline.odds import common, oddspapi

START = 1796169600 + 20 * 3600                     # 2026-12-02T20:00Z


@pytest.fixture(autouse=True)
def _tmp_data(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    monkeypatch.setattr("time.sleep", lambda s: None)


def t(i, name, cat="USA", **kw):
    return {"tournamentId": i, "tournamentName": name, "categoryName": cat, **kw}


# The field names (tournamentId, tournamentName, categoryName, upcomingFixtures, futureFixtures) are OddsPapi's v4 shape as
# documented; no real /v4/tournaments response is saved in the repo, so these payloads are fixtures, not recordings.
BASKETBALL = [t(132, "NBA", upcomingFixtures=30), t(9001, "NCAA", upcomingFixtures=120), t(9002, "NCAA Women", upcomingFixtures=60),
              t(9003, "NCAAW", upcomingFixtures=40), t(9004, "NCAA Division I Women's", upcomingFixtures=5),
              t(9005, "NCAA Tournament", upcomingFixtures=0, futureFixtures=0), t(9006, "EuroLeague", "Europe", upcomingFixtures=9),
              t(9007, "NCAA Preseason Exhibition", upcomingFixtures=2)]
FOOTBALL = [t(31, "NFL", upcomingFixtures=14), t(9101, "NCAA FBS", upcomingFixtures=60), t(9102, "NCAA FCS", upcomingFixtures=10),
            t(9103, "NCAA Women", upcomingFixtures=1), t(9104, "CFL", "Canada", upcomingFixtures=3),
            t(9105, "College Football Bowl Games", upcomingFixtures=40)]


def test_resolver_ncaab_is_mens_college_only_with_upcoming_games():
    ids = oddspapi.LEAGUES["ncaab"][1].pick(BASKETBALL)
    assert ids == [9001, 9007]                      # not the NBA, women's, EuroLeague, or a tournament with nothing upcoming


def test_resolver_cfb_prefers_fbs_and_bowls_and_drops_women_and_nfl():
    ids = oddspapi.LEAGUES["cfb"][1].pick(FOOTBALL)
    assert ids == [9101, 9105, 9102]                # FBS + bowls first (preferred), FCS after; no NFL, CFL, women's


def test_resolver_caps_at_five_and_orders_by_upcoming_games():
    many = [t(1000 + i, f"NCAA Conf {i}", upcomingFixtures=i + 1) for i in range(9)]
    ids = oddspapi.LEAGUES["ncaab"][1].pick(many)
    assert len(ids) == 5 == oddspapi.MAX_TOURNAMENTS and ids == [1008, 1007, 1006, 1005, 1004]


def test_resolver_without_fixture_counts_keeps_every_name_match_and_handles_junk():
    r = oddspapi.LEAGUES["ncaab"][1]
    assert r.pick([t(5, "NCAA Basketball"), t(6, "NBA")]) == [5]
    assert r.pick([]) == [] and r.pick(None) == [] and r.pick({"error": "x"}) == []
    assert r.pick([None, "x", {"tournamentName": "NCAA"}]) == []
    assert r.pick({"tournaments": [t(5, "NCAA Basketball")]}) == [5]


def test_existing_four_leagues_keep_their_fixed_ids():
    assert oddspapi.LEAGUES["soccer"] == (10, [17, 8, 23, 35, 7])
    assert [oddspapi.LEAGUES[s] for s in ("nba", "nfl", "nhl")] == [(11, [132]), (14, [31]), (15, [234])]
    assert oddspapi.LEAGUES["cfb"][0] == 14 and oddspapi.LEAGUES["ncaab"][0] == 11


class Resp:
    def __init__(self, data):
        self.status_code, self._d, self.text = 200, data, json.dumps(data)

    def json(self):
        return self._d


class Sess:
    """Fake OddsPapi HTTP: records every call but /account by endpoint; tournaments come from `tourn` by sportId."""

    def __init__(self, tourn):
        self.tourn, self.calls = tourn, []

    def get(self, url, params=None, **kw):
        ep = url.rsplit("/", 1)[1]
        if ep == "account":
            return Resp({"current_subscription_id": "s", "subscriptions": [{"subscription_id": "s", "request_count": 0}]})
        self.calls.append((ep, dict(params or {})))
        if ep == "tournaments":
            return Resp(self.tourn.get(params["sportId"], []))
        return Resp([])                              # odds-by-tournaments, markets, participants


def test_no_tournament_found_spends_no_odds_request():
    s = Sess({14: [t(31, "NFL")], 11: [t(132, "NBA")]})     # nothing college
    c = oddspapi.OddsPapi(key="k", session=s)
    got = oddspapi.refresh(client=c, sports=["cfb", "ncaab"], log=lambda m: None)
    assert got == {}
    assert oddspapi.load_status()["leagues"] == {"cfb": "no tournament found", "ncaab": "no tournament found"}
    assert [ep for ep, _ in s.calls] == ["tournaments", "tournaments"]       # the lookups only: no odds-by-tournaments
    assert oddspapi.load_attempts() == {}            # not an attempt (no failure cooldown): looking again is free once cached


def test_refresh_attempts_both_college_leagues_with_resolved_ids_and_counts_the_lookups(tmp_path):
    s = Sess({14: FOOTBALL, 11: BASKETBALL})
    b = common.RequestBudget("oddspapi", 230, tmp_path / "request_log.jsonl", daily_cap=20)   # first-ever run: lookups are metered too
    c = oddspapi.OddsPapi(key="k", budget=b, session=s)
    got = oddspapi.refresh(client=c, sports=["cfb", "ncaab"], log=lambda m: None)
    assert got == {"cfb": 0, "ncaab": 0}
    odds = [p for ep, p in s.calls if ep == "odds-by-tournaments"]
    assert sorted(p["tournamentIds"] for p in odds) == ["9001,9007", "9101,9105,9102"]
    assert all(p["bookmaker"] == "pinnacle" for p in odds)
    eps = [ep for ep, _ in s.calls]
    assert eps.count("tournaments") == 2 and eps.count("odds-by-tournaments") == 2
    assert c.budget.used() == 7                       # cfb: tournaments, markets, participants, odds; ncaab: tournaments, participants, odds
    n = len(s.calls)                                  # a second run the same day: snapshots are fresh, nothing more is requested
    oddspapi.refresh(client=c, sports=["cfb", "ncaab"], log=lambda m: None)
    assert len(s.calls) == n


def test_daily_cap_is_respected_and_rotation_lets_every_league_in(tmp_path, monkeypatch):
    clock = [1796083200 + 3 * 3600]
    monkeypatch.setattr(oddspapi.time, "time", lambda: clock[0])
    monkeypatch.setattr(common.time, "time", lambda: clock[0])
    s = Sess({14: FOOTBALL, 11: BASKETBALL})
    b = common.RequestBudget("oddspapi", 230, tmp_path / "request_log.jsonl", daily_cap=3)
    c = oddspapi.OddsPapi(key="k", budget=b, session=s)
    served = []
    for _ in range(5):
        served += list(oddspapi.refresh(client=c, force=True, log=lambda m: None))
        assert b.used_today(clock[0]) <= 3
        clock[0] += 86400
    assert set(served) == set(oddspapi.LEAGUES)      # the cap (lookups and cached-once calls count too) never starved a league


def _cfb_snaps():
    cat = oddspapi.catalogue([{"marketId": 141, "sportId": 14, "marketType": "moneyline", "period": "result", "marketName": "Winner",
                               "outcomes": [{"outcomeId": 142, "outcomeName": "2"}, {"outcomeId": 141, "outcomeName": "1"}]}])
    px = lambda p: {"players": {"0": {"price": p, "active": True, "changedAt": "2026-12-02T12:00:00Z"}}}   # noqa: E731
    board = [{"fixtureId": "fx1", "startTime": "2026-12-02T20:00:00Z", "statusId": 0, "participant1Id": 1, "participant2Id": 2,
              "bookmakerOdds": {"pinnacle": {"markets": {"141": {"marketActive": True, "outcomes": {"141": px(1.40), "142": px(3.10)}}}}}}]
    names = {"1": "Ohio State Buckeyes", "2": "Michigan State Spartans"}
    return oddspapi.parse_fixtures(board, cat, names, "cfb", "pinnacle", now=START - 8 * 3600)


def test_college_names_match_a_kalshi_game_and_give_a_fair_row():
    snaps = _cfb_snaps()
    assert len(snaps) == 1 and snaps[0].sport == "cfb" and snaps[0].outcomes == ("home", "away")
    occ = "2026-12-02T23:00:00Z"                      # Kalshi's occurrence time runs about 3 h after kick-off
    ev = {"event_ticker": "KXNCAAFGAME-26DEC02OSUMSU", "series_ticker": "KXNCAAFGAME", "title": "Ohio St. vs Michigan St.",
          "markets": [{"ticker": f"KXNCAAFGAME-26DEC02OSUMSU-{k}", "title": f"{n} wins", "yes_sub_title": n, "floor_strike": None,
                       "strike_type": "structured", "occurrence_datetime": occ, "status": "active"}
                      for k, n in (("OSU", "Ohio St."), ("MSU", "Michigan St."))]}
    g = kalshi.parse_event(ev, "moneyline", "cfb", "ncaaf")
    now = START - 8 * 3600
    matches, _ = matcher.match_all([g], snaps, now=now)
    yes = {m.market_id: m for m in matches if m.token == "yes"}
    assert yes["KXNCAAFGAME-26DEC02OSUMSU-OSU"].side == "home" and yes["KXNCAAFGAME-26DEC02OSUMSU-MSU"].side == "away"
    rows = {r["market_id"]: r for r in fair_build.build(snaps, matches, now=now)["rows"] if r["token"] == "yes"}
    osu, msu = rows["KXNCAAFGAME-26DEC02OSUMSU-OSU"], rows["KXNCAAFGAME-26DEC02OSUMSU-MSU"]
    assert osu["sport"] == "cfb" and osu["book"] == "pinnacle" and 0.65 < osu["fair_prob"] < 0.75
    assert abs(osu["fair_prob"] + msu["fair_prob"] - 1) < 1e-6


def test_college_state_abbreviation_does_not_cross_teams():
    from engine.match.names import team_score
    assert team_score("Ohio St.", "Ohio State Buckeyes") >= 0.85 and team_score("Michigan St.", "Michigan State Spartans") >= 0.85
    assert team_score("Ohio St.", "Michigan State Spartans") == 0.0 and team_score("Ohio St.", "Ohio Bobcats") == 0.0
    assert team_score("St Louis Blues", "St. Louis Blues") == 1.0
