"""HTTP GET with a disk cache, a minimum gap between calls, and exponential backoff on 429/5xx.

Kalshi rate-limits hard, so everything here is resumable: a response that came back 200 (or 404) is written to
data/buyprices/ (gitignored) and never fetched twice. Errors are never cached.
"""
import hashlib
import json
import os
import time

import requests


class RateLimited(RuntimeError):
    pass


def _default_fetch(url, params, timeout):
    return requests.get(url, params=params, timeout=timeout, headers={"User-Agent": "research-backtest/1.0"})


class CachedClient:
    def __init__(self, root, min_interval=0.35, sleep=time.sleep, fetch=_default_fetch, max_tries=8, base_delay=2.0,
                 max_delay=90.0, timeout=60):
        self.root, self.min_interval, self.sleep, self.fetch = root, min_interval, sleep, fetch
        self.max_tries, self.base_delay, self.max_delay, self.timeout = max_tries, base_delay, max_delay, timeout
        self._last = 0.0
        self.network_calls = 0

    def _path(self, url, params):
        clean = sorted((k, str(v)) for k, v in (params or {}).items() if k.lower() != "apikey")
        h = hashlib.sha1(json.dumps([url, clean]).encode()).hexdigest()
        return os.path.join(self.root, h[:2], h + ".json")

    def get_json(self, url, params=None):
        """Parsed JSON, or None for a 404. Raises RateLimited / RuntimeError when the retries run out."""
        path = self._path(url, params)
        try:
            with open(path) as f:
                return json.load(f)["body"]
        except (FileNotFoundError, ValueError, KeyError):
            pass
        delay = self.base_delay
        last = None
        body = None
        for attempt in range(self.max_tries):
            gap = self.min_interval - (time.monotonic() - self._last)
            if gap > 0:
                self.sleep(gap)
            self._last = time.monotonic()
            self.network_calls += 1
            try:
                r = self.fetch(url, params, self.timeout)
            except (requests.ConnectionError, requests.Timeout) as e:
                last = str(e)
            else:
                if r.status_code == 200:
                    body = r.json()
                    break
                if r.status_code == 404:
                    body = None
                    break
                last = r.status_code
                if r.status_code not in (429, 500, 502, 503, 504):
                    raise RuntimeError(f"{r.status_code} {url}")
            if attempt == self.max_tries - 1:
                raise RateLimited(f"gave up after {self.max_tries} tries ({last}): {url}")
            self.sleep(delay)
            delay = min(delay * 2, self.max_delay)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "w") as f:
            json.dump({"url": url, "params": params, "body": body}, f)
        os.replace(tmp, path)
        return body
