"""In-play vs pre-game record of the live ledger (first flag per market+side, graded, intl)."""
import json, math, sys, collections
from datetime import datetime, timezone
import numpy as np

S = sys.argv[1]


def ts(v):
    if not v:
        return None
    v = v.replace(" ", "T").replace("Z", "+00:00")
    if v.endswith("+00"):
        v += ":00"
    try:
        d = datetime.fromisoformat(v)
    except ValueError:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.timestamp()


def ct(pnl, ev):
    pnl = np.array(pnl); ev = np.unique(ev, return_inverse=True)[1]
    r = pnl - pnl.mean(); s = np.bincount(ev, weights=r); se = math.sqrt((s ** 2).sum()) / len(pnl)
    return pnl.mean() / se if se > 0 else 0.0


META = json.load(open(f"{S}/live/meta.json"))
L = [json.loads(l) for l in open(f"{S}/live/ledger.jsonl")]
seen, rows = set(), []
for r in sorted(L, key=lambda r: r["flagged_at"]):
    if r.get("venue") == "us":
        continue
    k = (r["id"], r["side_index"])
    if k in seen:
        continue
    seen.add(k)
    rows.append(r)


def classify(r):
    m = META.get(r["id"])
    if not m:
        return "no_meta", {}
    e = m.get("event") or {}
    gst, est = ts(m.get("gameStartTime")), ts(e.get("startTime"))
    gamey = bool(gst or e.get("gameId") or m.get("sportsMarketType"))
    start = gst or (est if gamey else None)
    ev = dict(gst=gst, est=est, start=start, fin=ts(e.get("finishedTimestamp")), gamey=gamey)
    if start is None:
        return ("no_start" if gamey or r["category"] == "sports" else "not_game"), ev
    lead = (start - r["flagged_at"]) / 3600
    ev["lead_h"] = lead
    if lead <= 0:
        return "in_play", ev
    return "pre_game", ev


def rep(name, rs, out=None):
    g = [r for r in rs if r.get("result") in ("won", "lost")]
    if not g:
        print(f"{name:34s} n={len(rs)} graded=0"); return
    y = np.array([r["result"] == "won" for r in g], float); a = np.array([r["ask"] for r in g]); f = np.array([r["fee"] for r in g])
    q = np.array([r["win_prob"] for r in g]); pnl = y - a - f
    ev = [str(r.get("event_id") or META.get(r["id"], {}).get("event", {}).get("id") or r["id"]) for r in g]
    line = dict(n=len(rs), graded=len(g), events=len(set(ev)), pred=round(q.mean() * 100, 1), won=round(y.mean() * 100, 1),
                ask=round(a.mean() * 100, 1), pred_edge=round(float(np.mean([r["edge"] for r in g])) * 100, 1),
                realized=round(pnl.mean() * 100, 1), t=round(ct(pnl, ev), 2))
    print(f"{name:34s} " + " ".join(f"{k}={v}" for k, v in line.items()))
    if out is not None:
        out[name] = line


res = {}
by = collections.defaultdict(list)
for r in rows:
    c, ev = classify(r)
    r["_c"], r["_ev"] = c, ev
    by[c].append(r)
print("first rows", len(rows), {k: len(v) for k, v in by.items()})
for c in ("pre_game", "in_play", "no_start", "not_game", "no_meta"):
    rep(c, by[c], res)
rep("all", rows, res)
sports = [r for r in rows if r["category"] == "sports"]
rep("sports all", sports, res)
rep("sports pre_game", [r for r in sports if r["_c"] == "pre_game"], res)
rep("sports in_play", [r for r in sports if r["_c"] == "in_play"], res)
print("-- in-play by niche")
for n, c in collections.Counter(r["niche"] for r in by["in_play"]).most_common():
    rep("  in_play " + n, [r for r in by["in_play"] if r["niche"] == n], res)
print("-- in-play by minutes since start")
for lo, hi in ((0, 30), (30, 60), (60, 120), (120, 1e9)):
    rep(f"  in_play {lo}-{hi}min", [r for r in by["in_play"] if lo <= -r["_ev"]["lead_h"] * 60 < hi], res)
print("-- in-play by why scan thought it was pre-game (closes_at - flagged_at)")
for lo, hi in ((0, 1), (1, 6), (6, 48), (48, 1e9)):
    rep(f"  in_play htc {lo}-{hi}h", [r for r in by["in_play"] if lo <= (r["closes_at"] - r["flagged_at"]) / 3600 < hi], res)
print("-- in-play: gst present?")
rep("  in_play gst", [r for r in by["in_play"] if r["_ev"].get("gst")], res)
rep("  in_play est only", [r for r in by["in_play"] if not r["_ev"].get("gst")], res)
print("-- in-play by market type")
for t, c in collections.Counter(META[r["id"]].get("sportsMarketType") for r in by["in_play"]).most_common(10):
    rep(f"  in_play mt {t}", [r for r in by["in_play"] if META[r['id']].get('sportsMarketType') == t], res)
print("-- pre-game by lead")
for lo, hi in ((0, 1), (1, 3), (3, 12), (12, 48), (48, 1e9)):
    rep(f"  pre_game lead {lo}-{hi}h", [r for r in by["pre_game"] if lo < r["_ev"]["lead_h"] <= hi], res)
print("-- weather by hours to close (12:00 UTC on target day)")
w = [r for r in rows if r["category"] == "weather"]
for lo, hi in ((0, 12), (12, 24), (24, 36), (36, 1e9)):
    rep(f"  weather htc {lo}-{hi}h", [r for r in w if lo <= (r["closes_at"] - r["flagged_at"]) / 3600 < hi], res)
json.dump(res, open(f"{S}/live/inplay_ledger.json", "w"), indent=1)
ex = [dict(id=r["id"], q=r["question"], flagged=r["flagged_at"], closes=r["closes_at"], **{k: v for k, v in r["_ev"].items()},
           result=r.get("result")) for r in by["in_play"][:15]]
for x in ex:
    print(x)
