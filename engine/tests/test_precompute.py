"""T-295: top.json / counts.json / top-<category>.json after each scan (engine/precompute.py)."""
import json
import os

from engine import precompute
from engine.__main__ import scan_keeping_prev


def flag(i, *, tier="best", verdict="worth it", win=0.6, roi=10.0, closes=2000, cat="sports"):
    best = {"side_index": 0, "win_prob": win, "roi_pct": roi, "edge": 0.05}
    return {"id": str(i), "category": cat, "tier": tier, "closes_at": closes, "best": best,
            "sides": [best], "execution": {"verdict": verdict}}


def flags_file(rows, at=1000):
    return {"meta": {"scanned_at": at, "markets_scanned": 99}, "flags": rows}


def test_list_matches_the_best_bets_rule_and_page_order():
    rows = [flag(1, roi=5), flag(2, roi=20), flag(3, tier="edge"), flag(4, verdict="not worth it"),
            flag(5, win=0.39), flag(6, closes=1000), flag(7, roi=20, closes=1500), flag(8, verdict="thin", cat="weather")]
    top = precompute.top_rows(flags_file(rows))
    assert [r["market"]["id"] for r in top] == ["7", "2", "8", "1"]   # roi desc, then closes soonest
    assert all(r["side"] is r["market"]["best"] for r in top)


def test_a_us_card_needs_an_edge_at_the_us_price():
    """Mirrors apps/web lib/data/edge.ts edgeAtShownPrice: a US-listed bet with no US edge is not on the list."""
    no_us, us_neg, us_none, us_ok = flag(1), flag(2), flag(3), flag(4)
    us_neg["us"] = {"ask": 0.8, "edge": -0.01}
    us_none["us"] = {"ask": None, "edge": None}
    us_ok["us"] = {"ask": 0.5, "edge": 0.04}
    top = precompute.top_rows(flags_file([no_us, us_neg, us_none, us_ok]))
    assert sorted(r["market"]["id"] for r in top) == ["1", "4"]


def test_counts():
    ff = flags_file([flag(1), flag(2, verdict="thin", cat="weather"), flag(3, tier="edge")])
    c = precompute.counts(ff, precompute.top_rows(ff))
    assert c["best_bets"] == {"total": 2, "sections": {"worth it": 1, "thin": 1}, "by_category": {"sports": 1, "weather": 1}}
    assert c["tiers"] == {"best": 2, "edge": 1} and c["markets_scanned"] == 99 and c["scanned_at"] == 1000


def test_meta_tiers_best_is_the_one_count():
    ff = flags_file([flag(1), flag(2, tier="edge")])
    ff["meta"]["tiers"] = {"best": 7, "edge": 1}   # the engine's pre-filter count
    rows = precompute.top_rows(ff)
    assert precompute.counts(ff, rows)["meta"]["tiers"] == {"best": 1, "edge": 1}
    assert precompute.top_file(ff, rows)["meta"]["tiers"]["best"] == 1
    assert ff["meta"]["tiers"]["best"] == 7   # flags.json's own meta is not touched


def test_write_files_and_per_category(tmp_path):
    d = str(tmp_path)
    json.dump(flags_file([flag(1), flag(2, cat="weather")]), open(os.path.join(d, "flags.json"), "w"))
    assert precompute.write(d, log=lambda *_: None)
    top = json.load(open(os.path.join(d, "top.json")))
    assert top["total"] == 2 and top["meta"]["scanned_at"] == 1000
    assert json.load(open(os.path.join(d, "top-weather.json")))["total"] == 1
    assert not os.path.exists(os.path.join(d, "top-crypto.json"))
    assert json.load(open(os.path.join(d, "counts.json")))["best_bets"]["total"] == 2


def test_failure_removes_stale_files(tmp_path):
    d = str(tmp_path)
    for n in ("top.json", "counts.json", "top-sports.json"):
        open(os.path.join(d, n), "w").write("{}")
    open(os.path.join(d, "flags.json"), "w").write("not json")
    assert not precompute.write(d, log=lambda *_: None)
    assert not [n for n in os.listdir(d) if n.startswith(("top", "counts"))]


class Cfg:
    def __init__(self, d):
        self.d = d

    def path(self, kind, name):
        return os.path.join(self.d, name)


def test_scan_rotates_top_and_counts(tmp_path):
    d = str(tmp_path)

    def scan(at):
        def run(cfg):
            json.dump(flags_file([flag(1)], at), open(os.path.join(d, "flags.json"), "w"))
            json.dump({"meta": {"scanned_at": at}, "markets": []}, open(os.path.join(d, "markets.json"), "w"))
        return run

    for at in (100, 200, 300):
        scan_keeping_prev(Cfg(d), run=scan(at))
    at = lambda n: json.load(open(os.path.join(d, n)))["meta"]["scanned_at"]  # noqa: E731
    assert (at("top.json"), at("top-prev.json"), at("top-prev2.json")) == (300, 200, 100)
    assert json.load(open(os.path.join(d, "counts-prev.json")))["scanned_at"] == 200


def test_counts_are_every_venue_by_default_and_the_us_set_only_when_us_is_on(monkeypatch):
    """§G2: "On Polymarket US" is off by default (owner, Dec 1), so the one Best bets count and the order are the
    international list even when meta.us.ok. With the default on, the count is the US set ranked by US return."""
    from engine import precompute
    base = dict(tier="best", execution=dict(verdict="worth it"), closes_at=200, category="sports")
    flags = [dict(base, id="a", best=dict(win_prob=0.8, roi_pct=5), us=dict(ask=0.7, edge=0.05, roi_pct=9)),
             dict(base, id="b", best=dict(win_prob=0.8, roi_pct=8), us=dict(ask=0.7, edge=0.01, roi_pct=1)),
             dict(base, id="c", best=dict(win_prob=0.8, roi_pct=7), us=None)]
    ff = dict(meta=dict(scanned_at=100, rule=dict(min_edge=0.02), us=dict(ok=True)), flags=flags)
    assert precompute.US_DEFAULT is False
    rows = precompute.top_rows(ff)
    assert [r["market"]["id"] for r in rows] == ["b", "c", "a"]
    assert precompute.counts(ff, rows)["best_bets"]["total"] == 3
    monkeypatch.setattr(precompute, "US_DEFAULT", True)
    rows = precompute.top_rows(ff)
    assert [r["market"]["id"] for r in rows] == ["a", "c", "b"]   # US return ranks US rows (a 9 > c 7 > b 1)
    assert precompute.counts(ff, rows)["best_bets"]["total"] == 1
    ff["meta"]["us"]["ok"] = False
    rows = precompute.top_rows(ff)
    assert [r["market"]["id"] for r in rows] == ["b", "c", "a"]
    assert precompute.counts(ff, rows)["best_bets"]["total"] == 3


def market(i, *, q="Will it rain?", ev="Weather · Mon", cat="weather", closes=2000, mid=0.4, outcome="Yes"):
    return {"id": str(i), "event_id": "e1", "question": q, "event": ev, "category": cat, "closes_at": closes, "sides": [{"mid": mid, "outcome": outcome}, {"mid": None if mid is None else 1 - mid, "outcome": "No"}]}


def test_teasers_file_is_one_compact_row_per_market():
    mf = {"meta": {"scanned_at": 1000}, "markets": [market(1), market(2, mid=None, outcome=None, closes=None)]}
    t = precompute.teasers_file(mf)
    assert t["meta"] == {"scanned_at": 1000}
    assert t["rows"]["1"] == ["Will it rain?", "Weather · Mon", "weather", 2000, 0.4, "Yes", "e1"]
    assert t["rows"]["2"] == ["Will it rain?", "Weather · Mon", "weather", None, None, None, "e1"]
    assert "teasers.json" in precompute.FILES   # rotated to *-prev / *-prev2 with the scan (Free delay)


def test_write_adds_teasers_and_a_teaser_failure_keeps_top_and_counts(tmp_path):
    d = str(tmp_path)
    json.dump(flags_file([flag(1)]), open(os.path.join(d, "flags.json"), "w"))
    json.dump({"meta": {"scanned_at": 1000}, "markets": [market(1)]}, open(os.path.join(d, "markets.json"), "w"))
    assert precompute.write(d, log=lambda *_: None)
    assert json.load(open(os.path.join(d, "teasers.json")))["rows"]["1"][0] == "Will it rain?"
    open(os.path.join(d, "markets.json"), "w").write("{broken")   # a bad markets.json removes only teasers.json
    assert precompute.write(d, log=lambda *_: None)
    assert not os.path.exists(os.path.join(d, "teasers.json"))
    assert os.path.exists(os.path.join(d, "top.json")) and os.path.exists(os.path.join(d, "counts.json"))
