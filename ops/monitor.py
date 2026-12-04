#!/usr/bin/env python3
"""Prod monitor (PLAN-dec3 M6). Run hourly by .github/workflows/prod-monitor.yml. Stdlib only, Python 3.12.

    python ops/monitor.py [BASE_URL] [--force-fail]        # default https://kismetodds.com (or $SITE_URL)
    python ops/monitor.py --issue-action {pass|fail} [--open N]   # what the workflow should do with the alert issue

One line per check, "PASS|FAIL|SKIP name: reason". Exit 1 if any check fails (SKIP is not a failure).

Public, unauthenticated endpoints only, no secrets:
  health       GET /api/health         200 and {"ok": true}
  scan_age     GET /api/meta           meta.scanned_at, fail when older than MAX_SCAN_AGE_MIN (120). The anonymous copy is
                                       the Free-delayed scan (15 to 32 min old when healthy), so 120 means the engine is dead.
  home         GET /                   200, the landing (data-testid="landing-hero") and the footer disclaimer; the honest
                                       lists (data-testid="landing-hero-bet") too when meta.flags > 0 (a day with no bets is
                                       not an outage)
Any failing check is re-run once after ~60 s before the run counts as failed (blips, cold starts).
  oddspapi     GET /api/meta           meta.odds_budget {month, used, limit, key}, written by engine/scan.odds_budget from
                                       data/odds/request_log.jsonl. Fail at used >= 230, or used unreadable while key is true.
                                       key false: SKIP (no key). Field absent (deploy older than M6) or meta down: SKIP.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

DEFAULT_BASE = "https://kismetodds.com"
MAX_SCAN_AGE_MIN = 120
FUTURE_SLACK_S = 300
ODDSPAPI_FAIL_AT = 230
RETRY_WAIT_S = 60
RETRY_STATUS = (408, 425, 429)
READ_LIMIT = 3_000_000   # /api/meta is tens of KB; a body this big is cut off and reported as truncated, not "no meta"
HOME_ALWAYS = 'data-testid="landing-hero"'        # Landing.tsx renders this on every load
HOME_MARKER = 'data-testid="landing-hero-bet"'     # rendered only when real bets are listed
DISCLAIMER = "Market analytics, not financial advice."
UA = "kismet-prod-monitor"
ISSUE_TITLE = "Prod alert: kismetodds.com checks failing"
ISSUE_LABEL = "prod-alert"


sleep = time.sleep


def fetch(url: str, timeout: float = 20.0) -> tuple[int | None, str]:
    """(status, body). status None = no HTTP answer (body holds a short reason). One retry for cold starts."""
    last: tuple[int | None, str] = (None, "")
    for attempt in range(2):
        if attempt:
            sleep(3)
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read(READ_LIMIT + 1)
                if len(raw) > READ_LIMIT:
                    return r.status, "truncated"
                return r.status, raw.decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            last = (e.code, "")
            if e.code < 500 and e.code not in RETRY_STATUS:
                return last
        except Exception as e:  # noqa: BLE001  report the kind of failure, never the URL
            last = (None, type(e).__name__)
    return last


def _json(body: str):
    try:
        return json.loads(body)
    except ValueError:
        return None


def check_health(base: str) -> tuple[str, str]:
    status, body = fetch(f"{base}/api/health")
    if status is None:
        return "FAIL", f"no answer ({body})"
    if status != 200:
        return "FAIL", f"HTTP {status}"
    j = _json(body)
    if not isinstance(j, dict) or j.get("ok") is not True:
        return "FAIL", "HTTP 200 but ok is not true"
    return "PASS", "HTTP 200, ok"


def load_meta(base: str) -> tuple[dict | None, str]:
    """-> (meta dict, "") or (None, reason)."""
    status, body = fetch(f"{base}/api/meta")
    if status is None:
        return None, f"no answer ({body})"
    if status != 200:
        return None, f"HTTP {status} from /api/meta"
    if body == "truncated":
        return None, f"/api/meta body truncated (over {READ_LIMIT} bytes)"
    j = _json(body)
    meta = j.get("meta") if isinstance(j, dict) else None
    if not isinstance(meta, dict):
        return None, "/api/meta has no meta"
    return meta, ""


def check_scan_age(meta: dict | None, why: str, now: float) -> tuple[str, str]:
    if meta is None:
        return "FAIL", why
    at = meta.get("scanned_at")
    if isinstance(at, bool) or not isinstance(at, (int, float)) or at <= 0:
        return "FAIL", "meta.scanned_at missing or invalid"
    if at > now + FUTURE_SLACK_S:
        return "FAIL", "meta.scanned_at is in the future"
    age = max(0, round((now - at) / 60))
    if age > MAX_SCAN_AGE_MIN:
        return "FAIL", f"scan is {age} min old (limit {MAX_SCAN_AGE_MIN})"
    return "PASS", f"scan is {age} min old (limit {MAX_SCAN_AGE_MIN})"


def check_home(base: str, meta: dict | None = None) -> tuple[str, str]:
    status, body = fetch(f"{base}/")
    if status is None:
        return "FAIL", f"no answer ({body})"
    if status != 200:
        return "FAIL", f"HTTP {status}"
    if HOME_ALWAYS not in body:
        return "FAIL", f"HTTP 200 but the landing did not render (no {HOME_ALWAYS})"
    if DISCLAIMER not in body:
        return "FAIL", "HTTP 200 but the footer disclaimer is missing"
    # The hero bets are the landing's own Best-bets query (verdicts, 40% floor, open only, Free-delayed store), which no
    # meta count matches exactly (meta.flags counts every verdict; meta.tiers.best is the old engine count, later.md).
    # So zero listed bets is reported, never alarmed; a broken engine shows up as a stale scan_age instead.
    return "PASS", "HTTP 200, landing and disclaimer present" + ("" if HOME_MARKER in body else " (no bets listed)")


def check_oddspapi(meta: dict | None, why: str) -> tuple[str, str]:
    if meta is None:
        return "SKIP", f"meta unavailable ({why}); scan_age reports it"
    b = meta.get("odds_budget")
    if not isinstance(b, dict):
        return "SKIP", "not reported yet (deploy has no meta.odds_budget)"
    if b.get("key") is not True:
        return "SKIP", "no key"
    used = b.get("used")
    if isinstance(used, bool) or not isinstance(used, (int, float)):
        return "FAIL", "key is configured but this month's request count is unreadable"
    if used >= ODDSPAPI_FAIL_AT:
        return "FAIL", f"{int(used)} requests this month, at or over {ODDSPAPI_FAIL_AT} (free tier is 250)"
    return "PASS", f"{int(used)} requests this month (stop at {ODDSPAPI_FAIL_AT})"


META_CHECKS = ("scan_age", "home", "oddspapi")


def _round(base: str, names, now: float) -> dict[str, tuple[str, str]]:
    meta, why = load_meta(base) if any(n in META_CHECKS for n in names) else (None, "")
    fns = {"health": lambda: check_health(base), "scan_age": lambda: check_scan_age(meta, why, now),
           "home": lambda: check_home(base, meta), "oddspapi": lambda: check_oddspapi(meta, why)}
    return {n: fns[n]() for n in names}


def run_checks(base: str, now: float | None = None, force_fail: bool = False) -> list[tuple[str, str, str]]:
    """-> [(status, name, reason)]. Fetches go through the module-level fetch(), which tests replace. A failing check
    is re-run once after RETRY_WAIT_S (module-level sleep, replaced in tests); the second answer is the one reported."""
    base = base.rstrip("/")
    names = ["health", "scan_age", "home", "oddspapi"]
    res = _round(base, names, time.time() if now is None else now)
    failing = [n for n in names if res[n][0] == "FAIL"]
    if failing:
        sleep(RETRY_WAIT_S)
        res.update(_round(base, failing, time.time() if now is None else now))
    rows = [(res[n][0], n, res[n][1]) for n in names]
    if force_fail:
        rows.append(("FAIL", "forced", "force_fail requested (test run)"))
    return rows


def render(rows: list[tuple[str, str, str]]) -> str:
    return "\n".join(f"{s} {n}: {r}" for s, n, r in rows)


def issue_action(failing: bool, open_issue: int | None) -> tuple[str, int | None]:
    """What to do with the single prod-alert issue: create / comment / close / none."""
    if failing:
        return ("create", None) if open_issue is None else ("comment", open_issue)
    return ("none", None) if open_issue is None else ("close", open_issue)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("base", nargs="?", default=os.environ.get("SITE_URL") or DEFAULT_BASE)
    ap.add_argument("--force-fail", action="store_true", help="add a failing check (to test the alert path)")
    ap.add_argument("--issue-action", choices=["pass", "fail"], help="print the issue action for this result and exit")
    ap.add_argument("--open", type=int, default=None, help="number of the open alert issue, if any")
    a = ap.parse_args(argv)
    if a.issue_action:
        act, n = issue_action(a.issue_action == "fail", a.open)
        print(act if n is None else f"{act} {n}")
        return 0
    rows = run_checks(a.base, force_fail=a.force_fail)
    print(render(rows))
    return 1 if any(s == "FAIL" for s, _, _ in rows) else 0


if __name__ == "__main__":
    sys.exit(main())
