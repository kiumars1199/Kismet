import datetime
import os

from pipeline.weather import nbm

FIX = os.path.join(os.path.dirname(__file__), "fixtures", "nbs_sample.txt")


def lines():
    with open(FIX) as f:
        return f.read().splitlines()


def test_parse_picks_wanted_stations_only_and_stops_early():
    r = nbm.parse_bulletin(lines(), {"KNYC", "KAUS"})
    assert set(r) == {"KNYC", "KAUS", "_issued"}
    assert r["_issued"] == nbm.cycle_ts(datetime.date(2026, 11, 20), 12)


def test_txn_columns_have_utc_timestamps_and_values():
    r = nbm.parse_bulletin(lines(), {"KNYC"})
    t = {ts: (v, x) for ts, v, x in r["KNYC"]["txn"]}
    # 66 sits in the 00 UTC column labelled Nov 21: the max of the local day Nov 20
    assert t[nbm.cycle_ts(datetime.date(2026, 11, 21), 0)] == (66, 2)
    assert t[nbm.cycle_ts(datetime.date(2026, 11, 21), 12)] == (46, 2)     # the min
    assert t[nbm.cycle_ts(datetime.date(2026, 11, 22), 0)][0] == 61
    assert len(t) == 6


def test_max_forecast_for_local_day():
    r = nbm.parse_bulletin(lines(), {"KNYC", "KPHL"})
    assert nbm.max_forecast(r, "KNYC", datetime.date(2026, 11, 20)) == (66.0, 2.0)
    assert nbm.max_forecast(r, "KNYC", datetime.date(2026, 11, 21)) == (61.0, 2.0)   # 22nd 00z column
    assert nbm.max_forecast(r, "KPHL", datetime.date(2026, 11, 20)) == (64.0, None)
    assert nbm.max_forecast(r, "KNYC", datetime.date(2026, 11, 30)) is None
    assert nbm.max_forecast(r, "KXXX", datetime.date(2026, 11, 20)) is None


def test_year_rolls_over_in_december_bulletins():
    block = [" DT /DEC  31/JAN   1", " UTC  18 21 00 03", " TXN        40"]
    issued = datetime.datetime(2026, 12, 31, 12, tzinfo=datetime.timezone.utc)
    out = nbm.parse_station_block(block, issued)["txn"]
    assert out == [[int(datetime.datetime(2027, 1, 1, 0, tzinfo=datetime.timezone.utc).timestamp()), 40, None]]


def test_fetch_cycle_caches_and_reports_missing(tmp_path):
    class R:
        def __init__(s, code, body=""):
            s.status_code, s.body = code, body

        def iter_lines(s):
            return (l.encode() for l in s.body.splitlines())

    class S:
        n = 0

        def get(s, url, **k):
            S.n += 1
            return R(404) if "blend.20260101" in url else R(200, open(FIX).read())

    day = datetime.date(2026, 11, 20)
    a = nbm.fetch_cycle(day, 12, {"KNYC"}, root=str(tmp_path), session=S())
    assert a["KNYC"]["txn"]
    nbm.fetch_cycle(day, 12, {"KNYC"}, root=str(tmp_path), session=S())
    assert S.n == 1                                     # second call served from disk
    assert nbm.fetch_cycle(datetime.date(2026, 1, 1), 0, {"KNYC"}, root=str(tmp_path), session=S()) is None
