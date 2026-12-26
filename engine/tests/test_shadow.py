"""M5 shadow ledger: what gets logged, the dedupe, grading, the Gate 1 report, and that the OddsPapi key never leaks."""
import inspect
import json
import os

import numpy as np
import pytest

from engine import scan, shadow
from engine.backtest import clustered_t
from engine.config import Config
from pipeline.common import jl_read, taker_fee

NOW = 1796385600          # 2026-12-04 12:00 UTC
DAY = 86400
KEY = "sk-live-SHADOW-KEY-123"


def cfg_for(tmp_path):
    return Config(data_dir=str(tmp_path / "data"), output_dir=str(tmp_path / "output"))


def side(i, ask, prob=None, xv=None, outcome="Yes"):
    s = dict(side_index=i, outcome=outcome, ask=ask, fee=round(taker_fee("sports", ask), 4))
    if prob is not None:
        s["fair"] = dict(prob=prob, source="sharp", books=1, at=NOW - 600)
    if xv:
        s["xvenue"] = dict(venue="kalshi", ticker=xv[0], ask=xv[1], fee=xv[2])
    return s


def market(mid="m1", sides=None, niche="soccer", closes=NOW + 7200, event_id="e1", **kw):
    return dict(id=mid, question="Will A beat B?", event="A vs B", event_id=event_id, category="sports", niche=niche,
                tokens=[f"{mid}a", f"{mid}b"], closes_at=closes,
                sides=sides if sides is not None else [side(0, 0.50, 0.58), side(1, 0.51, 0.42)], **kw)


def no_books(tokens, log):
    return {}


def log(cfg, rows, now=NOW, books=no_books, env=None):
    return shadow.log_scan(cfg, rows, now, log=lambda *a: None, books_fn=books, env=env if env is not None else {"ODDSPAPI_KEY": KEY})


# --- what is logged ------------------------------------------------------------------------------------------------

def test_two_point_threshold_is_fair_minus_ask_minus_fee(tmp_path):
    cfg = cfg_for(tmp_path)
    fee = round(taker_fee("sports", 0.50), 4)
    just_under = round(0.50 + fee + 0.0195, 4)
    just_over = round(0.50 + fee + 0.0205, 4)
    log(cfg, [market("lo", [side(0, 0.50, just_under)]), market("hi", [side(0, 0.50, just_over)])])
    rows = jl_read(shadow.ledger_path(cfg))
    fair_rows = [r for r in rows if r["mode"] == "fair"]
    assert [r["id"] for r in fair_rows] == ["hi"]
    r = fair_rows[0]
    assert r["gap_pts"] == pytest.approx((just_over - 0.50 - fee) * 100, abs=0.01) and r["gap_pts"] >= 2
    for k in ("ts", "venue", "market_id", "side_index", "event", "sport", "ask", "size", "fee", "fair", "fair_source", "closes_at"):
        assert k in r
    assert r["venue"] == "polymarket" and r["sport"] == "soccer" and r["fair_source"] == "sharp" and r["fair_status"] == "ok"
    # the under-threshold side is not a fair row, and with a fair price attached it is not a venue-only row either
    assert not [x for x in rows if x["id"] == "lo"]


def test_only_matched_soccer_and_us_sports_and_open_markets(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [market("tennis", niche="tennis"), market("past", closes=NOW - 5), market("us", venue="us"),
              market("nba", niche="nba"), market("pol", niche="politics")])
    assert {r["id"] for r in jl_read(shadow.ledger_path(cfg))} == {"nba"}


def test_best_ask_is_the_cheaper_venue_after_fee(tmp_path):
    cfg = cfg_for(tmp_path)
    s = side(0, 0.50, 0.60, xv=("KXTEST-1", 0.46, 0.012))
    log(cfg, [market("x", [s])])
    r = jl_read(shadow.ledger_path(cfg))[0]
    assert r["venue"] == "kalshi" and r["market_id"] == "KXTEST-1" and r["id"] == "x" and r["ask"] == 0.46
    assert r["fee"] == 0.012 and r["size"] is None and r["token"] == "xa"


def test_live_book_gives_real_ask_and_size_and_can_drop_a_row(tmp_path):
    cfg = cfg_for(tmp_path)
    fee50 = round(taker_fee("sports", 0.50), 4)
    ok = side(0, 0.50, round(0.50 + fee50 + 0.05, 4))
    thin = side(0, 0.50, round(0.50 + fee50 + 0.025, 4))
    books = {"oka": {"asset_id": "oka", "asks": [{"price": "0.52", "size": "40"}, {"price": "0.49", "size": "10"}]},
             "thina": {"asset_id": "thina", "asks": [{"price": "0.53", "size": "9"}]}}
    log(cfg, [market("ok", [ok]), market("thin", [thin])], books=lambda toks, log: books)
    rows = {r["id"]: r for r in jl_read(shadow.ledger_path(cfg))}
    assert rows["ok"]["ask"] == 0.49 and rows["ok"]["size"] == 10 and rows["ok"]["fee"] == round(taker_fee("sports", 0.49), 4)
    assert "thin" not in rows            # at the book's real ask of 0.53 the gap is under 2 pts


def test_book_failure_keeps_the_gamma_ask_with_size_null(tmp_path):
    cfg = cfg_for(tmp_path)

    def boom(toks, log):
        raise RuntimeError("clob down")
    log(cfg, [market("a", [side(0, 0.40, 0.55)])], books=boom)
    r = jl_read(shadow.ledger_path(cfg))[0]
    assert r["ask"] == 0.40 and r["size"] is None


# --- dedupe --------------------------------------------------------------------------------------------------------

def test_one_fair_row_per_market_side_per_day_then_again_next_day(tmp_path):
    cfg = cfg_for(tmp_path)
    m = [market("a", [side(0, 0.40, 0.55)])]
    assert log(cfg, m, now=NOW) == 1
    assert log(cfg, m, now=NOW + 120) == 0 and log(cfg, m, now=NOW + 3600) == 0
    assert len(jl_read(shadow.ledger_path(cfg))) == 1
    assert log(cfg, [market("a", [side(0, 0.40, 0.55)], closes=NOW + 2 * DAY)], now=NOW + DAY) == 1
    assert [r["day"] for r in jl_read(shadow.ledger_path(cfg))] == ["2026-12-04", "2026-12-05"]


def test_dedupe_index_rebuilds_from_the_ledger_when_lost(tmp_path):
    cfg = cfg_for(tmp_path)
    m = [market("a", [side(0, 0.40, 0.55)]), market("v", [side(0, 0.30)])]
    log(cfg, m, env={})
    os.remove(shadow._seen_path(cfg))
    assert log(cfg, m, now=NOW + 120, env={}) == 0
    open(shadow._seen_path(cfg), "w").write("{garbage")
    assert log(cfg, m, now=NOW + 240, env={}) == 0


# --- no key: venue prices only -------------------------------------------------------------------------------------

def test_without_a_key_rows_are_venue_only_marked_and_logged_once(tmp_path):
    cfg = cfg_for(tmp_path)
    m = [market("a", [side(0, 0.40), side(1, 0.62)])]       # no fair attached (no key, so fair.json is empty)
    assert log(cfg, m, env={}) == 2
    rows = jl_read(shadow.ledger_path(cfg))
    assert all(r["mode"] == "venue_only" and r["fair"] is None and r["fair_source"] is None and r["gap_pts"] is None
               and r["fair_status"] == "no_key" and r["ask"] and r["event"] == "A vs B" for r in rows)
    assert log(cfg, m, now=NOW + DAY, env={}) == 0           # ever, not per day
    # with a key set, an unmatched side is marked differently
    assert log(cfg, [market("b", [side(0, 0.4)])], env={"ODDSPAPI_KEY": KEY}) == 1
    assert jl_read(shadow.ledger_path(cfg))[-1]["fair_status"] == "no_match"


def test_venue_only_rows_are_capped_per_scan(tmp_path, monkeypatch):
    cfg = cfg_for(tmp_path)
    monkeypatch.setattr(shadow, "VENUE_ONLY_PER_SCAN", 3)
    assert log(cfg, [market(f"m{i}", [side(0, 0.4)]) for i in range(10)], env={}) == 3
    assert log(cfg, [market(f"m{i}", [side(0, 0.4)]) for i in range(10)], now=NOW + 120, env={}) == 3


# --- grading -------------------------------------------------------------------------------------------------------

def gamma(yes, closed=True):
    return {"closed": closed, "outcomePrices": json.dumps(["1", "0"] if yes else ["0", "1"])}


def test_grade_settles_after_close_with_pnl_per_share_and_per_dollar(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [market("w", [side(0, 0.40, 0.55)], closes=NOW + 100), market("l", [side(1, 0.40, 0.55)], closes=NOW + 100),
              market("open", [side(0, 0.40, 0.55)], closes=NOW + 100), market("fut", [side(0, 0.40, 0.55)], closes=NOW + 9 * DAY)])
    asked = []
    book = {"w": gamma(True), "l": gamma(True), "open": gamma(True, closed=False),
            "fut": gamma(True)}

    def get(mid):
        asked.append(mid)
        return book[mid]
    assert shadow.grade(cfg, get_market=get, now=NOW + 3600, log=lambda *a: None) == 2
    assert "fut" not in asked                                 # its close has not passed: no lookup
    rows = {r["id"]: r for r in jl_read(shadow.ledger_path(cfg))}
    fee = rows["w"]["fee"]
    assert rows["w"]["result"] == "won" and rows["w"]["pnl"] == pytest.approx(1 - 0.40 - fee, abs=1e-4)
    assert rows["w"]["ret"] == pytest.approx((1 - 0.40 - fee) / (0.40 + fee), abs=1e-3)
    assert rows["l"]["result"] == "lost" and rows["l"]["pnl"] == pytest.approx(-0.40 - fee, abs=1e-4)
    assert "result" not in rows["open"] and "result" not in rows["fut"]
    # a graded row is not asked about again; a 50-50 stays open
    asked.clear()
    shadow.grade(cfg, get_market=get, now=NOW + 7200, log=lambda *a: None)
    assert "w" not in asked and "l" not in asked


def test_grade_survives_a_lookup_error_and_a_50_50(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [market("e", [side(0, 0.4, 0.55)], closes=NOW + 10), market("h", [side(0, 0.4, 0.55)], closes=NOW + 10)])

    def get(mid):
        if mid == "e":
            raise RuntimeError("gamma 500")
        return {"closed": True, "outcomePrices": json.dumps(["0.5", "0.5"])}
    assert shadow.grade(cfg, get_market=get, now=NOW + 3600, log=lambda *a: None) == 0
    assert all("result" not in r for r in jl_read(shadow.ledger_path(cfg)))


# --- report --------------------------------------------------------------------------------------------------------

def settled(i, won, ask=0.40, fair=0.55, ev=None, sport="soccer", ts=NOW, closes=NOW + 100, fair_age=600, start=None):
    fee = round(taker_fee("sports", ask), 4)
    pnl = round(int(won) - ask - fee, 4)
    return dict(ts=ts, day="2026-12-04", mode="fair", venue="polymarket", id=f"m{i}", side_index=0, event_id=ev or f"e{i}",
                sport=sport, ask=ask, fee=fee, fair=fair, size=10.0, fair_status="ok", gap_pts=10.0, closes_at=closes,
                fair_at=ts - fair_age, start_ts=start, result="won" if won else "lost", pnl=pnl, ret=round(pnl / (ask + fee), 4), graded_at=closes + 3600)


def test_report_numbers_match_the_gate_1_method_and_use_first_crossing_only(tmp_path):
    rng = np.random.default_rng(1)
    rows = [settled(i, rng.random() < 0.6, ev=f"e{i // 2}", sport="soccer" if i % 3 else "nba") for i in range(40)]
    rows.append({**rows[0], "ts": NOW + DAY, "day": "2026-12-05", "closes_at": NOW + 2 * DAY})   # a later re-observation
    c = shadow.compute(rows, NOW + 10 * DAY, env={})
    assert c["fair_rows"] == 41 and c["picks"] == 40 and c["settled"] == 40 and c["all"]["n"] == 40
    pnl = np.array([r["pnl"] for r in rows[:40]])
    ev = np.array([int(r["event_id"][1:]) for r in rows[:40]])
    assert c["all"]["pts"] == pytest.approx(pnl.mean() * 100)
    assert c["all"]["t"] == pytest.approx(clustered_t(pnl, ev), rel=1e-9)
    assert c["all"]["events"] == 20
    assert c["all"]["hit"] == pytest.approx(np.mean([r["result"] == "won" for r in rows[:40]]))
    assert c["all"]["fair"] == pytest.approx(0.55)
    assert c["soccer"]["n"] + c["us"]["n"] == 40


def test_report_leaves_out_picks_logged_after_the_close_or_the_grade():
    bad_close = settled(1, True, ts=NOW + 500, closes=NOW + 100)
    bad_grade = {**settled(2, True), "graded_at": NOW - 5}
    good = settled(3, False)
    c = shadow.compute([bad_close, bad_grade, good], NOW + DAY, env={})
    assert c["settled"] == 3 and c["all"]["n"] == 1 and c["excluded_not_oos"] == 2


def test_report_says_key_is_missing_and_n_too_small():
    md = shadow.render(shadow.compute([settled(i, i % 2 == 0) for i in range(5)], NOW + DAY, env={}))
    assert "ODDSPAPI_KEY is missing" in md and "venue prices only" in md
    assert "n is too small (5)" in md
    md0 = shadow.render(shadow.compute([], NOW, env={"ODDSPAPI_KEY": KEY}))
    assert "ODDSPAPI_KEY is set" in md0 and "nothing to score" in md0 and KEY not in md0


def test_report_states_gate_floor_and_makes_no_return_claims():
    rows = [settled(i, i % 3 != 0) for i in range(60)]
    md = shadow.render(shadow.compute(rows, NOW + DAY, env={"ODDSPAPI_KEY": KEY}))
    assert "below Gate 1's 100" in md
    low = md.lower()
    for banned in ("you will", "guarantee", "profitable", "beats the market", "edge is real"):
        assert banned not in low


def test_report_from_fixture_is_marked_and_builds_end_to_end(tmp_path):
    fx = os.path.join(os.path.dirname(__file__), "fixtures", "shadow_ledger_sample.jsonl")
    r = shadow.build_report(cfg_for(tmp_path), now=NOW + 30 * DAY, env={}, ledger=fx, fixture=True)
    assert r["markdown"].startswith("# Shadow ledger") and "FIXTURE DATA, NOT REAL" in r["markdown"]
    assert r["computed"]["picks"] > 0 and r["computed"]["all"]["n"] > 0
    real = shadow.build_report(cfg_for(tmp_path), now=NOW, env={}, budget=None)
    assert "FIXTURE" not in real["markdown"] and real["computed"]["rows"] == 0


# --- wiring and the key --------------------------------------------------------------------------------------------

def test_scan_logs_shadow_rows_as_a_best_effort_step_after_outputs_are_written():
    src = inspect.getsource(scan.run)
    i = src.index("shadow.log_scan")
    assert src.rindex("try:", 0, i) > src.index("books.flush()")
    assert "except Exception" in src[i:i + 300]
    assert src.index('dump_atomic(cfg.path("output", "flags.json")') < i


def test_a_failing_shadow_step_cannot_raise_through_log_scan_callers(tmp_path, monkeypatch):
    """scan.run wraps log_scan; here: a broken ledger path raises in log_scan (so the wrapper is what protects the scan)."""
    cfg = cfg_for(tmp_path)
    os.makedirs(shadow.ledger_path(cfg))                      # a directory where the file should be
    with pytest.raises(OSError):
        log(cfg, [market("a", [side(0, 0.4, 0.55)])])


def test_the_key_never_reaches_logs_ledger_or_report(tmp_path, monkeypatch, capsys):
    cfg = cfg_for(tmp_path)
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path / "odds"))
    monkeypatch.setenv("ODDSPAPI_KEY", KEY)
    monkeypatch.setattr("time.sleep", lambda s: None)
    from pipeline.odds import oddspapi

    class Resp:
        status_code, text = 200, ""

        def __init__(self, d):
            self._d = d

        def json(self):
            return self._d

    class Sess:
        def get(self, url, params=None, **kw):
            if url.endswith("/account"):
                return Resp({"api_key": KEY, "current_subscription_id": "s", "subscriptions": [{"subscription_id": "s", "request_count": 3}]})
            raise ConnectionError(f"HTTPSConnectionPool: {url}?apiKey={params['apiKey']} timed out")

    lines = []
    oddspapi.refresh(client=oddspapi.OddsPapi(session=Sess()), log=lines.append)
    msgs = lambda: "\n".join(lines) + capsys.readouterr().out   # noqa: E731
    assert "oddspapi" in "\n".join(lines)
    log(cfg, [market("a", [side(0, 0.40, 0.55), side(1, 0.3)])])
    rep = shadow.build_report(cfg, now=NOW + DAY)
    blob = msgs() + "\n" + rep["markdown"] + json.dumps(rep["computed"]) + open(shadow.ledger_path(cfg)).read()
    for p in (tmp_path / "odds").rglob("*"):
        if p.is_file():
            blob += p.read_text()
    assert KEY not in blob and "apiKey=" not in blob.replace("apiKey=***", "")


def _boards(tmp_path, monkeypatch, built, **fetched):
    """output/fair.json stamped `built` and one OddsPapi board per sport stamped with its fetch time."""
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path / "odds"))
    d = tmp_path / "odds" / "oddspapi"
    d.mkdir(parents=True)
    for sport, at in fetched.items():
        (d / f"snapshots_{sport}.json").write_text(json.dumps({"fetched_at": at, "snapshots": []}))
    (tmp_path / "output").mkdir(exist_ok=True)
    (tmp_path / "output" / "fair.json").write_text(json.dumps({"generated_at": built, "rows": []}))


def test_a_fair_row_records_when_its_board_was_last_checked(tmp_path, monkeypatch):
    # soccer: fetched by the step that built fair.json. nba: a board newer than fair.json (the step was cut off), so unknown.
    _boards(tmp_path, monkeypatch, NOW - 600, soccer=NOW - 590, nba=NOW - 10)
    cfg = cfg_for(tmp_path)
    log(cfg, [market("m1", [side(0, 0.40, 0.50)]), market("m2", [side(0, 0.40, 0.50)], niche="nba", event_id="e2")])
    got = {e["id"]: e["fair_checked_at"] for e in shadow.jl_read(shadow.ledger_path(cfg))}
    assert got == {"m1": NOW - 590, "m2": None}


def test_a_row_is_logged_without_the_check_time_when_the_files_are_missing(tmp_path, monkeypatch):
    monkeypatch.setenv("KISMET_ODDS_DIR", str(tmp_path / "none"))
    cfg = cfg_for(tmp_path)
    log(cfg, [market("m1", [side(0, 0.40, 0.50)])])
    assert [e["fair_checked_at"] for e in shadow.jl_read(shadow.ledger_path(cfg))] == [None]


def test_the_check_time_reading_never_changes_gate_1():
    old_price = 20 * 3600                                           # the bookmaker last moved the price 20 h before the pick
    rows = [settled(1, True), settled(2, False),
            {**settled(3, True, fair_age=old_price), "fair_checked_at": NOW - 300},      # confirmed 5 minutes before
            {**settled(4, True, fair_age=old_price), "fair_checked_at": NOW - 13 * 3600},   # not confirmed for 13 h
            settled(5, True, fair_age=old_price)]                                        # logged before this was recorded
    c = shadow.compute(rows, NOW + DAY, env={})
    assert (c["all"]["n"], c["excluded_stale"]) == (2, 3)           # as before
    assert (c["checked"]["n"], c["checked_known"]) == (1, 2)
    md = shadow.render(c)
    assert "| All | 2 |" in md and "| Checked within 12 h | 1 |" in md and "Not Gate 1" in md
