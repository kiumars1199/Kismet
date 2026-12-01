"""Shadow estimator (T-mdl2b): crypto price thresholds from spot and realized volatility. Never shown to users.

Markets it reads (Polymarket's daily price ladders; everything else returns None with a reason):
  "Will the price of Bitcoin be above $68,000 on November 20?"            P(close > K)
  "Will the price of Bitcoin be greater than $78,000 on November 20?"     P(close > K)
  "Will the price of Bitcoin be less than $60,000 on November 20?"        P(close < K)
  "Will the price of Bitcoin be between $60,000 and $62,000 on November 20?"  P(lo <= close < hi)
  "Bitcoin above 62,400 on December 1, 3PM ET?"                           P(close of the hour ending then > K)
"Close" is the Binance <SYM>/USDT 1-minute candle closing at the time the market description names ("12:00 in the
ET timezone"). The expiry is taken from the question's date plus that time, and must agree with the market's
endDate within 6 h, or the market is skipped.

Not read (counted as skipped): "reach"/"dip to" (touch markets: a barrier, not a close), "Up or Down" (the strike
is the window's open, unknown before it), dominance, FDV, ETF flows, stocks (no allowed price source).

Model (fixed before any outcome was looked at; docs/launch/model-audit.md §6):
  spot S = Coinbase <SYM>-USD last trade (Kraken fallback); USDT vs USD basis ignored.
  sigma = stdev of hourly log returns over the last 7 days (168 closed hourly candles), annualized by sqrt(8760).
  zero drift, lognormal: P(S_T > K) = Phi((ln(S/K) - sigma^2 T / 2) / (sigma sqrt(T))), T in years.
"""
import datetime
import math
import re
from zoneinfo import ZoneInfo

import requests

COINBASE = "https://api.exchange.coinbase.com"
KRAKEN = "https://api.kraken.com"
ET = ZoneInfo("America/New_York")
VOL_HOURS = 168
YEAR_H = 8760.0

ASSETS = {"bitcoin": "BTC", "ethereum": "ETH", "solana": "SOL", "xrp": "XRP", "dogecoin": "DOGE",
          "cardano": "ADA", "litecoin": "LTC", "chainlink": "LINK", "avalanche": "AVAX", "polkadot": "DOT",
          "sui": "SUI", "bnb": "BNB", "hyperliquid": "HYPE"}
KRAKEN_PAIR = {"BTC": "XBTUSD", "DOGE": "XDGUSD"}
MONTHS = {m: i for i, m in enumerate(("january", "february", "march", "april", "may", "june", "july", "august",
                                       "september", "october", "november", "december"), 1)}

_NUM = r"\$?\s*([\d,]+(?:\.\d+)?)\s*(k|K)?"
_DATE = r"on\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?"
RX_ONE = re.compile(r"price of\s+(.+?)\s+be\s+(above|greater than|less than|below)\s+" + _NUM + r"\s+" + _DATE, re.I)
RX_BETWEEN = re.compile(r"price of\s+(.+?)\s+be\s+between\s+" + _NUM + r"\s+and\s+" + _NUM + r"\s+" + _DATE, re.I)
# "Bitcoin above 62,400 on December 1, 3PM ET?" (the 1-hour candle ending at that time)
RX_HOURLY = re.compile(r"^\s*(?:Will\s+)?(?:the price of\s+)?([A-Za-z]+)\s+(?:be\s+)?(above|below)\s+" + _NUM
                       + r"\s+on\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?,?\s+(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*ET", re.I)
RX_TIME = re.compile(r"closing at\s+(\d{1,2}):(\d{2})\s*(AM|PM)?\s*(?:in the\s+)?ET", re.I)
RX_PAIR = re.compile(r"\b([A-Z0-9]{2,6})\s*/\s*USDT?\b")


def _num(s, k):
    v = float(s.replace(",", ""))
    return v * 1000 if k else v


def _expiry(month, day, year, desc, end_ts, clock=None):
    """Unix expiry from the question's date and ET time (`clock` = (h, m, AM/PM) from the question, else the
    description's "closing at 12:00 in the ET timezone"); None when they can't be read or the result is more than
    6 h from endDate."""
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
            return ts
    return None


def parse(question, description, end_ts):
    """(spec, None) or (None, reason). spec = dict(sym, kind 'above'|'below'|'between', lo, hi, expiry)."""
    q = question or ""
    ql = q.lower()
    if "up or down" in ql:
        return None, "up_or_down"
    if re.search(r"\b(reach|dip to|hit)\b", ql):
        return None, "touch"
    hr = RX_HOURLY.search(q)
    if hr:
        name, rel, k = hr.group(1).lower(), hr.group(2).lower(), _num(hr.group(3), hr.group(4))
        sym = ASSETS.get(name)
        if not sym:
            return None, "asset"
        exp = _expiry(hr.group(5), hr.group(6), hr.group(7), description, end_ts,
                      clock=(hr.group(8), hr.group(9), hr.group(10)))
        if exp is None:
            return None, "expiry"
        return dict(sym=sym, kind="above" if rel == "above" else "below", lo=k, hi=k, expiry=exp), None
    m = RX_BETWEEN.search(q)
    one = None if m else RX_ONE.search(q)
    if not m and not one:
        return None, "no_template"
    g = (m or one).groups()
    name = g[0].strip().lower()
    pair = RX_PAIR.search(description or "")
    sym = ASSETS.get(name) or (pair.group(1) if pair and name not in ("bitcoin dominance",) else None)
    if not sym or "dominance" in name:
        return None, "asset"
    if m:
        lo, hi = _num(g[1], g[2]), _num(g[3], g[4])
        mon, day, yr = g[5], g[6], g[7]
        kind = "between"
        if not 0 < lo < hi:
            return None, "strike"
    else:
        rel, k = g[1].lower(), _num(g[2], g[3])
        mon, day, yr = g[4], g[5], g[6]
        kind = "above" if rel in ("above", "greater than") else "below"
        lo = hi = k
        if k <= 0:
            return None, "strike"
    exp = _expiry(mon, day, yr, description, end_ts)
    if exp is None:
        return None, "expiry"
    return dict(sym=sym, kind=kind, lo=lo, hi=hi, expiry=exp), None


def phi(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def p_above(spot, k, sigma, years):
    """Zero-drift lognormal P(S_T > k)."""
    if years <= 0 or sigma <= 0:
        return 1.0 if spot > k else 0.0
    s = sigma * math.sqrt(years)
    return phi((math.log(spot / k) - s * s / 2) / s)


def prob(spec, spot, sigma, now):
    """P(Yes) for a parsed market at unix time `now`."""
    yrs = (spec["expiry"] - now) / 3600 / YEAR_H
    if spec["kind"] == "above":
        return p_above(spot, spec["lo"], sigma, yrs)
    if spec["kind"] == "below":
        return 1 - p_above(spot, spec["lo"], sigma, yrs)
    return max(0.0, p_above(spot, spec["lo"], sigma, yrs) - p_above(spot, spec["hi"], sigma, yrs))


def realized_vol(closes):
    """Annualized stdev of hourly log returns from consecutive hourly closes (oldest first)."""
    r = [math.log(b / a) for a, b in zip(closes, closes[1:]) if a > 0 and b > 0]
    if len(r) < 24:
        return None
    mu = sum(r) / len(r)
    return math.sqrt(sum((x - mu) ** 2 for x in r) / (len(r) - 1) * YEAR_H)


# ---- live prices (injected in tests) ----

def _get(url, **params):
    r = requests.get(url, params=params, timeout=20)
    r.raise_for_status()
    return r.json()


def coinbase_spot_vol(sym, now, get=_get):
    t = get(f"{COINBASE}/products/{sym}-USD/ticker")
    spot = float(t["price"])
    end = int(now // 3600) * 3600   # candles starting before the current hour: all closed
    c = get(f"{COINBASE}/products/{sym}-USD/candles", granularity=3600,
            start=_iso(end - (VOL_HOURS + 1) * 3600), end=_iso(end - 3600))
    closes = [float(x[4]) for x in sorted(c, key=lambda x: x[0]) if x[0] < end]
    return spot, realized_vol(closes[-(VOL_HOURS + 1):])


def kraken_spot_vol(sym, now, get=_get):
    pair = KRAKEN_PAIR.get(sym, f"{sym}USD")
    t = get(f"{KRAKEN}/0/public/Ticker", pair=pair)["result"]
    spot = float(next(iter(t.values()))["c"][0])
    end = int(now // 3600) * 3600
    o = get(f"{KRAKEN}/0/public/OHLC", pair=pair, interval=60, since=end - (VOL_HOURS + 2) * 3600)["result"]
    rows = next(v for k, v in o.items() if k != "last")
    closes = [float(x[4]) for x in rows if x[0] < end - 3600 + 1][-(VOL_HOURS + 1):]   # [time, o, h, l, c, ...]
    return spot, realized_vol(closes)


def _iso(ts):
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def spot_vol(sym, now, get=_get, log=print):
    """(spot, sigma, source) or None. Coinbase first, Kraken when Coinbase fails or lacks the asset."""
    for name, fn in (("coinbase", coinbase_spot_vol), ("kraken", kraken_spot_vol)):
        try:
            s, v = fn(sym, now, get)
            if s and v:
                return s, v, name
        except Exception as err:  # noqa: BLE001  try the next source
            log(f"shadow crypto: {name} {sym}: {type(err).__name__}")
    return None


def estimate(markets, now, get=_get, log=print):
    """markets: [(gamma event, gamma market, category, niche)]. Returns (estimates, skipped counts).
    estimate = dict(id, p (P(side 0 = Yes)), spec, spot, sigma, src, cluster)."""
    from pipeline.common import parse_ts
    specs, skipped = [], {}
    for e, m, cat, niche in markets:
        if cat not in ("crypto", "finance"):
            continue
        spec, why = parse(m.get("question"), m.get("description"), parse_ts(m.get("endDate")))
        if spec is None:
            skipped[why] = skipped.get(why, 0) + 1
            continue
        outs = [o.lower() for o in _json(m.get("outcomes"))]
        if outs != ["yes", "no"]:
            skipped["outcomes"] = skipped.get("outcomes", 0) + 1
            continue
        if spec["expiry"] <= now:
            skipped["expired"] = skipped.get("expired", 0) + 1
            continue
        specs.append((e, m, spec))
    px = {}
    for sym in sorted({s["sym"] for _, _, s in specs}):
        px[sym] = spot_vol(sym, now, get, log)
    out = []
    for e, m, spec in specs:
        sv = px.get(spec["sym"])
        if not sv:
            skipped["no_price"] = skipped.get("no_price", 0) + 1
            continue
        spot, sigma, src = sv
        out.append(dict(id=str(m["id"]), p=prob(spec, spot, sigma, now), spec=spec, spot=spot, sigma=round(sigma, 4),
                        src=src, cluster=cluster(spec)))
    return out, skipped


def cluster(spec):
    """Event cluster for t-stats: one expiry date across assets (a strike ladder, nearby dates and BTC/ETH/SOL share
    one price path, so the market's own event id is too fine)."""
    return "crypto:" + datetime.datetime.fromtimestamp(spec["expiry"], datetime.timezone.utc).strftime("%Y-%m-%d")


def _json(v):
    import json
    try:
        return json.loads(v) if isinstance(v, str) else (v or [])
    except ValueError:
        return []
