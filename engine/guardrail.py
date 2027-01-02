"""Guardrail (docs/launch/model-audit.md §9): hide bets the model's estimate does not describe, and log what it hid.

The model prices a game before it starts (history horizons end at kickoff, pipeline/fetch_closed.py). Once the game is
under way the market price knows the score and the clock and the model doesn't, so any gap between them is a fake edge.
The scan never flags, tiers or ledgers an in-progress market: hidden rows are dropped before tiering, so they reach
none of markets.json, flags.json, the ledger or the same-payout comparison pool.

In progress (is_in_progress), from Gamma's own event status, no score feed needed:
  - event `live` is true (also set while a started game is suspended, period "SUS"), or
  - event `ended` is true (final whistle, market not settled yet), or
  - the game's start time has passed: market `gameStartTime`, else the event `startTime` when the market is a game
    (it has a gameStartTime, the event a gameId, or the market a sportsMarketType). Non-game events also carry a
    `startTime` (weather days, elections), which says nothing about play, so it is ignored there, except on a
    sports-tagged event within 12 h after it: "Will the announcers say X during the Steelers vs Browns game?" markets
    have no gameStartTime and close mid-game when the word is said (30 in-play history rows in the audit sample).
Kalshi: the engine scores no Kalshi market (engine/venues.py only shows its price next to a Polymarket row), so a
hidden Polymarket row hides its Kalshi twin too. US-native rows (politics, crypto, finance) are not games.

output/guardrail_log.jsonl: one row per bet that would otherwise have been a pick (tier best or edge, before the
validation gate, which is recorded as `gate_open`) or a shadow pick (source "shadow"), first time per
(market, side, reason, source). Graded by `python -m engine grade` like the ledger (result, pnl, clv), and
output/guardrail_summary.json holds the counts and the graded record by reason, so we can check it hides real fakes.

News (reason "news:<kind>"): a hook, off by default. It needs a timestamped source; none is reachable from here
(model-audit §9). `guardrail.news_source` in config names one from NEWS_SOURCES; only "gamma_status" (postponed or
cancelled per Gamma's event period) exists, and the ledger gives no evidence for turning it on.
"""
import math
import os
import time

import numpy as np

from pipeline.common import classify, jl_read, jl_write, parse_ts

from .jsonio import dump_atomic

IN_PROGRESS = "in_progress"
STATUS_KEYS = ("live", "ended", "period", "score", "elapsed")
# Gamma event `period` of a game stopped mid-play. Its gameStartTime moves to the replay date, so the clock reads
# pre-game while the book prices the score so far (Rayo Vallecano vs Athletic, Oct 10 -> Dec 9: live false, SUS).
HALTED = {"SUS", "ABD", "INT"}


def log_path(cfg):
    return cfg.path("output", "guardrail_log.jsonl")


def summary_path(cfg):
    return cfg.path("output", "guardrail_summary.json")


SPORTS_EVENT_WINDOW_S = 12 * 3600


def _sports_event(e):
    return classify([t.get("slug") for t in (e.get("tags") or []) if isinstance(t, dict) and t.get("slug")])[0] == "sports"


def is_game(e, m):
    return bool(m.get("gameStartTime") or e.get("gameId") or m.get("sportsMarketType"))


def game_start(e, m):
    """Start time (unix s) of the game a market is on, or None when it isn't a game or has no start."""
    gst = parse_ts(m.get("gameStartTime"))
    if gst:
        return gst
    return parse_ts(e.get("startTime")) if is_game(e, m) else None


def is_in_progress(market, event=None, now=None):
    """(True, evidence) when the game this market is on has started and not settled, else (False, None).

    market = a Gamma market dict; event = its Gamma event, or None to use the one Gamma /markets embeds
    (market["events"][0]). now = unix seconds (default: the clock). For the shadow ledger, the backtest and the topic
    lanes: it checks the clock itself, so it does not rely on the scan's horizon filter."""
    m = market or {}
    e = event if event is not None else ((m.get("events") or [None])[0] or {})
    now = time.time() if now is None else now
    start = game_start(e, m)
    if e.get("live"):
        why = "live"
    elif e.get("ended"):
        why = "ended"
    elif str(e.get("period") or "").upper() in HALTED:
        why = "suspended"
    elif start is not None and start <= now:
        why = "started"
    elif start is None and _sports_event(e) and 0 <= now - (parse_ts(e.get("startTime")) or now + 1) < SPORTS_EVENT_WINDOW_S:
        start, why = parse_ts(e.get("startTime")), "event started"
    else:
        return False, None
    status = {k: e.get(k) for k in STATUS_KEYS if e.get(k) not in (None, "")}
    return True, dict(why=why, start=int(start) if start else None, status=status,
                      event_id=e.get("id"), checked_at=int(now))


# ---- news hook (off) ----

POSTPONED = {"CAN", "PPD", "POST", "ABD", "SUS", "DEL"}


def _gamma_status(row, e, m, now):
    """Gamma marks a postponed, abandoned or cancelled game in the event's `period`. Timestamp = this scan."""
    p = str((e or {}).get("period") or "").upper()
    if p in POSTPONED:
        return "postponed", dict(status={k: e.get(k) for k in STATUS_KEYS if e.get(k) not in (None, "")},
                                 source="gamma event period", checked_at=int(now))
    return None


# name -> fn(row, event, market, now) -> (kind, evidence) | None. Evidence for a headline source must carry
# headline, url and published_at, so the log can be checked against flag times.
NEWS_SOURCES = {"gamma_status": _gamma_status}


def news_check(cfg, row, e, m, now):
    """("news:<kind>", evidence) when the configured news source says the estimate is stale, else None.
    Off unless config `guardrail` = {"news": true, "news_source": "<name in NEWS_SOURCES>"}."""
    g = cfg.get("guardrail") or {}
    fn = NEWS_SOURCES.get(g.get("news_source")) if g.get("news") else None
    hit = fn(row, e, m, now) if fn else None
    return (f"news:{hit[0]}", hit[1]) if hit else None


# ---- the scan's hook ----

class Guard:
    """scan.run: note(row, event, market) for every scored row, then rows = hide(rows, tier_of, gate_open)."""

    def __init__(self, cfg, now, log=print):
        self.cfg, self.now, self.log = cfg, now, log
        self.hidden = {}  # row id -> (reason, evidence)

    def note(self, row, e, m):
        ip, ev = is_in_progress(m, e, self.now)
        hit = (IN_PROGRESS, ev) if ip else news_check(self.cfg, row, e, m, self.now)
        if hit:
            self.hidden[row["id"]] = hit

    def hide(self, rows, tier_of, gate_open=True):
        """Rows without the hidden ones. Hidden rows that tier_of(row) puts in a tier ("best"/"edge") are logged."""
        keep, out = [], []
        for r in rows:
            hit = self.hidden.get(r["id"]) if r.get("venue") != "us" else None
            if not hit:
                keep.append(r)
                continue
            tier = tier_of(r)
            if tier:
                out.append(entry(r, hit[0], hit[1], self.now, tier=tier, gate_open=gate_open))
        n = append(self.cfg, out)
        if len(keep) < len(rows):
            self.log(f"guardrail: hid {len(rows) - len(keep)} rows ({len(out)} would have been picks, {n} new in the log)")
        return keep


def entry(r, reason, evidence, now, tier=None, gate_open=None, source="scan"):
    """A log row for scan row `r` (its best side). The shadow ledger calls this with source="shadow"."""
    s = r["best"]
    toks = r.get("tokens") or []
    return dict(id=r["id"], side_index=s["side_index"], side=s.get("outcome"), question=r.get("question"),
                category=r.get("category"), niche=r.get("niche"), event_id=r.get("event_id"),
                ask=s["ask"], fee=s["fee"], win_prob=s["win_prob"], edge=s["edge"], tier=tier, gate_open=gate_open,
                source=source, reason=reason, evidence=evidence, ts=int(now), closes_at=r.get("closes_at"),
                token=(toks[s["side_index"]] or None) if len(toks) == 2 else None)


def append(cfg, entries):
    """Append log rows not logged before (same market, side, reason and source). Returns rows added."""
    p = log_path(cfg)
    have = {_key(e) for e in jl_read(p)}
    new = []
    for e in entries:
        if _key(e) not in have:
            have.add(_key(e))
            new.append(e)
    if new:
        jl_write(p, new)
    if new or not os.path.exists(summary_path(cfg)):
        dump_atomic(summary_path(cfg), summarize(jl_read(p)), indent=1)
    return len(new)


def _key(e):
    return e["id"], e["side_index"], e["reason"], e.get("source", "scan")


# ---- grading ----

def _ct(pnl, ev):
    pnl = np.asarray(pnl, float)
    if len(pnl) < 2:
        return 0.0
    codes = np.unique(ev, return_inverse=True)[1]
    s = np.bincount(codes, weights=pnl - pnl.mean())
    se = math.sqrt(float((s ** 2).sum())) / len(pnl)
    return round(float(pnl.mean() / se), 2) if se > 0 else 0.0


def _record(es):
    g = [e for e in es if e.get("result") in ("won", "lost") and e.get("pnl") is not None]
    pnl = [e["pnl"] for e in g]
    ev = [str(e.get("event_id") or e["id"]) for e in g]
    return dict(entries=len(es), graded=len(g), wins=sum(e["result"] == "won" for e in g),
                avg_win_prob=round(sum(e["win_prob"] for e in g) / len(g), 4) if g else None,
                avg_ask=round(sum(e["ask"] for e in g) / len(g), 4) if g else None,
                avg_pnl=round(sum(pnl) / len(g), 4) if g else None,
                events=len(set(ev)), t=_ct(pnl, ev) if g else None)


def summarize(entries, now=None):
    """Counts and the graded record by reason; each also split by gate state (a pick the gate let through, or a
    candidate while nothing validates) and by source. A hidden bet that loses (avg_pnl < 0) was a real fake."""
    out = dict(all=_record(entries), by_reason={})
    for reason in sorted({e["reason"] for e in entries}):
        es = [e for e in entries if e["reason"] == reason]
        r = _record(es)
        r["by_tier"] = {t: len([e for e in es if (e.get("tier") or "-") == t])
                        for t in sorted({e.get("tier") or "-" for e in es})}
        r["gate_open"] = _record([e for e in es if e.get("gate_open")])
        r["gate_closed"] = _record([e for e in es if e.get("gate_open") is False])
        r["by_source"] = {s: _record([e for e in es if e.get("source", "scan") == s])
                          for s in sorted({e.get("source", "scan") for e in es})}
        out["by_reason"][reason] = r
    if now is not None:
        out["updated_at"] = int(now)
    return out


def grade(cfg, grade_file, now):
    """Grade the log in place with the ledger's grader (grade_file(path) -> (entries, n graded)) and write the summary."""
    p = log_path(cfg)
    if not os.path.exists(p):
        return None
    entries, _ = grade_file(p)
    s = summarize(entries, now)
    dump_atomic(summary_path(cfg), s, indent=1)
    return s
