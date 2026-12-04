#!/usr/bin/env python3
"""Prod monitor (PLAN-dec3 M6). Run hourly by .github/workflows/prod-monitor.yml. Stdlib only, Python 3.12.

    python ops/monitor.py [BASE_URL] [--force-fail]        # default https://kismetodds.com (or $SITE_URL)
    python ops/monitor.py --issue-action {pass|fail} [--open N]   # what the workflow should do with the alert issue

One line per check, "PASS|FAIL|SKIP name: reason". Exit 1 if any check fails (SKIP is not a failure).

Public, unauthenticated endpoints only, no secrets:
  health       GET /api/health         200 and {"ok": true}
  scan_age     GET /api/meta           meta.scanned_at, fail when older than MAX_SCAN_AGE_MIN (120). The anonymous copy is
                                       the Free-delayed scan (15 to 32 min old when healthy), so 120 means the engine is dead.
  home         GET /                   200, the honest lists rendered (data-testid="landing-hero-bet", which Landing.tsx
                                       renders only when it has real bets) and the footer disclaimer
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
HOME_MARKER = 'data-testid="landing-hero-bet"'
DISCLAIMER = "Market analytics, not financial advice."
UA = "kismet-prod-monitor"
ISSUE_TITLE = "Prod alert: kismetodds.com checks failing"
ISSUE_LABEL = "prod-alert"


def fetch(url: str, timeout: float = 20.0) -> tuple[int | None, str]:
    """(status, body). status None = no HTTP answer (body holds a short reason). One retry for cold starts."""
    last: tuple[int | None, str] = (None, "")
    for attempt in range(2):
        if attempt:
            time.sleep(3)
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, r.read(3_000_000).decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            last = (e.code, "")
            if e.code < 500:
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


def check_home(base: str) -> tuple[str, str]:
    status, body = fetch(f"{base}/")
    if status is None:
        return "FAIL", f"no answer ({body})"
    if status != 200:
        return "FAIL", f"HTTP {status}"
    if HOME_MARKER not in body:
        return "FAIL", f"HTTP 200 but the lists did not render (no {HOME_MARKER})"
    if DISCLAIMER not in body:
        return "FAIL", "HTTP 200 but the footer disclaimer is missing"
    return "PASS", "HTTP 200, lists and disclaimer present"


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


def run_checks(base: str, now: float | None = None, force_fail: bool = False) -> list[tuple[str, str, str]]:
    """-> [(status, name, reason)]. Fetches go through the module-level fetch(), which tests replace."""
    now = time.time() if now is None else now
    base = base.rstrip("/")
    meta, why = load_meta(base)
    out = [("health", *check_health(base)), ("scan_age", *check_scan_age(meta, why, now)),
           ("home", *check_home(base)), ("oddspapi", *check_oddspapi(meta, why))]
    rows = [(s, n, r) for n, s, r in out]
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
