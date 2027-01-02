"""football-data.co.uk CSVs -> Fixture rows with Pinnacle collection-time and closing odds.

Timing (football-data notes.txt): "Betting odds for weekend games are collected Friday afternoons, and on Tuesday afternoons
for midweek games." The CSVs carry no timestamp, so the snapshot time is an ASSUMPTION: Friday / Tuesday 15:00 UK, plus a
3 h safety margin (SNAPSHOT_SAFETY_S). A buy price is only paired with it if the buy is at or after that time.
Closing odds (PSC*) are the closing line: ts = scheduled start, closing=True, never a buy-time snapshot.
"""
import csv
import io
import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from engine.fair.contract import OddsSnapshot

UK = ZoneInfo("Europe/London")
SNAPSHOT_SAFETY_S = 3 * 3600
URL = "https://football-data.co.uk/mmz4281/{season}/{div}.csv"


@dataclass
class Fixture:
    key: str
    div: str
    home: str
    away: str
    start_ts: int
    result: str                     # "H" | "D" | "A"
    collect: Optional[OddsSnapshot]
    close: Optional[OddsSnapshot]


def snapshot_ts(start_ts):
    """When football-data's collection-time odds were taken for a match starting at start_ts (assumed, see module doc)."""
    d = datetime.fromtimestamp(start_ts, UK)
    wd = d.weekday()                                   # Mon 0 ... Sun 6
    if wd in (4, 5, 6, 0):                             # Fri-Mon: the Friday before
        back = {4: 0, 5: 1, 6: 2, 0: 3}[wd]
    else:                                              # Tue-Thu: that Tuesday
        back = wd - 1
    day = (d - timedelta(days=back)).date()
    hour = 15
    t = datetime(day.year, day.month, day.day, hour, 0, tzinfo=UK)
    return int(t.timestamp()) + SNAPSHOT_SAFETY_S


def _f(x):
    try:
        v = float(x)
        return v if v > 1.0 else None
    except (TypeError, ValueError):
        return None


def _date(s, t):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try:
            d = datetime.strptime(s, fmt)
            break
        except ValueError:
            d = None
    if d is None or not t:
        return None
    hh, mm = t.split(":")[:2]
    return int(datetime(d.year, d.month, d.day, int(hh), int(mm), tzinfo=UK).timestamp())


def parse_csv(text, div, sport="soccer"):
    rows = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    out = []
    for r in rows:
        start = _date(r.get("Date", ""), r.get("Time", ""))
        if start is None or r.get("FTR") not in ("H", "D", "A"):
            continue
        home, away = r["HomeTeam"], r["AwayTeam"]
        key = f"{div}:{start}:{home}:{away}"
        def snap(cols, ts, closing):
            o = tuple(_f(r.get(c)) for c in cols)
            if None in o:
                return None
            return OddsSnapshot(source="football-data", book="pinnacle", sport=sport, event_key=key, home=home, away=away,
                                start_ts=start, market="moneyline", line=None, outcomes=("home", "draw", "away"),
                                decimal_odds=o, ts=ts, closing=closing)
        out.append(Fixture(key, div, home, away, start, r["FTR"],
                           snap(("PSH", "PSD", "PSA"), snapshot_ts(start), False),
                           snap(("PSCH", "PSCD", "PSCA"), start, True)))
    return out


def load(season, div, cache_dir, fetch=None):
    """Fetch (and disk-cache) one season/division CSV."""
    path = os.path.join(cache_dir, "footballdata", f"{season}_{div}.csv")
    if not os.path.exists(path):
        import requests
        r = (fetch or requests.get)(URL.format(season=season, div=div), timeout=60)
        if r.status_code != 200:
            return []
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(r.text)
    with open(path, encoding="utf-8") as f:
        return parse_csv(f.read(), div)
