"""Download Coinbase 1-minute candles into data/spot (cached pages) and write one compact file per asset.

usage: python -m pipeline.spot.fetch BTC,ETH 2026-01-01 2026-12-01 [granularity_s=300]
Output: data/spot/<SYM>_<g>.json  = {"closes": {bar_start: close}}   (Coinbase Exchange, USD pair)
"""
import datetime
import json
import os
import sys

from pipeline.spot import feeds, http


def day(s):
    return int(datetime.datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc).timestamp())


def load(sym, gran=300, root=None):
    """{minute_start: close} from the compact file; {} if not fetched."""
    p = os.path.join(root or http.CACHE_ROOT, "spot", f"{sym}_{gran}.json")
    try:
        with open(p) as f:
            return {int(k): v for k, v in json.load(f)["closes"].items()}
    except (OSError, ValueError):
        return {}


def main(argv):
    syms, a, b = argv[0].split(","), day(argv[1]), day(argv[2])
    gran = int(argv[3]) if len(argv) > 3 else 300
    for sym in syms:
        rows = feeds.coinbase_candles(sym, a, b, gran)
        out = os.path.join(http.CACHE_ROOT, "spot", f"{sym}_{gran}.json")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "w") as f:
            json.dump({"start": a, "end": b, "closes": {str(r[0]): r[4] for r in rows}}, f)
        print(sym, len(rows), "candles", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
