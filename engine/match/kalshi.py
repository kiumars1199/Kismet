"""Kalshi sports markets -> VGame. Game-winner, spread and total series per league (KX<L>GAME / SPREAD / TOTAL).

Kalshi's shapes (checked on the live API, Dec 2026):
  GAME   one market per team ("Indiana wins") and, in soccer, "Tie". yes_sub_title is the team name.
  SPREAD one market per team and margin: "Cleveland wins by over 29.5 points", floor_strike 29.5, YES = margin > 29.5.
  TOTAL  one market per line: "Over 209.5 points", floor_strike 209.5, YES = over.
occurrence_datetime is the expected END-ish time, not kick-off (it runs 1 to 3 h after the start), so the parser reads it as
kick-off + 3..4 h. All of the sport is regulation + overtime for the US leagues, 90 minutes for soccer.
"""
from __future__ import annotations

import dataclasses
import re
from datetime import datetime

from .model import Leg, Sel, VGame, VMarket

# Kalshi series stem -> (our sport slug, league key)
LEAGUES = {
    "NBA": ("nba", "nba"), "NFL": ("nfl", "nfl"), "NHL": ("nhl", "nhl"),
    "EPL": ("soccer", "epl"), "UCL": ("soccer", "ucl"), "LALIGA": ("soccer", "laliga"), "BUNDESLIGA": ("soccer", "bundesliga"),
    "SERIEA": ("soccer", "seriea"), "LIGUE1": ("soccer", "ligue1"), "MLS": ("soccer", "mls"),
    "NCAAMB": ("ncaab", "ncaamb"), "NCAAF": ("cfb", "ncaaf"),
}
KINDS = {"GAME": "moneyline", "SPREAD": "spread", "TOTAL": "total"}
PERIOD_WORDS = re.compile(r"\b(1st|2nd|3rd|4th|first|second|third|fourth|half|quarter|period|inning)\b", re.I)
SPREAD_RE = re.compile(r"^(?P<team>.+?) wins by (?:over|more than) (?P<n>[\d.]+)", re.I)


def series_list() -> list[tuple[str, str, str, str]]:
    """[(series_ticker, kind, sport, league)] for every league and kind we cover."""
    return [(f"KX{stem}{k}", kind, sport, league) for stem, (sport, league) in LEAGUES.items() for k, kind in KINDS.items()]


def _ts(s) -> int | None:
    try:
        return int(datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp())
    except ValueError:
        return None


def _teams(title: str) -> tuple[str, str] | None:
    t = re.split(r":\s", title or "", maxsplit=1)[0]
    m = re.match(r"^(?P<a>.+?)\s+(?:vs\.?|at|@)\s+(?P<b>.+)$", t.strip(), re.I)
    return (m["a"].strip(), m["b"].strip()) if m else None


KICKOFF_LEAD_S = 3 * 3600   # occurrence_datetime minus this = kick-off (NBA 00:00Z game -> 03:00Z; checked live Dec 4: median 3.00 h in every sport, match-report.md)


def _px(m: dict, name: str):
    """Price 0-1 from `<name>_dollars` (fixed-point string) or the legacy integer cents `<name>`; None when absent or 0."""
    for key, scale in ((f"{name}_dollars", 1), (name, 100)):
        try:
            v = float(m[key]) / scale
        except (KeyError, TypeError, ValueError):
            continue
        # Kalshi quotes to a tenth of a cent near the tails (0.5c, 99.5c: the crawl's cents() agrees, Dec 12); 0 or 100 is no quote
        return round(v, 4) if 0 < round(v * 1000) < 1000 else None
    return None


MIN_ASK_CONTRACTS = 10   # an ask with fewer contracts behind it is not a price you can take for a casual bet


def _size(m: dict, name: str):
    """Contracts at the ask from `<name>_size_fp` / `<name>_size` when Kalshi's market object carries them (field names are a
    guess: not checked against the live API); None when absent, which means "unknown", never "empty"."""
    for key in (f"{name}_size_fp", f"{name}_size"):
        try:
            return float(m[key])
        except (KeyError, TypeError, ValueError):
            continue
    return None


def _ask(m: dict, name: str):
    """The ask, or None when the price is unusable or the size at the ask is known and under MIN_ASK_CONTRACTS."""
    px, size = _px(m, name), _size(m, name)
    return None if px is None or (size is not None and size < MIN_ASK_CONTRACTS) else px


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def parse_event(ev: dict, kind: str, sport: str, league: str) -> VGame | None:
    teams = _teams(ev.get("title", ""))
    if not teams:
        return None
    mk, occ = [], []
    for m in ev.get("markets", []):
        t = _ts(m.get("occurrence_datetime") or m.get("expected_expiration_time"))
        if t:
            occ.append(t)
        mk.append(dataclasses.replace(_market(m, kind, teams), yes_ask=_ask(m, "yes_ask"), no_ask=_ask(m, "no_ask"),
                                      url=f"https://kalshi.com/markets/{(ev.get('series_ticker') or '').lower()}"))
    if not occ:
        return None
    # occurrence_datetime is 3 to 4 h after kick-off: start_ts = occ - 2 h, and the odds start must fall in [start_ts - 3 h, start_ts + 1 h]
    return VGame(venue="kalshi", game_id=ev["event_ticker"], sport=sport, league=league, title=ev.get("title", ""),
                 teams=teams, start_ts=min(occ) - 2 * 3600, start_slack_s=(3 * 3600, 1 * 3600), markets=tuple(mk),
                 kickoff_ts=min(occ) - KICKOFF_LEAD_S, raw_ts=min(occ))


def _market(m: dict, kind: str, teams) -> VMarket:
    tk, sub, title = m["ticker"], (m.get("yes_sub_title") or "").strip(), m.get("title") or ""
    label = title or sub
    legs_for = lambda sel: (Leg("yes", sel), Leg("no", Sel(sel.kind, sel.team, True)))  # noqa: E731
    if PERIOD_WORDS.search(title) and "full game" not in title.lower():
        return VMarket("kalshi", tk, "other", (), unsupported="period_unsupported", label=label)
    if kind == "moneyline":
        if sub.lower() in ("tie", "draw"):
            return VMarket("kalshi", tk, "moneyline", legs_for(Sel("draw")), label=label)
        return VMarket("kalshi", tk, "moneyline", legs_for(Sel("team", sub)), label=label)
    n = _num(m.get("floor_strike"))
    if n is None:
        return VMarket("kalshi", tk, "other", (), unsupported="no_line", label=label)
    if kind == "total":
        if m.get("strike_type") != "greater" or not re.search(r"\bover\b", sub, re.I):
            return VMarket("kalshi", tk, "other", (), unsupported="total_shape_unsupported", label=label)
        return VMarket("kalshi", tk, "total", legs_for(Sel("over")), line=n, label=label)
    if kind == "spread":
        sm = SPREAD_RE.match(sub)
        if m.get("strike_type") != "greater" or not sm:
            return VMarket("kalshi", tk, "other", (), unsupported="spread_shape_unsupported", label=label)
        return VMarket("kalshi", tk, "spread", legs_for(Sel("team", sm["team"].strip())), line=-n,
                       spread_team=sm["team"].strip(), label=label)
    return VMarket("kalshi", tk, "other", (), unsupported="prop_unsupported", label=label)


def share_kickoff(games: list[VGame]) -> list[VGame]:
    """Spread and total events of one game can carry a different occurrence time than the game-winner event (soccer, seen
    in the Dec 2026 samples). Events of one game share the ticker tail ("26DEC01INDCLE"): give them all the game-winner
    event's kick-off estimate, so a spread is judged on the same time as the moneyline."""
    tail = lambda g: g.game_id.split("-", 1)[1] if "-" in g.game_id else g.game_id  # noqa: E731
    main = {tail(g): (g.kickoff_ts, g.raw_ts) for g in games if g.game_id.startswith("KX") and g.game_id.split("-")[0].endswith("GAME")}
    return [dataclasses.replace(g, kickoff_ts=main[tail(g)][0], raw_ts=main[tail(g)][1]) if tail(g) in main and main[tail(g)][0] else g
            for g in games]


def fetch_games(client, series=None, log=print) -> list[VGame]:
    """Every open game in the series we cover. `client` is pipeline.fetch_kalshi.Client (cache, pause, backoff)."""
    games: list[VGame] = []
    for ticker, kind, sport, league in series or series_list():
        cursor, pages = None, 0
        while pages < 20:
            params = {"series_ticker": ticker, "status": "open", "with_nested_markets": "true", "limit": 200}
            if cursor:
                params["cursor"] = cursor
            d = client.get("/events", **params)
            for ev in d.get("events", []):
                try:
                    g = parse_event(ev, kind, sport, league)
                except (KeyError, TypeError, ValueError, AttributeError):   # one malformed event never loses the rest
                    continue
                if g:
                    games.append(g)
            cursor, pages = d.get("cursor"), pages + 1
            if not cursor:
                break
    return share_kickoff(games)
