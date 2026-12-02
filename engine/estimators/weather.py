"""Weather estimator: fair P(daily high temperature lands in a market's bucket) from a NOAA forecast plus an error model.

Forecast: NOAA NBM daily max (the basis of api.weather.gov gridpoint forecasts). Live: pipeline/weather/noaa.py reads the
gridpoint `maxTemperature`; backtest: the NBS bulletin issued before the buy time (pipeline/weather/nbm.py).
Error model: observed - forecast, fitted on past forecast/observed pairs only (bias per station, spread per lead-time
bucket, both shrunk to the pooled value when a cell has little data). Observed highs are whole degrees F, so a bucket
[lo, hi] gets P = Phi((hi + .5 - mu) / s) - Phi((lo - .5 - mu) / s).

Markets read:
  Kalshi KXHIGH*: strike_type greater (floor_strike k: high > k), less (cap_strike k: high < k), between (floor..cap).
  Polymarket "Will the highest temperature in <city> be <lo>-<hi>°F | <n>°F or below | <n>°F or higher on <date>?",
  with the ICAO station named in the description ("... reported at LaGuardia Airport (KLGA) ...").
"""
from __future__ import annotations

import datetime
import math
import re
from dataclasses import dataclass, field
from typing import Optional

from engine.estimators.crypto import phi
from engine.fair.contract import FairPoint

INF = float("inf")
LEAD_EDGES_H = (0, 18, 30, 42, 1e9)      # hours from forecast issue to the END of the target local day
MIN_SPREAD_F = 1.0                         # never claim better than 1 deg F


def kalshi_spec(m: dict) -> Optional[dict]:
    """{lo, hi} inclusive whole-degree bounds from a Kalshi KXHIGH market, else None."""
    st, fl, cap = m.get("strike_type"), m.get("floor_strike"), m.get("cap_strike")
    if st == "greater" and fl is not None:
        return dict(lo=int(fl) + 1, hi=INF)
    if st == "less" and cap is not None:
        return dict(lo=-INF, hi=int(cap) - 1)
    if st == "between" and fl is not None and cap is not None:
        return dict(lo=int(fl), hi=int(cap))
    return None


def event_date(event_ticker: str) -> Optional[datetime.date]:
    """KXHIGHNY-26NOV30 -> 2026-11-30."""
    m = re.search(r"-(\d{2})([A-Z]{3})(\d{2})$", event_ticker or "")
    if not m:
        return None
    mon = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC").index(m.group(2)) + 1
    return datetime.date(2000 + int(m.group(1)), mon, int(m.group(3)))


RX_ICAO = re.compile(r"\(([A-Z]{4})\)")
RX_PM_Q = re.compile(r"highest temperature in (.+?) be (?:between (-?\d+)-(-?\d+)|(-?\d+))\s*°\s*([FC])(?: (or below|or higher))?", re.I)


def polymarket_spec(question: str, description: str) -> tuple[Optional[dict], Optional[str]]:
    """(spec, None) or (None, reason). spec = dict(lo, hi, unit 'F'|'C', station ICAO, city)."""
    m = RX_PM_Q.search(question or "")
    if not m:
        return None, "no_template"
    icao = RX_ICAO.search(description or "")
    city, a, b, one, unit, tail = m.groups()
    if a is not None:
        lo, hi = int(a), int(b)
    elif tail and tail.lower() == "or below":
        lo, hi = -INF, int(one)
    elif tail and tail.lower() == "or higher":
        lo, hi = int(one), INF
    else:
        lo = hi = int(one)
    return dict(lo=lo, hi=hi, unit=unit.upper(), station=icao.group(1) if icao else None, city=city), None


def bucket_prob(mu: float, sigma: float, lo: float, hi: float) -> float:
    """P(lo <= X <= hi) for whole-degree X obtained by rounding N(mu, sigma)."""
    sigma = max(sigma, MIN_SPREAD_F)
    top = 1.0 if hi == INF else phi((hi + 0.5 - mu) / sigma)
    bot = 0.0 if lo == -INF else phi((lo - 0.5 - mu) / sigma)
    return min(1.0, max(0.0, top - bot))


def lead_bucket(lead_h: float) -> int:
    for i in range(len(LEAD_EDGES_H) - 1):
        if LEAD_EDGES_H[i] <= lead_h < LEAD_EDGES_H[i + 1]:
            return i
    return len(LEAD_EDGES_H) - 2


@dataclass
class ErrorModel:
    """bias[station], spread[lead bucket]; fit from (station, lead_h, forecast, observed). Frozen once fitted."""
    shrink_n: int = 20
    bias: dict = field(default_factory=dict)
    spread: dict = field(default_factory=dict)
    pooled_bias: float = 0.0
    pooled_spread: float = 3.0
    n: int = 0

    def fit(self, rows) -> "ErrorModel":
        rows = list(rows)
        self.n = len(rows)
        if not rows:
            return self
        res = [o - f for _, _, f, o in rows]
        self.pooled_bias = sum(res) / len(res)
        b_by = {}
        for (st, _, f, o) in rows:
            b_by.setdefault(st, []).append(o - f)
        self.bias = {}
        for st, r in b_by.items():
            k = len(r)
            self.bias[st] = (sum(r) + self.shrink_n * self.pooled_bias) / (k + self.shrink_n)
        sp = {}
        for (st, lead, f, o) in rows:
            sp.setdefault(lead_bucket(lead), []).append(o - f - self.bias[st])
        allres = [x for v in sp.values() for x in v]
        self.pooled_spread = _std(allres, 3.0)
        self.spread = {}
        for b, r in sp.items():
            k = len(r)
            s2 = _std(r, self.pooled_spread) ** 2
            self.spread[b] = math.sqrt((k * s2 + self.shrink_n * self.pooled_spread ** 2) / (k + self.shrink_n))
        return self

    def params(self, station: str, lead_h: float) -> tuple[float, float]:
        return (self.bias.get(station, self.pooled_bias),
                max(MIN_SPREAD_F, self.spread.get(lead_bucket(lead_h), self.pooled_spread)))


def _std(xs, default):
    if len(xs) < 3:
        return default
    mu = sum(xs) / len(xs)
    return math.sqrt(sum((x - mu) ** 2 for x in xs) / (len(xs) - 1))


def fair_points(spec: dict, forecast_max_f: float, model: ErrorModel, station: str, lead_h: float, now: int,
                event_key: str, issued: Optional[int] = None) -> list[FairPoint]:
    """'yes' (the bucket) and 'no' (its complement) as FairPoints (source 'noaa', method 'noaa-normal')."""
    bias, s = model.params(station, lead_h)
    mu = forecast_max_f + bias
    p = bucket_prob(mu, s, spec["lo"], spec["hi"])
    detail = dict(forecast=forecast_max_f, mu=round(mu, 2), sigma=round(s, 2), lead_h=round(lead_h, 1), station=station,
                  issued=issued)
    line = None if spec["lo"] == -INF else float(spec["lo"])
    return [FairPoint(source="noaa", method="noaa-normal", event_key=event_key, market="binary", line=line, side=side,
                      prob=q, ts=int(now), detail=detail) for side, q in (("yes", p), ("no", 1 - p))]
