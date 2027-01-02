"""Crypto price-threshold estimator: fair P(price above K at T) from spot and realized volatility.

Reviewed and rewritten from branch parked/t-mdl2b-crypto-est (da082940). Kept: the market-question parsers, the expiry
check against endDate, zero-drift lognormal, hourly realized vol. Changed: no network here (feeds live in
pipeline/spot), expiry is the END of the Binance 1-minute candle named in the rules (12:00 ET candle closes 12:01), vol
is computed as of a given time (so a backtest can use only data before it), a fixed fat-tail alternative (Student-t,
5 degrees of freedom, same variance), and output is a `FairPoint` from engine.fair.contract.

Markets read (Polymarket daily ladders; anything else returns (None, reason)):
  "Will the price of Bitcoin be above $68,000 on November 20?"         P(close > K)
  "... be less than $60,000 on ..." / "... between $60,000 and $62,000 on ..."
  "Bitcoin above 62,400 on December 1, 3PM ET?"                        hourly: the candle ending at that time
Not read: "reach/dip to" (touch = barrier, not a close), "Up or Down" (strike is the window open), dominance, ETF flows.

Model (fixed before any outcome was looked at):
  sigma = stdev of the last 168 hourly log returns, annualized by sqrt(8760); zero drift.
  lognormal: P(S_T > K) = Phi((ln(S/K) - sigma^2 T/2) / (sigma sqrt T))
  student-t (nu = 5): same location/scale, Phi replaced by the unit-variance Student-t CDF (fatter tails: far
  strikes and short horizons get more probability than lognormal gives).
"""
from __future__ import annotations

import datetime
import math
import re
from typing import Optional
from zoneinfo import ZoneInfo

from engine.fair.contract import FairPoint

ET = ZoneInfo("America/New_York")
VOL_HOURS = 168
YEAR_H = 8760.0
CANDLE_S = 60          # the rules read the 1-minute candle's CLOSE: a candle labelled 12:00 closes at 12:01
NU = 5

ASSETS = {"bitcoin": "BTC", "ethereum": "ETH", "solana": "SOL", "xrp": "XRP", "dogecoin": "DOGE",
          "cardano": "ADA", "litecoin": "LTC", "chainlink": "LINK", "avalanche": "AVAX", "polkadot": "DOT",
          "sui": "SUI", "bnb": "BNB", "hyperliquid": "HYPE"}
MONTHS = {m: i for i, m in enumerate(("january", "february", "march", "april", "may", "june", "july", "august",
                                       "september", "october", "november", "december"), 1)}

_NUM = r"\$?\s*([\d,]+(?:\.\d+)?)\s*(k|K)?"
_DATE = r"on\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?"
RX_ONE = re.compile(r"price of\s+(.+?)\s+be\s+(above|greater than|less than|below)\s+" + _NUM + r"\s+" + _DATE, re.I)
RX_BETWEEN = re.compile(r"price of\s+(.+?)\s+be\s+between\s+" + _NUM + r"\s+and\s+" + _NUM + r"\s+" + _DATE, re.I)
RX_HOURLY = re.compile(r"^\s*(?:Will\s+)?(?:the price of\s+)?([A-Za-z]+)\s+(?:be\s+)?(above|below)\s+" + _NUM
                       + r"\s+on\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?,?\s+(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*ET", re.I)
RX_TIME = re.compile(r"(?:closing at|candle for [A-Z]+/USDT)\s+(\d{1,2}):(\d{2})\s*(AM|PM)?\s*(?:in the\s+)?ET", re.I)


def _num(s, k):
    v = float(s.replace(",", ""))
    return v * 1000 if k else v


def _expiry(month, day, year, desc, end_ts, clock=None):
    """Unix time the named candle CLOSES (named time + 60 s), from the question's date and the ET clock (from the
    question for hourly markets, else the description's "12:00 in the ET timezone"). None when unreadable, or when
    it is more than 6 h from the market's endDate (a sanity check on date and year)."""
    mo = MONTHS.get(month.lower())
    t = RX_TIME.search(desc or "")
    if clock is None and t:
        clock = (t.group(1), t.group(2), t.group(3))
    if not mo or not clock or end_ts is None:
        return None
    hh, mm = int(clock[0]), int(clock[1] or 0)
    ap = (clock[2] or "").upper()
    if ap == "PM" and hh < 12:
        hh += 12
    if ap == "AM" and hh == 12:
        hh = 0
    end_year = datetime.datetime.fromtimestamp(end_ts, datetime.timezone.utc).year
    for y in ([int(year)] if year else [end_year, end_year - 1, end_year + 1]):
        try:
            ts = datetime.datetime(y, mo, int(day), hh, mm, tzinfo=ET).timestamp()
        except ValueError:
            continue
        if abs(ts - end_ts) <= 6 * 3600:
            return int(ts) + CANDLE_S
    return None


def parse(question: str, description: str, end_ts: Optional[int]):
    """(spec, None) or (None, reason). spec = dict(sym, kind 'above'|'below'|'between', lo, hi, expiry)."""
    q = question or ""
    ql = q.lower()
    if "up or down" in ql:
        return None, "up_or_down"
    if re.search(r"\b(reach|dip to|hit)\b", ql):
        return None, "touch"
    hr = RX_HOURLY.search(q)
    if hr:
        sym = ASSETS.get(hr.group(1).lower())
        if not sym:
            return None, "asset"
        k = _num(hr.group(3), hr.group(4))
        exp = _expiry(hr.group(5), hr.group(6), hr.group(7), description, end_ts,
                      clock=(hr.group(8), hr.group(9), hr.group(10)))
        if exp is None:
            return None, "expiry"
        return dict(sym=sym, kind="above" if hr.group(2).lower() == "above" else "below", lo=k, hi=k, expiry=exp), None
    m = RX_BETWEEN.search(q)
    one = None if m else RX_ONE.search(q)
    if not m and not one:
        return None, "no_template"
    g = (m or one).groups()
    name = g[0].strip().lower()
    if "dominance" in name:
        return None, "asset"
    sym = ASSETS.get(name)   # strict: the parked branch fell back to the description's pair, which bound "Foo" to BTC
    if not sym:
        return None, "asset"
    if m:
        lo, hi = _num(g[1], g[2]), _num(g[3], g[4])
        mon, day, yr, kind = g[5], g[6], g[7], "between"
        if not 0 < lo < hi:
            return None, "strike"
    else:
        k = _num(g[2], g[3])
        mon, day, yr = g[4], g[5], g[6]
        kind = "above" if g[1].lower() in ("above", "greater than") else "below"
        lo = hi = k
        if k <= 0:
            return None, "strike"
    exp = _expiry(mon, day, yr, description, end_ts)
    if exp is None:
        return None, "expiry"
    return dict(sym=sym, kind=kind, lo=lo, hi=hi, expiry=exp), None


# ---- distributions ----

def phi(x: float) -> float:
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def t5_cdf(x: float) -> float:
    """CDF of Student-t with 5 degrees of freedom (closed form)."""
    th = math.atan(x / math.sqrt(5))
    return 0.5 + (th + math.sin(th) * math.cos(th) * (1 + 2.0 / 3.0 * math.cos(th) ** 2)) / math.pi


def unit_t5_cdf(z: float) -> float:
    """CDF of a Student-t(5) rescaled to unit variance (var of t5 = 5/3)."""
    return t5_cdf(z * math.sqrt(5.0 / 3.0))


CDFS = {"lognormal": phi, "student-t5": unit_t5_cdf}


def p_above(spot: float, k: float, sigma: float, years: float, method: str = "lognormal") -> float:
    """P(S_T > k) with zero drift in price (log-drift -sigma^2 T / 2)."""
    if years <= 0 or sigma <= 0:
        return 1.0 if spot > k else 0.0
    s = sigma * math.sqrt(years)
    return CDFS[method]((math.log(spot / k) - s * s / 2) / s)


def prob(spec: dict, spot: float, sigma: float, now: float, method: str = "lognormal") -> float:
    """P(Yes) for a parsed market at unix time `now`."""
    yrs = (spec["expiry"] - now) / 3600 / YEAR_H
    if spec["kind"] == "above":
        return p_above(spot, spec["lo"], sigma, yrs, method)
    if spec["kind"] == "below":
        return 1 - p_above(spot, spec["lo"], sigma, yrs, method)
    return max(0.0, p_above(spot, spec["lo"], sigma, yrs, method) - p_above(spot, spec["hi"], sigma, yrs, method))


def realized_vol(closes) -> Optional[float]:
    """Annualized stdev of hourly log returns from consecutive hourly closes (oldest first); None if < 24 returns."""
    r = [math.log(b / a) for a, b in zip(closes, closes[1:]) if a > 0 and b > 0]
    if len(r) < 24:
        return None
    mu = sum(r) / len(r)
    return math.sqrt(sum((x - mu) ** 2 / (len(r) - 1) for x in r) * YEAR_H)


def excess_kurtosis(closes) -> Optional[float]:
    """Excess kurtosis of hourly log returns (the fat-tail check: 0 for a normal, 3 for t5)."""
    r = [math.log(b / a) for a, b in zip(closes, closes[1:]) if a > 0 and b > 0]
    if len(r) < 24:
        return None
    mu = sum(r) / len(r)
    m2 = sum((x - mu) ** 2 for x in r) / len(r)
    m4 = sum((x - mu) ** 4 for x in r) / len(r)
    return m4 / (m2 * m2) - 3 if m2 > 0 else None


def cluster(spec: dict) -> str:
    """Event cluster for t-stats: one expiry date across assets (a strike ladder and BTC/ETH share one price path)."""
    return "crypto:" + datetime.datetime.fromtimestamp(spec["expiry"], datetime.timezone.utc).strftime("%Y-%m-%d")


def fair_points(spec: dict, spot: float, sigma: float, now: int, method: str = "lognormal",
                event_key: Optional[str] = None) -> list[FairPoint]:
    """Both sides of one market as FairPoints (side 'yes' = the question as asked, 'no' = its complement)."""
    p = min(1.0, max(0.0, prob(spec, spot, sigma, now, method)))
    key = event_key or f"{spec['sym']}:{spec['expiry']}"
    line = spec["lo"]
    detail = dict(spot=spot, sigma=round(sigma, 4), kind=spec["kind"], hi=spec["hi"], hours=round((spec["expiry"] - now) / 3600, 2))
    return [FairPoint(source="crypto-spot", method=method, event_key=key, market="binary", line=line, side=s,
                      prob=q, ts=int(now), detail=detail) for s, q in (("yes", p), ("no", 1 - p))]
