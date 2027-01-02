"""Kalshi series with their own fee (Dec 26): 0 = no fee, 0.5 = half. Read hourly, kept when Kalshi doesn't answer, written in kalshi_index.json's meta."""
import json

from pipeline import fetch_kalshi as k

SERIES = [
    {"ticker": "KXBTCY", "fee_type": "quadratic", "fee_multiplier": 0},
    {"ticker": "KXMLBEXTRAS", "fee_type": "quadratic", "fee_multiplier": 0.5},
    {"ticker": "KXNFLGAME", "fee_type": "quadratic_with_maker_fees", "fee_multiplier": 1},
    {"ticker": "KXODD", "fee_type": "flat", "fee_multiplier": 0},          # a fee we don't know how to work out: the standard one stays
    {"ticker": "KXNONE", "fee_type": "quadratic", "fee_multiplier": None},
]


class C:
    def __init__(self, series=None, down=False):
        self.series, self.down, self.asked, self.deadline = series, down, 0, None

    def get(self, path, **params):
        assert path == "/series"
        self.asked += 1
        if self.down:
            raise RuntimeError("rate limited")
        return {"series": self.series}


def test_only_series_with_their_own_fee_are_kept(tmp_path):
    p = str(tmp_path / "kalshi_fees.json")
    assert k.own_fees(C(SERIES), p, 1000) == {"KXBTCY": 0, "KXMLBEXTRAS": 0.5}


def test_asked_once_an_hour(tmp_path):
    p, c = str(tmp_path / "kalshi_fees.json"), C(SERIES)
    k.own_fees(c, p, 1000)
    k.own_fees(c, p, 1000 + k.FEES_TTL_S - 1)
    assert c.asked == 1
    c.series = SERIES[1:]
    assert k.own_fees(c, p, 1000 + k.FEES_TTL_S) == {"KXMLBEXTRAS": 0.5} and c.asked == 2


def test_an_empty_answer_keeps_the_last_list(tmp_path):
    p = str(tmp_path / "kalshi_fees.json")
    k.own_fees(C(SERIES), p, 1000)
    assert k.own_fees(C([]), p, 1000 + k.FEES_TTL_S) == {"KXBTCY": 0, "KXMLBEXTRAS": 0.5}


class Crawl(C):
    def get(self, path, **params):
        if path == "/series" and not params:
            return super().get(path)
        if path == "/events":
            return {"cursor": "", "events": [{"event_ticker": "KXBTCY-27", "series_ticker": "KXBTCY", "title": "Bitcoin", "markets": [
                {"ticker": "KXBTCY-27-B95", "yes_ask_dollars": "0.5000", "yes_bid_dollars": "0.4800", "close_time": "2027-01-01T05:00:00Z"}]}]}
        return {}


def test_the_index_carries_it_and_a_failed_read_never_costs_the_crawl(tmp_path):
    state = k.state_paths(str(tmp_path / "data" / "cache"))
    out = []
    k.build(Crawl(SERIES), state, now=1000, all_out=out)
    assert out[0]["meta"]["fee_mult"] == {"KXBTCY": 0, "KXMLBEXTRAS": 0.5}
    out = []
    data = k.build(Crawl(down=True), state, now=1000 + k.FEES_TTL_S, all_out=out)
    assert out[0]["meta"]["fee_mult"] == {"KXBTCY": 0, "KXMLBEXTRAS": 0.5}     # the last list
    assert data["markets"] and any("fees not refreshed" in n for n in data["meta"]["notes"])
    json.dumps(out[0])


class Special(Crawl):
    """One game with its own fee, one whose fee is written as its series', one bet with the fee waived until 2000 (unix)."""
    def get(self, path, **params):
        if path != "/events":
            return super().get(path, **params)
        m = lambda t, **k: {"ticker": t, "yes_ask_dollars": "0.5000", "yes_bid_dollars": "0.4800", "close_time": "2027-01-01T05:00:00Z", **k}
        return {"cursor": "", "events": [
            {"event_ticker": "KXBTCY-27", "series_ticker": "KXBTCY", "fee_type_override": "quadratic", "fee_multiplier_override": 1, "markets": [m("KXBTCY-27-A")]},
            {"event_ticker": "KXBTCY-28", "series_ticker": "KXBTCY", "fee_type_override": "quadratic", "fee_multiplier_override": 0, "markets": [m("KXBTCY-28-A")]},
            {"event_ticker": "KXNFLGAME-1", "series_ticker": "KXNFLGAME", "fee_type_override": "flat", "fee_multiplier_override": 0, "markets": [
                m("KXNFLGAME-1-A"), m("KXNFLGAME-1-B", fee_waiver_expiration_time="1970-01-01T00:33:20Z")]},
            {"event_ticker": "KXNFLGAME-2", "series_ticker": "KXNFLGAME", "fee_type_override": None, "fee_multiplier_override": None, "markets": [m("KXNFLGAME-2-A")]}]}


def test_a_fee_for_one_game_or_a_waived_bet_is_kept_by_ticker(tmp_path):
    state = k.state_paths(str(tmp_path / "data" / "cache"))
    series = {"KXBTCY": 0, "KXMLBEXTRAS": 0.5}
    for now, own in ((1999, {"KXBTCY-27-A": 1, "KXNFLGAME-1-B": 0}), (2000, {"KXBTCY-27-A": 1})):
        out = []
        k.build(Special(SERIES), state, now=now, all_out=out)
        assert out[0]["meta"]["fee_mult"] == {**series, **own}
