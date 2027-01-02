"""Past markets and REAL buy prices for the estimator backtest (cached under data/, backs off on 429).

Polymarket: gamma-api events by slug (ladders), data-api v2/trades (BUY prints; cursor paging, newest first).
Kalshi: markets by series (live endpoint, and /historical/* for settled before the cutoff), candlesticks (yes_ask/yes_bid).
A price is only ever read at or after the decision time (the caller passes `flag`); nothing here looks at outcomes.
"""
from __future__ import annotations

import datetime
from typing import Optional

from pipeline.common import FEE_RATE
from pipeline.spot.http import cached_get

GAMMA = "https://gamma-api.polymarket.com"
DATA = "https://data-api.polymarket.com"
KALSHI = "https://api.elections.kalshi.com/trade-api/v2"
KALSHI_GAP = 0.35    # seconds between Kalshi calls (it rate-limits hard; cached_get also backs off on 429)


def month_slug(d: datetime.date) -> str:
    return d.strftime("%B").lower() + "-" + str(d.day)


def pm_event(prefix: str, d: datetime.date, get=cached_get) -> Optional[dict]:
    """The gamma event whose slug is `<prefix>-on-<month>-<day>` (bare, then with -<year>) and whose endDate is on `d`."""
    for suffix in ("", f"-{d.year}"):
        slug = f"{prefix}-on-{month_slug(d)}{suffix}"
        r = get(f"{GAMMA}/events", dict(slug=slug), cache_dir="pm/events", min_gap=0.15)
        if r and r[0].get("endDate", "")[:10] == d.isoformat():
            return r[0]
    return None


def pm_trades(condition_id: str, since_ts: int, max_pages: int = 12, get=cached_get) -> list[dict]:
    """All trades (both sides, newest first) with timestamp >= since_ts; stops paging once older than that."""
    out, cursor = [], None
    for _ in range(max_pages):
        p = dict(condition_id=condition_id, limit=1000)
        if cursor:
            p["cursor"] = cursor
        j = get(f"{DATA}/v2/trades", p, cache_dir="pm/trades", min_gap=0.15)
        rows = (j or {}).get("data", [])
        out.extend(rows)
        pg = (j or {}).get("pagination", {})
        if not rows or not pg.get("has_more") or rows[-1]["timestamp"] < since_ts:
            break
        cursor = pg.get("next_cursor")
    return [r for r in out if r["timestamp"] >= since_ts]


def first_buy(trades: list[dict], outcome_index: int, flag: int, within_s: int, end: int) -> Optional[dict]:
    """The first BUY print of that outcome with flag <= ts <= min(flag + within_s, end): a price somebody paid."""
    best = None
    for r in trades:
        if r["side"] != "BUY" or r["outcome_index"] != outcome_index:
            continue
        if flag <= r["timestamp"] <= min(flag + within_s, end) and (best is None or r["timestamp"] < best["timestamp"]):
            best = r
    return best


def pm_fee(category: str, price: float, fees_enabled: bool) -> float:
    """Category fallback: the engine's rate * p * (1 - p) when the market has fees on, else 0."""
    return FEE_RATE.get(category, 0.05) * price * (1 - price) if fees_enabled else 0.0


def pm_fee_market(m: dict, price: float, category: str) -> tuple[float, str]:
    """(per-share taker fee, source) from the market's OWN fields: feesEnabled false -> 0; feeSchedule
    {rate, exponent} -> rate * (p (1 - p)) ** exponent (takerOnly schedules charge takers, which a buyer at the ask is).
    A market with fees on but no schedule falls back to the category rate and is reported as source 'category'."""
    if m.get("feesEnabled") is False:
        return 0.0, "market"
    sch = m.get("feeSchedule")
    if isinstance(sch, dict) and "rate" in sch:
        return float(sch["rate"]) * (price * (1 - price)) ** float(sch.get("exponent", 1)), "market"
    return pm_fee(category, price, bool(m.get("feesEnabled"))), "category"


def kalshi_series_fee(series: str, get=cached_get) -> Optional[tuple[str, float]]:
    """(fee_type, fee_multiplier) from the series object, or None when it is not published."""
    j = get(f"{KALSHI}/series/{series}", None, cache_dir="kalshi/series", min_gap=KALSHI_GAP) or {}
    s = j.get("series") or {}
    if s.get("fee_type") and s.get("fee_multiplier") is not None:
        return s["fee_type"], float(s["fee_multiplier"])
    return None


def kalshi_fee(price: float, series_fee: Optional[tuple[str, float]] = None) -> tuple[float, str]:
    """(per-share fee, source). The series' own quadratic fee_type with its fee_multiplier at the $100 reference order
    (engine.venues rounding); anything else, or no series data, uses the standard quadratic fee as source 'category'."""
    from engine.venues import kalshi_contracts, kalshi_fee_total
    base = kalshi_fee_total(price) / kalshi_contracts(price)
    if series_fee and series_fee[0] == "quadratic":
        return base * series_fee[1], "market"
    return base, "category"


def kalshi_event_markets(event_ticker: str, get=cached_get) -> list[dict]:
    """Settled markets of one event. Settled history before the cutoff lives under /historical, later ones under
    /markets, so ask the live endpoint first and fall back (an empty answer is cached, so a re-run costs nothing)."""
    for path in ("/markets", "/historical/markets"):
        j = get(KALSHI + path, dict(event_ticker=event_ticker, limit=1000), cache_dir="kalshi/markets", min_gap=KALSHI_GAP) or {}
        ms = [m for m in j.get("markets", []) if m.get("result") in ("yes", "no")]
        if ms:
            return ms
    return []


def kalshi_candles(series: str, ticker: str, start: int, end: int, period: int = 60, historical: bool = False,
                   get=cached_get) -> list[dict]:
    """Candlesticks (oldest first) for one market over [start, end]."""
    path = (f"/historical/markets/{ticker}/candlesticks" if historical else f"/series/{series}/markets/{ticker}/candlesticks")
    j = get(KALSHI + path, dict(start_ts=start, end_ts=end, period_interval=period), cache_dir="kalshi/candles", min_gap=KALSHI_GAP)
    return (j or {}).get("candlesticks", [])


def ask_at(candles: list[dict], flag: int, within_s: int, side: str) -> Optional[tuple[int, float, str]]:
    """(candle_end_ts, ask, kind) from the first candle that ENDS at or after `flag` (so its close is a price at or
    after the decision) within `within_s`. yes: yes_ask.close. no: 1 - yes_bid.close (the cost of the No side).
    A candle with no quote (ask 0/None or bid missing) returns None for that side. kind is 'kalshi_ask_close'."""
    for c in candles:
        e = c["end_period_ts"]
        if e < flag:
            continue
        if e > flag + within_s:
            return None
        ya = _f(_close(c.get("yes_ask")))
        yb = _f(_close(c.get("yes_bid")))
        if side == "yes":
            px = ya
        else:
            px = None if yb is None else 1 - yb
        if px is None or not 0 < px < 1:
            continue
        if side == "no" and (yb is None or yb <= 0):
            continue   # no bid on yes: the No ask is not a real quote
        return e, px, "kalshi_ask_close"
    return None


def _close(q):
    """Live candles name it close_dollars, /historical ones close."""
    q = q or {}
    return q.get("close_dollars", q.get("close"))


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _ts(s) -> Optional[int]:
    if not s:
        return None
    return int(datetime.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
