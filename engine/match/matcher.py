"""Match venue sports markets to a bookmaker fixture, market type and line.

For each VGame: find the odds fixture (same sport, kick-off inside the venue's window, BOTH team names agree). For each
market in the game: moneyline, spread, total only (everything else is counted with a reason, not guessed at).
Sides are in the odds fixture's orientation: home / draw / away / over / under, or "not:<side>" for a token that pays on
the complement of a 3-way outcome (Kalshi's NO on "Chelsea wins"). The complement of a two-way half-line outcome is
the opposite side, written as that side.

Unmatched reasons (Match.reason): sport_not_covered, game_started, no_odds_event, team_name_mismatch, ambiguous_event,
ambiguous_team, no_odds_market, line_mismatch, side_unsupported, plus the venue parsers' own: prop_unsupported,
period_unsupported, team_total_unsupported, no_line, total_shape_unsupported, spread_shape_unsupported.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from typing import Iterable, Optional

from engine.fair.contract import Match, OddsSnapshot

from .model import VGame, VMarket, Sel
from .names import normalize, team_score

NAME_OK = 0.85
AMBIGUOUS_SCORE = 0.5
OPP = {"home": "away", "away": "home", "over": "under", "under": "over"}


@dataclass
class Event:
    key: str
    sport: str
    home: str
    away: str
    start_ts: int
    snaps: dict = field(default_factory=dict)       # (market, line) -> OddsSnapshot (newest)


def index_events(snaps: Iterable[OddsSnapshot]) -> list[Event]:
    ev: dict[str, Event] = {}
    for s in snaps:
        if s.closing:
            continue
        e = ev.setdefault(s.event_key, Event(s.event_key, s.sport, s.home, s.away, s.start_ts))
        k = (s.market, s.line)
        if k not in e.snaps or e.snaps[k].ts < s.ts:
            e.snaps[k] = s
    return list(ev.values())


@dataclass
class GameMatch:
    game: VGame
    event: Optional[Event]
    home_first: bool = True       # game.teams[0] is the odds home team
    score: float = 0.0
    reason: Optional[str] = None
    detail: str = ""


def _pair(x: float, y: float) -> float:
    """Both-teams score. A city that fits two teams ("New York", "Los Angeles", score .5) is settled by elimination when the
    other team is a clear match: the fixture is the same two clubs, and the opponent fixes which side the city is."""
    lo, hi = min(x, y), max(x, y)
    return 0.86 if lo == AMBIGUOUS_SCORE and hi >= 0.95 else lo


def match_game(g: VGame, events: list[Event], now: Optional[int] = None) -> GameMatch:
    same_sport = [e for e in events if e.sport == g.sport]
    if not same_sport:
        return GameMatch(g, None, reason="sport_not_covered")
    if now is not None and g.start_ts + g.start_slack_s[1] < now:
        return GameMatch(g, None, reason="game_started")
    lo, hi = g.start_ts - g.start_slack_s[0], g.start_ts + g.start_slack_s[1]
    inwin = [e for e in same_sport if lo <= e.start_ts <= hi]
    if not inwin:
        return GameMatch(g, None, reason="no_odds_event")
    scored = []
    for e in inwin:
        a = _pair(team_score(g.teams[0], e.home), team_score(g.teams[1], e.away))
        b = _pair(team_score(g.teams[0], e.away), team_score(g.teams[1], e.home))
        scored.append((max(a, b), a >= b, e))
    scored.sort(key=lambda x: -x[0])
    best = scored[0]
    if best[0] < NAME_OK:
        # one team agrees and the other does not: a name we could not read. Neither agrees: a different fixture.
        one = any(team_score(t, n) >= NAME_OK for t in g.teams for n in (best[2].home, best[2].away))
        if not one:
            return GameMatch(g, None, reason="no_odds_event")
        return GameMatch(g, None, reason="team_name_mismatch", detail=f"{g.teams[0]} / {g.teams[1]} vs {best[2].home} / {best[2].away}")
    if len(scored) > 1 and scored[1][0] >= best[0] - 0.01:
        return GameMatch(g, None, reason="ambiguous_event")
    return GameMatch(g, best[2], home_first=best[1], score=best[0])


def _team_side(gm: GameMatch, name: str) -> tuple[Optional[str], float]:
    e = gm.event
    # the market names a team the game's own title named: orientation was settled when the game matched
    n = normalize(name)
    for i, t in enumerate(gm.game.teams):
        if n and n == normalize(t):
            home_idx = 0 if gm.home_first else 1
            return ("home" if i == home_idx else "away"), gm.score
    h, a = team_score(name, e.home), team_score(name, e.away)
    if max(h, a) < NAME_OK or abs(h - a) < 0.05:
        return None, 0.0
    return ("home", h) if h > a else ("away", a)


def _un(g: VGame, m: VMarket, reason: str, event_key=None) -> Match:
    return Match(g.venue, m.market_id, None, event_key, None, None, None, 0.0, reason)


def match_market(gm: GameMatch, m: VMarket) -> list[Match]:
    g, e = gm.game, gm.event
    if m.kind == "other":
        return [_un(g, m, m.unsupported or "prop_unsupported", e.key if e else None)]
    if e is None:
        return [_un(g, m, gm.reason or "no_odds_event")]
    sel0 = m.legs[0].sel
    if m.kind == "moneyline":
        snap = e.snaps.get(("moneyline", None))
        line = None
        if snap is None:
            return [_un(g, m, "no_odds_market", e.key)]
    elif m.kind == "total":
        line = m.line
        snap = e.snaps.get(("total", line))
        if snap is None:
            has = any(k[0] == "total" for k in e.snaps)
            return [_un(g, m, "line_mismatch" if has else "no_odds_market", e.key)]
    else:   # spread: `line` is the handicap of spread_team; the odds line is the HOME handicap
        side0, sc = _team_side(gm, m.spread_team or "")
        if side0 is None:
            return [_un(g, m, "ambiguous_team", e.key)]
        line = m.line if side0 == "home" else -m.line
        snap = e.snaps.get(("spread", line))
        if snap is None:
            has = any(k[0] == "spread" for k in e.snaps)
            return [_un(g, m, "line_mismatch" if has else "no_odds_market", e.key)]
    out: list[Match] = []
    conf = gm.score
    for leg in m.legs:
        if leg.sel.negate and m.kind in ("spread", "total") and line is not None and float(line).is_integer():
            # on a whole-number line a push is possible, so "not over" is not "under": no complement leg
            return [_un(g, m, "whole_line_complement", e.key)]
        side = _leg_side(gm, m, leg.sel)
        if side is None:
            return [_un(g, m, "ambiguous_team" if leg.sel.kind == "team" else "side_unsupported", e.key)]
        base = side[4:] if side.startswith("not:") else side
        if base not in snap.outcomes:
            return [_un(g, m, "no_odds_market" if base == "draw" else "side_unsupported", e.key)]
        out.append(Match(g.venue, m.market_id, leg.token, e.key, snap.market, snap.line, side, round(conf, 3), None))
    return out


def _leg_side(gm: GameMatch, m: VMarket, sel: Sel) -> Optional[str]:
    """The odds-side a leg pays on: home/draw/away/over/under, or not:<side> for the complement of a 3-way outcome."""
    if m.kind == "total":
        return "over" if not sel.negate else "under"
    if sel.kind == "draw":
        base = "draw"
    else:
        s, _ = _team_side(gm, sel.team or "")
        if s is None:
            return None
        base = s
    if not sel.negate:
        return base
    three_way = ("moneyline", None) in gm.event.snaps and "draw" in gm.event.snaps[("moneyline", None)].outcomes
    if m.kind == "moneyline" and three_way:
        return f"not:{base}"
    return OPP.get(base)


def match_all(games: list[VGame], snaps: Iterable[OddsSnapshot], now: Optional[int] = None):
    """-> (matches, game_matches). One Match per matched token, one unmatched Match per market that did not."""
    events = index_events(snaps)
    matches: list[Match] = []
    gms: list[GameMatch] = []
    for g in games:
        gm = match_game(g, events, now)
        gms.append(gm)
        for m in g.markets:
            matches += match_market(gm, m)
    return matches, gms


def summarize(games: list[VGame], matches: list[Match], gms: list[GameMatch]) -> dict:
    """{(sport, venue): {"markets": n, "supported": n, "matched": n, "reasons": {reason: [count, [examples]]},
    "games": n, "games_matched": n}}. A market counts as matched when its first token matched."""
    by_market: dict[tuple[str, str], Match] = {}
    for mt in matches:
        by_market.setdefault((mt.venue, mt.market_id), mt)
    stats: dict = defaultdict(lambda: {"markets": 0, "supported": 0, "matched": 0, "reasons": defaultdict(lambda: [0, []]),
                                       "games": 0, "games_matched": 0})
    for gm in gms:
        g = gm.game
        s = stats[(g.sport, g.venue)]
        s["games"] += 1
        s["games_matched"] += gm.event is not None
        for m in g.markets:
            mt = by_market.get((m.venue, m.market_id))
            s["markets"] += 1
            s["supported"] += m.kind != "other"
            if mt is not None and mt.reason is None:
                s["matched"] += 1
            else:
                r = mt.reason if mt else "no_result"
                cell = s["reasons"][r]
                cell[0] += 1
                if len(cell[1]) < 3:
                    ex = f"{g.title} | {m.label}"
                    if r == "team_name_mismatch" and gm.detail:
                        ex = gm.detail
                    cell[1].append(ex)
    return stats
