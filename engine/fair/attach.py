"""Attach the sharp-sportsbook fair chance (output/fair.json) to scan sides (docs/03-data-model.md, Side.fair).

A side gets {"prob", "source": "sharp", "books", "at"} when fair.json holds a fresh row for that side's CLOB token.
The match is by token id alone: fair.json already gives each token its own probability (build.py complements a "not:"
side, so the "No" token of a Yes/No market carries 1 - p), and token ids are unique across markets. The scan row's `id`
is Gamma's id while fair.json's market_id is the condition id, so market ids are not compared. Anything missing,
unreadable, stale, started or malformed attaches nothing; the scan never fails because of it.
"""
from __future__ import annotations

import json
import time

MAX_AGE_S = 36 * 3600   # same as build.MAX_AGE_S; only used when a file omits max_age_s (not imported: build pulls in the devig deps)


def load(path, now: float | None = None) -> dict[str, dict]:
    """{token: row} of usable rows. A row is usable when its own snapshot is within the file's max_age_s (stale_s is
    only as of the file's write, so age is recomputed at `now`), its game has not started and its prob is in (0, 1)."""
    now = time.time() if now is None else now
    try:
        d = json.load(open(path))
        max_age = float(d.get("max_age_s", MAX_AGE_S))
        rows = d["rows"]
        out: dict[str, dict] = {}
        for r in rows:
            try:
                if r.get("venue") != "polymarket" or not r.get("token"):
                    continue
                p, ts, start = float(r["fair_prob"]), float(r["snapshot_ts"]), float(r["start_ts"])
                if not 0 < p < 1 or now - ts > max_age or start <= now:
                    continue
                cur = out.get(str(r["token"]))
                if cur is None or ts > cur["_ts"]:
                    out[str(r["token"])] = dict(prob=round(p, 4), source="sharp", books=len(r.get("books") or []) or 1,
                                                at=int(ts), _ts=ts, _start=int(start))
            except (TypeError, ValueError, KeyError, AttributeError):
                continue
        return out
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}


def attach(rows: list[dict], path, now: float | None = None, log=print) -> int:
    """Set side["fair"] on each side of `rows` (scan rows: `tokens` indexed by side_index) that has a usable fair row."""
    fair = load(path, now)
    n = 0
    for r in rows:
        toks = r.get("tokens") or []
        for s in r.get("sides") or []:
            i = s.get("side_index")
            tok = toks[i] if len(toks) == 2 and i in (0, 1) else None
            f = fair.get(str(tok)) if tok else None
            if f:
                s["fair"] = {k: v for k, v in f.items() if not k.startswith("_")}
                n += 1
    if n:
        log(f"fair: {n} sides carry a sharp-book chance")
    return n


def kalshi_rows(fair: dict, now: float | None = None) -> dict[str, dict]:
    """{ticker: {"yes": SideFair, "no": SideFair}} from a parsed fair.json: Kalshi rows only, with the same usability filters as `load`
    (0 < prob < 1, snapshot within max_age_s at `now`, game not started; newest snapshot wins per ticker and side). Each SideFair also
    carries "start" (unix s) so the web can drop a game that started after the file was written. Malformed rows are skipped."""
    now = time.time() if now is None else now
    try:
        max_age = float(fair.get("max_age_s", MAX_AGE_S))
        rows = fair["rows"]
    except (AttributeError, KeyError, TypeError, ValueError):
        return {}
    best: dict[tuple[str, str], tuple[float, dict]] = {}
    for r in rows if isinstance(rows, list) else []:
        try:
            tok = str(r["token"]).lower()
            if r.get("venue") != "kalshi" or tok not in ("yes", "no") or not r.get("market_id"):
                continue
            p, ts, start = float(r["fair_prob"]), float(r["snapshot_ts"]), float(r["start_ts"])
            if not 0 < p < 1 or now - ts > max_age or start <= now:
                continue
            key = (str(r["market_id"]), tok)
            if key not in best or ts > best[key][0]:
                best[key] = (ts, dict(prob=round(p, 4), source="sharp", books=len(r.get("books") or []) or 1, at=int(ts), start=int(start)))
        except (TypeError, ValueError, KeyError, AttributeError):
            continue
    out: dict[str, dict] = {}
    for (ticker, tok), (_, side) in best.items():
        out.setdefault(ticker, {})[tok] = side
    return out


def write_kalshi(fair: dict, path, now: float | None = None) -> int:
    """Write output/kalshi_fair.json from a fair.json dict. -> number of tickers written. Never raises: the fair step must not fail on it."""
    from engine.jsonio import dump_atomic
    now = time.time() if now is None else now
    try:
        rows = kalshi_rows(fair, now)
        dump_atomic(str(path), {"generated_at": int(now), "max_age_s": fair.get("max_age_s", MAX_AGE_S), "rows": rows})
        return len(rows)
    except Exception as err:  # noqa: BLE001
        print(f"kalshi_fair.json: skipped ({err})")
        return 0
