"""Polymarket sports events (Gamma API) -> VGame. A game is several events: the main one (moneyline), "More Markets"
(spreads, totals, team totals, halves), "Player Props", "Exact Score" and so on. They share the game's two teams, so the
matcher is given one VGame per event and each market inside it.

Shapes (checked on the live API, Dec 2026):
  moneyline  US sports: one market, outcomes [teamA, teamB]. Soccer: one market per result, outcomes [Yes, No], and
             groupItemTitle is the team (or "Draw (A vs. B)").
  spreads    outcomes [teamA, teamB], `line` is teamA's handicap ("Spread: Hornets (-2.5)" -> Hornets -2.5).
  totals     outcomes [Over, Under], `line` the points.
Gamma pages by offset and answers 422 past its limit: paging stops there. Series ids come from /sports.
"""
from __future__ import annotations

import json
import re
import time
from datetime import datetime

import requests

from .model import Leg, Sel, VGame, VMarket

GAMMA = "https://gamma-api.polymarket.com"
# our sport slug, league key, Gamma series id (from /sports)
SERIES = {
    "nba": ("nba", "nba", 10345), "nfl": ("nfl", "nfl", 12185), "nhl": ("nhl", "nhl", 10346),
    "epl": ("soccer", "epl", 10188), "lal": ("soccer", "laliga", 10193), "bun": ("soccer", "bundesliga", 10194),
    "sea": ("soccer", "seriea", 10203), "fl1": ("soccer", "ligue1", 10195), "ucl": ("soccer", "ucl", 10204),
    "mls": ("soccer", "mls", 10189), "cbb": ("ncaab", "ncaamb", 10470), "cfb": ("cfb", "ncaaf", 12756),
}
PERIOD_TYPES = re.compile(r"(first_half|second_half|half|q[1-4]|quarter|period|inning)", re.I)
UA = "Kismet scanner"


def _ts(s) -> int | None:
    try:
        return int(datetime.fromisoformat(str(s).replace("Z", "+00:00").replace(" ", "T")).timestamp())
    except ValueError:
        return None


def _j(v):
    if isinstance(v, str):
        try:
            return json.loads(v)
        except ValueError:
            return []
    return v or []


def _teams(title: str) -> tuple[str, str] | None:
    t = (title or "").split(" - ")[0]
    m = re.match(r"^(?P<a>.+?)\s+vs\.?\s+(?P<b>.+)$", t.strip(), re.I)
    return (m["a"].strip(), m["b"].strip()) if m else None


def _unsupported(kind: str) -> str:
    if PERIOD_TYPES.search(kind or ""):
        return "period_unsupported"
    if "team_total" in (kind or ""):
        return "team_total_unsupported"
    return "prop_unsupported"


def _market(m: dict, teams) -> VMarket:
    cid, kind = m.get("conditionId", ""), m.get("sportsMarketType") or ""
    outs, toks = _j(m.get("outcomes")), _j(m.get("clobTokenIds"))
    label = m.get("question", "")
    if len(outs) != 2 or len(toks) != 2 or kind not in ("moneyline", "spreads", "totals"):
        return VMarket("polymarket", cid, "other", (), unsupported=_unsupported(kind), label=label)
    yes_no = [str(o).lower() for o in outs] == ["yes", "no"]
    if kind == "moneyline":
        if yes_no:
            who = (m.get("groupItemTitle") or "").strip()
            sel = Sel("draw") if who.lower().startswith("draw") else Sel("team", who)
            return VMarket("polymarket", cid, "moneyline", (Leg(toks[0], sel), Leg(toks[1], Sel(sel.kind, sel.team, True))), label=label)
        return VMarket("polymarket", cid, "moneyline", (Leg(toks[0], Sel("team", outs[0])), Leg(toks[1], Sel("team", outs[1]))), label=label)
    line = m.get("line")
    if line is None:
        return VMarket("polymarket", cid, "other", (), unsupported="no_line", label=label)
    if kind == "totals":
        if [str(o).lower() for o in outs] != ["over", "under"]:
            return VMarket("polymarket", cid, "other", (), unsupported="total_shape_unsupported", label=label)
        return VMarket("polymarket", cid, "total", (Leg(toks[0], Sel("over")), Leg(toks[1], Sel("over", None, True))), line=float(line), label=label)
    if yes_no:
        return VMarket("polymarket", cid, "other", (), unsupported="spread_shape_unsupported", label=label)
    s = Sel("team", outs[0])
    return VMarket("polymarket", cid, "spread", (Leg(toks[0], s), Leg(toks[1], Sel("team", outs[0], True))), line=float(line),
                   spread_team=outs[0], label=label)


def parse_event(ev: dict, sport: str, league: str) -> VGame | None:
    teams = _teams(ev.get("title", ""))
    start = _ts(ev.get("startTime")) or next((_ts(m.get("gameStartTime")) for m in ev.get("markets", []) if m.get("gameStartTime")), None)
    if not teams or start is None or ev.get("ended") or ev.get("closed"):
        return None
    mk = tuple(_market(m, teams) for m in ev.get("markets", []) if not m.get("closed"))
    return VGame("polymarket", str(ev.get("slug") or ev.get("id")), sport, league, ev.get("title", ""), teams, start,
                 start_slack_s=(2 * 3600, 2 * 3600), markets=mk)


def fetch_events(series_id: int, session=None, sleep=time.sleep, now=None, page=100, max_pages=40) -> list[dict]:
    s = session or requests
    out: list[dict] = []
    end_min = datetime.fromtimestamp((now or time.time()) - 6 * 3600).strftime("%Y-%m-%dT%H:%M:%SZ")
    for i in range(max_pages):
        params = {"series_id": series_id, "active": "true", "closed": "false", "limit": page, "offset": i * page,
                  "end_date_min": end_min}
        for attempt in range(4):
            r = s.get(f"{GAMMA}/events", params=params, headers={"User-Agent": UA}, timeout=40)
            if r.status_code == 429 or r.status_code >= 500:
                sleep(2 ** attempt)
                continue
            break
        if r.status_code == 422:      # offset past Gamma's paging limit: we have what it will give
            break
        r.raise_for_status()
        rows = r.json()
        out += rows
        if len(rows) < page:
            break
        sleep(0.3)
    return out


def fetch_games(leagues=None, session=None, log=print) -> list[VGame]:
    games: list[VGame] = []
    for key in leagues or SERIES:
        sport, league, sid = SERIES[key]
        evs = fetch_events(sid, session)
        n = 0
        for ev in evs:
            try:
                g = parse_event(ev, sport, league)
            except (KeyError, TypeError, ValueError, AttributeError):   # one malformed event never loses the rest
                continue
            if g:
                games.append(g)
                n += 1
        log(f"polymarket {key}: {len(evs)} events, {n} games")
    return games
