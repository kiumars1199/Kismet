"""Game start estimate in kalshi_index.json (start_ts, the 11th column): the engine's kick-off rule, shared per game."""
from engine.match.kalshi import KICKOFF_LEAD_S
from pipeline import fetch_kalshi as k


def ev(ticker, occ=None, exp=None, n=1):
    mk = [{"ticker": f"{ticker}-{i}", **({"occurrence_datetime": occ} if occ else {}),
           **({"expected_expiration_time": exp} if exp else {})} for i in range(n)]
    return {"event_ticker": ticker, "markets": mk}


def test_game_and_props_share_the_game_start():
    game = k.epoch("2026-12-07T01:00:00Z")
    out = k.event_kickoffs([
        ev("KXNFLGAME-26DEC06MIADEN", occ="2026-12-07T01:00:00Z", n=2),
        ev("KXNFLPASSYDS-26DEC06MIADEN", occ="2026-12-14T00:00:00Z"),    # a prop event with its own, later time
        ev("KXNFLGAME-26DEC07PHIARI", exp="2026-12-08T03:00:00Z"),       # no occurrence_datetime: expected_expiration_time
        ev("KXNFLRECYDS-26DEC07PHIARI", occ="2026-12-09T00:00:00Z"),
    ])
    assert out["KXNFLGAME-26DEC06MIADEN"] == game - KICKOFF_LEAD_S
    assert out["KXNFLPASSYDS-26DEC06MIADEN"] == game - KICKOFF_LEAD_S
    phi = k.epoch("2026-12-08T03:00:00Z") - KICKOFF_LEAD_S
    assert out["KXNFLGAME-26DEC07PHIARI"] == out["KXNFLRECYDS-26DEC07PHIARI"] == phi


def test_missing_times_are_null():
    out = k.event_kickoffs([ev("KXOTHER-X"), ev("KXFOO-26DEC06AB", occ="garbage")])
    assert out == {"KXOTHER-X": None, "KXFOO-26DEC06AB": None}


def test_prop_without_a_game_event_uses_its_own_time():
    out = k.event_kickoffs([ev("KXNFLPASSYDS-26DEC06XXYY", occ="2026-12-07T01:00:00Z")])
    assert out["KXNFLPASSYDS-26DEC06XXYY"] == k.epoch("2026-12-07T01:00:00Z") - KICKOFF_LEAD_S


class OneEvent:
    def get(self, path, **params):
        return {"cursor": "", "events": [{**ev("KXNFLGAME-26DEC06MIADEN", occ="2026-12-07T01:00:00Z"), "title": "Miami vs Denver",
                                          "series_ticker": "KXNFLGAME"}]}


def test_crawl_rows_and_index_carry_start_ts():
    class C:
        deadline = None
        get = OneEvent().get
    markets, _, _ = k.crawl(C())
    want = k.epoch("2026-12-07T01:00:00Z") - KICKOFF_LEAD_S
    assert markets[0]["start_ts"] == want
    idx = k.index_of(markets, 1)
    assert k.INDEX_COLUMNS[-1] == "start_ts" and idx["rows"][0][-1] == want and len(idx["rows"][0]) == len(k.INDEX_COLUMNS)


def test_only_games_get_a_start():
    """Audit, Dec 12: a crypto or weather market has no kick-off; its start stays null, so it lists until it closes."""
    assert k.game_topic("sports.nfl") and k.game_topic("sports") and k.game_topic("other") and k.game_topic(None)
    assert not k.game_topic("crypto") and not k.game_topic("weather") and not k.game_topic("economics.fed")


def test_sub_cent_prices_keep_their_tenths():
    """Audit, Dec 12: "0.0450" is 4.5 cents (Kalshi pays 20.83x after the fee), not 4 (23.43x)."""
    c = lambda v: k.cents({"yes_ask_dollars": v}, "yes_ask")  # noqa: E731
    assert (c("0.0450"), c("0.0250"), c("0.0150"), c("0.5200"), c("0.0050"), c("0.9950")) == (4.5, 2.5, 1.5, 52, 0.5, 99.5)
    assert c("0.0004") is None and c("1.0000") is None and c(None) is None and c("nan") is None
    assert k.leg_ask({"yes_bid_dollars": "0.9530"}, "no") == 4.7
