"""M3: the scheduler runs `engine xvenue` every scan tick (2 min); the step itself refreshes Kalshi at most every EVERY_S."""
import json

from engine.match import xrun
from engine.tests.test_fair_run import Cfg


def _write(tmp_path, at):
    (tmp_path / "output").mkdir(exist_ok=True)
    (tmp_path / "output" / "xvenue.json").write_text(json.dumps({"meta": {"at": at, "max_age_s": 900, "n": 0}, "rows": []}))


def _no_fetch(*a, **k):
    raise AssertionError("fetched Kalshi while xvenue.json was fresh")


def test_fresh_xvenue_is_kept_without_fetching(tmp_path, monkeypatch):
    monkeypatch.setenv("KALSHI_DATA_PERMISSION", "true")
    monkeypatch.setattr(xrun.polymarket, "fetch_games", _no_fetch)
    _write(tmp_path, 1_000_000)
    assert xrun.run(Cfg(str(tmp_path)), now=1_000_000 + xrun.EVERY_S - 1, log=lambda *_: None) is None


def test_stale_or_missing_xvenue_is_refreshed(tmp_path, monkeypatch):
    monkeypatch.setenv("KALSHI_DATA_PERMISSION", "true")
    calls = []
    monkeypatch.setattr(xrun.polymarket, "fetch_games", lambda session=None, log=print: calls.append(1) or [])
    monkeypatch.setattr(xrun.kalshi, "fetch_games", lambda client: [])
    _write(tmp_path, 1_000_000)
    xrun.run(Cfg(str(tmp_path)), now=1_000_000 + xrun.EVERY_S, log=lambda *_: None, kalshi_client=object())
    (tmp_path / "output" / "xvenue.json").unlink()
    xrun.run(Cfg(str(tmp_path)), now=1_000_000, log=lambda *_: None, kalshi_client=object())
    assert len(calls) == 2


def test_research_runs_ignore_the_throttle(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(xrun.polymarket, "fetch_games", lambda session=None, log=print: calls.append(1) or [])
    monkeypatch.setattr(xrun.kalshi, "fetch_games", lambda client: [])
    _write(tmp_path, 1_000_000)
    xrun.run(Cfg(str(tmp_path)), research=True, now=1_000_000, log=lambda *_: None, kalshi_client=object())
    assert calls == [1]
