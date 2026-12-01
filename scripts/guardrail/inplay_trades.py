"""UNFINISHED, STOPPED EXPERIMENT (model-audit 9.4): never completed, no result from it is cited anywhere. It was stopped at
market 0 of 510, so do not rely on it or quote its output. Hide vs show in-play, scored at real Polymarket BUY prices (data-api v2 trades), not mids.

For recently settled game markets with a gameStartTime:
  pre-game estimate = BUY-trade VWAP of each outcome in the last 2 h before kickoff (the closing line: what a
                      pre-game / sportsbook-fair-value model aims at, and the best pre-game number there is)
  in-play bet       = every BUY trade after kickoff, before Gamma's finishedTimestamp (or closedTime)
  claimed edge      = estimate - price - fee (sports taker fee 0.05 p (1-p)); a "pick" if >= 2 pts
  realized          = won - price - fee
If showing in-play bets were fine, picks would realize about their claimed edge. If the edge is fake (the price knows
the score), realized sits near zero or below while the claim is large. Also reports the in-play BUY prices' own
calibration, which is the bar a live-state model (option a) would have to beat.
Unit: one bet per (market, outcome, 15-minute bucket) at its first qualifying trade, so busy markets don't dominate;
t clustered by event.
Usage: inplay_trades.py REPO OUT.json DAYS MAX_MARKETS"""
import json
import math
import sys
import time
from collections import defaultdict

import numpy as np
import requests

REPO, OUT, DAYS, MAXM = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
sys.path.insert(0, REPO + "/pipeline")
import fetch_closed  # noqa: E402
from common import parse_ts  # noqa: E402

DATA = "https://data-api.polymarket.com/v2/trades"
TAGS = ["nba", "nfl", "nhl", "soccer", "cfb", "ncaa-basketball", "tennis", "mlb", "esports"]
MAIN = {"moneyline", "spreads", "totals", "both_teams_to_score", None}
S = requests.Session()


def trades(cond, cap=4000):
    out, cur = [], None
    while len(out) < cap:
        p = dict(condition=cond, limit=500)
        if cur:
            p["cursor"] = cur
        for t in range(5):
            r = S.get(DATA, params=p, timeout=60)
            if r.status_code == 200:
                break
            time.sleep(2 ** t)
        else:
            return out
        d = r.json()
        out += d.get("data") or []
        cur = (d.get("pagination") or {}).get("next_cursor")
        if not (d.get("pagination") or {}).get("has_more") or not cur:
            break
    return out


def ct(pnl, ev):
    pnl = np.asarray(pnl, float)
    codes = np.unique(ev, return_inverse=True)[1]
    s = np.bincount(codes, weights=pnl - pnl.mean())
    se = math.sqrt(float((s ** 2).sum())) / len(pnl)
    return round(float(pnl.mean() / se), 2) if se > 0 else 0.0


now = time.time()
mkts = []
per_tag = max(10, MAXM // len(TAGS))
for tag in TAGS:
    n = 0
    for e in fetch_closed.iter_closed_events(tag, now - DAYS * 86400, now - 86400, limit=per_tag * 3):
        for m in e.get("markets") or []:
            y = fetch_closed.resolved_yes(m)
            gst = parse_ts(m.get("gameStartTime"))
            if y is None or not gst or m.get("sportsMarketType") not in MAIN or not m.get("conditionId"):
                continue
            end = parse_ts(e.get("finishedTimestamp")) or parse_ts(m.get("closedTime"))
            if not end or end <= gst or str(e.get("period") or "").upper() in ("CAN", "POST", "PPD", "SUS"):
                continue
            mkts.append(dict(id=m["id"], cond=m["conditionId"], ev=e["id"], tag=tag, gst=gst, end=end, y=y,
                             mt=m.get("sportsMarketType"), q=m.get("question")))
            n += 1
            break  # one market per event: the main line
        if n >= per_tag:
            break
    print(tag, n, flush=True)

bets = []
for i, m in enumerate(mkts):
    ts_ = [t for t in trades(m["cond"]) if t.get("side") == "BUY" and t.get("outcome_index") in (0, 1)]
    won = {0: m["y"] == 1, 1: m["y"] == 0}
    est = {}
    for k in (0, 1):
        pre = [t for t in ts_ if t["outcome_index"] == k and m["gst"] - 7200 <= t["timestamp"] < m["gst"]]
        sz = sum(t["size"] for t in pre)
        if sz > 0:
            est[k] = sum(t["price"] * t["size"] for t in pre) / sz
    if len(est) == 2:  # normalise the two closing prices to a fair probability
        s = est[0] + est[1]
        est = {k: v / s for k, v in est.items()}
    elif len(est) == 1:
        k = next(iter(est))
        est[1 - k] = 1 - est[k]
    seen = set()
    for t in sorted(ts_, key=lambda t: t["timestamp"]):
        k, p = t["outcome_index"], float(t["price"])
        if not (0.03 <= p <= 0.97):
            continue
        phase = "in_play" if m["gst"] <= t["timestamp"] < m["end"] else (
            "pre_game" if t["timestamp"] < m["gst"] - 7200 else None)
        if phase is None:
            continue
        b = (k, phase, int(t["timestamp"] // 900))
        if b in seen:
            continue
        seen.add(b)
        fee = 0.05 * p * (1 - p)
        bets.append(dict(id=m["id"], ev=m["ev"], tag=m["tag"], phase=phase, k=k, price=p, fee=fee,
                         est=est.get(k), won=int(won[k]), mins=(t["timestamp"] - m["gst"]) / 60))
    if i % 50 == 0:
        print(i, len(mkts), len(bets), flush=True)
json.dump(dict(markets=mkts, bets=bets), open(OUT, "w"))


def rep(name, bs):
    if len(bs) < 2:
        print(f"{name:40s} n={len(bs)}")
        return None
    pnl = [b["won"] - b["price"] - b["fee"] for b in bs]
    cl = [b["est"] - b["price"] - b["fee"] for b in bs if b["est"] is not None]
    row = dict(n=len(bs), events=len({b["ev"] for b in bs}), price=round(np.mean([b["price"] for b in bs]) * 100, 1),
               won=round(np.mean([b["won"] for b in bs]) * 100, 1),
               claimed=round(np.mean(cl) * 100, 1) if cl else None,
               realized=round(np.mean(pnl) * 100, 1), t=ct(pnl, [b["ev"] for b in bs]))
    print(f"{name:40s} " + " ".join(f"{k}={v}" for k, v in row.items()), flush=True)
    return row


res = {}
inp = [b for b in bets if b["phase"] == "in_play"]
pre = [b for b in bets if b["phase"] == "pre_game"]
print("markets", len(mkts), "events", len({m["ev"] for m in mkts}))
res["in_play all BUYs (calibration)"] = rep("in_play all BUYs (calibration)", inp)
res["pre_game all BUYs (calibration)"] = rep("pre_game all BUYs (calibration)", pre)
for lo, hi in ((0.02, 0.05), (0.05, 0.10), (0.10, 0.15), (0.15, 9)):
    sel = [b for b in inp if b["est"] is not None and lo <= b["est"] - b["price"] - b["fee"] < hi]
    res[f"in_play pick {lo}-{hi}"] = rep(f"in_play pick claimed {lo}-{hi}", sel)
picks = [b for b in inp if b["est"] is not None and b["est"] - b["price"] - b["fee"] >= 0.02]
res["in_play picks (claimed >= 2)"] = rep("in_play picks (claimed >= 2)", picks)
for lo, hi in ((0, 30), (30, 60), (60, 120), (120, 1e9)):
    res[f"in_play picks {lo}-{hi} min"] = rep(f"  picks {lo}-{hi} min after start", [b for b in picks if lo <= b["mins"] < hi])
for tag in TAGS:
    res[f"in_play picks {tag}"] = rep(f"  picks {tag}", [b for b in picks if b["tag"] == tag])
json.dump(res, open(OUT.replace(".json", "_summary.json"), "w"), indent=1)
