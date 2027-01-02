"""Remove the bookmaker's margin from decimal odds. Shin is the primary method, power is the cross-check.

Shin (1993): assumes a share z of the money is insider money and solves for the true probabilities. It takes more margin
off longshots than favourites, which matches how sharp books shade. Implemented by the `shin` package.
Power: find k with sum((1/odds)^k) = 1; the true probability is (1/odds)^k.
Both always sum to 1. Both need a book with margin: an under-round (arbitrage) book is refused, never fixed up.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence

import shin as _shin

from .contract import FairPoint, OddsSnapshot

AGREE_TOL = 0.02   # Shin and power "agree" when no outcome differs by more than 2 points


@dataclass(frozen=True)
class Devigged:
    probs: tuple[float, ...]
    param: float          # Shin: z (insider share). Power: k (exponent).


@dataclass(frozen=True)
class DevigResult:
    method: str           # the method whose probabilities are `probs` ("shin")
    probs: tuple[float, ...]
    shin: Devigged
    power: Devigged
    max_diff: float       # largest |shin - power| over outcomes
    agree: bool


def _check(odds: Sequence[float]) -> list[float]:
    if odds is None or len(odds) < 2:
        raise ValueError("need at least two outcomes")
    out = []
    for o in odds:
        if not isinstance(o, (int, float)) or isinstance(o, bool) or not math.isfinite(o) or o <= 1.0:
            raise ValueError(f"bad decimal odds {o!r}")
        out.append(float(o))
    if sum(1 / o for o in out) < 1 - 1e-9:
        raise ValueError("book under-rounds (arbitrage); not a fair-value source")
    return out


def shin_devig(odds: Sequence[float]) -> tuple[list[float], float]:
    o = _check(odds)
    if abs(sum(1 / x for x in o) - 1) < 1e-9:
        return [1 / x for x in o], 0.0
    r = _shin.calculate_implied_probabilities(o, full_output=True)
    return list(r.implied_probabilities), float(r.z)


def power_devig(odds: Sequence[float]) -> tuple[list[float], float]:
    o = _check(odds)
    raw = [1 / x for x in o]

    def f(k):
        return sum(r ** k for r in raw) - 1

    if abs(f(1.0)) < 1e-12:
        return raw, 1.0
    lo, hi = 1.0, 2.0
    while f(hi) > 0 and hi < 1e4:   # the sum falls as k grows; widen until it crosses 1
        hi *= 2
    for _ in range(200):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if f(mid) > 0 else (lo, mid)
    k = (lo + hi) / 2
    return [r ** k for r in raw], k


def devig(odds: Sequence[float]) -> DevigResult:
    sp, z = shin_devig(odds)
    pp, k = power_devig(odds)
    diff = max(abs(a - b) for a, b in zip(sp, pp))
    return DevigResult("shin", tuple(sp), Devigged(tuple(sp), z), Devigged(tuple(pp), k), diff, diff <= AGREE_TOL)


def fair_points(snap: OddsSnapshot, allow_closing: bool = False) -> list[FairPoint]:
    """FairPoints (one per outcome) from one book's snapshot, or [] when it can't be used: a closing line (never a
    buy-time fair value, unless allow_closing for calibration studies), or prices that don't de-vig."""
    if snap.closing and not allow_closing:
        return []
    try:
        r = devig(snap.decimal_odds)
    except (ValueError, TypeError):
        return []
    return [
        FairPoint(source=snap.source, method="shin", event_key=snap.event_key, market=snap.market, line=snap.line,
                  side=side, prob=min(1.0, max(0.0, p)), ts=snap.ts,
                  detail={"z": r.shin.param, "power_prob": r.power.probs[i], "diff": r.max_diff, "agree": r.agree,
                          "book": snap.book, "books": 1, "closing": snap.closing})
        for i, (side, p) in enumerate(zip(snap.outcomes, r.probs))
    ]
