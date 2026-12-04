"""M3: the same bet on Polymarket and Kalshi, matched directly (no odds feed, no OddsPapi request).

A Polymarket token and a Kalshi token are the same bet when ALL of these hold:
  1. same game: same sport, BOTH teams agree by `names.team_score` (>= NAME_OK) and the kick-offs are within KICKOFF_TOL_S
     (15 minutes) of each other;
  2. same market type: moneyline, spread or total (props, halves, quarters and team totals are never paired);
  3. same line: spreads and totals must carry the identical half-point line, after putting both venues' handicap on the
     same team. Whole-number lines are not paired (a push refunds on one venue's wording and not necessarily the other);
  4. same selection: the token pays on the same outcome (team / draw / over / under, or "not that").
Precision over recall: a doubtful name, two candidate games, or a missing line is left unmatched, with a reason.

Output per matched token: {kalshi ticker, ask, fee per share, payout multiplier after the fee}. The fee is Kalshi's standard
taker fee (engine/venues.py kalshi_fee_total, $100 reference order); some Kalshi series use a multiplier, so it is labelled
"standard fee" wherever it is shown.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Optional

from .model import VGame, VMarket
from .names import marker, normalize, team_score, us_team

NAME_OK = 0.85
AMBIGUOUS_SCORE = 0.5
KICKOFF_TOL_S = 15 * 60
SAME_START_S = 5 * 60   # two events of one game may differ by minutes in their start field


@dataclass(frozen=True)
class Cross:
    """One Polymarket token paired with the same bet on Kalshi."""
    token: str                # Polymarket CLOB token id
    pm_market_id: str
    kalshi_ticker: str
    kalshi_side: str          # "yes" | "no"
    kind: str                 # moneyline | spread | total
    line: Optional[float]
    ask: float                # Kalshi price of that token, 0-1, before the fee
    fee: float                # Kalshi taker fee per share at that price (standard formula)
    mult: float               # payout per $1 after the fee: 1 / (ask + fee)
    url: str
    conf: float
    sport: str


@dataclass
class CrossGame:
    pm: VGame
    kalshi: list[VGame]
    reason: Optional[str] = None
    flip: bool = False        # Kalshi's team order is the reverse of Polymarket's


def _kick(g: VGame) -> int:
    return g.kickoff_ts if g.kickoff_ts is not None else g.start_ts


def _score(a: str, b: str, sport: str) -> float:
    """Same team? NBA/NFL/NHL names go through the league's city/nickname table first (Kalshi "Indiana" = Polymarket
    "Pacers"); both named in the table and different is a hard no; anything else falls back to names.team_score."""
    if marker(a) != marker(b):   # "Arsenal Women" is not "Arsenal", "Brazil U20" is not "Brazil", "Miami (OH)" is not "Miami"
        return 0.0
    ta, tb = us_team(a, sport), us_team(b, sport)
    if ta and tb:
        return 1.0 if ta == tb else 0.0
    return team_score(a, b)


def _pair(x: float, y: float) -> float:
    lo, hi = min(x, y), max(x, y)
    return 0.86 if lo == AMBIGUOUS_SCORE and hi >= 0.95 else lo


def _orient(a: VGame, b: VGame) -> tuple[float, bool]:
    """(score, flipped) of two games' team pairs. flipped: b's first team is a's second."""
    sp = a.sport
    s1 = _pair(_score(a.teams[0], b.teams[0], sp), _score(a.teams[1], b.teams[1], sp))
    s2 = _pair(_score(a.teams[0], b.teams[1], sp), _score(a.teams[1], b.teams[0], sp))
    return (s1, False) if s1 >= s2 else (s2, True)


def find_game(pm: VGame, kalshi: list[VGame]) -> CrossGame:
    """The Kalshi events (one per market type) that are the same game as `pm`, or the reason there are none."""
    same = [k for k in kalshi if k.sport == pm.sport]
    if not same:
        return CrossGame(pm, [], "sport_not_on_kalshi")
    named = []
    for k in same:
        sc, flip = _orient(pm, k)
        if sc >= NAME_OK:
            named.append((k, flip))
    if not named:
        return CrossGame(pm, [], "no_kalshi_game")
    near = [(k, f) for k, f in named if abs(_kick(k) - _kick(pm)) <= KICKOFF_TOL_S]
    if not near:
        return CrossGame(pm, [], "kickoff_gap")
    if len({f for _, f in near}) > 1:
        return CrossGame(pm, [], "ambiguous_game")
    # one Kalshi event per series: two events of the same series for the same two teams in the window is ambiguous
    series = defaultdict(set)
    for k, _ in near:
        series[k.game_id.split("-")[0]].add(k.game_id)
    if any(len(v) > 1 for v in series.values()):
        return CrossGame(pm, [], "ambiguous_game")
    return CrossGame(pm, [k for k, _ in near], None, near[0][1])


def _team_idx(g: VGame, name: str, flip: bool = False) -> Optional[int]:
    """0/1: which of `g.teams` the name is (index in the POLYMARKET game's order when flip says the venue is reversed)."""
    n = normalize(name)
    for i, t in enumerate(g.teams):
        if n and n == normalize(t):
            return (1 - i) if flip else i
    a, b = _score(name, g.teams[0], g.sport), _score(name, g.teams[1], g.sport)
    if max(a, b) < NAME_OK or abs(a - b) < 0.05:
        return None
    return ((1, 0) if flip else (0, 1))[0 if a > b else 1]


def _canon(g: VGame, flip: bool, m: VMarket, leg) -> Optional[tuple]:
    """A hashable meaning of one token, in the Polymarket game's team order. None when it cannot be pinned down."""
    sel = leg.sel
    if m.kind == "total":
        if m.line is None or float(m.line).is_integer():
            return None
        return ("total", float(m.line), sel.negate)
    if m.kind == "moneyline":
        if sel.kind == "draw":
            return ("ml", "draw", sel.negate)
        i = _team_idx(g, sel.team or "", flip)
        return None if i is None else ("ml", i, sel.negate)
    if m.kind == "spread":
        if m.line is None or float(m.line).is_integer():
            return None
        i = _team_idx(g, m.spread_team or "", flip)
        if i is None:
            return None
        # handicap of team 0; a leg on team 1 is the complement of team 0 at the opposite handicap
        return ("spread", float(m.line) if i == 0 else -float(m.line), sel.negate if i == 0 else not sel.negate)
    return None


def _reason_for(m: VMarket, ks: list[VGame]) -> str:
    kinds = {mk.kind for k in ks for mk in k.markets}
    if m.kind not in kinds:
        return "no_kalshi_market"
    if m.kind in ("spread", "total") and m.line is not None and float(m.line).is_integer():
        return "whole_line"
    return "line_mismatch"


def match_game(cg: CrossGame) -> tuple[list[Cross], dict[str, str]]:
    """-> (crosses, {pm market_id: reason it did not match}) for one found game."""
    from engine.venues import kalshi_contracts, kalshi_fee_total   # local: engine.venues is heavy and optional for tests

    pm, ks = cg.pm, cg.kalshi
    idx: dict[tuple, list[tuple[VMarket, str, VGame]]] = {}
    for k in ks:
        for km in k.markets:
            if km.kind == "other" or len(km.legs) != 2:
                continue
            for leg in km.legs:
                c = _canon(k, False, km, leg)
                if c is None:
                    continue
                # the Kalshi game's own team order -> Polymarket's: remap team indices
                c = _remap(c, cg.flip)
                idx.setdefault(c, []).append((km, leg.token, k))
    out: list[Cross] = []
    misses: dict[str, str] = {}
    for m in pm.markets:
        if m.kind == "other":
            misses[m.market_id] = m.unsupported or "prop_unsupported"
            continue
        got = 0
        unquoted = False
        for leg in m.legs:
            c = _canon(pm, False, m, leg)
            hits = idx.get(c) if c is not None else None
            if not hits:
                continue
            if len(hits) > 1:               # two Kalshi markets claim the same meaning: do not guess
                continue
            km, side, k = hits[0]
            ask = km.yes_ask if side == "yes" else km.no_ask
            if ask is None or not 1 <= round(ask * 100) <= 99:   # no ask, or a sub-cent / 100-cent one (the fee maths divides by cents)
                unquoted = True
                continue
            fee = round(kalshi_fee_total(ask) / kalshi_contracts(ask), 4)
            out.append(Cross(leg.token, m.market_id, km.market_id, side, m.kind, m.line, ask, fee,
                             round(1 / (ask + fee), 4), km.url, 1.0, pm.sport))
            got += 1
        if not got:
            misses[m.market_id] = "no_quote" if unquoted else _reason_for(m, ks)
    return out, misses


def _remap(c: tuple, flip: bool) -> tuple:
    """Kalshi's canonical key was built in Kalshi's team order; put it in Polymarket's (flip reverses the two teams)."""
    if not flip:
        return c
    if c[0] == "ml" and c[1] in (0, 1):
        return ("ml", 1 - c[1], c[2])
    if c[0] == "spread":     # team 0 at handicap h  ==  NOT(team 1 at -h): flip the team and the negation
        return ("spread", -c[1], not c[2])
    return c


def _doubleheaders(pm_games: list[VGame]) -> set[int]:
    """ids of Polymarket games whose two teams start again within the kick-off window but not at the same time. One game is often
    several events (main, More Markets) that share a start; a real second game differs by more than SAME_START_S."""
    out: set[int] = set()
    for i, a in enumerate(pm_games):
        for b in pm_games[i + 1:]:
            gap = abs(a.start_ts - b.start_ts)
            if a.sport == b.sport and SAME_START_S < gap <= 2 * KICKOFF_TOL_S and _orient(a, b)[0] >= NAME_OK:
                out |= {id(a), id(b)}
    return out


def match_cross(pm_games: list[VGame], kalshi_games: list[VGame]):
    """-> (crosses, report rows). One row per Polymarket market: (sport, kind, matched?, reason)."""
    crosses: list[Cross] = []
    rows: list[tuple[str, str, bool, Optional[str], str]] = []
    twins = _doubleheaders(pm_games)
    for pm in pm_games:
        try:
            cg = find_game(pm, kalshi_games)
        except Exception:  # noqa: BLE001
            cg = CrossGame(pm, [], "match_error")
        if not cg.reason and id(pm) in twins:    # the same two teams start twice within the window: which one Kalshi lists is unknowable
            cg = CrossGame(pm, [], "ambiguous_game")
        if cg.reason:
            for m in pm.markets:
                rows.append((pm.sport, m.kind, False, m.unsupported if m.kind == "other" else cg.reason, f"{pm.title} | {m.label}"))
            continue
        try:
            cs, misses = match_game(cg)
        except Exception as err:  # noqa: BLE001  one odd row never takes the run down: its game is counted as an error
            for m in pm.markets:
                rows.append((pm.sport, m.kind, False, m.unsupported if m.kind == "other" else "match_error", f"{pm.title} | {m.label} ({type(err).__name__})"))
            continue
        crosses += cs
        done = {c.pm_market_id for c in cs}
        for m in pm.markets:
            ok = m.market_id in done
            rows.append((pm.sport, m.kind, ok, None if ok else misses.get(m.market_id, "no_quote"), f"{pm.title} | {m.label}"))
    return crosses, rows


def gap_samples(pm_games: list[VGame], kalshi_games: list[VGame], window_s: int = 8 * 3600) -> dict[str, list[int]]:
    """{sport: [Kalshi raw event time - Polymarket kick-off, seconds]} for every pair that agrees on teams, market type and line,
    whatever its kick-off gap (within +-window_s, so another day's game of the same teams is left out). Calibrates KICKOFF_LEAD_S:
    the lead is the median of these. Only Kalshi games that carry a raw time (parse_event) count."""
    out: dict[str, list[int]] = defaultdict(list)
    for pm in pm_games:
        for k in kalshi_games:
            if k.sport != pm.sport or k.raw_ts is None:
                continue
            sc, flip = _orient(pm, k)
            if sc < NAME_OK or abs(k.raw_ts - pm.start_ts) > window_s:
                continue
            try:
                cs, _ = match_game(CrossGame(pm, [k], None, flip))
            except Exception:  # noqa: BLE001
                continue
            if cs:
                out[pm.sport].append(int(k.raw_ts - pm.start_ts))
    return dict(out)


def percentiles(xs: list[int]) -> Optional[tuple[int, int, int, int, int]]:
    """(min, p25, median, p75, max) by nearest rank, or None for no samples."""
    if not xs:
        return None
    v = sorted(xs)
    at = lambda q: v[min(len(v) - 1, int(q * (len(v) - 1) + 0.5))]  # noqa: E731
    return (v[0], at(0.25), at(0.5), at(0.75), v[-1])


def summarize(rows) -> dict:
    """{sport: {"markets", "eligible", "matched", "reasons": {reason: [n, [examples]]}}}. Eligible = moneyline, spread
    or total (the types we pair); everything else is counted under its own reason."""
    st: dict = defaultdict(lambda: {"markets": 0, "eligible": 0, "matched": 0, "reasons": defaultdict(lambda: [0, []])})
    for sport, kind, ok, reason, label in rows:
        s = st[sport]
        s["markets"] += 1
        s["eligible"] += kind != "other"
        s["matched"] += ok
        if not ok:
            c = s["reasons"][reason or "no_quote"]
            c[0] += 1
            if len(c[1]) < 3:
                c[1].append(label)
    return st
