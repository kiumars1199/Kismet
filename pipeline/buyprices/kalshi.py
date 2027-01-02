"""Past Kalshi buy prices from candlesticks (api.elections.kalshi.com/trade-api/v2).

Markets settled before the historical cutoff (/historical/cutoff, about 2026-10-02) live under /historical/*, later ones
under the live endpoints. A candle's yes_ask / yes_bid are the best quotes at the candle's end (close) and the extremes
inside it (high / low). We can BUY yes at yes_ask and BUY no at 1 - yes_bid:
  kalshi_ask_close : yes_ask.close,            no: 1 - yes_bid.close
  kalshi_ask_high  : yes_ask.high (worst ask), no: 1 - yes_bid.low   (the conservative check)
BuyPrice.ts is the candle's end_period_ts (the moment the close quote was standing).
"""
from engine.fair.contract import BuyPrice
from pipeline.buyprices.fees import kalshi_fee_per_share

BASE = "https://api.elections.kalshi.com/trade-api/v2"
MAX_CANDLES = 4000


def series_fee(client, series):
    """(fee_type, fee_multiplier) from the series' own fee fields."""
    d = client.get_json(f"{BASE}/series/{series}")
    s = (d or {}).get("series") or {}
    return s.get("fee_type", "quadratic"), float(s.get("fee_multiplier", 1))


def list_markets(client, series, historical=True, extra=None):
    """Every market of a series, paged. historical=True reads /historical/markets, else the live /markets (settled)."""
    ep = "/historical/markets" if historical else "/markets"
    out, cur = [], None
    for _ in range(200):
        p = {"series_ticker": series, "limit": 1000}
        if not historical:
            p["status"] = "settled"
        if cur:
            p["cursor"] = cur
        d = client.get_json(BASE + ep, p) or {}
        out += d.get("markets", [])
        cur = d.get("cursor")
        if not cur or not d.get("markets"):
            break
    return out


def candlesticks(client, series, ticker, start_ts, end_ts, period=60, historical=True):
    """Candles whose end_period_ts is in (start_ts, end_ts]. period in minutes (1, 60, 1440)."""
    if (end_ts - start_ts) / (period * 60) > MAX_CANDLES:
        raise ValueError("range too wide for one request")
    p = {"start_ts": int(start_ts), "end_ts": int(end_ts), "period_interval": period}
    url = (f"{BASE}/historical/markets/{ticker}/candlesticks" if historical
           else f"{BASE}/series/{series}/markets/{ticker}/candlesticks")
    d = client.get_json(url, p) or {}
    return d.get("candlesticks", [])


def _px(x):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return v


def buy_prices(ticker, side, candles, fee_type="quadratic", fee_multiplier=1.0, high=False):
    """BuyPrices for buying `side` ("yes" / "no") from candles. Candles with no quote, or a price at 1.00, give nothing."""
    out = []
    for c in candles:
        ts = c.get("end_period_ts")
        if side == "yes":
            v = _px((c.get("yes_ask") or {}).get("high" if high else "close"))
            price = v
        else:
            v = _px((c.get("yes_bid") or {}).get("low" if high else "close"))
            price = None if v is None else round(1.0 - v, 4)
        if ts is None or price is None or not (0.0 < price < 1.0):
            continue
        out.append(BuyPrice(venue="kalshi", market_id=ticker, token=side, ts=int(ts), price=price,
                            fee=kalshi_fee_per_share(price, fee_type, fee_multiplier),
                            kind="kalshi_ask_high" if high else "kalshi_ask_close"))
    return out
