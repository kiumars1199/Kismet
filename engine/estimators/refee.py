"""Rewrite `fee` (and `fee_src`) on existing candidate rows from each market's OWN fee fields, without refetching prices.

Polymarket rows: the gamma market object (cached under data/pm/events) -> feesEnabled / feeSchedule.
Kalshi rows: the series' fee_type and fee_multiplier.
Rows whose market has no usable field keep the category rate and get fee_src 'category' (counted and printed).
usage: python -m engine.estimators.refee
"""
from __future__ import annotations

import glob
import json
import os
from collections import Counter

from engine.estimators import venue_data as V
from pipeline.spot import http


def pm_markets(root=None):
    out = {}
    for p in glob.glob(os.path.join(root or http.CACHE_ROOT, "pm", "events", "*.json")):
        try:
            j = json.load(open(p))
        except ValueError:
            continue
        for e in j or []:
            for m in e.get("markets", []):
                out[m["conditionId"]] = m
    return out


def refee_rows(rows, pm=None, series_fee=None):
    """Mutates rows; returns Counter of (topic, fee_src)."""
    n = Counter()
    for r in rows:
        if r["venue"] == "polymarket":
            m = pm.get(r["market_id"], {}) if pm is not None else {}
            r["fee"], r["fee_src"] = V.pm_fee_market(m, r["price"], "crypto") if m else (V.pm_fee("crypto", r["price"], True), "category")
        else:
            sf = (series_fee or {}).get(r["market_id"].split("-")[0])
            r["fee"], r["fee_src"] = V.kalshi_fee(r["price"], sf)
        n[(r["topic"], r["fee_src"])] += 1
    return n


def main():
    root = os.path.join(http.CACHE_ROOT, "estimators")
    pm = pm_markets()
    sf = {}
    total = Counter()
    for f in sorted(os.listdir(root)):
        if not f.endswith("_rows.jsonl"):
            continue
        path = os.path.join(root, f)
        rows = [json.loads(l) for l in open(path)]
        for s in {r["market_id"].split("-")[0] for r in rows if r["venue"] == "kalshi"}:
            sf[s] = V.kalshi_series_fee(s)
        total += refee_rows(rows, pm, sf)
        with open(path, "w") as fh:
            fh.writelines(json.dumps(r) + "\n" for r in rows)
    print(dict(total), "series fee:", sf)


if __name__ == "__main__":
    main()
