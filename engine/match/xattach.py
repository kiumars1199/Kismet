"""M3: write the Polymarket-to-Kalshi pairs to output/xvenue.json and attach them to scan sides (Side.xvenue, docs/03-data-model.md).

Same pattern as engine/fair/attach.py: the file is written by the `fair` step (which already holds both venues' games), the scan
reads it. A side gets {"venue": "kalshi", "ticker", "ask", "fee", "mult", "url", "at"} when the file holds a fresh pair for that
side's CLOB token. `ask` and `fee` are Kalshi's price and standard taker fee per share; `mult` = 1 / (ask + fee), the payout per
$1 after the fee. Missing, unreadable, stale or malformed files attach nothing; the scan never fails because of it.
"""
from __future__ import annotations

import json
import os
import time

MAX_AGE_S = 15 * 60   # a Kalshi quote older than this is not shown as a price you can take


def write(crosses, path, now: int | None = None) -> int:
    now = int(time.time()) if now is None else int(now)
    rows = [dict(token=c.token, venue="kalshi", ticker=c.kalshi_ticker, side=c.kalshi_side, kind=c.kind, line=c.line, ask=c.ask,
                 fee=c.fee, mult=c.mult, url=c.url, at=now) for c in crosses]
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump({"meta": {"at": now, "max_age_s": MAX_AGE_S, "n": len(rows)}, "rows": rows}, f, separators=(",", ":"))
    os.replace(tmp, path)
    return len(rows)


def load(path, now: float | None = None) -> dict[str, dict]:
    """{token: quote} of usable rows (fresh, price strictly inside (0, 1))."""
    now = time.time() if now is None else now
    try:
        d = json.load(open(path))
        max_age = float(d.get("meta", {}).get("max_age_s", MAX_AGE_S))
        out: dict[str, dict] = {}
        for r in d["rows"]:
            try:
                ask, fee, at = float(r["ask"]), float(r["fee"]), float(r["at"])
                if not (0 < ask < 1) or fee < 0 or now - at > max_age or not r.get("token"):
                    continue
                q = dict(venue="kalshi", ticker=str(r["ticker"]), ask=round(ask, 4), fee=round(fee, 4),
                         mult=round(1 / (ask + fee), 4), url=str(r.get("url") or ""), at=int(at))
                # which side of the Kalshi market this is (audit round 2, Dec 12): the web used to guess it from the nearer ask,
                # and a 1-cent move on a near 50/50 market swapped the two sides' sportsbook chances
                if r.get("side") in ("yes", "no"):
                    q["side"] = r["side"]
                out[str(r["token"])] = q
            except (TypeError, ValueError, KeyError):
                continue
        return out
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}


def attach(rows: list[dict], path, now: float | None = None, log=print) -> int:
    """Set side["xvenue"] on each side of `rows` (scan rows: `tokens` indexed by side_index) that has a fresh Kalshi pair."""
    q = load(path, now)
    n = 0
    for r in rows:
        toks = r.get("tokens") or []
        for s in r.get("sides") or []:
            i = s.get("side_index")
            tok = toks[i] if len(toks) == 2 and i in (0, 1) else None
            if tok and str(tok) in q:
                s["xvenue"] = dict(q[str(tok)])
                n += 1
    if n:
        log(f"xvenue: {n} sides carry the same bet on Kalshi")
    return n
