"""M3: the same bet on Polymarket and Kalshi: same game (names + kick-off within 15 minutes), same market type, same line."""
import dataclasses
import json
import pathlib

from engine.match import cross, kalshi, polymarket
from engine.match.model import Leg, Sel, VGame, VMarket
from engine.venues import kalshi_contracts, kalshi_fee_total

F = json.loads((pathlib.Path(__file__).parent / "fixtures" / "venue_sports_samples.json").read_text())
T0 = 1796169600


def yes_no(sel):
    return (Leg("yes", sel), Leg("no", Sel(sel.kind, sel.team, True)))


def pm_game(teams=("Pacers", "Cavaliers"), start=T0, markets=(), sport="nba"):
    return VGame("polymarket", "pm1", sport, "nba", " vs. ".join(teams), teams, start, markets=tuple(markets))


def k_game(teams=("Indiana", "Cleveland"), kick=T0, markets=(), sport="nba", gid="KXNBAGAME-26DEC01INDCLE"):
    return VGame("kalshi", gid, sport, "nba", " vs ".join(teams), teams, kick, kickoff_ts=kick, markets=tuple(markets))


def pm_ml(a="Pacers", b="Cavaliers"):
    return VMarket("polymarket", "c-ml", "moneyline", (Leg("tA", Sel("team", a)), Leg("tB", Sel("team", b))))


def pm_spread(team, line, mid="c-sp"):
    s = Sel("team", team)
    return VMarket("polymarket", mid, "spread", (Leg("sY", s), Leg("sN", Sel("team", team, True))), line=line, spread_team=team)


def pm_total(line, mid="c-tot"):
    return VMarket("polymarket", mid, "total", (Leg("oY", Sel("over")), Leg("oN", Sel("over", None, True))), line=line)


def k_team(team, ask=0.5, no=0.52):
    return VMarket("kalshi", f"K-{team}", "moneyline", yes_no(Sel("team", team)), yes_ask=ask, no_ask=no, url="https://kalshi.com/markets/kxnbagame")


def k_spread(team, n, ask=0.5, no=0.52):
    return VMarket("kalshi", f"KS-{team}-{n}", "spread", yes_no(Sel("team", team)), line=-n, spread_team=team, yes_ask=ask, no_ask=no)


def k_total(n, ask=0.5, no=0.52):
    return VMarket("kalshi", f"KT-{n}", "total", yes_no(Sel("over")), line=n, yes_ask=ask, no_ask=no)


def run(pm, ks):
    cs, rows = cross.match_cross([pm], ks)
    return {c.token: c for c in cs}, rows


def test_moneyline_matches_city_to_nickname_and_prices_after_kalshi_fee():
    got, _ = run(pm_game(markets=[pm_ml()]), [k_game(markets=[k_team("Indiana", 0.60), k_team("Cleveland", 0.41)])])
    a, b = got["tA"], got["tB"]
    assert (a.kalshi_ticker, a.kalshi_side, a.ask) == ("K-Indiana", "yes", 0.60)
    assert b.kalshi_ticker == "K-Cleveland"
    fee = kalshi_fee_total(0.60) / kalshi_contracts(0.60)
    assert a.fee == round(fee, 4) and a.mult == round(1 / (0.60 + round(fee, 4)), 4)


def test_reversed_team_order_still_maps_each_team_to_its_own_token():
    got, _ = run(pm_game(markets=[pm_ml()]), [k_game(teams=("Cleveland", "Indiana"), markets=[k_team("Indiana", 0.60), k_team("Cleveland", 0.41)])])
    assert got["tA"].kalshi_ticker == "K-Indiana" and got["tB"].kalshi_ticker == "K-Cleveland"


def test_kickoff_window_is_fifteen_minutes():
    ks = lambda dt: [k_game(kick=T0 + dt, markets=[k_team("Indiana"), k_team("Cleveland")])]  # noqa: E731
    assert run(pm_game(markets=[pm_ml()]), ks(14 * 60))[0]
    assert run(pm_game(markets=[pm_ml()]), ks(-15 * 60))[0]
    got, rows = run(pm_game(markets=[pm_ml()]), ks(16 * 60))
    assert not got and rows[0][3] == "kickoff_gap"


def test_different_game_never_matches():
    k = k_game(teams=("Indiana", "Boston"), markets=[k_team("Indiana"), k_team("Boston")])
    got, rows = run(pm_game(markets=[pm_ml()]), [k])
    assert not got and rows[0][3] == "no_kalshi_game"
    # one team agrees, the other does not: still no match
    k2 = k_game(teams=("Indiana", "Cleveland"), markets=[k_team("Indiana")])
    assert run(pm_game(teams=("Pacers", "Celtics"), markets=[pm_ml("Pacers", "Celtics")]), [k2])[0] == {}


def test_other_sport_never_matches():
    got, rows = run(pm_game(markets=[pm_ml()]), [k_game(sport="nhl", markets=[k_team("Indiana")])])
    assert not got and rows[0][3] == "sport_not_on_kalshi"


def test_spread_same_line_only():
    pm = pm_game(markets=[pm_spread("Cavaliers", -9.5, "a"), pm_spread("Cavaliers", -10.5, "b")])
    k = k_game(gid="KXNBASPREAD-26DEC01INDCLE", markets=[k_spread("Cleveland", 9.5, 0.55, 0.47)])
    cs, rows = cross.match_cross([pm], [k])
    assert {c.pm_market_id for c in cs} == {"a"}                       # -9.5 pairs, -10.5 does not
    assert [r[3] for r in rows if not r[2]] == ["line_mismatch"]
    by = {c.token: c for c in cs}
    assert by["sY"].kalshi_side == "yes" and by["sY"].ask == 0.55 and by["sN"].kalshi_side == "no" and by["sN"].ask == 0.47


def test_spread_same_line_other_team_is_the_complement():
    # Polymarket lists Pacers +9.5; Kalshi lists Cleveland wins by over 9.5: Pacers +9.5 = NO on Kalshi's market
    pm = pm_game(markets=[pm_spread("Pacers", 9.5)])
    k = k_game(gid="KXNBASPREAD-26DEC01INDCLE", markets=[k_spread("Cleveland", 9.5, 0.55, 0.47)])
    got, _ = run(pm, [k])
    assert got["sY"].kalshi_side == "no" and got["sN"].kalshi_side == "yes"


def test_spread_wrong_sign_is_not_matched():
    pm = pm_game(markets=[pm_spread("Cavaliers", 9.5)])       # Cavaliers +9.5 is not Cleveland winning by over 9.5
    k = k_game(gid="KXNBASPREAD-26DEC01INDCLE", markets=[k_spread("Cleveland", 9.5)])
    got, rows = run(pm, [k])
    assert got == {} and rows[0][3] == "line_mismatch"


def test_total_lines_and_whole_lines():
    pm = pm_game(markets=[pm_total(232.5, "a"), pm_total(230.5, "b"), pm_total(231.0, "c")])
    k = k_game(gid="KXNBATOTAL-26DEC01INDCLE", markets=[k_total(232.5), k_total(231.0)])
    cs, rows = cross.match_cross([pm], [k])
    assert {c.pm_market_id for c in cs} == {"a"}
    assert sorted(r[3] for r in rows if not r[2]) == ["line_mismatch", "whole_line"]


def test_total_over_and_under_sides():
    got, _ = run(pm_game(markets=[pm_total(232.5)]), [k_game(gid="KXNBATOTAL-26DEC01INDCLE", markets=[k_total(232.5, 0.48, 0.54)])])
    assert (got["oY"].kalshi_side, got["oY"].ask) == ("yes", 0.48) and (got["oN"].kalshi_side, got["oN"].ask) == ("no", 0.54)


def test_props_and_period_markets_are_never_paired():
    prop = VMarket("polymarket", "p", "other", (), unsupported="prop_unsupported", label="Player Points")
    _, rows = run(pm_game(markets=[prop, pm_ml()]), [k_game(markets=[k_team("Indiana"), k_team("Cleveland")])])
    assert sorted((r[2], r[3]) for r in rows) == [(False, "prop_unsupported"), (True, None)]


def test_no_kalshi_ask_means_no_match():
    got, _ = run(pm_game(markets=[pm_ml()]), [k_game(markets=[k_team("Indiana", None, None), k_team("Cleveland", None, None)])])
    assert got == {}


def test_two_kalshi_events_for_the_same_game_is_ambiguous():
    a = k_game(markets=[k_team("Indiana")], gid="KXNBAGAME-26DEC01INDCLE")
    b = dataclasses.replace(a, game_id="KXNBAGAME-26DEC01CLEIND")
    got, rows = run(pm_game(markets=[pm_ml()]), [a, b])
    assert not got and rows[0][3] == "ambiguous_game"


def test_soccer_yes_no_moneyline_and_draw():
    pm = VGame("polymarket", "e", "soccer", "epl", "Coventry City FC vs. Ipswich Town FC", ("Coventry City FC", "Ipswich Town FC"), T0,
               markets=(VMarket("polymarket", "d", "moneyline", yes_no(Sel("draw"))[0:1] + (Leg("dn", Sel("draw", None, True)),)),))
    k = VGame("kalshi", "KXEPLGAME-26DEC01COVIPS", "soccer", "epl", "Coventry vs Ipswich Town", ("Coventry", "Ipswich Town"), T0, kickoff_ts=T0,
              markets=(VMarket("kalshi", "KX-TIE", "moneyline", yes_no(Sel("draw")), yes_ask=0.28, no_ask=0.74),))
    got, _ = run(pm, [k])
    assert got["yes"].kalshi_ticker == "KX-TIE" and got["dn"].kalshi_side == "no"


def test_fixture_end_to_end_parsers_and_summary():
    kg = []
    for ser, ev in F["kalshi"].items():
        kind = next(v for k, v in kalshi.KINDS.items() if ser.endswith(k))
        for m in ev["markets"]:
            m["yes_ask_dollars"], m["no_ask_dollars"] = "0.5000", "0.5200"
        kg.append(kalshi.parse_event(ev, kind, "nba" if "NBA" in ser else "soccer", "x"))
    kg = kalshi.share_kickoff(kg)
    pg = [polymarket.parse_event(ev, "nba" if k == "nba" else "soccer", "x") for k, ev in F["polymarket"].items()]
    cs, rows = cross.match_cross(pg, kg)
    st = cross.summarize(rows)
    nba = {c.kalshi_ticker for c in cs if c.sport == "nba"}
    assert nba == {"KXNBAGAME-26DEC01INDCLE-IND", "KXNBAGAME-26DEC01INDCLE-CLE", "KXNBASPREAD-26DEC01INDCLE-CLE5"}
    assert st["nba"]["matched"] == 2 and st["soccer"]["matched"] == 7, {k: (v["matched"], v["eligible"]) for k, v in st.items()}
    assert all(c.mult > 1 for c in cs)


# --- review round 1 ---------------------------------------------------------------------------------------------------------
import pytest  # noqa: E402

from engine.match.names import team_score, us_team  # noqa: E402


@pytest.mark.parametrize("ask", [0.004, 0.995, 0.0, 1.0])
def test_sub_cent_and_100_cent_asks_are_no_quote_and_never_crash(ask):
    # straight into the matcher (a VMarket built by hand) and through the Kalshi parser
    got, rows = run(pm_game(markets=[pm_ml()]), [k_game(markets=[k_team("Indiana", ask, ask), k_team("Cleveland", ask, ask)])])
    assert got == {} and rows[0][3] == "no_quote"
    m = {"ticker": "T", "yes_sub_title": "Indiana", "yes_ask_dollars": f"{ask:.4f}", "no_ask_dollars": f"{ask:.4f}", "occurrence_datetime": "2026-12-02T03:00:00Z"}
    ev = {"event_ticker": "KXNBAGAME-26DEC01INDCLE", "series_ticker": "KXNBAGAME", "title": "Indiana vs Cleveland", "markets": [m]}
    km = kalshi.parse_event(ev, "moneyline", "nba", "nba").markets[0]
    # Dec 12: Kalshi quotes tenths of a cent near the tails, so the parser keeps 0.4c and 99.5c (the matcher above still
    # refuses them); 0 and 100 are no quote
    want = ask if 0 < ask < 1 else None
    assert km.yes_ask == want and km.no_ask == want


def test_one_cent_and_99_cent_asks_are_priced():
    got, _ = run(pm_game(markets=[pm_ml()]), [k_game(markets=[k_team("Indiana", 0.01, 0.99), k_team("Cleveland", 0.99, 0.01)])])
    assert got["tA"].ask == 0.01 and got["tA"].mult > 1


def test_ask_size_under_ten_contracts_is_no_quote_and_absent_size_is_unknown():
    base = {"ticker": "T", "yes_sub_title": "Indiana", "yes_ask_dollars": "0.5000", "no_ask_dollars": "0.5200", "occurrence_datetime": "2026-12-02T03:00:00Z"}
    ev = lambda m: {"event_ticker": "KXNBAGAME-26DEC01INDCLE", "series_ticker": "KXNBAGAME", "title": "Indiana vs Cleveland", "markets": [m]}  # noqa: E731
    thin = kalshi.parse_event(ev({**base, "yes_ask_size_fp": "9.00", "no_ask_size_fp": "500.00"}), "moneyline", "nba", "nba").markets[0]
    assert thin.yes_ask is None and thin.no_ask == 0.52
    ok10 = kalshi.parse_event(ev({**base, "yes_ask_size_fp": "10.00"}), "moneyline", "nba", "nba").markets[0]
    assert ok10.yes_ask == 0.5
    unknown = kalshi.parse_event(ev(base), "moneyline", "nba", "nba").markets[0]
    assert unknown.yes_ask == 0.5


def test_a_bad_row_does_not_take_the_run_down():
    bad = VMarket("kalshi", "bad", "moneyline", (Leg("yes", Sel("team", "Indiana")),), yes_ask=0.5)    # one leg: skipped, not an error
    good = k_team("Cleveland")
    got, _ = run(pm_game(markets=[pm_ml()]), [k_game(markets=[bad, good])])
    assert got["tB"].kalshi_ticker == "K-Cleveland"
    boom = VMarket("polymarket", "x", "spread", (Leg("a", Sel("team", "Pacers")), Leg("b", Sel("team", "Pacers", True))), line="oops", spread_team="Pacers")
    cs, rows = cross.match_cross([pm_game(markets=[boom, pm_ml()])], [k_game(markets=[k_team("Indiana"), k_team("Cleveland")])])
    assert cs == [] and any(r[3] == "match_error" for r in rows)


@pytest.mark.parametrize("a,b", [("Arsenal Women", "Arsenal"), ("Arsenal W", "Arsenal"), ("Brazil U20", "Brazil"), ("Brazil U-21", "Brazil"),
                                 ("Miami (OH)", "Miami"), ("Chelsea FC Women", "Chelsea")])
def test_women_youth_and_parenthetical_markers_never_match_the_plain_name(a, b):
    assert team_score(a, b) == 0.0 and team_score(b, a) == 0.0


def test_markers_on_both_names_still_compare_normally():
    assert team_score("Brazil U20", "Brazil U20") == 1.0
    assert team_score("Arsenal", "Arsenal FC") >= 0.85


def test_women_game_does_not_pair_with_the_mens_game_on_kalshi():
    pm = VGame("polymarket", "p", "soccer", "epl", "Arsenal Women vs. Chelsea Women", ("Arsenal Women", "Chelsea Women"), T0,
               markets=(VMarket("polymarket", "m", "moneyline", (Leg("a", Sel("team", "Arsenal Women")), Leg("b", Sel("team", "Chelsea Women")))),))
    k = VGame("kalshi", "KXEPLGAME-26DEC01ARSCHE", "soccer", "epl", "Arsenal vs Chelsea", ("Arsenal", "Chelsea"), T0, kickoff_ts=T0,
              markets=(VMarket("kalshi", "KX-ARS", "moneyline", yes_no(Sel("team", "Arsenal")), yes_ask=0.5, no_ask=0.52),))
    got, rows = run(pm, [k])
    assert got == {} and rows[0][3] == "no_kalshi_game"


def test_us_team_edges():
    assert us_team("Los Angeles", "nfl") is None          # Rams and Chargers
    assert us_team("Los Angeles", "nba") is None
    assert us_team("New York", "nhl") is None             # Islanders and Rangers
    assert us_team("Los Angeles R", "nfl") == "los angeles rams"
    assert us_team("Knights", "nhl") == "vegas golden knights"
    assert us_team("Vegas", "nhl") == "vegas golden knights"
    assert us_team("Knights", "ncaab") is None            # no table for college: never guessed
    assert us_team("Washington", "nfl") == "washington commanders"
    assert us_team("Pacers", "nhl") is None               # right team, wrong league


def test_an_ambiguous_city_never_pairs():
    pm = VGame("polymarket", "p", "nfl", "nfl", "Rams vs. Chiefs", ("Rams", "Chiefs"), T0,
               markets=(VMarket("polymarket", "m", "moneyline", (Leg("a", Sel("team", "Rams")), Leg("b", Sel("team", "Chiefs")))),))
    k = VGame("kalshi", "KXNFLGAME-26DEC01LAKC", "nfl", "nfl", "Los Angeles vs Kansas City", ("Los Angeles", "Kansas City"), T0, kickoff_ts=T0,
              markets=(VMarket("kalshi", "KX-LA", "moneyline", yes_no(Sel("team", "Los Angeles")), yes_ask=0.5, no_ask=0.52),
                       VMarket("kalshi", "KX-KC", "moneyline", yes_no(Sel("team", "Kansas City")), yes_ask=0.5, no_ask=0.52)))
    got, _ = run(pm, [k])
    # both teams must agree: "Los Angeles" fits two NFL teams, so the Rams game does not pair on the strength of the city
    assert got.get("a") is None


def test_share_kickoff_gives_spread_and_total_the_game_winner_time():
    mk = lambda gid, kick: dataclasses.replace(k_game(gid=gid, kick=kick), raw_ts=kick + kalshi.KICKOFF_LEAD_S)  # noqa: E731
    games = [mk("KXEPLGAME-26DEC01COVIPS", T0), mk("KXEPLSPREAD-26DEC01COVIPS", T0 + 3600), mk("KXEPLTOTAL-26DEC01COVIPS", T0 + 3600),
             mk("KXEPLGAME-26DEC02AAABBB", T0 + 86400), mk("KXEPLSPREAD-26DEC03CCCDDD", T0 + 99999)]
    out = {g.game_id: g for g in kalshi.share_kickoff(games)}
    assert out["KXEPLSPREAD-26DEC01COVIPS"].kickoff_ts == T0 and out["KXEPLTOTAL-26DEC01COVIPS"].kickoff_ts == T0
    assert out["KXEPLSPREAD-26DEC01COVIPS"].raw_ts == T0 + kalshi.KICKOFF_LEAD_S
    assert out["KXEPLGAME-26DEC02AAABBB"].kickoff_ts == T0 + 86400                      # untouched
    assert out["KXEPLSPREAD-26DEC03CCCDDD"].kickoff_ts == T0 + 99999                    # no game-winner event for it: keeps its own


def test_a_doubleheader_inside_the_window_never_cross_pairs():
    ml = lambda mid: VMarket("polymarket", mid, "moneyline", (Leg("a" + mid, Sel("team", "Pacers")), Leg("b" + mid, Sel("team", "Cavaliers"))))  # noqa: E731
    g1 = dataclasses.replace(pm_game(markets=[ml("1")]), game_id="g1")
    g2 = dataclasses.replace(pm_game(start=T0 + 10 * 60, markets=[ml("2")]), game_id="g2")
    k = k_game(markets=[k_team("Indiana"), k_team("Cleveland")])
    cs, rows = cross.match_cross([g1, g2], [k])
    assert cs == [] and {r[3] for r in rows} == {"ambiguous_game"}
    # two Polymarket events of ONE game (same start: main and More Markets) are not a doubleheader
    g3 = dataclasses.replace(pm_game(markets=[ml("3")]), game_id="g3")
    cs, _ = cross.match_cross([g1, g3], [k])
    assert {c.pm_market_id for c in cs} == {"1", "3"}
    # two Kalshi events for the same teams inside the window: ambiguous too
    k2 = dataclasses.replace(k, game_id="KXNBAGAME-26DEC01INDCLE-G2", kickoff_ts=T0 + 600)
    assert cross.match_cross([g1], [k, k2])[0] == []


def test_gap_samples_and_percentiles():
    k = dataclasses.replace(k_game(markets=[k_team("Indiana"), k_team("Cleveland")], kick=T0 - 3 * 3600 + 7200), raw_ts=T0 + 3 * 3600 + 1800)   # 20 min past the window
    pm = pm_game(markets=[pm_ml()])
    assert cross.match_cross([pm], [k])[1][0][3] == "kickoff_gap"
    g = cross.gap_samples([pm], [k])
    assert g == {"nba": [3 * 3600 + 1800]}
    assert cross.percentiles([1, 2, 3, 4, 5]) == (1, 2, 3, 4, 5) and cross.percentiles([]) is None
    other_team = k_game(teams=("Indiana", "Boston"), markets=[k_team("Indiana")])
    assert cross.gap_samples([pm], [dataclasses.replace(other_team, raw_ts=T0)]) == {}
