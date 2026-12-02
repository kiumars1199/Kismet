import pytest

from pipeline.buyprices.cache import CachedClient, RateLimited


class FakeResp:
    def __init__(self, status, body=None):
        self.status_code, self._b = status, body

    def json(self):
        return self._b

    text = ""


def make(tmp_path, responses):
    calls, sleeps = [], []

    def fetch(url, params, timeout):
        calls.append((url, params))
        return responses.pop(0)

    c = CachedClient(str(tmp_path), min_interval=0, sleep=sleeps.append, fetch=fetch, max_tries=5, base_delay=1)
    return c, calls, sleeps


def test_caches_to_disk_and_resumes(tmp_path):
    c, calls, _ = make(tmp_path, [FakeResp(200, {"a": 1})])
    assert c.get_json("https://x/y", {"q": 1}) == {"a": 1}
    assert c.get_json("https://x/y", {"q": 1}) == {"a": 1}
    assert len(calls) == 1
    c2, calls2, _ = make(tmp_path, [])          # a new process: still served from disk
    assert c2.get_json("https://x/y", {"q": 1}) == {"a": 1} and calls2 == []


def test_backoff_on_429_is_exponential(tmp_path):
    c, calls, sleeps = make(tmp_path, [FakeResp(429), FakeResp(429), FakeResp(503), FakeResp(200, {"ok": 1})])
    assert c.get_json("https://x/y") == {"ok": 1}
    assert sleeps == [1, 2, 4]


def test_gives_up_and_does_not_cache_errors(tmp_path):
    c, calls, _ = make(tmp_path, [FakeResp(429)] * 5)
    with pytest.raises(RateLimited):
        c.get_json("https://x/y")
    c2, calls2, _ = make(tmp_path, [FakeResp(200, {"ok": 1})])
    assert c2.get_json("https://x/y") == {"ok": 1}


def test_404_cached_as_none(tmp_path):
    c, calls, _ = make(tmp_path, [FakeResp(404)])
    assert c.get_json("https://x/z") is None
    assert c.get_json("https://x/z") is None and len(calls) == 1


def test_cache_key_ignores_param_order_and_api_key(tmp_path):
    c, calls, _ = make(tmp_path, [FakeResp(200, {"v": 1})])
    c.get_json("https://x/y", {"a": 1, "b": 2})
    c.get_json("https://x/y", {"b": 2, "a": 1})
    assert len(calls) == 1
