"""Attach the sharp-sportsbook fair chance (output/fair.json) to scan sides (docs/03-data-model.md, Side.fair).

A side gets {"prob", "source": "sharp", "books", "at"} when fair.json holds a fresh row for that side's CLOB token.
The match is by token id alone: fair.json already gives each token its own probability (build.py complements a "not:"
side, so the "No" token of a Yes/No market carries 1 - p), and token ids are unique across markets. The scan row's `id`
is Gamma's id while fair.json's market_id is the condition id, so market ids are not compared. Anything missing,
unreadable, stale, started or malformed attaches nothing; the scan never fails because of it.
"""
from __future__ import annotations

import json
import time

MAX_AGE_S = 36 * 3600   # same as build.MAX_AGE_S; only used when a file omits max_age_s (not imported: build pulls in the devig deps)


def load(path, now: float | None = None) -> dict[str, dict]:
    """{token: row} of usable rows. A row is usable when its own snapshot is within the file's max_age_s (stale_s is
    only as of the file's write, so age is recomputed at `now`), its game has not started and its prob is in (0, 1)."""
    now = time.time() if now is None else now
    try:
        d = json.load(open(path))
        max_age = float(d.get("max_age_s", MAX_AGE_S))
        rows = d["rows"]
        out: dict[str, dict] = {}
        for r in rows:
            try:
                if r.get("venue") != "polymarket" or not r.get("token"):
                    continue
                p, ts, start = float(r["fair_prob"]), float(r["snapshot_ts"]), float(r["start_ts"])
                if not 0 < p < 1 or now - ts > max_age or start <= now:
                    continue
                cur = out.get(str(r["token"]))
                if cur is None or ts > cur["_ts"]:
                    out[str(r["token"])] = dict(prob=round(p, 4), source="sharp", books=len(r.get("books") or []) or 1,
                                                at=int(ts), _ts=ts, _start=int(start))
            except (TypeError, ValueError, KeyError, AttributeError):
                continue
        return out
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}


def attach(rows: list[dict], path, now: float | None = None, log=print) -> int:
    """Set side["fair"] on each side of `rows` (scan rows: `tokens` indexed by side_index) that has a usable fair row."""
    fair = load(path, now)
    n = 0
    for r in rows:
        toks = r.get("tokens") or []
        for s in r.get("sides") or []:
            i = s.get("side_index")
            tok = toks[i] if len(toks) == 2 and i in (0, 1) else None
            f = fair.get(str(tok)) if tok else None
            if f:
                s["fair"] = {k: v for k, v in f.items() if not k.startswith("_")}
                n += 1
    if n:
        log(f"fair: {n} sides carry a sharp-book chance")
    return n
