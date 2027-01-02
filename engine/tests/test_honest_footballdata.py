from datetime import datetime, timezone

from engine.honest_backtest.footballdata import SNAPSHOT_SAFETY_S, parse_csv, snapshot_ts

CSV = """Div,Date,Time,HomeTeam,AwayTeam,FTR,PSH,PSD,PSA,PSCH,PSCD,PSCA
E0,16/08/2025,15:00,Man United,Arsenal,A,3.1,3.5,2.3,3.0,3.6,2.35
E0,17/08/2025,16:30,Fulham,Leeds,H,,,,,,
"""


def ts(y, m, d, h, mi=0):
    return int(datetime(y, m, d, h, mi, tzinfo=timezone.utc).timestamp())


def test_parse_snapshot_and_closing():
    fx = parse_csv(CSV, "E0")
    assert len(fx) == 2
    f = fx[0]
    assert f.start_ts == ts(2025, 8, 16, 14)                     # 15:00 BST = 14:00Z
    assert f.collect.decimal_odds == (3.1, 3.5, 2.3) and not f.collect.closing
    assert f.close.closing and f.close.ts == f.start_ts
    assert fx[1].collect is None and fx[1].close is None            # no Pinnacle: not scored


def test_snapshot_never_after_start_and_follows_friday_tuesday_rule():
    sat = ts(2025, 8, 16, 14)                                       # Saturday kickoff
    s = snapshot_ts(sat)
    assert s < sat and datetime.fromtimestamp(s - SNAPSHOT_SAFETY_S, timezone.utc).strftime("%a %H") == "Fri 14"
    wed = ts(2025, 8, 20, 18, 45)
    s = snapshot_ts(wed)
    assert datetime.fromtimestamp(s - SNAPSHOT_SAFETY_S, timezone.utc).strftime("%a") == "Tue"
    mon = ts(2025, 8, 18, 19)
    assert datetime.fromtimestamp(snapshot_ts(mon) - SNAPSHOT_SAFETY_S, timezone.utc).strftime("%a") == "Fri"
