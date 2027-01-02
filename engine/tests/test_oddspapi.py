import json
import pathlib

import pytest

from engine.fair.devig import fair_points
from pipeline.odds import common, oddspapi

FIX = json.loads((pathlib.Path(__file__).parent / "fixtures" / "oddspapi_boards.json").read_text())
KEY = "test-key"  # fake, for scrub tests


@pytest.fixture(autouse=True)
def _tmp_data(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))
    monkeypatch.setattr("time.sleep", lambda s: None)


class Resp:
    def __init__(self, status=200, data=None):
        self.status_code, self._d, self.text = status, data, json.dumps(data)

    def json(self):
        return self._d


class Sess:
    """Fake HTTP session. /account answers in OddsPapi's shape (it echoes the key) with `usage` requests counted."""

    def __init__(self, resp=None, exc=None, usage=0, account_status=200):
        self.calls, self.resp, self.exc, self.usage, self.account_status = [], resp, exc, usage, account_status

    def get(self, url, params=None, **kw):
        self.calls.append((url, dict(params or {})))
        if url.endswith("/account"):
            return Resp(self.account_status, {"api_key": KEY, "current_subscription_id": "s1",
                                              "subscriptions": [{"subscription_id": "s1", "request_count": self.usage}]})
        if self.exc:
            raise self.exc(f"boom for url: {url}?apiKey={params['apiKey']}")
        return self.resp

    def metered(self):
        return [c for c in self.calls if not c[0].endswith("/account")]


def test_catalogue_picks_full_game_markets_and_orders_outcomes():
    cat = oddspapi.catalogue(FIX["nba"]["markets"] + FIX["soccer"]["markets"])
    types = {v["type"] for v in cat.values()}
    assert {"moneyline", "total", "spread"} <= types
    for v in cat.values():
        assert list(v["outcomes"].values()) in (["home", "away"], ["home", "draw", "away"], ["over", "under"])
        assert v["period"] == ("fulltime" if v["sports"] == 10 else "result")


@pytest.mark.parametrize("sport,book", [("nba", "pinnacle"), ("soccer", "pinnacle"), ("nhl", "pinnacle")])
def test_parse_real_boards(sport, book):
    b = FIX[sport]
    cat = oddspapi.catalogue(b["markets"])
    snaps = oddspapi.parse_fixtures(b["fixtures"], cat, b["names"], sport, book)
    assert snaps
    ml = [s for s in snaps if s.market == "moneyline"]
    assert ml
    for s in snaps:
        assert s.source == "oddspapi" and s.book == "pinnacle" and not s.closing and s.ts <= s.start_ts + 1
        assert len(s.outcomes) == len(s.decimal_odds) and s.home and s.away and s.home != s.away
        pts = fair_points(s)
        assert abs(sum(p.prob for p in pts) - 1) < 1e-9 and len(pts) == len(s.outcomes)
    if sport == "soccer":
        assert ml[0].outcomes == ("home", "draw", "away")
    else:
        assert ml[0].outcomes == ("home", "away")           # result period: overtime included, no draw


def test_parse_skips_started_suspended_and_unnamed():
    b = FIX["nba"]
    cat = oddspapi.catalogue(b["markets"])
    fx = json.loads(json.dumps(b["fixtures"]))
    fx[0]["statusId"] = 1
    for bk in fx[1]["bookmakerOdds"].values():
        bk["suspended"] = True
    assert oddspapi.parse_fixtures(fx, cat, b["names"], "nba", "pinnacle") == []
    assert oddspapi.parse_fixtures(b["fixtures"], cat, {}, "nba", "pinnacle") == []
    assert oddspapi.parse_fixtures({"error": "x"}, cat, b["names"], "nba", "pinnacle") == []


def test_off_without_key(tmp_path):
    c = oddspapi.OddsPapi(key="", session=Sess())
    assert not c.enabled
    with pytest.raises(oddspapi.NoKey):
        c.league_odds([132])
    assert c.budget.used() == 0 and c.session.calls == []


def test_one_request_per_league_batch_and_it_is_counted():
    s = Sess(Resp(200, []))
    c = oddspapi.OddsPapi(key=KEY, session=s)
    c.league_odds([17, 8, 23, 35, 7, 99], "pinnacle")
    assert len(s.metered()) == 1 and c.budget.used() == 1
    url, params = s.metered()[0]
    assert url == "https://api.oddspapi.io/v4/odds-by-tournaments"
    assert params["tournamentIds"] == "17,8,23,35,7"           # API allows 5 per call
    assert params["bookmaker"] == "pinnacle" and params["apiKey"] == KEY


def test_refuses_at_230_without_calling(tmp_path):
    log = common.data_dir() / "request_log.jsonl"
    month = common.month_key()
    log.write_text(json.dumps({"source": "oddspapi", "month": month, "count": 230}) + "\n")
    s = Sess(Resp(200, []))
    c = oddspapi.OddsPapi(key=KEY, session=s)
    with pytest.raises(common.BudgetExceeded):
        c.league_odds([132])
    assert s.metered() == []


def test_remote_usage_overrides_a_fresh_local_log():
    s = Sess(Resp(200, []), usage=229)                         # a new checkout: local log empty, OddsPapi says 229
    c = oddspapi.OddsPapi(key=KEY, session=s)
    c.league_odds([132])                                       # 229 + 1 = 230 is allowed
    assert c.budget.used() == 230 and len(s.metered()) == 1
    with pytest.raises(common.BudgetExceeded):
        c.league_odds([132])
    assert len(s.metered()) == 1
    own = common.RequestBudget("oddspapi", 230, common.data_dir() / "other_log.jsonl")
    low = oddspapi.OddsPapi(key=KEY, budget=own, session=Sess(Resp(200, []), usage=0))   # local count is never lowered
    low.budget.reconcile(5)
    low.league_odds([132])
    assert low.budget.used() == 6


def test_fails_closed_when_account_unreadable():
    for kw in ({"account_status": 500}, {"account_status": 200, "usage": None}):
        s = Sess(Resp(200, []), **kw)
        c = oddspapi.OddsPapi(key=KEY, session=s)
        with pytest.raises(oddspapi.OddsPapiError):
            c.league_odds([132])
        assert s.metered() == [] and c.budget.used() == 0

def test_key_never_appears_in_errors_or_logs(capsys):
    c = oddspapi.OddsPapi(key=KEY, session=Sess(exc=ConnectionError))
    with pytest.raises(oddspapi.OddsPapiError) as e:
        c.league_odds([132])
    assert KEY not in str(e.value) and e.value.__cause__ is None and e.value.__suppress_context__
    c2 = oddspapi.OddsPapi(key=KEY, session=Sess(Resp(401, {"error": f"bad key {KEY}"})))
    with pytest.raises(oddspapi.OddsPapiError) as e2:
        c2.league_odds([132])
    assert KEY not in str(e2.value) and "401" in str(e2.value)
    for p in common.data_dir().rglob("*"):
        if p.is_file():
            assert KEY not in p.read_text()
    out = capsys.readouterr()
    assert KEY not in out.out + out.err


def test_catalogue_cached_after_first_call():
    s = Sess(Resp(200, FIX["nba"]["markets"]))
    c = oddspapi.OddsPapi(key=KEY, session=s)
    c.markets()
    c.markets()
    assert len(s.metered()) == 1 and c.budget.used() == 1


def test_refresh_spends_one_odds_request_per_league_and_skips_fresh(monkeypatch):
    b = FIX["nba"]
    c = oddspapi.OddsPapi(key=KEY, session=Sess())
    calls = []
    monkeypatch.setattr(c, "markets", lambda: b["markets"])
    monkeypatch.setattr(c, "participants", lambda sid: b["names"])
    monkeypatch.setattr(c, "league_odds", lambda ids, book="pinnacle": calls.append(ids) or b["fixtures"])
    got = oddspapi.refresh(c, sports=["nba"], log=lambda *_: None)
    assert got["nba"] > 0 and calls == [[132]]
    assert oddspapi.refresh(c, sports=["nba"], log=lambda *_: None) == {}      # fresh: no second request
    snaps = oddspapi.load_snapshots(["nba"])
    assert len(snaps) == got["nba"] and snaps[0].outcomes[0] in ("home", "over")


def test_refresh_without_key_is_a_noop():
    assert oddspapi.refresh(oddspapi.OddsPapi(key="", session=Sess()), log=lambda *_: None) == {}
