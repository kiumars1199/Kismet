"""Spot and candle feeds from free public exchange APIs: Coinbase Exchange (primary) and Kraken (fallback / cross-check).

Binance (the resolution source of Polymarket's daily ladders) is not reachable from this environment, so it is not used.
Candle rows are normalized to (start_ts, open, high, low, close, volume), oldest first; `start_ts` is the candle's START.
A candle is usable at time t only if start_ts + granularity <= t (closed).
"""
from __future__ import annotations

import datetime

from pipeline.spot.http import cached_get

COINBASE = "https://api.exchange.coinbase.com"
KRAKEN = "https://api.kraken.com"
KRAKEN_PAIR = {"BTC": "XBTUSD", "DOGE": "XDGUSD"}
PAGE = 300            # Coinbase returns at most 300 candles per call


def iso(ts: int) -> str:
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def coinbase_rows(raw):
    """Coinbase row [time, low, high, open, close, volume] -> (start, o, h, l, c, v)."""
    return [(int(r[0]), float(r[3]), float(r[2]), float(r[1]), float(r[4]), float(r[5])) for r in raw]


def kraken_rows(raw):
    """Kraken row [time, o, h, l, c, vwap, volume, count] -> (start, o, h, l, c, v)."""
    return [(int(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[4]), float(r[6])) for r in raw]


def coinbase_candles(sym: str, start: int, end: int, granularity: int = 60, get=cached_get):
    """Closed candles with start_ts in [start, end), oldest first. Pages of 300; every page is cached on disk, so the
    window is aligned to page boundaries (a re-run asks for exactly the same pages)."""
    out = {}
    span = PAGE * granularity
    t = (start // span) * span
    while t < end:
        raw = get(f"{COINBASE}/products/{sym}-USD/candles",
                  dict(granularity=granularity, start=iso(t), end=iso(t + span - granularity)),
                  cache_dir="spot/coinbase", min_gap=0.12)
        for r in coinbase_rows(raw or []):
            out[r[0]] = r
        t += span
    return [out[k] for k in sorted(out) if start <= k < end]


def coinbase_spot(sym: str, get=cached_get):
    """Last trade price now (live use only: never cached by the backtest)."""
    import requests
    r = requests.get(f"{COINBASE}/products/{sym}-USD/ticker", timeout=20, headers={"User-Agent": "kismet-research"})
    r.raise_for_status()
    return float(r.json()["price"])


def kraken_candles(sym: str, since: int, interval_min: int = 60, get=cached_get):
    """Kraken OHLC (the API only serves the latest 720 candles per interval), oldest first."""
    pair = KRAKEN_PAIR.get(sym, f"{sym}USD")
    j = get(f"{KRAKEN}/0/public/OHLC", dict(pair=pair, interval=interval_min, since=since),
            cache_dir="spot/kraken", min_gap=1.2)
    res = (j or {}).get("result", {})
    key = next((k for k in res if k != "last"), None)
    return kraken_rows(res[key]) if key else []


def closes_by_ts(rows):
    """{start_ts: close}."""
    return {r[0]: r[4] for r in rows}


def hourly_closes_before(c1m: dict, t: int, hours: int = 168, gran: int = 60):
    """Closes of the last `hours`+1 CLOSED hourly bars before t, built from a {bar_start: close} map of `gran`-second
    bars: an hour bar closes with the bar starting at H+3600-gran. Oldest first; missing minutes (exchange gaps) skip that hour."""
    last_hour = (t // 3600) * 3600 - 3600          # start of the last fully closed hour at t
    out = []
    for h in range(last_hour - hours * 3600, last_hour + 1, 3600):
        c = c1m.get(h + 3600 - gran)
        if c is not None:
            out.append(c)
    return out


def spot_at(c1m: dict, t: int, max_age_s: int = 900, gran: int = 60):
    """Close of the latest `gran`-second candle that has CLOSED at or before t (start + gran <= t), at most max_age_s old."""
    m = (t // gran) * gran - gran
    for k in range(0, max_age_s // gran + 1):
        c = c1m.get(m - gran * k)
        if c is not None:
            return c
    return None
