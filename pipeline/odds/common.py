"""Shared bits for the odds fetchers: cache dir, request budget (monthly quota), key scrubbing, polite downloads."""
from __future__ import annotations

import contextlib
import fcntl
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

UA = "kismet-odds/0.1 (research; contact via repo)"


def data_dir() -> Path:
    """data/odds (gitignored), or $KISMET_ODDS_DIR. Created on use."""
    d = Path(os.environ.get("KISMET_ODDS_DIR") or "data/odds")
    d.mkdir(parents=True, exist_ok=True)
    return d


def month_key(now: float | None = None) -> str:
    return datetime.fromtimestamp(time.time() if now is None else now, timezone.utc).strftime("%Y-%m")


@contextlib.contextmanager
def flock(lock_path):
    """Exclusive advisory lock on `lock_path` (created if missing), held for the with block. Different open file
    descriptions conflict, so it serialises threads and processes alike."""
    Path(lock_path).parent.mkdir(parents=True, exist_ok=True)
    with open(lock_path, "a") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def day_key(now: float | None = None) -> str:
    return datetime.fromtimestamp(time.time() if now is None else now, timezone.utc).strftime("%Y-%m-%d")


_KEY_RE = re.compile(r"(api[_-]?key|apikey|token)=[^&\s'\"]+", re.I)


def scrub(text, *secrets) -> str:
    """Remove API keys from anything about to be printed, logged or raised: the key value and any key= query param."""
    s = "" if text is None else str(text)
    for sec in secrets:
        if sec:
            s = s.replace(sec, "***")
    return _KEY_RE.sub(lambda m: m.group(1) + "=***", s)


class BudgetExceeded(RuntimeError):
    pass


class RequestBudget:
    """Counts every request to a metered source in data/odds/request_log.jsonl: one line {source, month, count, ts,
    endpoint}. spend() refuses once the month's count reaches stop_at (OddsPapi 230 of 250, The Odds API 450 of 500).
    A request is logged BEFORE it is sent (a failed call still counts at the provider). The log never holds a URL.

    M5: `daily_cap` is a second, per-UTC-day ceiling on metered calls (OddsPapi in production: 6 a day). Reconcile rows
    top the month up to the provider's own count and are not requests we sent today, so they never count toward the
    day. The log lives in data/odds/ (the Railway volume), so both counts survive a restart."""

    def __init__(self, source: str, stop_at: int, log_path=None, daily_cap: int | None = None):
        self.source, self.stop_at, self.daily_cap = source, stop_at, daily_cap
        self.path = Path(log_path) if log_path else data_dir() / "request_log.jsonl"

    def used(self, month: str | None = None) -> int:
        month = month or month_key()
        n = 0
        try:
            with open(self.path) as f:
                for line in f:
                    try:
                        r = json.loads(line)
                    except ValueError:
                        continue
                    if r.get("source") == self.source and r.get("month") == month:
                        n += int(r.get("count", 1))
            return n
        except FileNotFoundError:
            return 0

    def used_today(self, now: float | None = None) -> int:
        """Metered calls made on the UTC day of `now` (reconcile top-ups excluded)."""
        day = day_key(now)
        n = 0
        try:
            with open(self.path) as f:
                for line in f:
                    try:
                        r = json.loads(line)
                    except ValueError:
                        continue
                    if (r.get("source") == self.source and r.get("endpoint") != "reconcile"
                            and day_key(r.get("ts", 0)) == day):
                        n += int(r.get("count", 1))
        except FileNotFoundError:
            return 0
        return n

    def reconcile(self, remote_count: int, now: float | None = None, endpoint: str = "reconcile") -> int:
        """Raise the local count to the provider's own count for this month (never lower it). Returns the count."""
        now = time.time() if now is None else now
        with flock(str(self.path) + ".lock"):
            return self._reconcile(remote_count, now, endpoint)

    def _reconcile(self, remote_count, now, endpoint):
        used = self.used(month_key(now))
        if remote_count > used:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with open(self.path, "a") as f:
                f.write(json.dumps({"source": self.source, "month": month_key(now), "count": remote_count - used,
                                    "ts": int(now), "endpoint": endpoint}) + "\n")
            return remote_count
        return used

    def spend(self, now: float | None = None, endpoint: str = "", cost: int = 1) -> int:
        """Check and append under one file lock (M5): two writers can never both pass the check at the cap."""
        now = time.time() if now is None else now
        with flock(str(self.path) + ".lock"):
            return self._spend(now, endpoint, cost)

    def _spend(self, now, endpoint, cost):
        month = month_key(now)
        used = self.used(month)
        if used + cost > self.stop_at:
            raise BudgetExceeded(f"{self.source}: {used} requests used in {month}, stop at {self.stop_at}")
        if self.daily_cap is not None and self.used_today(now) + cost > self.daily_cap:
            raise BudgetExceeded(f"{self.source}: {self.used_today(now)} requests used today, daily cap {self.daily_cap}")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.path, "a") as f:
            f.write(json.dumps({"source": self.source, "month": month, "count": cost, "ts": int(now), "endpoint": endpoint}) + "\n")
        return used + cost


def download(url: str, path, max_age_s: float = 86400, session=None, tries: int = 4) -> Path | None:
    """Fetch url to path unless a copy younger than max_age_s exists. Backs off on 429/5xx. None on 404."""
    path = Path(path)
    if path.exists() and time.time() - path.stat().st_mtime < max_age_s:
        return path
    s = session or requests
    for i in range(tries):
        r = s.get(url, headers={"User-Agent": UA}, timeout=60)
        if r.status_code == 404:
            return None
        if r.status_code in (429, 500, 502, 503, 504):
            time.sleep(min(2 ** i * 2, 30))
            continue
        r.raise_for_status()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".part")
        tmp.write_bytes(r.content)
        os.replace(tmp, path)
        return path
    if path.exists():
        return path   # stale copy beats nothing
    raise RuntimeError(f"download failed after {tries} tries: {url}")
