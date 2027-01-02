"""Past Polymarket buy prices: BUY prints from data-api.polymarket.com/v2/trades (the old /trades path returns 410).

A BUY print of token X at price p is a price somebody paid for outcome X at that moment, so it was buyable then. Only BUY
side. Paging is cursor-only, newest first; `side=BUY` is filtered server side. Fees come from the Gamma market's own
`feesEnabled` / `feeSchedule` (pipeline.buyprices.fees), not the category table in pipeline/common.py.
"""
from engine.fair.contract import BuyPrice
from pipeline.buyprices.fees import polymarket_fee_per_share

TRADES = "https://data-api.polymarket.com/v2/trades"
GAMMA = "https://gamma-api.polymarket.com"


def fetch_buys(client, condition_id, since_ts=None, until_ts=None, page=500, max_pages=40):
    """BUY trades for one market (all tokens), newest first, stopping once older than since_ts."""
    out, cur = [], None
    for _ in range(max_pages):
        p = {"condition": condition_id, "side": "BUY", "limit": page}
        if until_ts is not None:
            p["before"] = int(until_ts)           # server side: skip every print after the scheduled start
        if cur:
            p["cursor"] = cur
        d = client.get_json(TRADES, p) or {}
        rows = d.get("data", [])
        out += rows
        pg = d.get("pagination") or {}
        cur = pg.get("next_cursor")
        if not rows or not pg.get("has_more") or not cur:
            break
        if since_ts is not None and min(r["timestamp"] for r in rows) < since_ts:
            break
    return [r for r in out if (since_ts is None or r["timestamp"] >= since_ts) and (until_ts is None or r["timestamp"] <= until_ts)]


CONSERVATIVE_WINDOW_S = 30 * 60


def _median(xs):
    xs = sorted(xs)
    n = len(xs)
    return xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2


def buy_prices(rows, market, token_id=None, conservative=False):
    """BuyPrices from trade rows for one token (None = every token). BUY side only; fee from the market's own fields.

    The data-api BUY side includes maker fills (a resting order filled at a stray price, e.g. 0.01 two seconds before the
    market opens at 0.65), which nobody could have bought at. conservative=True prices each print at
    max(the print, the median of this token's prints in the next 30 minutes, the print included), so a stray low fill is
    lifted to what the market was then paying. The fee is charged at the conservative price."""
    kept = []
    for r in rows:
        if r.get("side") != "BUY" or (token_id and r.get("token_id") != token_id):
            continue
        price = float(r["price"])
        if 0.0 < price < 1.0:
            kept.append((int(r["timestamp"]), price, r))
    kept.sort(key=lambda x: x[0])
    out = []
    for i, (ts, price, r) in enumerate(kept):
        if conservative:
            same = [p for t, p, rr in kept[i:] if rr["token_id"] == r["token_id"] and t <= ts + CONSERVATIVE_WINDOW_S]
            price = max(price, _median(same))
        fee = polymarket_fee_per_share(price, market)
        if fee is None:
            continue
        out.append(BuyPrice(venue="polymarket", market_id=r["condition_id"], token=r["token_id"], ts=ts,
                            price=price, fee=fee, size=float(r.get("size") or 0) or None, kind="pm_buy_trade"))
    return out
