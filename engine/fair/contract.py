"""Shared contract for the fair-value lanes (odds, matcher, estimators, honest backtest). Change only in a lead PR.

Times are UTC epoch seconds (int). Probabilities and prices are floats in [0, 1]. Fees are per share, in [0, 1].
Lines: spread/total points as float, None for moneyline/binary. `side` names the outcome the probability is FOR.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal, Optional

Venue = Literal["kalshi", "polymarket"]
MarketType = Literal["moneyline", "spread", "total", "binary"]
Source = Literal["oddspapi", "football-data", "us-archive", "oddsapi", "crypto-spot", "noaa", "cross-venue"]


@dataclass(frozen=True)
class OddsSnapshot:
    """One bookmaker's prices for one market at one time (decimal odds, vig included)."""
    source: Source
    book: str                      # e.g. "pinnacle"
    sport: str                     # our topic slug: "soccer", "nba", "nfl", "nhl", ...
    event_key: str                 # source's fixture id
    home: str
    away: str
    start_ts: int                  # scheduled start
    market: MarketType
    line: Optional[float]
    outcomes: tuple[str, ...]      # e.g. ("home", "draw", "away") or ("over", "under")
    decimal_odds: tuple[float, ...]
    ts: int                        # when the price was quoted
    closing: bool = False          # closing line: never usable as a buy-time snapshot

    def __post_init__(self):
        if len(self.outcomes) != len(self.decimal_odds):
            raise ValueError("outcomes and decimal_odds differ in length")


@dataclass(frozen=True)
class FairPoint:
    """A de-vigged (or estimated) fair probability for one outcome at one time."""
    source: Source
    method: str                    # "shin", "power", "lognormal", "noaa-normal", ...
    event_key: str
    market: MarketType
    line: Optional[float]
    side: str
    prob: float
    ts: int
    detail: dict = field(default_factory=dict, hash=False, compare=False)   # e.g. {"z": 0.02, "books": 1, "stale_s": 1800}

    def __post_init__(self):
        if not 0 <= self.prob <= 1:
            raise ValueError("prob must be in [0, 1]")


@dataclass(frozen=True)
class Match:
    """A prediction-market side matched to a FairPoint key. reason is set (and side None) when unmatched."""
    venue: Venue
    market_id: str                 # Kalshi ticker or Polymarket condition id
    token: Optional[str]           # Polymarket token id, or "yes"/"no" for Kalshi
    event_key: Optional[str]
    market: Optional[MarketType]
    line: Optional[float]
    side: Optional[str]
    confidence: float = 1.0
    reason: Optional[str] = None   # unmatched reason: "no_odds_event", "line_mismatch", "prop_unsupported", ...


@dataclass(frozen=True)
class BuyPrice:
    """A price somebody could have paid. Kalshi: candle yes_ask/no_ask (close or high). Polymarket: a BUY print."""
    venue: Venue
    market_id: str
    token: Optional[str]
    ts: int
    price: float
    fee: float                     # per share at this price, from the market's own fee rate
    size: Optional[float] = None
    kind: Literal["kalshi_ask_close", "kalshi_ask_high", "pm_buy_trade"] = "pm_buy_trade"

    def __post_init__(self):
        if not 0 <= self.price <= 1 or not 0 <= self.fee <= 1:
            raise ValueError("price and fee must be in [0, 1]")
        if (self.venue == "kalshi") != self.kind.startswith("kalshi"):
            raise ValueError(f"kind {self.kind} does not fit venue {self.venue}")


def edge(fair: float, buy: BuyPrice) -> float:
    """Edge in probability points: fair - price - fee."""
    return fair - buy.price - buy.fee
