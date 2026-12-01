import pytest

from pipeline.weather import noaa


def test_parse_interval_hours_and_days():
    t0, d = noaa.parse_interval("2026-12-02T12:00:00+00:00/PT13H")
    assert d == 13 * 3600
    assert noaa.parse_interval("2026-12-02T12:00:00+00:00/P1DT2H")[1] == 26 * 3600
    assert noaa.parse_interval("2026-12-02T12:00:00+00:00/P2D")[1] == 2 * 86400


def test_max_temps_convert_c_to_f_and_skip_nulls():
    grid = {"properties": {"maxTemperature": {"values": [
        {"validTime": "2026-12-02T12:00:00+00:00/PT13H", "value": 10.0},
        {"validTime": "2026-12-03T12:00:00+00:00/PT13H", "value": None}]}}}
    out = noaa.max_temps_f(grid)
    assert len(out) == 1 and out[0][2] == pytest.approx(50.0)


def test_station_and_grid_chain_uses_injected_get():
    calls = []

    def get(url):
        calls.append(url)
        if "/stations/" in url:
            return {"geometry": {"coordinates": [-73.9, 40.78]}}
        if "/points/" in url:
            return {"properties": {"forecastGridData": "https://api.weather.gov/gridpoints/OKX/33,37"}}
        return {"properties": {"maxTemperature": {"values": []}}}

    lat, lon = noaa.station_latlon("KNYC", get)
    assert (lat, lon) == (40.78, -73.9)
    assert noaa.grid_forecast(lat, lon, get) == {"properties": {"maxTemperature": {"values": []}}}
    assert calls[1].endswith("/points/40.7800,-73.9000")
