"""F3: every open Kalshi series maps to a topic id that exists in apps/web/lib/taxonomy.ts.
kalshi_series.json is a hand-built list of real-looking series tickers (not a live crawl); taxonomy_ids.json mirrors
Object.keys(TAXONOMY) and is kept in sync by apps/web/test/taxonomy-ids.test.ts."""
import json
import os

from engine.kalshi_topics import topic_of

FIX = os.path.join(os.path.dirname(__file__), "fixtures")
SERIES = json.load(open(os.path.join(FIX, "kalshi_series.json")))
IDS = set(json.load(open(os.path.join(FIX, "taxonomy_ids.json"))))


def specific(t):
    return t != "other" and not t.endswith(".other")


def test_fixture_is_big_enough():
    assert len(SERIES) >= 100


def test_every_topic_exists_in_taxonomy():
    bad = [(s["series"], topic_of(s["series"], s["title"])) for s in SERIES if topic_of(s["series"], s["title"]) not in IDS]
    assert not bad, bad


def test_at_least_95_percent_map_to_a_non_other_topic():
    # SPEC F3: not the catch-all "other". A known category's own "<cat>.other" bucket (e.g. crypto.other) counts.
    hits = sum(topic_of(s["series"], s["title"]) != "other" for s in SERIES)
    assert hits / len(SERIES) >= 0.95, f"{hits}/{len(SERIES)}"


def test_at_least_90_percent_get_a_specific_topic():
    hits = sum(specific(topic_of(s["series"], s["title"])) for s in SERIES)
    assert hits / len(SERIES) >= 0.90, f"{hits}/{len(SERIES)}"


def test_known_series():
    assert topic_of("KXNFLGAME-26NOV20INDHOU") == "sports.nfl"
    assert topic_of("KXHIGHNY") == "weather.highest-temperature"
    assert topic_of("KXBTCD") == "crypto.bitcoin"
    assert topic_of("KXNEWTHING", "Will the Senate pass a bill") == "politics.elections"
    assert topic_of("KXQQQ", "nothing") == "other"


def test_keyword_fallback_matches_whole_words_only():
    # substrings that used to misfire: rain in Ukraine, snow in Snowden, gold in Golden, war in Warriors
    assert topic_of("KXQ1", "Will Snowden be pardoned?") == "other"
    assert topic_of("KXQ2", "Will Ukraine and Russia sign a ceasefire?") == "geopolitics"
    assert topic_of("KXQ3", "Golden State Warriors win the title") != "finance.commodities"
    assert topic_of("KXQ3", "Golden State Warriors win the title") != "geopolitics"
    assert topic_of("KXQ4", "Golden Globe Best Drama") != "finance.commodities"
    assert topic_of("KXQ5", "Gold above 3000 on Dec 31") == "finance.commodities"
    assert topic_of("KXQ6", "Will it rain in Seattle?") == "weather.precipitation"
    assert topic_of("KXQ6", "Will it rains again") == "weather.precipitation"
    assert topic_of("KXQ7", "War in Taiwan by June") == "geopolitics"
    assert topic_of("KXQ8", "Brain scan startup raises money") == "other"   # brain is not rain
    assert topic_of("KXQ9", "Warriors at Lakers") != "geopolitics"


def test_short_prefixes_no_longer_swallow_other_series():
    assert topic_of("KXSOLAR", "Solar capacity added this year") == "other"       # was crypto.solana (SOL prefix)
    assert topic_of("KXGOVSHUT", "Government shutdown before January") == "politics.congress"   # was politics.elections (GOV)
    assert topic_of("KXSOLD", "Solana price today") == "crypto.solana"
    assert topic_of("KXGOVPARTYCA", "California governor party") == "politics.elections"
    assert topic_of("KXWARRIORS", "Warriors at Lakers") != "geopolitics"


def test_fixture_has_series_that_only_the_keyword_fallback_can_place():
    from engine import kalshi_topics as k
    prefixes = [p for p, _ in k.SERIES]
    missed = [x for x in SERIES if not any(x["series"].upper()[2:].startswith(p) for p in prefixes)]
    assert len(missed) >= 10
    assert all(topic_of(x["series"], x["title"]) in IDS for x in missed)
    assert sum(topic_of(x["series"], x["title"]) != "other" for x in missed) >= 0.9 * len(missed)


def test_kalshi_category_and_sport_decide_first():
    # Dec 23 2026, real open events
    S = "Sports"
    assert topic_of("KXFIBAECUPTOTAL", "Valmiera Glass Via vs Manchester Basketball: Total Points", S, "Basketball") == "sports.other"
    assert topic_of("KXNBAGAME", "Lakers vs Celtics", S, "Basketball") == "sports.nba"
    assert topic_of("KXWNBAMVP", "Women's Pro Basketball MVP Winner", S, "Basketball") == "sports.other"
    assert topic_of("KXNCAAWBWINS", "UConn Basketball wins", S, "Basketball") == "sports.ncaab"
    assert topic_of("KXCBA", "China CBA Champion", S, "Basketball") == "sports.other"
    assert topic_of("KXNCAABB", "College Baseball World Series Champion", S, "Baseball") == "sports.mlb"
    assert topic_of("KXJLEAGUEGAME", "Kobe vs Urawa", S, "Soccer") == "sports.soccer"
    assert topic_of("KXEPLGAME", "Arsenal vs Everton", S, "Soccer") == "sports.soccer.premier-league"
    assert topic_of("KXUSOPENCUPGAME", "Miami vs Orlando", S, "Soccer") == "sports.soccer"
    assert topic_of("KXLALIGA2HTOTAL", "Getafe vs Betis: 2nd Half", S, "Soccer") == "sports.soccer.la-liga"
    assert topic_of("KXITFMATCH", "Di Vita vs Miletich", S, "Tennis") == "sports.tennis"
    assert topic_of("KXWTTMATCH", "Sun vs Wang: Table Tennis", S, "Table Tennis") == "sports.other"
    assert topic_of("KXT20MATCH", "Melbourne Renegades vs Hobart Hurricanes", S, "Cricket") == "sports.cricket"
    assert topic_of("KXMLBBGAME", "Onic vs RRQ", S, "Esports") == "sports.esports"
    assert topic_of("KXUCLACOACH", "UCLA Next Coach", S, "Football") == "sports.other"
    assert topic_of("KXSB", "Pro Football Champion", S, "Football") == "sports.nfl"
    assert topic_of("KXNCAAFCONFLEAVE", "LSU to leave the SEC before 2027?", S, "Football") == "sports.cfb"
    assert topic_of("KXCOACHOUTNBADATE", "Mike Brown: Out by Date", S, "Basketball") == "sports.nba"
    assert topic_of("KXBBALLTEAMUSA", "2028 Team USA Men's Basketball Roster", S, "2028 Olympics") == "sports.other"
    assert topic_of("KXSOMETHINGNEW", "A vs B", S) == "sports.other"
    assert topic_of("KXNFLXREV", "Netflix revenue in Q4 2026", "Financials") == "culture.top-netflix"
    assert topic_of("KXUCLARATE", "UCLA Admissions Rate in Fall 2027", "Entertainment") == "other"



def test_rotten_tomatoes_bets_are_movies():   # Jan 1: they were "other", so the topic Movies was empty
    assert topic_of("KXRT", "The Beekeeper 2 · Rotten Tomatoes score", "Entertainment") == "culture.movies"
    assert topic_of("KXRT", "Lords of War · Rotten Tomatoes score", "Entertainment") == "culture.movies"   # not world news


def test_every_topic_it_can_return_exists():
    from engine.kalshi_topics import KEYWORDS, LEAGUES, SERIES as RULES, SPORT
    ids = {t for _, t in RULES} | {t for _, t in KEYWORDS} | set(SPORT.values()) | {t for v in LEAGUES.values() for t in v}
    assert ids | {"sports.other", "other"} <= IDS, ids - IDS
