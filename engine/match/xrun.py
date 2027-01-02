"""`python -m engine xvenue`: match Polymarket and Kalshi games directly (no OddsPapi) -> output/xvenue.json and the match report.

Kalshi is read only when KALSHI_DATA_PERMISSION=true or with --research (docs/16 s2). Without it, and for a report only, the
Polymarket scan on disk (output/markets.json) is counted offline: how many of its markets are a type that can be paired.
"""
from __future__ import annotations

import json
import time

from engine.match import cross, kalshi, polymarket, report, xattach

EVERY_S = 5 * 60   # the scheduler calls this every scan tick (2 min); Kalshi is re-read at most this often (quotes show for 15 min)


def _fresh(path: str, now: int) -> bool:
    try:
        return now - int(json.load(open(path)).get("meta", {}).get("at", 0)) < EVERY_S
    except (OSError, ValueError, TypeError, AttributeError):
        return False


def run(cfg, research: bool = False, report_path: str | None = None, log=print, now: int | None = None,
        kalshi_client=None, pm_session=None):
    from pipeline import fetch_kalshi
    now = int(time.time()) if now is None else now
    if not (research or fetch_kalshi.enabled()):
        log("kalshi: skipped (set KALSHI_DATA_PERMISSION=true, or pass --research for analysis runs); offline eligibility only")
        d = json.load(open(cfg.path("output", "markets.json")))
        if report_path:
            block = report.render_cross_offline(report.scan_eligibility(d["markets"]),
                                                {"now": now, "scanned_at": (d.get("meta") or {}).get("scanned_at", 0)})
            report._write_block(report_path, block, report.XBEGIN, report.XEND)
            log(f"report: {report_path}")
        return None
    if not research and not report_path and _fresh(cfg.path("output", "xvenue.json"), now):
        log("xvenue: fresh, skipped")
        return None
    pm = polymarket.fetch_games(session=pm_session, log=log)
    client = kalshi_client or fetch_kalshi.Client(cfg.path("data", "kalshi_cache"), ttl=120, delay=0.4)
    ka = kalshi.fetch_games(client)
    crosses, rows = cross.match_cross(pm, ka)
    try:
        gaps = cross.gap_samples(pm, ka)
    except Exception as err:  # noqa: BLE001  calibration is extra
        gaps = {}
        log(f"gaps: skipped ({type(err).__name__})")
    n = xattach.write(crosses, cfg.path("output", "xvenue.json"), now)
    log(f"xvenue.json: {n} tokens, {sum(1 for r in rows if r[2])} of {sum(1 for r in rows if r[1] != 'other')} eligible markets matched")
    if report_path:
        report.write_cross(report_path, rows, now, len(pm), len(ka), gaps)
        log(f"report: {report_path}")
    return rows
