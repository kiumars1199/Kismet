"""Per-share taker fees from each market's OWN fee fields (not the stale category table in pipeline/common.py).

Kalshi: the series carries `fee_type` ("quadratic" / "quadratic_with_maker_fees", both charge takers
0.07 * mult * C * P * (1 - P), rounded up to the cent) and `fee_multiplier`. Multiplier 1 reuses
engine.venues.kalshi_fee_total (the $100 reference order, so a longshot is not inflated by one contract's rounding).
Polymarket: the market's `feesEnabled` and `feeSchedule` {rate, exponent}: fee per share = rate * (p * (1 - p)) ** exponent.
"""
import math

from engine.venues import kalshi_contracts, kalshi_fee_total

KALSHI_TAKER_FEE_TYPES = ("quadratic", "quadratic_with_maker_fees")


def kalshi_fee_per_share(price, fee_type="quadratic", fee_multiplier=1.0):
    if fee_type not in KALSHI_TAKER_FEE_TYPES:
        raise ValueError(f"unsupported Kalshi fee_type {fee_type!r}")
    if price <= 0 or price >= 1:
        return 0.0
    c = kalshi_contracts(price)
    if fee_multiplier == 1:
        return kalshi_fee_total(price) / c
    p = round(price * 1000)   # tenths of a cent, as engine.venues
    cents = math.ceil(round(7 * fee_multiplier * c * p * (1000 - p) / 1000000, 6))   # cents, rounded up
    return cents / 100 / c


def polymarket_fee_per_share(price, market):
    """Fee per share for a taker at `price`, from the Gamma market dict. None when fees are on but no schedule is given."""
    if not market.get("feesEnabled"):
        return 0.0
    sched = market.get("feeSchedule")
    if not sched or sched.get("rate") is None:
        return None
    return float(sched["rate"]) * (price * (1 - price)) ** float(sched.get("exponent", 1))
