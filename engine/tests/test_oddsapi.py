import json

import pytest

from pipeline.odds import common, oddsapi

KEY = "oa-secret-789"
EVENTS = [{
    "id": "ev1", "sport_key": "basketball_nba", "commence_time": "2026-12-03T00:30:00Z",
    "home_team": "Boston Celtics", "away_team": "Chicago Bulls",
    "bookmakers": [{"key": "pinnacle", "last_update": "2026-12-02T15:00:00Z", "markets": [
        {"key": "h2h", "outcomes": [{"name": "Boston Celtics", "price": 1.45}, {"name": "Chicago Bulls", "price": 2.85}]},
        {"key": "totals", "outcomes": [{"name": "Over", "price": 1.91, "point": 226.5}, {"name": "Under", "price": 1.95, "point": 226.5}]},
        {"key": "spreads", "outcomes": [{"name": "Boston Celtics", "price": 1.9, "point": -7.5}, {"name": "Chicago Bulls", "price": 1.96, "point": 7.5}]},
    ]}]}]


@pytest.fixture(autouse=True)
def _tmp(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))


class Sess:
    def __init__(self, data=None, status=200):
        self.calls, self.data, self.status = [], data, status

    def get(self, url, params=None, **kw):
        self.calls.append((url, params))

        class R:
            status_code, text = self.status, "x"
            json = lambda s: self.data  # noqa: E731
        return R()


def test_parse_events():
    s = oddsapi.parse_events(EVENTS, "nba")
    by = {x.market: x for x in s}
    assert by["moneyline"].decimal_odds == (1.45, 2.85) and by["moneyline"].outcomes == ("home", "away")
    assert by["total"].line == 226.5 and by["spread"].line == -7.5
    assert all(x.source == "oddsapi" and x.book == "pinnacle" for x in s)


def test_off_without_key():
    c = oddsapi.OddsApi(key="", session=Sess())
    assert not c.enabled
    with pytest.raises(oddsapi.NoKey):
        c.odds("basketball_nba")
    assert c.session.calls == [] and c.budget.used() == 0


def test_cost_is_markets_times_regions_and_stops_at_450():
    c = oddsapi.OddsApi(key=KEY, session=Sess([]))
    c.odds("basketball_nba")
    assert c.budget.used() == 3
    p = common.data_dir() / "request_log.jsonl"
    p.write_text(json.dumps({"source": "oddsapi", "month": common.month_key(), "count": 448}) + "\n")
    with pytest.raises(common.BudgetExceeded):
        c.odds("basketball_nba")                 # would cost 3, 448 + 3 > 450
    assert len(c.session.calls) == 1


def test_key_scrubbed_from_errors():
    c = oddsapi.OddsApi(key=KEY, session=Sess(status=401))
    with pytest.raises(oddsapi.OddsApiError) as e:
        c.odds("basketball_nba")
    assert KEY not in str(e.value)
