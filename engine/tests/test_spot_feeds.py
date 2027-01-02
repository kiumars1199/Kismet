import json
import os

import pytest

from pipeline.spot import feeds, http


def test_coinbase_rows_reorder_fields():
    assert feeds.coinbase_rows([[100, 9.0, 11.0, 10.0, 10.5, 3.0]]) == [(100, 10.0, 11.0, 9.0, 10.5, 3.0)]


def test_kraken_rows():
    assert feeds.kraken_rows([[100, "1", "2", "0.5", "1.5", "1.2", "7", 3]]) == [(100, 1.0, 2.0, 0.5, 1.5, 7.0)]


def test_coinbase_candles_pages_and_filters_window():
    calls = []

    def fake(url, params, **kw):
        calls.append(params)
        t0 = int(feeds.datetime.datetime.strptime(params["start"], "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=feeds.datetime.timezone.utc).timestamp())
        return [[t0 + 60 * i, 1, 3, 2, 2 + i, 1] for i in range(299, -1, -1)]   # newest first, like the API

    rows = feeds.coinbase_candles("BTC", 18000 + 60, 18000 + 600, get=fake)
    assert [r[0] for r in rows] == list(range(18060, 18600, 60))
    assert len(calls) == 1


def test_spot_at_uses_only_closed_candles():
    c = {600: 10.0, 660: 11.0}
    assert feeds.spot_at(c, 720) == 11.0      # candle 660 closed at 720
    assert feeds.spot_at(c, 719) == 10.0      # candle 660 not closed yet at 719
    assert feeds.spot_at(c, 5000) is None     # stale


def test_hourly_closes_exclude_the_open_hour():
    c = {h * 3600 + 3540: float(h) for h in range(0, 400)}
    got = feeds.hourly_closes_before(c, 300 * 3600 + 1800, hours=168)
    assert got[-1] == 299.0 and got[0] == 131.0 and len(got) == 169


def test_cached_get_caches_and_backs_off(tmp_path, monkeypatch):
    monkeypatch.setattr(http, "CACHE_ROOT", str(tmp_path))
    seq = [429, 500, 200]
    waits = []

    class R:
        def __init__(s, code):
            s.status_code, s.headers = code, {}
            s.text = "x"

        def json(s):
            return {"ok": 1}

    class S:
        n = 0

        def get(s, url, params=None, headers=None, timeout=0):
            r = R(seq[S.n]); S.n += 1
            return r

    out = http.cached_get("http://h/x", {"a": 1}, cache_dir="t", session=S(), sleep=waits.append)
    assert out == {"ok": 1} and S.n == 3 and len(waits) >= 2 and waits[0] >= 1
    # second call is served from disk: the session would raise IndexError if it were hit again
    assert http.cached_get("http://h/x", {"a": 1}, cache_dir="t", session=S(), sleep=waits.append) == {"ok": 1}
    assert any(f.endswith(".json") for f in os.listdir(tmp_path / "t"))


def test_cached_get_404_is_data_and_other_errors_raise(tmp_path, monkeypatch):
    monkeypatch.setattr(http, "CACHE_ROOT", str(tmp_path))

    class R:
        headers = {}
        text = ""

        def __init__(s, c):
            s.status_code = c

    class S:
        def __init__(s, c): s.c = c
        def get(s, *a, **k): return R(s.c)

    assert http.cached_get("http://h/y", None, cache_dir="t", session=S(404)) is None
    with pytest.raises(http.HttpError):
        http.cached_get("http://h/z", None, cache_dir="t", session=S(403))
