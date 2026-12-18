"""Polite cached GET for the free public feeds (Coinbase, Kraken, NOAA, Kalshi, Polymarket).

Responses are cached on disk under `data/` (git-ignored) keyed by URL + params, so a re-run costs no calls. 429 and 5xx
back off exponentially (honouring Retry-After); a minimum gap between calls per host keeps us under the rate limits.
Never put a secret in a URL passed here: it would land in the cache key and in error text.
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from urllib.parse import urlparse

import requests

UA = "kismet-research"
CACHE_ROOT = os.environ.get("KISMET_DATA_DIR", "data")
_last: dict[str, float] = {}
_lock = threading.Lock()


class HttpError(RuntimeError):
    pass


def _key(url, params):
    return hashlib.sha1((url + "?" + json.dumps(params or {}, sort_keys=True)).encode()).hexdigest()


def cached_get(url, params=None, *, cache_dir, min_gap=0.0, tries=15, timeout=40, headers=None, session=None,
               sleep=time.sleep, now=time.monotonic, text=False):
    """JSON (or text) body of GET url?params, cached at `<CACHE_ROOT>/<cache_dir>/<sha1>.json`.
    HTTP 404 returns None (cached too) so callers can treat 'no such series/market' as data."""
    path = os.path.join(CACHE_ROOT, cache_dir, _key(url, params) + ".json")
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        pass
    host = urlparse(url).netloc
    s = session or requests
    h = {"User-Agent": UA, "Accept": "application/json"}
    h.update(headers or {})
    for attempt in range(tries):
        with _lock:   # one call at a time per host, `min_gap` apart
            wait = _last.get(host, 0.0) + min_gap - now()
            if wait > 0:
                sleep(wait)
            try:
                r = s.get(url, params=params, headers=h, timeout=timeout)
            except requests.RequestException:
                _last[host] = now()
                sleep(min(2.0 ** attempt, 30.0))
                continue
            _last[host] = now()
        if r.status_code == 429 or r.status_code >= 500:
            try:
                back = float(r.headers.get("Retry-After", ""))
            except ValueError:
                back = 2.0 ** attempt
            sleep(min(max(back, 1.0), 60.0))
            continue
        if r.status_code == 404:
            data = None
        elif r.status_code == 200:
            data = r.text if text else r.json()
        else:
            raise HttpError(f"{r.status_code} {url}")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + ".tmp", "w") as f:
            json.dump(data, f)
        os.replace(path + ".tmp", path)
        return data
    raise HttpError(f"gave up after {tries} tries: {url}")
