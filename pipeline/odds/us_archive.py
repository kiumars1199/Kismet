"""Free historical NFL/NBA/NHL opening and closing lines: aussportsbetting.com xlsx files (open + close moneyline,
spread, total). Header row is found by looking for "Home Team"; columns are matched by name so a column shuffle
doesn't break it. Kick-off times are local and the sheet doesn't say which zone: taken as UTC (good to the day only).

Status (Dec 2026, from this environment): www.aussportsbetting.com answers 403 with a Cloudflare challenge and
sportsbookreviewsonline.com is gone (404 on every path). fetch() records that in `last_status` and returns [] rather
than trying to get around it. Download the xlsx by hand into data/odds/us-archive/<sport>.xlsx and parse_xlsx() reads it.

TERMS: see docs/launch/match-report.md (terms section).
"""
from __future__ import annotations

import datetime as dt
import re
from pathlib import Path

from engine.fair.contract import OddsSnapshot

from . import common

URLS = {s: f"https://www.aussportsbetting.com/historical_data/{s}.xlsx" for s in ("nfl", "nba", "nhl")}
OPEN_LEAD_S, CLOSE_LEAD_S = 24 * 3600, 300
last_status: dict[str, str] = {}


def _norm(h) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(h or "").lower()).strip()


def _num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x


def _odds(v):
    x = _num(v)
    return x if x is not None and x > 1.0 else None


def _start_ts(d, t) -> int | None:
    if isinstance(d, dt.datetime):
        d = d.date()
    if not isinstance(d, dt.date):
        return None
    if isinstance(t, dt.datetime):
        t = t.time()
    if not isinstance(t, dt.time):
        t = dt.time(12, 0)
    return int(dt.datetime.combine(d, t, tzinfo=dt.timezone.utc).timestamp())


def parse_xlsx(path, sport: str) -> list[OddsSnapshot]:
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    rows = ws.iter_rows(values_only=True)
    col: dict[str, int] = {}
    for r in rows:
        names = [_norm(c) for c in r]
        if "home team" in names and "away team" in names:
            col = {n: i for i, n in enumerate(names) if n}
            break
    out: list[OddsSnapshot] = []
    if not col:
        return out

    def g(r, name):
        i = col.get(name)
        return r[i] if i is not None and i < len(r) else None

    for r in rows:
        home, away = g(r, "home team"), g(r, "away team")
        start = _start_ts(g(r, "date"), g(r, "kick off local") or g(r, "kick off"))
        if not home or not away or start is None:
            continue
        home, away = str(home).strip(), str(away).strip()
        d = dt.datetime.fromtimestamp(start, dt.timezone.utc).strftime("%Y-%m-%d")
        ev = f"us:{sport}:{d}:{home}|{away}"

        def emit(closing, market, line, outcomes, odds):
            if any(o is None for o in odds):
                return
            out.append(OddsSnapshot(source="us-archive", book="aus-archive", sport=sport, event_key=ev, home=home,
                                    away=away, start_ts=start, market=market, line=line, outcomes=outcomes,
                                    decimal_odds=tuple(odds),
                                    ts=start - (CLOSE_LEAD_S if closing else OPEN_LEAD_S), closing=closing))

        for closing, w in ((False, "open"), (True, "close")):
            emit(closing, "moneyline", None, ("home", "away"), (_odds(g(r, f"home odds {w}")), _odds(g(r, f"away odds {w}"))))
            line = _num(g(r, f"home line {w}"))
            if line is not None:
                emit(closing, "spread", line, ("home", "away"),
                     (_odds(g(r, f"home line odds {w}")), _odds(g(r, f"away line odds {w}"))))
            tl = _num(g(r, f"total score {w}"))
            if tl is not None:
                emit(closing, "total", tl, ("over", "under"),
                     (_odds(g(r, f"total score over {w}")), _odds(g(r, f"total score under {w}"))))
    return out


def fetch(sports=("nfl", "nba", "nhl"), max_age_s: float = 7 * 86400, session=None) -> list[OddsSnapshot]:
    out: list[OddsSnapshot] = []
    base = common.data_dir() / "us-archive"
    for s in sports:
        p = base / f"{s}.xlsx"
        try:
            got = common.download(URLS[s], p, max_age_s, session)
        except Exception as e:   # Cloudflare 403 and the like: report, never route around
            got = p if p.exists() else None
            last_status[s] = "blocked: " + common.scrub(e)[:120]
        else:
            last_status[s] = "ok" if got else "not found (404)"
        if got:
            out += parse_xlsx(got, s)
    return out
