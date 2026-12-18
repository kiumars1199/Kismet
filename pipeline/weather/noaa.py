"""Live NOAA forecasts from api.weather.gov (public domain US Government data; requires a User-Agent, no key).

station ICAO -> lat/lon (stations/{id}) -> points -> forecastGridData -> maxTemperature (deg C, ISO interval).
Used live only: the API serves no past forecasts (those come from pipeline/weather/nbm.py for the backtest).
"""
from __future__ import annotations

import datetime
import re

import requests

BASE = "https://api.weather.gov"
HEADERS = {"User-Agent": "kismet-research", "Accept": "application/geo+json"}
RX_DUR = re.compile(r"PT?(?:(\d+)D)?T?(?:(\d+)H)?")


def parse_interval(s: str) -> tuple[int, int]:
    """'2026-12-02T12:00:00+00:00/P1DT13H' -> (start_ts, duration_s)."""
    start, dur = s.split("/")
    t0 = int(datetime.datetime.fromisoformat(start).timestamp())
    m = re.match(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?)?", dur)
    d, h = (int(x) if x else 0 for x in m.groups())
    return t0, d * 86400 + h * 3600


def max_temps_f(grid: dict) -> list[tuple[int, int, float]]:
    """[(start_ts, duration_s, max temp deg F)] from a forecastGridData response."""
    vals = grid["properties"]["maxTemperature"]["values"]
    out = []
    for v in vals:
        if v.get("value") is None:
            continue
        t0, dur = parse_interval(v["validTime"])
        out.append((t0, dur, v["value"] * 9 / 5 + 32))
    return out


def station_latlon(icao: str, get=None) -> tuple[float, float]:
    j = _get(f"{BASE}/stations/{icao}", get)
    lon, lat = j["geometry"]["coordinates"]
    return lat, lon


def grid_forecast(lat: float, lon: float, get=None) -> dict:
    pt = _get(f"{BASE}/points/{lat:.4f},{lon:.4f}", get)
    return _get(pt["properties"]["forecastGridData"], get)


def _get(url, get=None):
    if get:
        return get(url)
    r = requests.get(url, headers=HEADERS, timeout=30)
    r.raise_for_status()
    return r.json()
