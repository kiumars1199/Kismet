import datetime as dt

import openpyxl

from pipeline.odds import us_archive as ua


def make_xlsx(path):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["NBA Data and Odds, aussportsbetting.com"])          # title row above the header
    ws.append(["Date", "Kick-off (local)", "Home Team", "Away Team", "Home Score", "Away Score",
               "Home Odds Open", "Home Odds Close", "Away Odds Open", "Away Odds Close",
               "Home Line Open", "Home Line Close", "Home Line Odds Open", "Home Line Odds Close",
               "Away Line Odds Open", "Away Line Odds Close",
               "Total Score Open", "Total Score Close", "Total Score Over Open", "Total Score Over Close",
               "Total Score Under Open", "Total Score Under Close"])
    ws.append([dt.datetime(2023, 1, 5), dt.time(19, 30), "Boston Celtics", "Chicago Bulls", 120, 100,
               1.50, 1.45, 2.70, 2.85, -6.5, -7.0, 1.91, 1.90, 1.91, 1.92, 224.5, 226.0, 1.90, 1.91, 1.92, 1.91])
    ws.append([dt.datetime(2023, 1, 6), None, "Miami Heat", "Orlando Magic", 100, 99,
               None, None, None, None, None, None, None, None, None, None, None, None, None, None, None, None])
    wb.save(path)


def test_parse_aussportsbetting_xlsx(tmp_path):
    p = tmp_path / "nba.xlsx"
    make_xlsx(p)
    snaps = ua.parse_xlsx(p, sport="nba")
    assert snaps and all(s.source == "us-archive" and s.sport == "nba" for s in snaps)
    ml = {s.closing: s for s in snaps if s.market == "moneyline"}
    assert ml[False].decimal_odds == (1.50, 2.70) and ml[True].decimal_odds == (1.45, 2.85)
    assert ml[False].outcomes == ("home", "away") and ml[True].ts > ml[False].ts
    sp = {s.closing: s for s in snaps if s.market == "spread"}
    assert sp[False].line == -6.5 and sp[True].line == -7.0 and sp[True].decimal_odds == (1.90, 1.92)
    tot = {s.closing: s for s in snaps if s.market == "total"}
    assert tot[True].line == 226.0 and tot[True].outcomes == ("over", "under") and tot[False].line == 224.5
    assert all(s.home == "Boston Celtics" for s in snaps)           # the empty-odds game yields nothing
    assert not any("Heat" in s.home for s in snaps)
    assert all(s.start_ts == int(dt.datetime(2023, 1, 5, 19, 30, tzinfo=dt.timezone.utc).timestamp()) for s in snaps)


def test_unreachable_source_returns_empty_not_error(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path))

    class R:
        status_code = 403
        content = b"challenge"

        def raise_for_status(self):
            raise RuntimeError("403")

    class S:
        def get(self, *a, **k):
            return R()

    assert ua.fetch(["nba"], session=S()) == []
    assert ua.last_status["nba"].startswith("blocked")
