"""The Odds API (api.the-odds-api.com) free tier, a backup source. OFF without ODDS_API_KEY (no key exists yet).

Free tier: 500 credits a month. One call costs markets x regions credits (h2h+spreads+totals in one region = 3), and each
call is logged in data/odds/request_log.jsonl with that cost. The client refuses once the month would pass 450.
The key goes in the `apiKey` query param: scrubbed from every error, never logged. Pinnacle is in the `eu` region.
"""
from __future__ import annotations

import os
import time
from datetime import datetime

import requests

from engine.fair.contract import OddsSnapshot

from . import common

HOST = "https://api.the-odds-api.com/v4"
STOP_AT = 450
SPORT_KEYS = {"nba": "basketball_nba", "nfl": "americanfootball_nfl", "nhl": "icehockey_nhl",
              "soccer-epl": "soccer_epl", "soccer-ucl": "soccer_uefa_champs_league"}


class OddsApiError(RuntimeError):
    pass


class NoKey(OddsApiError):
    pass


class OddsApi:
    def __init__(self, key: str | None = None, budget: common.RequestBudget | None = None, session=None):
        self.key = key if key is not None else os.environ.get("ODDS_API_KEY", "")
        self.budget = budget or common.RequestBudget("oddsapi", STOP_AT)
        self.session = session or requests

    @property
    def enabled(self) -> bool:
        return bool(self.key)

    def odds(self, sport_key: str, markets=("h2h", "spreads", "totals"), regions=("eu",), bookmakers=("pinnacle",)):
        if not self.key:
            raise NoKey("ODDS_API_KEY is not set; The Odds API is off")
        cost = len(markets) * len(regions)
        self.budget.spend(endpoint=f"odds/{sport_key}", cost=cost)
        params = {"apiKey": self.key, "regions": ",".join(regions), "markets": ",".join(markets), "oddsFormat": "decimal",
                  "bookmakers": ",".join(bookmakers)}
        try:
            r = self.session.get(f"{HOST}/sports/{sport_key}/odds", params=params, timeout=60)
        except Exception as e:  # noqa: BLE001 - the message can carry the URL and so the key
            raise OddsApiError(f"request failed: {common.scrub(e, self.key)[:200]}") from None
        if r.status_code != 200:
            raise OddsApiError(f"HTTP {r.status_code} {common.scrub(getattr(r, 'text', ''), self.key)[:200]}")
        return r.json()


def _ts(s) -> int:
    return int(datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp())


def parse_events(events: list[dict], sport: str, now: int | None = None) -> list[OddsSnapshot]:
    """The Odds API events -> OddsSnapshots (h2h, totals, spreads). Spreads: `point` on the home outcome is the home line."""
    out: list[OddsSnapshot] = []
    for ev in events if isinstance(events, list) else []:
        home, away, start = ev.get("home_team"), ev.get("away_team"), ev.get("commence_time")
        if not home or not away or not start:
            continue
        start_ts = _ts(start)
        for bk in ev.get("bookmakers", []):
            for m in bk.get("markets", []):
                oc = m.get("outcomes", [])
                ts = _ts(m.get("last_update") or bk.get("last_update") or start)
                by = {o.get("name"): o for o in oc}
                if m["key"] == "h2h":
                    sides = [("home", home), ("draw", "Draw"), ("away", away)] if "Draw" in by else [("home", home), ("away", away)]
                    line = None
                    kind = "moneyline"
                elif m["key"] == "totals" and "Over" in by and "Under" in by:
                    sides, kind, line = [("over", "Over"), ("under", "Under")], "total", by["Over"].get("point")
                elif m["key"] == "spreads" and home in by and away in by:
                    sides, kind, line = [("home", home), ("away", away)], "spread", by[home].get("point")
                else:
                    continue
                if any(n not in by for _, n in sides) or (kind != "moneyline" and line is None):
                    continue
                out.append(OddsSnapshot(source="oddsapi", book=bk["key"], sport=sport, event_key=str(ev["id"]), home=home,
                                        away=away, start_ts=start_ts, market=kind,
                                        line=None if line is None else float(line), outcomes=tuple(s for s, _ in sides),
                                        decimal_odds=tuple(float(by[n]["price"]) for _, n in sides), ts=ts))
    return out
