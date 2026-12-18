"""Basis risk of using Coinbase to estimate a market that resolves on the Binance BTC/USDT 1-minute close at noon ET.

Binance is not reachable from our environment, so the basis cannot be measured directly. Two proxies:
  A. Resolution mismatches: for resolved "above/below K" ladders, compare the sign of (Coinbase noon close - K) with the
     real outcome (which came from Binance). Mismatches by distance-from-strike show how far the two feeds can disagree.
  B. Coinbase vs Kraken hourly closes (two USD venues): the typical cross-venue gap, and Kraken's USDT/USD is not needed
     because both are quoted in USD (Binance quotes USDT, adding the USDT/USD peg on top).
usage: python -m engine.estimators.basis
"""
from __future__ import annotations

import json
import math
import os
import time

from pipeline.spot import feeds, fetch as spotfetch, http

BINS = [(0, 0.0005), (0.0005, 0.001), (0.001, 0.002), (0.002, 0.005), (0.005, 0.01), (0.01, 1.0)]


def mismatches(rows, c5, gran=300):
    """rows: crypto build rows (one per market is enough: side 'yes', above/below kinds). -> per distance bin
    {markets, mismatches}. Distance = |ln(Coinbase noon close / K)|."""
    seen, out = set(), {f"{a * 100:.2f}-{b * 100:.2f}%": dict(markets=0, mismatches=0) for a, b in BINS}
    for r in rows:
        if r["side"] != "yes" or r["spec_kind"] not in ("above", "below") or r["market_id"] in seen:
            continue
        seen.add(r["market_id"])
        s = feeds.spot_at(c5, r["expiry"], max_age_s=600, gran=gran)
        if s is None:
            continue
        above = s > r["strike"]
        implied_yes = above if r["spec_kind"] == "above" else not above
        d = abs(math.log(s / r["strike"]))
        for a, b in BINS:
            if a <= d < b:
                k = f"{a * 100:.2f}-{b * 100:.2f}%"
                out[k]["markets"] += 1
                out[k]["mismatches"] += int(implied_yes != r["won"])
                break
    return out


def venue_gap(cb: dict, kr: dict):
    """Hourly log gap Coinbase - Kraken over common hours: {n, mean_bps, p50_abs_bps, p95_abs_bps, max_abs_bps}."""
    gaps = sorted(math.log(cb[t] / kr[t]) * 1e4 for t in cb.keys() & kr.keys())
    if not gaps:
        return {}
    ab = sorted(abs(g) for g in gaps)
    q = lambda xs, p: xs[min(len(xs) - 1, int(p * len(xs)))]
    return dict(n=len(gaps), mean_bps=round(sum(gaps) / len(gaps), 2), p50_abs_bps=round(q(ab, 0.5), 2),
                p95_abs_bps=round(q(ab, 0.95), 2), max_abs_bps=round(ab[-1], 2))


def main():
    root = os.path.join(http.CACHE_ROOT, "estimators")
    rows = []
    for f in sorted(os.listdir(root)):
        if f.startswith("crypto_bitcoin") and f.endswith("_rows.jsonl"):
            with open(os.path.join(root, f)) as fh:
                rows += [json.loads(l) for l in fh]
    c5 = spotfetch.load("BTC", 300)
    res = dict(mismatch_by_distance=mismatches(rows, c5))
    since = int(time.time()) - 29 * 86400
    kr = {r[0]: r[4] for r in feeds.kraken_candles("BTC", since, 60)}
    cb = {r[0]: r[4] for r in feeds.coinbase_candles("BTC", since // 3600 * 3600, int(time.time()) // 3600 * 3600 - 7200, 3600)}
    res["coinbase_vs_kraken_hourly"] = venue_gap(cb, kr)
    out = "output/estimator_basis.json"
    with open(out, "w") as f:
        json.dump(res, f, indent=1)
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
