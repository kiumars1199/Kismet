"""M2a: the sharp-book fair chance attached to scan sides (engine/fair/attach.py)."""
import json

from engine.fair import attach
from engine.fair.build import build
from engine.tests.test_match import EPL_START, odds

NOW = 1_000_000
TOK = ("tokYes", "tokNo")


def frow(token, p, ts=NOW - 600, start=NOW + 7200, books=("pinnacle", "betfair-ex"), venue="polymarket"):
    return {"venue": venue, "market_id": "0xcond", "token": token, "side": "home", "fair_prob": p, "book": books[0],
            "books": list(books), "snapshot_ts": ts, "stale_s": NOW - ts, "start_ts": start}


def write(tmp_path, rows, max_age_s=36 * 3600):
    p = tmp_path / "fair.json"
    p.write_text(json.dumps({"generated_at": NOW, "max_age_s": max_age_s, "counts": {}, "rows": rows}))
    return str(p)


def market(tokens=TOK):
    sides = [dict(side_index=0, outcome="Yes"), dict(side_index=1, outcome="No")]
    return dict(id="gamma1", tokens=list(tokens), sides=sides)


def test_each_side_gets_its_own_token_row_including_the_negated_side(tmp_path):
    m = market()
    p = write(tmp_path, [frow("tokYes", 0.72), frow("tokNo", 0.28, books=("pinnacle",))])
    assert attach.attach([m], p, NOW, log=lambda *_: None) == 2
    assert m["sides"][0]["fair"] == {"prob": 0.72, "source": "sharp", "books": 2, "at": NOW - 600}
    assert m["sides"][1]["fair"]["prob"] == 0.28 and m["sides"][1]["fair"]["books"] == 1


def test_build_gives_the_no_token_one_minus_p_and_attach_keeps_it(tmp_path):
    """End to end through build.py: a "not:" side is complemented there, so the No token's row is 1 - p."""
    from engine.tests.test_match import kgames, pgames  # noqa: F401
    from engine.match import matcher
    snaps = odds()
    games = pgames()
    matches, _ = matcher.match_all(games, snaps, now=EPL_START - 36 * 3600)
    out = build(snaps, matches, now=EPL_START - 36 * 3600)
    rows = [r for r in out["rows"] if r["venue"] == "polymarket" and r["side"].startswith("not:")]
    assert rows, "fixture has a negated Polymarket side"
    neg = rows[0]
    yes = next(r for r in out["rows"] if r["market_id"] == neg["market_id"] and r["token"] != neg["token"])
    assert abs(neg["fair_prob"] + yes["fair_prob"] - 1) < 1e-4
    p = write(tmp_path, [neg, yes])
    got = attach.load(p, EPL_START - 36 * 3600)
    assert got[neg["token"]]["prob"] == round(neg["fair_prob"], 4) and got[yes["token"]]["prob"] == round(yes["fair_prob"], 4)


def test_other_tokens_markets_and_venues_get_nothing(tmp_path):
    m = market(("a", "b"))
    p = write(tmp_path, [frow("tokYes", 0.7), frow("a", 0.6, venue="kalshi")])
    assert attach.attach([m], p, NOW, log=lambda *_: None) == 0
    assert all("fair" not in s for s in m["sides"])


def test_stale_rows_are_ignored_by_the_files_own_max_age(tmp_path):
    m = market()
    p = write(tmp_path, [frow("tokYes", 0.7, ts=NOW - 3601), frow("tokNo", 0.3, ts=NOW - 3599)], max_age_s=3600)
    attach.attach([m], p, NOW, log=lambda *_: None)
    assert "fair" not in m["sides"][0] and m["sides"][1]["fair"]["prob"] == 0.3


def test_started_game_row_is_ignored(tmp_path):
    m = market()
    p = write(tmp_path, [frow("tokYes", 0.7, start=NOW - 1), frow("tokNo", 0.3, start=NOW + 1)])
    attach.attach([m], p, NOW, log=lambda *_: None)
    assert "fair" not in m["sides"][0] and "fair" in m["sides"][1]


def test_missing_corrupt_and_malformed_files_attach_nothing(tmp_path):
    m = market()
    assert attach.attach([m], str(tmp_path / "nope.json"), NOW, log=lambda *_: None) == 0
    bad = tmp_path / "bad.json"
    bad.write_text("{not json")
    assert attach.attach([m], str(bad), NOW, log=lambda *_: None) == 0
    assert attach.attach([m], write(tmp_path, [{"venue": "polymarket", "token": "tokYes"}, "junk", None, frow("tokNo", 1.5)]), NOW,
                         log=lambda *_: None) == 0
    (tmp_path / "list.json").write_text("[]")
    assert attach.attach([m], str(tmp_path / "list.json"), NOW, log=lambda *_: None) == 0
    assert all("fair" not in s for s in m["sides"])


def test_rows_without_two_tokens_are_skipped(tmp_path):
    m = market()
    m["tokens"] = []
    assert attach.attach([m], write(tmp_path, [frow("tokYes", 0.7)]), NOW, log=lambda *_: None) == 0


def test_scan_attaches_after_the_guardrail_so_an_in_progress_game_never_carries_fair(tmp_path, monkeypatch):
    """scan.run drops in-progress rows (Guard.hide) and attaches fair only to what is left."""
    import inspect
    from engine import scan
    src = inspect.getsource(scan.run)
    assert src.index("guard.hide(") < src.index("fair_attach.attach(")


def test_no_oddspapi_key_exits_quietly(monkeypatch, tmp_path):
    from pipeline.odds import oddspapi
    monkeypatch.delenv("ODDSPAPI_KEY", raising=False)
    logs = []
    assert oddspapi.refresh(log=logs.append) == {}
    assert logs == ["oddspapi: no ODDSPAPI_KEY, skipped"]
