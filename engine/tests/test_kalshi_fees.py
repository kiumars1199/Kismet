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
