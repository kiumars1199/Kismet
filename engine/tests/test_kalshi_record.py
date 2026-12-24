"""The record of Today's Kalshi bets (pipeline/kalshi_record.py): one bet per game, the likeliest winner, price fixed a day before."""
import json

import pytest

from pipeline import fetch_kalshi as k
from pipeline import kalshi_record as r

NOW = 1_798_000_000
H = 3600


def mk(game, team, bid, ask, start=NOW + 5 * H, series="KXNBAGAME", topic="sports.nba"):
    return {"ticker": f"{series}-{game}-{team}", "event_ticker": f"{series}-{game}", "title": f"Game {game}", "subtitle": team, "topic": topic,
            "yes_bid_cents": bid, "yes_ask_cents": ask, "start_ts": start}


def game(name, a=66, **kw):
    return [mk(name, "A", a - 2, a, **kw), mk(name, "B", 98 - a, 100 - a + 2, **kw)]


class Results:
    def __init__(self, results=None, fail=False):
        self.results, self.fail, self.asked, self.deadline = results or {}, fail, [], None

    def get(self, path, tickers):
        if self.fail:
            raise RuntimeError("down")
        self.asked += tickers.split(",")
        return {"markets": [{"ticker": t, "result": self.results.get(t, "")} for t in tickers.split(",")]}


def test_the_likeliest_winner_of_each_game_in_the_next_day():
    rows = r.favourites(game("G1") + game("LATER", start=NOW + 30 * H) + game("STARTED", start=NOW - 60) + game("NOSTART", start=None), NOW)
    assert list(rows) == ["KXNBAGAME-G1"]
    assert rows["KXNBAGAME-G1"]["ticker"].endswith("-A") and rows["KXNBAGAME-G1"]["ask"] == 0.66


@pytest.mark.parametrize("markets", [
    game("G", a=95),                                     # pays under 1.1x: not on Today
    [mk("G", "A", 50, 66), mk("G", "B", 34, 36)],        # quotes 16 points apart
    [mk("G", "A", 64, 66)],                              # the other side is not in the crawl
    [mk("G", "A", 64, 66), mk("G", "B", None, None)],    # or nobody trades it
    game("G", series="KXCS2GAME"), game("G", series="KXNBA1HGAME"), game("G", series="KXNBATOTAL"), game("G", topic="esports.lol"),
])
def test_what_is_never_recorded(markets):
    assert r.favourites(markets, NOW) == {}


def test_the_fee_and_the_return_match_the_site():
    assert round(1 / r.cost(0.66), 2) == 1.48   # apps/web/lib/kalshiHome.ts: 66c -> 1.48x
    f = r._figures([{"ask": 0.66, "won": True}, {"ask": 0.66, "won": False}])
    assert f == {"n": 2, "won": 0.5, "said": 0.66, "ret": round((1 / r.cost(0.66)) / 2 - 1, 4)}


def test_price_is_fixed_then_graded_once(tmp_path):
    st, out = str(tmp_path / "state.json"), str(tmp_path / "out.json")
    r.update(game("G1"), Results(), st, out, now=NOW)
    moved = Results({"KXNBAGAME-G1-A": "yes"})
    r.update(game("G1", a=80), moved, st, out, now=NOW + H)              # the price moved; the game has not started: nothing asked
    assert moved.asked == []
    r.update([], moved, st, out, now=NOW + 6 * H)                        # started an hour ago: still too soon
    assert moved.asked == []
    s = r.update([], moved, st, out, now=NOW + 8 * H)
    assert s["all"]["n"] == 1 and s["all"]["won"] == 1.0 and s["all"]["said"] == 0.66
    assert s["recent"][0]["pick"] == "A" and s["recent"][0]["won"] is True and s["meta"]["since"] == NOW
    assert [b["n"] for b in s["bands"]] == [0, 0, 1, 0, 0]
    again = r.update(game("G1", start=NOW + 20 * H), moved, st, out, now=NOW + 9 * H)   # listed again (a moved start): not a second bet
    assert again["all"]["n"] == 1 and again["meta"]["waiting"] == 0
    assert json.load(open(out)) == again


def test_a_game_with_no_result_is_counted_not_dropped(tmp_path):
    st, out = str(tmp_path / "state.json"), str(tmp_path / "out.json")
    r.update(game("G1"), Results(), st, out, now=NOW)
    s = r.update([], Results(), st, out, now=NOW + 15 * 86_400)
    assert s["all"]["n"] == 0 and s["meta"]["no_result"] == 1 and s["meta"]["waiting"] == 0


def test_an_outage_keeps_the_prices_and_asks_again(tmp_path):
    st, out = str(tmp_path / "state.json"), str(tmp_path / "out.json")
    r.update(game("G1"), Results(), st, out, now=NOW)
    s = r.update(game("G2", start=NOW + 20 * H), Results(fail=True), st, out, now=NOW + 8 * H)
    assert s["meta"]["waiting"] == 2
    s = r.update([], Results({"KXNBAGAME-G1-A": "no"}), st, out, now=NOW + 8 * H + 60)
    assert s["all"] == {"n": 1, "won": 0.0, "said": 0.66, "ret": -1.0} and s["meta"]["waiting"] == 1


def test_a_broken_state_file_is_never_started_over(tmp_path):
    st = tmp_path / "state.json"
    st.write_text('{"open": {')
    with pytest.raises(ValueError):
        r.update(game("G1"), Results(), str(st), str(tmp_path / "out.json"), now=NOW)
    assert st.read_text() == '{"open": {' and not (tmp_path / "out.json").exists()


def test_the_crawl_writes_it_and_survives_its_failure(tmp_path, monkeypatch):
    from engine.tests.test_kalshi import FakeClient
    out = tmp_path / "output" / "kalshi.json"
    k.run(str(out), str(tmp_path / "data" / "cache"), client=FakeClient())
    assert json.load(open(tmp_path / "output" / "kalshi_record.json"))["all"]["n"] == 0
    monkeypatch.setattr(r, "update", lambda *a, **kw: 1 / 0)
    assert k.run(str(out), str(tmp_path / "data" / "cache"), client=FakeClient())["markets"]
