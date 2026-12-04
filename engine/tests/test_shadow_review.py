"""M5 review round 1: grading limits, scan-time CLOB limits, ledger durability, fair-age filter, locks."""
import json
import os
import threading

import pytest

from engine import shadow
from engine.config import Config
from engine.tests.test_shadow import (DAY, KEY, NOW, cfg_for, gamma, log, market, no_books, settled, side)
from pipeline.common import jl_read
from pipeline.odds.common import BudgetExceeded, RequestBudget


def fair_market(i, closes=NOW + 100):
    return market(f"g{i}", [side(0, 0.40, 0.55)], closes=closes, event_id=f"ev{i}")


def quiet(*a):
    pass


# --- 1. grading limits ---------------------------------------------------------------------------------------------

def test_grade_only_looks_up_fair_rows(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(1), market("v", [side(0, 0.3)], closes=NOW + 100)], env={"ODDSPAPI_KEY": KEY})
    modes = {r["id"]: r["mode"] for r in jl_read(shadow.ledger_path(cfg))}
    assert modes == {"g1": "fair", "v": "venue_only"}
    asked = []
    shadow.grade(cfg, get_market=lambda m: asked.append(m) or gamma(True), now=NOW + 3600, log=quiet)
    assert asked == ["g1"]


def test_grade_stops_at_200_lookups(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(i) for i in range(230)])
    asked = []
    n = shadow.grade(cfg, get_market=lambda m: asked.append(m) or gamma(True), now=NOW + 3600, log=quiet)
    assert len(asked) == 200 == n
    # the other 30 are picked up by the next run
    assert shadow.grade(cfg, get_market=lambda m: asked.append(m) or gamma(True), now=NOW + 7200, log=quiet) == 30


def test_grade_stops_at_60_seconds_of_wall_clock(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(i) for i in range(20)])
    t = [0.0]

    def clock():
        return t[0]

    asked = []

    def get(m):
        asked.append(m)
        t[0] += 10                      # each lookup takes 10 s
        return gamma(True)
    shadow.grade(cfg, get_market=get, now=NOW + 3600, log=quiet, clock=clock)
    assert len(asked) == 7              # started at 0, 10, ... 60 s; the next would start at 70 s


def test_gamma_lookup_uses_two_tries_and_a_10_second_timeout(monkeypatch):
    seen = {}
    monkeypatch.setattr("pipeline.common.http", lambda method, url, **kw: seen.update(kw, url=url) or {})
    shadow._get_market("123")
    assert seen["tries"] == 2 and seen["timeout"] == 10 and seen["url"].endswith("/markets/123")


def test_a_50_50_market_is_not_asked_again_for_24_hours(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(1)])
    asked = []

    def get(m):
        asked.append(m)
        return {"closed": True, "outcomePrices": json.dumps(["0.5", "0.5"])}
    shadow.grade(cfg, get_market=get, now=NOW + 3600, log=quiet)
    shadow.grade(cfg, get_market=get, now=NOW + 3600 + 23 * 3600, log=quiet)
    assert len(asked) == 1
    shadow.grade(cfg, get_market=get, now=NOW + 3600 + 25 * 3600, log=quiet)
    assert len(asked) == 2


def test_a_row_appended_during_grading_is_not_lost(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(1)])

    def get(m):
        log(cfg, [market("late", [side(0, 0.4, 0.6)], closes=NOW + 99999)], now=NOW + 3000)   # a scan lands mid-grade
        return gamma(True)
    shadow.grade(cfg, get_market=get, now=NOW + 3600, log=quiet)
    rows = {r["id"]: r for r in jl_read(shadow.ledger_path(cfg))}
    assert rows["g1"]["result"] == "won" and "late" in rows


def test_venue_only_rows_older_than_30_days_are_pruned_on_grade(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [market("old", [side(0, 0.3)])], now=NOW, env={})
    log(cfg, [market("new", [side(0, 0.3)], closes=NOW + 99 * DAY)], now=NOW + 29 * DAY, env={})
    shadow.grade(cfg, get_market=lambda m: gamma(True), now=NOW + 31 * DAY, log=quiet)
    assert [r["id"] for r in jl_read(shadow.ledger_path(cfg))] == ["new"]


# --- 2. CLOB /books inside the scan --------------------------------------------------------------------------------

def test_books_one_try_five_second_timeout(monkeypatch):
    calls = []
    monkeypatch.setattr("pipeline.common.http", lambda method, url, **kw: calls.append(kw) or [])
    shadow._books(["a", "b"], quiet)
    assert calls[0]["tries"] == 1 and calls[0]["timeout"] <= 5


def test_books_give_up_after_10_seconds_of_wall_clock(monkeypatch):
    t = [0.0]
    calls = []

    def http(method, url, **kw):
        calls.append(kw["timeout"])
        t[0] += 4
        return [{"asset_id": "t0", "asks": []}]
    monkeypatch.setattr("pipeline.common.http", http)
    lines = []
    out = shadow._books([f"t{i}" for i in range(250)], lines.append, clock=lambda: t[0])   # 3 chunks of 100 would need 12 s
    assert calls == [5, 5, 2]                      # the last chunk gets only the 2 s left of the 10 s
    assert set(out) == {"t0"}
    # a budget already spent asks for nothing and says so
    t[0] = 0
    calls.clear()
    shadow._books(["x"], lines.append, budget_s=0, clock=lambda: t[0])
    assert calls == [] and any("out of time" in l for l in lines)


def test_slow_books_fall_back_to_the_gamma_ask_with_size_null(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [market("a", [side(0, 0.40, 0.55)])], books=lambda toks, lg: {})      # nothing came back in time
    r = jl_read(shadow.ledger_path(cfg))[0]
    assert r["ask"] == 0.40 and r["size"] is None


def test_a_row_dropped_by_the_live_book_is_not_rechecked_that_day(tmp_path):
    cfg = cfg_for(tmp_path)
    fee50 = round(shadow.taker_fee("sports", 0.50), 4)
    m = [market("t", [side(0, 0.50, round(0.50 + fee50 + 0.025, 4))], closes=NOW + 9 * DAY)]
    calls = []

    def books(toks, lg):
        calls.append(toks)
        return {"ta": {"asset_id": "ta", "asks": [{"price": "0.53", "size": "9"}]}}
    assert log(cfg, m, books=books) == 0
    assert log(cfg, m, now=NOW + 120, books=books) == 0
    assert len(calls) == 1                                   # the second scan never asked the CLOB
    assert log(cfg, m, now=NOW + DAY, books=books) == 0 and len(calls) == 2   # a new day looks again


# --- 3. durability -------------------------------------------------------------------------------------------------

def test_a_partial_last_line_does_not_swallow_the_next_row(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [market("a", [side(0, 0.40, 0.55)])])
    with open(shadow.ledger_path(cfg), "a") as f:
        f.write('{"id": "half", "ts"')                       # killed mid-write
    log(cfg, [market("b", [side(0, 0.40, 0.55)])], now=NOW + 120)
    assert [r["id"] for r in jl_read(shadow.ledger_path(cfg))] == ["a", "b"]


def test_seen_index_is_written_before_the_rows_so_a_crash_cannot_double_log(tmp_path, monkeypatch):
    cfg = cfg_for(tmp_path)
    m = [market("a", [side(0, 0.40, 0.55)])]
    monkeypatch.setattr(shadow, "_append", lambda *a: (_ for _ in ()).throw(OSError("disk full")))
    with pytest.raises(OSError):
        log(cfg, m)
    assert "a|0" in json.load(open(shadow._seen_path(cfg)))["fair_today"]
    monkeypatch.undo()
    assert log(cfg, m, now=NOW + 120) == 0


def test_low_disk_stops_logging_and_says_so_once_a_day(tmp_path):
    cfg = cfg_for(tmp_path)
    lines = []
    m = [market("a", [side(0, 0.40, 0.55)])]

    def go(now):
        return shadow.log_scan(cfg, m, now, log=lines.append, books_fn=no_books, env={"ODDSPAPI_KEY": KEY}, free_fn=lambda p: 0.05)
    assert go(NOW) == 0 and go(NOW + 120) == 0
    assert len(lines) == 1 and "under 10%" in lines[0]
    assert not os.path.exists(shadow.ledger_path(cfg))
    go(NOW + DAY)
    assert len(lines) == 2
    m2 = [market("a", [side(0, 0.40, 0.55)], closes=NOW + 9 * DAY)]
    assert log(cfg, m2, now=NOW + 2 * DAY) == 1               # disk recovered (real check): logs again


# --- 5. fair age and start -----------------------------------------------------------------------------------------

def test_fair_rows_carry_fair_at_and_the_scheduled_start_from_fair_json(tmp_path):
    cfg = cfg_for(tmp_path)
    os.makedirs(cfg["output_dir"], exist_ok=True)
    row = {"venue": "polymarket", "token": "aa", "fair_prob": 0.6, "snapshot_ts": NOW - 900, "start_ts": NOW + 5000}
    json.dump({"max_age_s": 129600, "rows": [row]}, open(cfg.path("output", "fair.json"), "w"))
    from engine.fair import attach
    m = market("a", [side(0, 0.40)])
    m["tokens"] = ["aa", "bb"]
    attach.attach([m], cfg.path("output", "fair.json"), NOW, log=quiet)
    assert set(m["sides"][0]["fair"]) == {"prob", "source", "books", "at"}       # the data contract is unchanged
    log(cfg, [m])
    r = jl_read(shadow.ledger_path(cfg))[0]
    assert r["fair_at"] == NOW - 900 and r["start_ts"] == NOW + 5000


def test_compute_filters_stale_fair_and_picks_logged_after_the_start():
    ok = settled(1, True, fair_age=3600, start=NOW + 500)
    stale = settled(2, True, fair_age=13 * 3600)
    unknown_age = {**settled(3, True), "fair_at": None}
    after_start = settled(4, True, start=NOW - 10, closes=NOW + 500)         # logged after the start, before the close
    c = shadow.compute([ok, stale, unknown_age, after_start], NOW + DAY, env={})
    assert c["settled"] == 4 and c["all"]["n"] == 1
    assert c["excluded_not_oos"] == 1 and c["excluded_stale"] == 2
    assert c["median_fair_age_s"] == pytest.approx((3600 + 13 * 3600) / 2)       # the timely picks of known age: 1 h and 13 h
    md = shadow.render(c)
    assert "median" in md and "2 settled picks left out for a fair price older than 12 h" in md


def test_clustered_t_by_hand_on_three_events():
    def row(i, ev, pnl):
        return {**settled(i, pnl > 0, ev=ev), "pnl": pnl, "ret": pnl}
    rows = [row(1, "A", 0.5), row(2, "A", 0.3), row(3, "B", -0.4), row(4, "C", 0.6)]
    c = shadow.compute(rows, NOW + DAY, env={})["all"]
    # mean 0.25; residual sums per event: A 0.30, B -0.65, C 0.35; se = sqrt(0.30^2 + 0.65^2 + 0.35^2) / 4
    expect = 0.25 / ((0.30 ** 2 + 0.65 ** 2 + 0.35 ** 2) ** 0.5 / 4)
    assert c["n"] == 4 and c["events"] == 3
    assert c["t"] == pytest.approx(expect, rel=1e-9) and c["pts"] == pytest.approx(25.0)


# --- 6. the budget lock --------------------------------------------------------------------------------------------

def test_two_writers_cannot_both_pass_the_cap(tmp_path):
    p = tmp_path / "request_log.jsonl"
    ok, refused = [], []

    def work():
        b = RequestBudget("oddspapi", 230, p, daily_cap=5)          # each thread has its own object, as two processes would
        for _ in range(10):
            try:
                b.spend(now=1796083200, endpoint="x")
                ok.append(1)
            except BudgetExceeded:
                refused.append(1)
    ts = [threading.Thread(target=work) for _ in range(6)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert len(ok) == 5 and len(refused) == 55
    assert RequestBudget("oddspapi", 230, p, daily_cap=5).used("2026-12") == 5


# --- round 2 -------------------------------------------------------------------------------------------------------

def test_a_killed_grade_run_keeps_the_work_done_so_far(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(i) for i in range(120)])
    n = [0]

    def get(m):
        n[0] += 1
        if n[0] == 120:
            raise KeyboardInterrupt                  # the process is killed during lookup 120
        return gamma(True)
    with pytest.raises(KeyboardInterrupt):
        shadow.grade(cfg, get_market=get, now=NOW + 3600, log=quiet)
    done = [r for r in jl_read(shadow.ledger_path(cfg)) if "result" in r]
    assert len(done) == 119                          # flushed at 50 and 100, and the finally-flush saved the rest


def test_stuck_rows_cannot_starve_newer_ones(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [market(f"s{i}", [side(0, 0.4, 0.55)], closes=NOW + 100, event_id=f"s{i}") for i in range(230)])
    log(cfg, [market(f"n{i}", [side(0, 0.4, 0.55)], closes=NOW + 2000, event_id=f"n{i}") for i in range(5)], now=NOW + 60)
    asked = []

    def get(m):
        asked.append(m)
        return gamma(True) if m.startswith("n") else gamma(True, closed=False)     # the old ones never close
    now = NOW + 3600
    assert shadow.grade(cfg, get_market=get, now=now, log=quiet) == 0
    assert len(asked) == 200 and not any(m.startswith("n") for m in asked)         # oldest first
    asked.clear()
    assert shadow.grade(cfg, get_market=get, now=now, log=quiet) == 5              # 200 are waiting 3 h; the rest and the new ones go
    assert len(asked) == 35
    asked.clear()
    shadow.grade(cfg, get_market=get, now=now + 3600, log=quiet)
    assert asked == []                                                              # all stuck rows rest for 3 h
    shadow.grade(cfg, get_market=get, now=now + 3 * 3600 + 1, log=quiet)
    assert len(asked) == 200


def test_lookup_errors_rest_for_3_hours(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(1)])
    calls = []

    def boom(m):
        calls.append(m)
        raise RuntimeError("gamma 500")
    shadow.grade(cfg, get_market=boom, now=NOW + 3600, log=quiet)
    shadow.grade(cfg, get_market=boom, now=NOW + 3600 + 2 * 3600, log=quiet)
    assert len(calls) == 1
    shadow.grade(cfg, get_market=boom, now=NOW + 3600 + 3 * 3600 + 1, log=quiet)
    assert len(calls) == 2


def test_free_share_is_volume_aware_and_shared_with_the_scheduler(tmp_path, monkeypatch):
    from pipeline import volume
    d = tmp_path / "data"
    d.mkdir()
    (d / "x").write_bytes(b"x" * 960)
    assert volume.free_share(str(d), volume_bytes=1000.0) == pytest.approx(0.04)     # the host disk is nearly empty; the volume is not
    monkeypatch.setattr(volume, "VOLUME_BYTES", 1000.0)
    cfg = Config(data_dir=str(d), output_dir=str(tmp_path / "o"))
    lines = []
    assert shadow.log_scan(cfg, [market("a", [side(0, 0.4, 0.55)])], NOW, log=lines.append, books_fn=no_books,
                           env={"ODDSPAPI_KEY": KEY}) == 0
    assert any("under 10%" in l for l in lines)
    import sys
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "ops"))
    import scheduler
    assert scheduler.free_share is volume.free_share and scheduler.dir_bytes is volume.dir_bytes


def test_stale_tmp_files_are_cleaned_before_writing(tmp_path):
    cfg = cfg_for(tmp_path)
    log(cfg, [fair_market(1)])
    for p in (shadow.ledger_path(cfg) + ".tmp", shadow._seen_path(cfg) + ".tmp"):
        open(p, "w").write("junk")
    shadow.grade(cfg, get_market=lambda m: gamma(True), now=NOW + 3600, log=quiet)
    log(cfg, [fair_market(2)], now=NOW + 60)
    assert not os.path.exists(shadow.ledger_path(cfg) + ".tmp") and not os.path.exists(shadow._seen_path(cfg) + ".tmp")
