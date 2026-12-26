"""NOAA National Blend of Models (NBM) short-range text guidance (NBS) from the public NOAA Open Data Dissemination bucket.

Why: api.weather.gov serves only the CURRENT forecast. For a backtest we need the forecast that existed at buy time.
The NOAA NBM archive on AWS (s3://noaa-nbm-grib2-pds, no account, US Government work, public domain) keeps every hourly
cycle since 2020, including the NBS station bulletin, and the NWS gridpoint forecasts are built on the NBM. NBS carries
TXN (forecast daily max / min, deg F) at 12-hour steps. A cycle is treated as available 2 h after its nominal time
(the files were written ~80 min after the cycle in the samples checked).

A 30 MB bulletin is streamed once and only the wanted stations are kept (data/weather/nbs/<YYYYMMDDHH>.json).
"""
from __future__ import annotations

import datetime
import json
import os
import re
from typing import Iterable, Optional

import requests

from pipeline.spot import http

BASE = "https://noaa-nbm-grib2-pds.s3.amazonaws.com"
AVAILABLE_AFTER_S = 2 * 3600
RX_HEAD = re.compile(r"(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{2})\d{2}\s+UTC")
MON = {m: i for i, m in enumerate(("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"), 1)}


def cycle_url(day: datetime.date, hour: int) -> str:
    return f"{BASE}/blend.{day:%Y%m%d}/{hour:02d}/text/blend_nbstx.t{hour:02d}z"


def cycle_ts(day: datetime.date, hour: int) -> int:
    return int(datetime.datetime(day.year, day.month, day.day, hour, tzinfo=datetime.timezone.utc).timestamp())


def _columns(line: str):
    """[(start, end, text)] of whitespace-separated tokens."""
    return [(m.start(), m.end(), m.group()) for m in re.finditer(r"\S+", line)]


def parse_station_block(lines: list[str], issued: datetime.datetime) -> dict:
    """One station's bulletin lines -> {"txn": [[valid_utc_ts, value, xnd_or_None], ...]} for every TXN column.
    `valid_utc_ts` is the UTC time of the column (a TXN at 00 UTC is the max of the local day that ended then)."""
    dt = next((l for l in lines if l.startswith(" DT")), None)
    utc = next((l for l in lines if l.startswith(" UTC")), None)
    txn = next((l for l in lines if l.startswith(" TXN")), None)
    xnd = next((l for l in lines if l.startswith(" XND")), None)
    if not (dt and utc and txn):
        return {"txn": []}
    marks = [(m.start(), MON[m.group(1)], int(m.group(2))) for m in re.finditer(r"/([A-Z]{3})\s+(\d{1,2})", dt)]
    cols = [(s, e, int(t)) for s, e, t in _columns(utc)[1:]]

    def value_at(row, s, e):
        if row is None:
            return None
        for a, b, t in _columns(row)[1:]:
            if b == e or (a >= s - 1 and b <= e + 1):
                try:
                    return int(t)
                except ValueError:
                    return None
        return None

    out = []
    for s, e, hh in cols:
        v = value_at(txn, s, e)
        if v is None:
            continue
        mon_day = [m for m in marks if m[0] <= s]
        if not mon_day:
            continue
        _, mo, d = mon_day[-1]
        y = issued.year + (1 if mo < issued.month - 6 else 0)
        ts = int(datetime.datetime(y, mo, d, hh, tzinfo=datetime.timezone.utc).timestamp())
        out.append([ts, v, value_at(xnd, s, e)])
    return {"txn": out}


def parse_bulletin(lines: Iterable[str], stations: set[str]) -> dict:
    """Stream of text lines -> {station: {"txn": [...]}, "_issued": ts}. Stops early once all stations are seen."""
    res, cur, buf, issued = {}, None, [], None
    for line in lines:
        if "NBS GUIDANCE" in line:
            if cur in stations:
                res[cur] = parse_station_block(buf, issued)
                if len(res) == len(stations):
                    cur = None
                    break
            mt = RX_HEAD.search(line)
            if not mt:
                cur, buf = None, []
                continue
            m, d, y, hh = (int(x) for x in mt.groups())
            issued = datetime.datetime(y, m, d, hh, tzinfo=datetime.timezone.utc)
            cur, buf = line.split()[0], []
        elif cur in stations:
            buf.append(line)
    if cur in stations and cur not in res:
        res[cur] = parse_station_block(buf, issued)
    res["_issued"] = int(issued.timestamp()) if issued else None
    return res


def fetch_cycle(day: datetime.date, hour: int, stations: set[str], root: Optional[str] = None, session=None) -> Optional[dict]:
    """Cached extraction for one cycle: {station: {"txn": ...}, "_issued": ts}, or None when the cycle is not in the archive."""
    p = os.path.join(root or http.CACHE_ROOT, "weather", "nbs", f"{day:%Y%m%d}{hour:02d}.json")
    try:
        with open(p) as f:
            d = json.load(f)
        if d is None or stations <= set(d):
            return d
    except (OSError, ValueError):
        d = None
    s = session or requests
    for attempt in range(4):
        try:
            r = s.get(cycle_url(day, hour), stream=True, timeout=90, headers={"User-Agent": http.UA})
            break
        except requests.RequestException:
            continue
    else:
        raise http.HttpError(f"NBS {day} {hour}: unreachable")
    if r.status_code in (403, 404):
        d = None
    elif r.status_code == 200:
        d = parse_bulletin((b.decode("latin-1") for b in r.iter_lines()), set(stations) | ({k for k in d if k != "_issued"} if d else set()))
    else:
        raise http.HttpError(f"NBS {r.status_code}")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        json.dump(d, f)
    return d


def max_forecast(cycle: dict, station: str, local_day: datetime.date) -> Optional[tuple[float, Optional[float]]]:
    """(forecast daily max F, NBM xnd) for the local calendar day, from the TXN column at 00 UTC after that local day's
    afternoon: the column at 00 UTC of (local_day + 1) for the US time zones (UTC-5 .. UTC-8 standard)."""
    st = cycle.get(station)
    if not st:
        return None
    want = cycle_ts(local_day + datetime.timedelta(days=1), 0)
    for ts, v, x in st["txn"]:
        if ts == want:
            return float(v), (None if x is None else float(x))
    return None
