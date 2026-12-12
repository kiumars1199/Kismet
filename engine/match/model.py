"""Venue-side sports objects, venue-neutral. Parsers build these; the matcher reads them.

A VMarket has one or two legs. A leg is one token (Polymarket token id, or Kalshi "yes"/"no") and the selection that
token pays on: ("team", name), ("draw",), ("over",), ("under",), or any of those with negate=True ("not that").
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

from engine.fair.contract import Venue


@dataclass(frozen=True)
class Sel:
    kind: str                     # "team" | "draw" | "over" | "under"
    team: Optional[str] = None    # venue's wording, for kind == "team"
    negate: bool = False          # the token pays when the selection does NOT happen


@dataclass(frozen=True)
class Leg:
    token: str
    sel: Sel


@dataclass(frozen=True)
class VMarket:
    venue: Venue
    market_id: str
    kind: str                         # "moneyline" | "spread" | "total" | "other"
    legs: tuple[Leg, ...]
    line: Optional[float] = None      # spread: the handicap of the market's team; total: the points
    spread_team: Optional[str] = None  # spread: the team whose handicap `line` is
    unsupported: Optional[str] = None  # reason when kind == "other" ("prop_unsupported", "period_unsupported", ...)
    label: str = ""
    # Kalshi only (M3): what the "yes" and "no" token cost to buy, 0-1, before the fee. None = no ask.
    yes_ask: Optional[float] = None
    no_ask: Optional[float] = None
    url: str = ""


@dataclass(frozen=True)
class VGame:
    venue: Venue
    game_id: str
    sport: str                        # our slug: "nba", "nfl", "nhl", "soccer", ...
    league: str                       # "epl", "ucl", ... (venue's league key)
    title: str
    teams: tuple[str, str]            # as the venue writes them, order not meaningful
    start_ts: int                     # best estimate of kick-off (UTC)
    start_slack_s: tuple[int, int] = (2 * 3600, 2 * 3600)   # the odds fixture's start must be in [start_ts - a, start_ts + b]
    markets: tuple[VMarket, ...] = field(default_factory=tuple)
    raw_ts: Optional[int] = None      # Kalshi only: its raw occurrence_datetime (the estimate above is this minus KICKOFF_LEAD_S), kept for calibration
    kickoff_ts: Optional[int] = None  # M3: the venue's own kick-off estimate for cross-venue matching (None = start_ts)
