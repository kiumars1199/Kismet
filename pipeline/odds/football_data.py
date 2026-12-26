"""football-data.co.uk free CSVs -> OddsSnapshot (Pinnacle only).

Files: https://football-data.co.uk/mmz4281/<season>/<div>.csv (one per league-season) and /new/<CODE>.csv ("new
leagues", all seasons in one file, closing Pinnacle only).
Columns used (Pinnacle): PSH/PSD/PSA (older files PH/PD/PA) at collection time; PSCH/PSCD/PSCA closing;
P>2.5 / P<2.5 and PC>2.5 / PC<2.5 over-under 2.5; AHh with PAHH/PAHA and AHCh with PCAHH/PCAHA Asian handicap.
Closing rows are marked closing=True. Collection time is not in the files (they say "pre-closing", gathered the
Friday for weekend games and about midweek for the rest), so a nominal COLLECT_LEAD_S before kick-off is used for
`ts`; do not treat it as an exact quote time.

TERMS: football-data.co.uk says its data is for private individuals only, not commercial use. Research and
calibration only; never feed these rows into the paid product. See docs/launch/match-report.md (terms section).
"""
from __future__ import annotations

import csv
import io
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from engine.fair.contract import OddsSnapshot

from . import common

BASE = "https://football-data.co.uk"
COLLECT_LEAD_S = 24 * 3600
CLOSE_LEAD_S = 300
LONDON = ZoneInfo("Europe/London")

# Main leagues (div code). England 0-4, Scotland, Germany, Italy, Spain, France, Netherlands, Belgium, Portugal,
# Turkey, Greece.
DIVS = ["E0", "E1", "E2", "E3", "EC", "SC0", "SC1", "D1", "D2", "I1", "I2", "SP1", "SP2", "F1", "F2", "N1", "B1", "P1",
        "T1", "G1"]
NEW_LEAGUES = ["ARG", "AUT", "BRA", "CHN", "DNK", "FIN", "IRL", "JPN", "MEX", "NOR", "POL", "ROU", "RUS", "SWE", "SWZ",
               "USA"]


def season_code(start_year: int) -> str:
    return f"{start_year % 100:02d}{(start_year + 1) % 100:02d}"


def url_for(season: str, div: str) -> str:
    return f"{BASE}/mmz4281/{season}/{div}.csv"


def _f(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if x > 1.0 else None


def _line(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _start(date: str, time_: str | None, tz) -> int | None:
    date, time_ = (date or "").strip(), (time_ or "").strip() or "12:00"
    for df in ("%d/%m/%Y", "%d/%m/%y"):
        try:
            d = datetime.strptime(f"{date} {time_}", f"{df} %H:%M")
            return int(d.replace(tzinfo=tz).timestamp())
        except ValueError:
            continue
    return None


def _rows(text: str):
    return csv.DictReader(io.StringIO(text.lstrip("﻿")))


def _pick(row, *cols):
    vals = [_f(row.get(c)) for c in cols]
    return tuple(vals) if all(v is not None for v in vals) else None


def _emit(out, ev, home, away, start, closing, ts, market, line, outcomes, odds):
    if odds is None:
        return
    out.append(OddsSnapshot(source="football-data", book="pinnacle", sport="soccer", event_key=ev, home=home, away=away,
                            start_ts=start, market=market, line=line, outcomes=outcomes, decimal_odds=odds, ts=ts,
                            closing=closing))


def parse_csv(text: str, div: str) -> list[OddsSnapshot]:
    """One league-season file -> snapshots (pre-close and closing, 1X2, over/under 2.5, Asian handicap)."""
    out: list[OddsSnapshot] = []
    for r in _rows(text):
        home, away = (r.get("HomeTeam") or "").strip(), (r.get("AwayTeam") or "").strip()
        start = _start(r.get("Date"), r.get("Time"), LONDON)
        if not home or not away or start is None:
            continue
        day = datetime.fromtimestamp(start, LONDON).strftime("%Y-%m-%d")
        ev = f"fd:{div}:{day}:{home}|{away}"
        args = (ev, home, away, start)
        pre_ts, cl_ts = start - COLLECT_LEAD_S, start - CLOSE_LEAD_S
        _emit(out, *args, False, pre_ts, "moneyline", None, ("home", "draw", "away"),
              _pick(r, "PSH", "PSD", "PSA") or _pick(r, "PH", "PD", "PA"))
        _emit(out, *args, True, cl_ts, "moneyline", None, ("home", "draw", "away"), _pick(r, "PSCH", "PSCD", "PSCA"))
        _emit(out, *args, False, pre_ts, "total", 2.5, ("over", "under"), _pick(r, "P>2.5", "P<2.5"))
        _emit(out, *args, True, cl_ts, "total", 2.5, ("over", "under"), _pick(r, "PC>2.5", "PC<2.5"))
        for closing, hcol, cols in ((False, "AHh", ("PAHH", "PAHA")), (True, "AHCh", ("PCAHH", "PCAHA"))):
            line, odds = _line(r.get(hcol)), _pick(r, *cols)
            if line is not None:
                _emit(out, *args, closing, cl_ts if closing else pre_ts, "spread", line, ("home", "away"), odds)
    return out


def parse_new_league_csv(text: str, code: str) -> list[OddsSnapshot]:
    """/new/<CODE>.csv: Pinnacle closing 1X2 only. Times are taken as UTC (the file does not say)."""
    out: list[OddsSnapshot] = []
    from datetime import timezone
    for r in _rows(text):
        home, away = (r.get("Home") or "").strip(), (r.get("Away") or "").strip()
        start = _start(r.get("Date"), r.get("Time"), timezone.utc)
        if not home or not away or start is None:
            continue
        day = datetime.fromtimestamp(start, timezone.utc).strftime("%Y-%m-%d")
        _emit(out, f"fd:{code}:{day}:{home}|{away}", home, away, start, True, start - CLOSE_LEAD_S, "moneyline", None,
              ("home", "draw", "away"), _pick(r, "PSCH", "PSCD", "PSCA"))
    return out


def fetch(seasons: list[int], divs: list[str] | None = None, max_age_s: float = 86400, session=None) -> list[OddsSnapshot]:
    """Download (cached under data/odds/football-data/) and parse. seasons are start years: 2024 = 2024/25."""
    out: list[OddsSnapshot] = []
    base = common.data_dir() / "football-data"
    for y in seasons:
        sc = season_code(y)
        for div in divs or DIVS:
            p = common.download(url_for(sc, div), base / sc / f"{div}.csv", max_age_s, session)
            if p:
                out += parse_csv(p.read_text(encoding="utf-8", errors="replace"), div)
    return out


def fetch_new_leagues(codes: list[str] | None = None, max_age_s: float = 7 * 86400, session=None) -> list[OddsSnapshot]:
    out: list[OddsSnapshot] = []
    base = common.data_dir() / "football-data" / "new"
    for code in codes or NEW_LEAGUES:
        p = common.download(f"{BASE}/new/{code}.csv", base / f"{code}.csv", max_age_s, session)
        if p:
            out += parse_new_league_csv(p.read_text(encoding="utf-8", errors="replace"), code)
    return out


def save(snaps: list[OddsSnapshot], name: str = "football_data.jsonl") -> Path:
    import dataclasses
    import json
    p = common.data_dir() / name
    with open(p, "w") as f:
        for s in snaps:
            f.write(json.dumps(dataclasses.asdict(s)) + "\n")
    return p
