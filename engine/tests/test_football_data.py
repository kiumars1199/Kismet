from pipeline.odds import football_data as fd

HEADER = ("Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,PSH,PSD,PSA,P>2.5,P<2.5,AHh,PAHH,PAHA,"
          "PSCH,PSCD,PSCA,PC>2.5,PC<2.5,AHCh,PCAHH,PCAHA")
ROW1 = "E0,16/08/2024,20:00,Man United,Fulham,1,0,1.68,4.32,5.03,1.57,2.6,-1,2.07,1.86,1.66,4.2,5.02,1.61,2.37,-0.75,1.83,2.11"
ROW2 = "E0,17/08/2024,12:30,Ipswich,Liverpool,0,2,,,,,,,,,5.5,4.0,1.6,,,,,"           # closing 1X2 only
ROW3 = ",,,,,,,,,,,,,,,,,,,,,,"                                                       # blank trailing row
CSV = "﻿" + "\n".join([HEADER, ROW1, ROW2, ROW3]) + "\n"


def test_parse_football_data_csv_rows():
    snaps = fd.parse_csv(CSV, div="E0")
    by = {(s.event_key, s.market, s.line, s.closing): s for s in snaps}
    ml = [s for s in snaps if s.market == "moneyline" and s.event_key.endswith("Man United|Fulham")]
    assert {s.closing for s in ml} == {False, True}
    pre = next(s for s in ml if not s.closing)
    assert pre.source == "football-data" and pre.book == "pinnacle" and pre.sport == "soccer"
    assert pre.outcomes == ("home", "draw", "away") and pre.decimal_odds == (1.68, 4.32, 5.03)
    # 2024-08-16 20:00 London (BST, UTC+1) = 19:00 UTC
    assert pre.start_ts == 1723834800
    assert pre.ts == pre.start_ts - fd.COLLECT_LEAD_S
    cl = next(s for s in ml if s.closing)
    assert cl.decimal_odds == (1.66, 4.2, 5.02) and cl.ts < cl.start_ts and cl.ts > pre.ts
    tot = [s for s in snaps if s.market == "total"]
    assert {(s.line, s.closing) for s in tot} == {(2.5, False), (2.5, True)}
    assert next(s for s in tot if not s.closing).outcomes == ("over", "under")
    sp = {s.closing: s for s in snaps if s.market == "spread"}
    assert sp[False].line == -1.0 and sp[True].line == -0.75        # AHh and AHCh are the home handicap
    assert sp[False].outcomes == ("home", "away") and sp[False].decimal_odds == (2.07, 1.86)
    assert by  # nothing raised on the sparse and blank rows


def test_rows_without_pinnacle_or_with_junk_are_skipped():
    snaps = fd.parse_csv(CSV, div="E0")
    ip = [s for s in snaps if "Ipswich" in s.event_key]
    assert len(ip) == 1 and ip[0].closing and ip[0].market == "moneyline"
    assert all(len(s.outcomes) == len(s.decimal_odds) for s in snaps)
    assert all(o > 1 for s in snaps for o in s.decimal_odds)


def test_old_column_names_ph_pd_pa():
    csv = "Div,Date,HomeTeam,AwayTeam,PH,PD,PA\nE0,01/09/2012,A,B,2.0,3.3,4.0\n"
    s = fd.parse_csv(csv, div="E0")
    assert len(s) == 1 and s[0].decimal_odds == (2.0, 3.3, 4.0)


def test_new_leagues_parse_closing_only():
    csv = ("Country,League,Season,Date,Time,Home,Away,HG,AG,Res,PSCH,PSCD,PSCA\n"
           "USA,MLS,2012,10/03/2012,23:00,Colorado Rapids,Columbus Crew,2,0,H,2.06,3.4,4.11\n")
    s = fd.parse_new_league_csv(csv, code="USA")
    assert len(s) == 1 and s[0].closing and s[0].home == "Colorado Rapids" and s[0].sport == "soccer"
    assert s[0].event_key == "fd:USA:2012-03-10:Colorado Rapids|Columbus Crew"


def test_season_codes():
    assert fd.season_code(2024) == "2425" and fd.season_code(1999) == "9900"
    assert fd.url_for("2425", "E0") == "https://football-data.co.uk/mmz4281/2425/E0.csv"
