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

from . import attach, build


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
    try:  # M3: the same bet on both venues, from the games just fetched (no odds feed involved)
        cross_rows = _cross(games, cfg, now, log)
    except Exception as err:  # noqa: BLE001  extra data; never fail the fair step on it
        cross_rows = None
        log(f"xvenue: skipped ({err})")
    matches, gms = matcher.match_all(games, snaps, now=now)
    out = build.build(snaps, matches, now=now)
    fair_path = cfg.path("output", "fair.json")
    os.makedirs(os.path.dirname(fair_path), exist_ok=True)
    build.write(out, fair_path)
    log(f"fair.json: {out['counts']}")
    if "kalshi" in venues:   # direct Kalshi fair chances for the web (never fails the step)
        n = attach.write_kalshi(out, cfg.path("output", "kalshi_fair.json"), now)
        log(f"kalshi_fair.json: {n} tickers")
    if report_path and cross_rows is not None:
        report.write_cross(report_path, cross_rows, now, sum(g.venue == 'polymarket' for g in games), sum(g.venue == 'kalshi' for g in games))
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


def _cross(games, cfg, now, log):
    """output/xvenue.json from the Polymarket and Kalshi games. -> the per-market rows for the report, or None without Kalshi."""
    from engine.match import cross, xattach
    pm = [g for g in games if g.venue == "polymarket"]
    ka = [g for g in games if g.venue == "kalshi"]
    if not ka:
        return None
    crosses, rows = cross.match_cross(pm, ka)
    n = xattach.write(crosses, cfg.path("output", "xvenue.json"), now)
    log(f"xvenue.json: {n} tokens on both venues, {sum(1 for r in rows if r[2])} of {sum(1 for r in rows if r[1] != 'other')} eligible markets matched")
    return rows
