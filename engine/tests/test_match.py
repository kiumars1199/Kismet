import dataclasses
import json
import pathlib

import pytest

from engine.fair.contract import OddsSnapshot
from engine.match import kalshi, matcher, polymarket
from engine.match.names import team_score

F = json.loads((pathlib.Path(__file__).parent / "fixtures" / "venue_sports_samples.json").read_text())
NBA_START, EPL_START = 1796169600, 1796155200       # 2026-12-02T00:00Z, 2026-12-01T20:00Z


def snap(event, sport, home, away, start, market, line, outcomes, odds):
    return OddsSnapshot("oddspapi", "pinnacle", sport, event, home, away, start, market, line, outcomes, odds, start - 3600)


def odds():
    nba = ("nba1", "nba", "Cleveland Cavaliers", "Indiana Pacers", NBA_START)
    epl = ("epl1", "soccer", "Coventry City", "Ipswich Town", EPL_START)
    return [
        snap(*nba, "moneyline", None, ("home", "away"), (1.65, 2.4)),
        snap(*nba, "total", 209.5, ("over", "under"), (1.4, 3.0)),
        snap(*nba, "total", 232.5, ("over", "under"), (2.0, 1.85)),
        snap(*nba, "spread", -4.5, ("home", "away"), (1.95, 1.9)),
        snap(*nba, "spread", 2.5, ("home", "away"), (1.4, 3.0)),
        snap(*epl, "moneyline", None, ("home", "draw", "away"), (2.3, 3.3, 3.1)),
        snap(*epl, "total", 1.5, ("over", "under"), (1.4, 2.9)),
        snap(*epl, "total", 2.5, ("over", "under"), (2.3, 1.65)),
        snap(*epl, "spread", -1.5, ("home", "away"), (3.4, 1.33)),
        snap(*epl, "spread", 1.5, ("home", "away"), (1.2, 5.0)),
    ]


def kgames():
    out = []
    for ser, ev in F["kalshi"].items():
        kind = next(v for k, v in kalshi.KINDS.items() if ser.endswith(k))
        sport = "nba" if "NBA" in ser else "soccer"
        out.append(kalshi.parse_event(ev, kind, sport, "x"))
    return out


def pgames():
    return [polymarket.parse_event(ev, "nba" if k == "nba" else "soccer", "x") for k, ev in F["polymarket"].items()]


def by_market(matches):
    d = {}
    for m in matches:
        d.setdefault(m.market_id, {})[m.token] = m
    return d


def test_team_names_across_venues():
    assert team_score("Indiana", "Indiana Pacers") >= 0.85
    assert team_score("Pacers", "Indiana Pacers") >= 0.85
    assert team_score("Coventry City FC", "Coventry") >= 0.85
    assert team_score("Man United", "Manchester United") == 1.0
    assert team_score("Los Angeles", "Los Angeles Lakers") < 0.85       # two teams share the city: not enough
    assert team_score("Manchester City", "Manchester United") < 0.85
    assert team_score("Cleveland", "Indiana Pacers") == 0.0


def test_kalshi_parse():
    g = {x.game_id: x for x in kgames()}
    spread = g["KXNBASPREAD-26DEC01INDCLE"]
    m = next(x for x in spread.markets if x.market_id.endswith("IND3"))
    assert (m.kind, m.line, m.spread_team) == ("spread", -2.5, "Indiana")
    tot = next(x for x in g["KXNBATOTAL-26DEC01INDCLE"].markets if x.market_id.endswith("-210"))
    assert (tot.kind, tot.line) == ("total", 209.5)
    tie = next(x for x in g["KXEPLGAME-26DEC01COVIPS"].markets if x.market_id.endswith("TIE"))
    assert tie.legs[0].sel.kind == "draw" and tie.legs[1].sel.negate


def test_polymarket_parse_and_unsupported_reasons():
    g = {x.game_id: x for x in pgames()}
    nba = next(x for x in g.values() if x.sport == "nba")
    reasons = {m.unsupported for m in nba.markets if m.kind == "other"}
    assert {"prop_unsupported", "period_unsupported", "team_total_unsupported"} <= reasons
    sp = next(m for m in nba.markets if m.kind == "spread")
    assert sp.legs[0].token != sp.legs[1].token and sp.line < 0


def test_end_to_end_matches_with_sides_and_lines():
    matches, gms = matcher.match_all(kgames() + pgames(), odds(), now=EPL_START - 36 * 3600)
    mk = by_market(matches)
    # Kalshi NBA winner: Indiana is the odds AWAY team
    ind = mk["KXNBAGAME-26DEC01INDCLE-IND"]
    assert ind["yes"].side == "away" and ind["no"].side == "home" and ind["yes"].event_key == "nba1"
    assert mk["KXNBAGAME-26DEC01INDCLE-CLE"]["yes"].side == "home"
    # soccer: NO on a team is "not that team" (draw or the other side), NO on the draw likewise
    cov = mk["KXEPLGAME-26DEC01COVIPS-COV"]
    assert cov["yes"].side == "home" and cov["no"].side == "not:home"
    tie = mk["KXEPLGAME-26DEC01COVIPS-TIE"]
    assert tie["yes"].side == "draw" and tie["no"].side == "not:draw"
    # spreads: "Indiana wins by over 2.5" is the away side of the home +2.5 line
    s = mk["KXNBASPREAD-26DEC01INDCLE-IND3"]
    assert s["yes"].side == "away" and s["yes"].line == 2.5 and s["yes"].market == "spread" and s["no"].side == "home"
    # Coventry (home) -1.5 maps to home line -1.5; Ipswich (away) -1.5 maps to home line +1.5, side away
    assert mk["KXEPLSPREAD-26DEC01COVIPS-COV2"]["yes"].line == -1.5 and mk["KXEPLSPREAD-26DEC01COVIPS-COV2"]["yes"].side == "home"
    assert mk["KXEPLSPREAD-26DEC01COVIPS-IPS2"]["yes"].line == 1.5 and mk["KXEPLSPREAD-26DEC01COVIPS-IPS2"]["yes"].side == "away"
    # totals
    t = mk["KXEPLTOTAL-26DEC01COVIPS-3"]
    assert t["yes"].side == "over" and t["no"].side == "under" and t["yes"].line == 2.5
    # lines the book does not price
    assert mk["KXNBASPREAD-26DEC01INDCLE-CLE30"][None].reason == "line_mismatch"
    assert mk["KXEPLTOTAL-26DEC01COVIPS-4"][None].reason == "line_mismatch"
    # Polymarket US-style moneyline: outcomes [Pacers, Cavaliers] -> tokens away, home
    g = next(x for x in pgames() if x.sport == "nba")
    ml = next(m for m in g.markets if m.kind == "moneyline")
    toks = mk[ml.market_id]
    assert toks[ml.legs[0].token].side == "away" and toks[ml.legs[1].token].side == "home"
    # Polymarket spread "Cavaliers (-4.5)": home line -4.5, token0 is the home side
    sp = next(m for m in g.markets if m.kind == "spread" and m.line == -4.5)
    assert mk[sp.market_id][sp.legs[0].token].side == "home" and mk[sp.market_id][sp.legs[1].token].side == "away"
    sp5 = next(m for m in g.markets if m.kind == "spread" and m.line == -5.5)
    assert mk[sp5.market_id][None].reason == "line_mismatch"
    # props and periods are counted, not guessed
    assert {m.reason for m in matches if m.reason} >= {"prop_unsupported", "period_unsupported", "team_total_unsupported"}
    # Polymarket soccer Yes/No moneyline
    pm = next(x for x in pgames() if x.game_id.endswith("2026-12-01") and x.markets[0].kind == "moneyline" and len(x.markets) == 3)
    draw = next(m for m in pm.markets if m.legs[0].sel.kind == "draw")
    assert mk[draw.market_id][draw.legs[0].token].side == "draw" and mk[draw.market_id][draw.legs[1].token].side == "not:draw"
    assert all(0 < m.confidence <= 1 for m in matches if m.reason is None)


def test_unmatched_reasons():
    ks = [g for g in kgames() if g.sport == "nba"]
    # no odds for the sport at all
    _, gms = matcher.match_all(ks, [s for s in odds() if s.sport == "soccer"])
    assert {g.reason for g in gms} == {"sport_not_covered"}
    # fixture outside the kick-off window
    moved = [dataclasses.replace(s, start_ts=s.start_ts + 86400) for s in odds()]
    assert {g.reason for g in matcher.match_all(ks, moved)[1]} == {"no_odds_event"}
    # same time, other teams: a different fixture, not a name we failed to read
    other = [dataclasses.replace(s, home="Boston Celtics", away="Chicago Bulls") for s in odds()]
    assert {g.reason for g in matcher.match_all(ks, other)[1]} == {"no_odds_event"}
    # same time, one team agrees and the other does not: a name gap, reported with both pairs
    gap = [dataclasses.replace(s, away="Boston Celtics") for s in odds()]
    gm = matcher.match_all(ks, gap)[1][0]
    assert gm.reason == "team_name_mismatch" and "Indiana" in gm.detail
    # game already under way
    assert {g.reason for g in matcher.match_all(ks, odds(), now=NBA_START + 86400)[1]} == {"game_started"}
    # two fixtures of the same teams inside the window
    dup = odds() + [dataclasses.replace(s, event_key="nba2", start_ts=NBA_START + 1800) for s in odds() if s.sport == "nba"]
    assert {g.reason for g in matcher.match_all(ks, dup)[1]} == {"ambiguous_event"}
    # a market type the book does not price
    no_tot = [s for s in odds() if s.market != "total"]
    m, _ = matcher.match_all([g for g in kgames() if g.game_id.startswith("KXNBATOTAL")], no_tot)
    assert {x.reason for x in m} == {"no_odds_market"}
    # closing lines are never matched against
    closed = [dataclasses.replace(s, closing=True) for s in odds()]
    assert {g.reason for g in matcher.match_all(ks, closed)[1]} == {"sport_not_covered"}


def test_summarize_counts_and_examples():
    games = kgames() + pgames()
    matches, gms = matcher.match_all(games, odds(), now=EPL_START - 36 * 3600)
    st = matcher.summarize(games, matches, gms)
    s = st[("nba", "kalshi")]
    assert s["markets"] == sum(len(g.markets) for g in games if g.sport == "nba" and g.venue == "kalshi")
    assert s["matched"] + sum(v[0] for v in s["reasons"].values()) == s["markets"]
    assert s["reasons"]["line_mismatch"][0] >= 1 and s["reasons"]["line_mismatch"][1]
    p = st[("nba", "polymarket")]
    assert p["supported"] < p["markets"]                     # props and periods are in `markets` but not `supported`


def test_city_shared_by_two_teams_is_settled_by_the_opponent():
    from engine.match.model import Leg, Sel, VGame, VMarket
    start = 1_800_000_000
    ev = ("n1", "nba", "Chicago Bulls", "New York Knicks", start)
    sn = [snap(*ev, "moneyline", None, ("home", "away"), (1.8, 2.1))]
    m = VMarket("kalshi", "K-NY", "moneyline", (Leg("yes", Sel("team", "New York")), Leg("no", Sel("team", "New York", True))))
    g = VGame("kalshi", "g1", "nba", "nba", "New York vs Chicago", ("New York", "Chicago"), start, (3600, 3600), (m,))
    matches, gms = matcher.match_all([g], sn)
    assert gms[0].reason is None and [x.side for x in matches] == ["away", "home"]
    assert team_score("Los Angeles C", "Los Angeles Clippers") >= 0.85 and team_score("Los Angeles C", "Los Angeles Lakers") < 0.85
    assert team_score("New York R", "New York Rangers") >= 0.85 and team_score("New York R", "New York Islanders") < 0.85


def test_no_complement_leg_on_a_whole_number_line():
    from engine.match.model import Leg, Sel, VGame, VMarket
    start = 1_800_000_000
    sn = [snap("w1", "nba", "Chicago Bulls", "Boston Celtics", start, "total", 220.0, ("over", "under"), (1.9, 1.95))]
    m = VMarket("kalshi", "K-T", "total", (Leg("yes", Sel("over")), Leg("no", Sel("over", None, True))), line=220.0)
    g = VGame("kalshi", "g", "nba", "nba", "Chicago vs Boston", ("Chicago", "Boston"), start, (3600, 3600), (m,))
    out, _ = matcher.match_all([g], sn)
    assert [x.reason for x in out] == ["whole_line_complement"]


def test_kalshi_total_with_reg_time_prefix_parses():
    ev = {"event_ticker": "KXMLSTOTAL-26DEC02NEPHI", "title": "New England vs Philadelphia: Regulation Time Total Goals",
          "markets": [{"ticker": "KXMLSTOTAL-26DEC02NEPHI-1", "title": "Will over 0.5 goals be scored?",
                       "yes_sub_title": "Reg Time: Over 0.5 goals scored", "strike_type": "greater", "floor_strike": 0.5,
                       "occurrence_datetime": "2026-12-03T03:00:00Z"}]}
    g = kalshi.parse_event(ev, "total", "soccer", "mls")
    assert g.markets[0].kind == "total" and g.markets[0].line == 0.5
