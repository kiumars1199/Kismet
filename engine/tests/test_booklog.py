"""T-mdl2a: the book log (engine/booklog.py)."""
import gzip
import json
import os

import pytest

from engine import booklog, scan
from engine.booklog import BookLog, depth, read, rotate
from engine.config import Config

NOW = 1796000000  # 2026-11-30 UTC
DAY = booklog.day_of(NOW)


@pytest.fixture(autouse=True)
def _book_log_env(monkeypatch):
    # The refresh workflow sets KISMET_BOOK_LOG=off for the whole job (its disk is thrown away); these tests
    # are about the log itself, so they start from no switch at all (Dec 15: 6 failures stopped every refresh).
    monkeypatch.delenv("KISMET_BOOK_LOG", raising=False)


def cfg(tmp_path, **o):
    return Config(data_dir=str(tmp_path / "data"), output_dir=str(tmp_path / "out"),
                  book_log=dict(o) or True,
                  tradable={"segments": {"bitcoin|yes/no|24": 0.01}})


def mkt(i, bid=0.40, ask=0.42, end="2026-12-01T17:00:00Z"):
    return dict(id=str(i), question=f"Q{i}?", clobTokenIds=json.dumps([f"t{i}a", f"t{i}b"]), endDate=end)


def book(bids, asks):
    return dict(bids=[dict(price=str(p), size=str(s)) for p, s in bids],
                asks=[dict(price=str(p), size=str(s)) for p, s in asks])


def rows(c):
    folder = os.path.join(c["data_dir"], "books")
    return read(os.path.join(folder, f"{DAY}.jsonl.gz"))


def test_depth_sums_size_near_the_top():
    b = book([(0.40, 100), (0.39, 50), (0.37, 999)], [(0.43, 10), (0.45, 20), (0.46, 999)])
    assert depth(b, 0.02) == (0.40, 0.43, 100.0, 10.0, 150.0, 30.0)
    assert depth(book([], [(0.5, 1)]), 0.02)[0] is None


def test_off_without_config(tmp_path):
    c = Config(data_dir=str(tmp_path / "data"), output_dir=str(tmp_path / "out"))
    bl = BookLog(c, NOW, log=lambda *a: None)
    bl.quote({"id": "e"}, mkt(1), "bitcoin", "yes/no", 24, 0.4, 0.42)
    assert bl.flush() == 0 and not os.path.exists(tmp_path / "data" / "books")


def test_writes_meta_once_then_only_changes_and_heartbeats(tmp_path):
    c = cfg(tmp_path, depth_per_scan=0, heartbeat_min=60)
    quiet = lambda *a: None  # noqa: E731

    def scan_at(t, quotes):
        bl = BookLog(c, t, log=quiet, fetch_books=lambda toks: {})
        for i, (b, a) in quotes.items():
            bl.quote({"id": f"ev{i}"}, mkt(i), "bitcoin", "yes/no", 24, b, a)
        return bl.flush()

    assert scan_at(NOW, {1: (0.40, 0.42), 2: (0.10, 0.20)}) == 2
    assert scan_at(NOW + 120, {1: (0.40, 0.42), 2: (0.11, 0.20)}) == 1      # only market 2 moved
    assert scan_at(NOW + 3600, {1: (0.40, 0.42), 2: (0.11, 0.20)}) == 1     # market 1's heartbeat (60 min)
    r = rows(c)
    meta = [x for x in r if x.get("k") == "m"]
    assert [m["i"] for m in meta] == ["1", "2"]                             # once per market per day file
    assert meta[0]["tok"] == ["t1a", "t1b"] and meta[0]["ev"] == "ev1" and meta[0]["c"] == 1796144400
    q = [x for x in r if "k" not in x]
    assert [(x["i"], x["t"]) for x in q] == [("1", NOW), ("2", NOW), ("2", NOW + 120), ("1", NOW + 3600)]
    assert q[0] == dict(i="1", t=NOW, b=0.40, a=0.42, m=0.41)


def test_depth_on_a_budget_pinned_segments_first(tmp_path):
    c = cfg(tmp_path, depth_per_scan=1)
    asked = []

    def fetch(toks):
        asked.append(list(toks))
        return {t: book([(0.39, 70)], [(0.41, 30), (0.42, 5)]) for t in toks}

    bl = BookLog(c, NOW, log=lambda *a: None, fetch_books=fetch)
    bl.quote({"id": "e"}, mkt(1), "nba", "moneyline", 24, 0.40, 0.42)
    bl.quote({"id": "e"}, mkt(2), "bitcoin", "yes/no", 24, 0.40, 0.42)   # pinned tradable segment
    bl.flush()
    assert asked == [["t2a"]]
    q = {x["i"]: x for x in rows(c) if "k" not in x}
    assert q["2"] == {"i": "2", "t": NOW, "b": 0.39, "a": 0.41, "m": 0.4, "bs": 70.0, "as": 30.0, "bd": 70.0,
                      "ad": 35.0}                                          # b/a from the book itself
    assert "bs" not in q["1"]
    # next scan: market 1 has the oldest depth sample, so it is read now
    bl = BookLog(c, NOW + 120, log=lambda *a: None, fetch_books=fetch)
    bl.quote({"id": "e"}, mkt(1), "nba", "moneyline", 24, 0.40, 0.42)
    bl.quote({"id": "e"}, mkt(2), "bitcoin", "yes/no", 24, 0.39, 0.41)
    bl.flush()
    assert asked[-1] == ["t1a"]


def test_never_raises(tmp_path):
    c = cfg(tmp_path)
    logs = []

    def boom(toks):
        raise RuntimeError("clob down")

    bl = BookLog(c, NOW, log=logs.append, fetch_books=boom)
    bl.quote({"id": "e"}, {"id": "x", "clobTokenIds": "not json"}, "n", "t", 24, 0.1, 0.2)  # bad row: skipped
    bl.quote({"id": "e"}, mkt(1), "nba", "moneyline", 24, 0.40, 0.42)
    assert bl.flush() == 1   # the depth failure only costs the depth
    assert any("depth fetch failed" in m for m in logs) and any("quote skipped" in m for m in logs)


def test_rotation_by_age_and_size(tmp_path):
    folder = tmp_path / "books"
    folder.mkdir()
    days = [booklog.day_of(NOW - k * 86400) for k in (200, 3, 2, 1, 0)]
    for d in days:
        (folder / f"{d}.jsonl.gz").write_bytes(b"x" * 1000)
    (folder / "state.json").write_text("{}")
    gone = rotate(str(folder), NOW, keep_days=180, max_bytes=2500, log=lambda *a: None)
    assert gone == [f"{days[0]}.jsonl.gz", f"{days[1]}.jsonl.gz", f"{days[2]}.jsonl.gz"]
    assert sorted(os.listdir(folder)) == [f"{days[3]}.jsonl.gz", f"{days[4]}.jsonl.gz", "state.json"]
    # today's file is kept even when it alone is over the cap
    assert rotate(str(folder), NOW, keep_days=180, max_bytes=10, log=lambda *a: None) == [f"{days[3]}.jsonl.gz"]
    assert os.listdir(folder).count(f"{days[4]}.jsonl.gz") == 1


def test_read_keeps_rows_before_a_cut_off_member(tmp_path):
    p = tmp_path / "d.jsonl.gz"
    good = gzip.compress(b'{"i":"1"}\n{"i":"2"}\n')
    p.write_bytes(good + gzip.compress(b'{"i":"3","x":"' + b"y" * 400 + b'"}\n')[:25])
    assert [x["i"] for x in read(str(p))] == ["1", "2"]


def test_state_drops_markets_gone_for_a_day(tmp_path):
    c = cfg(tmp_path, depth_per_scan=0)
    for t, ids in ((NOW, [1, 2]), (NOW + 90000, [1])):
        bl = BookLog(c, t, log=lambda *a: None)
        for i in ids:
            bl.quote({"id": "e"}, mkt(i), "nba", "moneyline", 24, 0.40, 0.42)
        bl.flush()
    st = json.load(open(os.path.join(c["data_dir"], "books", "state.json")))
    assert set(st["last"]) == {"1"}


class _Model:
    vocab = dict(cat=[], niche=[], mt=[])   # scores nothing: the log still sees every quote
    hl = 60


def test_scan_logs_every_quote_and_its_outputs_are_unchanged(tmp_path, monkeypatch):
    ev = dict(id="ev1", title="E", slug="e", tags=[])
    ms = [dict(mkt(1), outcomes='["Yes","No"]', bestBid="0.40", bestAsk="0.42", acceptingOrders=True),
          dict(mkt(2), outcomes='["Yes","No"]', bestBid="0.10", bestAsk="0.30", acceptingOrders=True)]
    monkeypatch.setattr(scan.Model, "from_json", classmethod(lambda cls, c, d: _Model()))
    monkeypatch.setattr(scan, "fetch_open", lambda c, log: [(ev, m, "crypto", "bitcoin", []) for m in ms])
    monkeypatch.setattr(scan, "attach_us", lambda rows, log, fetch=None: dict(ok=False, markets=0, matched=0))
    monkeypatch.setattr(booklog, "_fetch_books", lambda toks: {})
    monkeypatch.setattr(scan.time, "time", lambda: NOW)
    outs = {}
    for on in (False, True):
        c = Config(data_dir=str(tmp_path / f"d{on}"), output_dir=str(tmp_path / f"o{on}"), instance="t",
                   platform="polymarket", flag_min_edge=0.02, price_min=0.05, price_max=0.95, edge_tier={},
                   **({"book_log": {"depth_per_scan": 0}} if on else {}))
        json.dump({}, open(c.path("output", "model.json"), "w"))
        scan.run(c, log=lambda *a: None)
        outs[on] = {n: open(c.path("output", n)).read() for n in ("markets.json", "flags.json")}
    assert outs[True] == outs[False]
    q = [x for x in rows(dict(data_dir=str(tmp_path / "dTrue"))) if "k" not in x]
    assert sorted((x["i"], x["b"], x["a"]) for x in q) == [("1", 0.4, 0.42), ("2", 0.1, 0.3)]


def test_env_switch_turns_it_off(monkeypatch):
    cfg = {"book_log": {"dir": "books"}}
    assert booklog.opts(cfg) is not None
    monkeypatch.setenv("KISMET_BOOK_LOG", "off")
    assert booklog.opts(cfg) is None
