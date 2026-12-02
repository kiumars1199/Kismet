"""output/fair.json: one row per matched market side with its fair probability.

Row: venue, market_id, token, event_key, market, line, side (as matched, may be "not:<side>"), fair_prob, source, method,
book (the one used: the sharpest present), books (every book with a price for it), snapshot_ts, stale_s, z (Shin insider
share), power_prob (the cross-check), agree, confidence (match confidence).
Closing lines, games already started and snapshots older than MAX_AGE_S are never used (counts say how many were dropped).
"""
from __future__ import annotations

import time
from collections import defaultdict
from typing import Iterable

from engine.jsonio import dump_atomic

from .contract import Match, OddsSnapshot
from .devig import fair_points

MAX_AGE_S = 36 * 3600
SHARP_ORDER = ("pinnacle", "betfair-ex", "singbet")      # first present wins; any other book ranks after these


def _rank(book: str) -> int:
    return SHARP_ORDER.index(book) if book in SHARP_ORDER else len(SHARP_ORDER)


def build(snaps: Iterable[OddsSnapshot], matches: Iterable[Match], now: int | None = None, max_age_s: int = MAX_AGE_S) -> dict:
    now = int(time.time()) if now is None else int(now)
    by_key: dict[tuple, list[OddsSnapshot]] = defaultdict(list)
    for s in snaps:
        if not s.closing:
            by_key[(s.event_key, s.market, s.line)].append(s)
    counts = defaultdict(int)
    rows, cache = [], {}
    for m in matches:
        if m.reason is not None or m.side is None or m.event_key is None:
            counts["unmatched"] += 1
            continue
        k = (m.event_key, m.market, m.line)
        cands = by_key.get(k)
        if not cands:
            counts["no_snapshot"] += 1
            continue
        if k not in cache:
            best = sorted(cands, key=lambda s: (_rank(s.book), -s.ts))[0]
            cache[k] = (best, {p.side: p for p in fair_points(best)}, sorted({s.book for s in cands}))
        best, pts, books = cache[k]
        if best.start_ts <= now:
            counts["started"] += 1
            continue
        if now - best.ts > max_age_s:
            counts["stale"] += 1
            continue
        neg = m.side.startswith("not:")
        base = m.side[4:] if neg else m.side
        p = pts.get(base)
        if p is None:
            counts["no_snapshot"] += 1
            continue
        rows.append({
            "venue": m.venue, "market_id": m.market_id, "token": m.token, "event_key": m.event_key, "market": m.market,
            "line": m.line, "side": m.side, "fair_prob": round(1 - p.prob if neg else p.prob, 6), "source": p.source,
            "method": p.method, "book": best.book, "books": books, "snapshot_ts": best.ts, "stale_s": max(0, now - best.ts),
            "start_ts": best.start_ts, "home": best.home, "away": best.away, "sport": best.sport,
            "z": round(p.detail.get("z", 0.0), 6), "power_prob": round(1 - p.detail["power_prob"] if neg else p.detail["power_prob"], 6),
            "agree": p.detail.get("agree"), "confidence": m.confidence,
        })
    counts["rows"] = len(rows)
    return {"generated_at": now, "max_age_s": max_age_s, "counts": dict(counts), "rows": rows}


def write(out: dict, path) -> None:
    dump_atomic(str(path), out, indent=None)
