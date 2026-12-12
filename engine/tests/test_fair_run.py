import json

from engine import config
from engine.fair import run as fair_run
from engine.match import kalshi, polymarket, report
from engine.tests.test_match import EPL_START, F, kgames, odds, pgames


class Cfg:
    def __init__(self, root):
        self.root = root

    def path(self, kind, name=""):      # mirrors engine.config.Config.path(kind, name)
        import os
        return os.path.join(self.root, kind, name)


def test_fair_command_end_to_end_offline(tmp_path, monkeypatch):
    monkeypatch.setattr(fair_run.oddspapi, "refresh", lambda log=print: {})
    monkeypatch.setattr(fair_run.oddspapi, "load_snapshots", lambda: odds())
    monkeypatch.setattr(polymarket, "fetch_games", lambda session=None, log=print: pgames())
    monkeypatch.setattr(kalshi, "fetch_games", lambda client: kgames())
    rp = tmp_path / "match-report.md"
    rp.write_text("# Match report\n\nhand-written terms section\n")
    now = EPL_START - 36 * 3600
    out = fair_run.run(Cfg(str(tmp_path)), research=True, report_path=str(rp), log=lambda *_: None, now=now, kalshi_client=object())
    saved = json.loads((tmp_path / "output" / "fair.json").read_text())
    assert saved["counts"]["rows"] == len(out["rows"]) > 10
    r = next(x for x in saved["rows"] if x["market_id"] == "KXEPLGAME-26DEC01COVIPS-COV" and x["token"] == "no")
    assert r["side"] == "not:home" and 0 < r["fair_prob"] < 1 and r["book"] == "pinnacle"
    txt = rp.read_text()
    assert report.BEGIN in txt and "hand-written terms section" in txt and "| nba | kalshi |" in txt and "`line_mismatch`" in txt


def test_kalshi_skipped_without_permission_or_research(tmp_path, monkeypatch):
    monkeypatch.delenv("KALSHI_DATA_PERMISSION", raising=False)
    monkeypatch.setattr(fair_run.oddspapi, "refresh", lambda log=print: {})
    monkeypatch.setattr(fair_run.oddspapi, "load_snapshots", lambda: odds())
    monkeypatch.setattr(polymarket, "fetch_games", lambda session=None, log=print: pgames())
    monkeypatch.setattr(kalshi, "fetch_games", lambda client: (_ for _ in ()).throw(AssertionError("Kalshi must not be read")))
    out = fair_run.run(Cfg(str(tmp_path)), log=lambda *_: None, now=EPL_START - 36 * 3600)
    assert all(r["venue"] == "polymarket" for r in out["rows"]) and out["rows"]
