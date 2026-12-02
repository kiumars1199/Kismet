"""`python -m engine fair`: odds snapshots + venue sports markets -> matches -> output/fair.json (+ match report).

OddsPapi is refreshed only when its snapshots are over ~20 h old and a key is set (1 request per league). Polymarket is
public. Kalshi is read only when KALSHI_DATA_PERMISSION=true (Kalshi's developer terms bar commercial reuse of its data
without written permission, docs/16 s2) or with --research (build and analysis runs that publish nothing).
"""
from __future__ import annotations

import os
import time

from engine.match import kalshi, matcher, polymarket, report
from pipeline.odds import oddspapi

from . import build


def run(cfg, research: bool = False, report_path: str | None = None, log=print, now: int | None = None,
        kalshi_client=None, pm_session=None) -> dict:
    from pipeline import fetch_kalshi
    now = int(time.time()) if now is None else now
    oddspapi.refresh(log=log)
    snaps = oddspapi.load_snapshots()
    games = []
    venues = ["polymarket"]
    games += polymarket.fetch_games(session=pm_session, log=log)
    if research or fetch_kalshi.enabled():
        client = kalshi_client or fetch_kalshi.Client(cfg.path("data", "kalshi_cache"), ttl=120, delay=0.4)
        games += kalshi.fetch_games(client)
        venues.append("kalshi")
    else:
        log("kalshi: skipped (set KALSHI_DATA_PERMISSION=true, or pass --research for analysis runs)")
    matches, gms = matcher.match_all(games, snaps, now=now)
    out = build.build(snaps, matches, now=now)
    fair_path = cfg.path("output", "fair.json")
    os.makedirs(os.path.dirname(fair_path), exist_ok=True)
    build.write(out, fair_path)
    log(f"fair.json: {out['counts']}")
    if report_path:
        stats = matcher.summarize(games, matches, gms)
        by_sport: dict = {}
        events = matcher.index_events(snaps)
        for e in events:
            by_sport[e.sport] = by_sport.get(e.sport, 0) + 1
        report.write(report_path, report.render(stats, {"now": now, "odds_events": len(events), "odds_snaps": len(snaps),
                                                         "odds_by_sport": by_sport, "venues": venues}))
        log(f"report: {report_path}")
    return out
