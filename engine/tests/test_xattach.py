import json

from engine.match import xattach
from engine.match.cross import Cross

NOW = 1_800_000_000


def cr(token="t1", ask=0.5, fee=0.0175):
    return Cross(token, "m", "KX-A", "yes", "moneyline", None, ask, fee, round(1 / (ask + fee), 4), "https://kalshi.com/markets/kxnbagame", 1.0, "nba")


def rows():
    return [{"id": "1", "tokens": ["t1", "t2"], "sides": [{"side_index": 0, "ask": 0.55}, {"side_index": 1, "ask": 0.47}]}]


def test_write_then_attach_only_the_paired_side(tmp_path):
    p = str(tmp_path / "xvenue.json")
    assert xattach.write([cr()], p, NOW) == 1
    r = rows()
    assert xattach.attach(r, p, NOW + 60, log=lambda *_: None) == 1
    s0, s1 = r[0]["sides"]
    assert s0["xvenue"] == dict(venue="kalshi", ticker="KX-A", ask=0.5, fee=0.0175, mult=1.9324, url="https://kalshi.com/markets/kxnbagame", at=NOW, side="yes")
    assert "xvenue" not in s1


def test_stale_missing_and_bad_files_attach_nothing(tmp_path):
    p = str(tmp_path / "xvenue.json")
    xattach.write([cr()], p, NOW)
    r = rows()
    assert xattach.attach(r, p, NOW + xattach.MAX_AGE_S + 1, log=lambda *_: None) == 0
    assert xattach.attach(r, str(tmp_path / "nope.json"), NOW, log=lambda *_: None) == 0
    (tmp_path / "bad.json").write_text("{not json")
    assert xattach.attach(r, str(tmp_path / "bad.json"), NOW, log=lambda *_: None) == 0
    json.dump({"meta": {}, "rows": [{"token": "t1", "ask": 1.2, "fee": 0, "at": NOW, "ticker": "x"}]}, open(tmp_path / "w.json", "w"))
    assert xattach.attach(r, str(tmp_path / "w.json"), NOW, log=lambda *_: None) == 0
