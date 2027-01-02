from types import SimpleNamespace as NS

from engine.honest_backtest.teams import kalshi_teams, match_fixture, outcome_of, sim, ticker_date


def fx(home, away, start):
    return NS(home=home, away=away, start_ts=start)


def test_name_similarity_pairs():
    for a, b in [("Man United", "Manchester United"), ("Nott'm Forest", "Nottingham Forest"), ("Wolves", "Wolverhampton Wanderers"),
                 ("Brighton", "Brighton & Hove Albion"), ("Ath Madrid", "Atletico Madrid"), ("Leeds", "Leeds United"),
                 ("M'gladbach", "Borussia Monchengladbach"), ("Spurs", "Tottenham")]:
        assert sim(a, b) >= 0.85, (a, b)
    assert sim("Arsenal", "Chelsea") < 0.6


def test_ticker_date_and_rules_parsing():
    assert ticker_date("KXEPLGAME-25AUG16ARSMCI") == 1755302400
    assert kalshi_teams("If Tottenham wins the Hull City vs Tottenham professional EPL soccer game") == ("Hull City", "Tottenham")
    assert kalshi_teams("If Tie is the result of the Fulham vs Manchester United professional EPL") == ("Fulham", "Manchester United")


def test_match_fixture_uses_date_and_team_pair():
    d = ticker_date("KXEPLGAME-25AUG16ARSMCI")
    a = fx("Man City", "Arsenal", d + 14 * 3600)
    b = fx("Chelsea", "Fulham", d + 14 * 3600)
    far = fx("Man City", "Arsenal", d + 20 * 86400)
    f, swapped = match_fixture(("Arsenal", "Manchester City"), d, [a, b, far])
    assert f is a and swapped
    assert match_fixture(("Brentford", "Everton"), d, [a, b]) is None


def test_outcome_label():
    f = fx("Man City", "Arsenal", 0)
    assert outcome_of("Tie", f) == "draw"
    assert outcome_of("Manchester City", f) == "home"
    assert outcome_of("Arsenal", f) == "away"
    assert outcome_of("Liverpool", f) is None
