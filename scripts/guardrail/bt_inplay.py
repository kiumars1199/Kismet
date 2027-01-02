"""Backtest rows (fetch_closed.market_rows): how many history horizons fall after the game started?
A history row at horizon h is taken at ref_ts - h*3600, ref = min(closedTime, endDate, gameStartTime).
Time-stratified: DAYS back in 30-day windows, PER_WINDOW events per sports tag per window.
Usage: bt_inplay.py REPO OUT.json DAYS PER_WINDOW   (model-audit 9.2: 365 12)"""
import json, sys, time, collections
REPO, OUT, DAYS, PER = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
sys.path.insert(0, REPO + "/pipeline")
from common import parse_ts, SAMPLE_TAGS  # noqa
import fetch_closed  # noqa

now = time.time()
seen = set()
rows = []
TAGS = ["nba", "nfl", "mlb", "nhl", "cfb", "soccer", "tennis", "esports", "ncaa-basketball", "ufc", "cricket"]
import itertools
def gen(tag):
    for lo, hi in fetch_closed.windows(now, DAYS, 30):
        yield from fetch_closed.iter_closed_events(tag, lo, hi, limit=PER)
for tag in TAGS:
    n = 0
    for e in gen(tag):
        n += 1
        mr = fetch_closed.market_rows(e, seen)
        bym = {m["id"]: m for m in e.get("markets") or []}
        for r in mr:
            m = bym[r["id"]]
            gst = parse_ts(m.get("gameStartTime"))
            est = parse_ts(e.get("startTime"))
            gamey = bool(gst or e.get("gameId") or m.get("sportsMarketType"))
            start = gst or (est if gamey else None)
            rows.append(dict(month=time.strftime("%Y-%m", time.gmtime(r["ref_ts"])), id=r["id"], ev=e.get("id"), tag=tag, cat=r["category"], niche=r["niche"], mt=r["market_type"],
                             ref=r["ref_ts"], gst=gst, est=est, start=start, gamey=gamey, tokens=r["tokens"],
                             yes_won=r["yes_won"], q=r["question"], neg_risk=r["neg_risk"],
                             ref_src=[k for k in ("closedTime", "endDate", "gameStartTime") if parse_ts(m.get(k)) == r["ref_ts"]]))
    print(tag, n, len(rows), flush=True)
json.dump(rows, open(OUT, "w"))
H = [1, 6, 24, 72, 168]
c = collections.Counter()
for r in rows:
    for h in H:
        t = r["ref"] - h * 3600
        if r["start"] is None:
            c[(r["cat"], "no_start" if r["gamey"] else "not_game")] += 1
        elif t >= r["start"]:
            c[(r["cat"], "in_play")] += 1
        else:
            c[(r["cat"], "pre")] += 1
for k, v in sorted(c.items()):
    print(k, v)
m = collections.defaultdict(collections.Counter)
for r in rows:
    if r["cat"] != "sports": continue
    m[r["month"]]["rows"] += 1
    m[r["month"]]["gamey"] += r["gamey"]
    m[r["month"]]["gamey_no_gst"] += bool(r["gamey"] and not r["gst"])
    m[r["month"]]["ref=gst"] += "gameStartTime" in r["ref_src"]
    m[r["month"]]["ref=closed_only"] += r["ref_src"] == ["closedTime"]
    for h in (1, 6, 24, 72, 168):
        if r["start"] and r["ref"] - h * 3600 >= r["start"]:
            m[r["month"]][f"inplay_h{h}"] += 1
for k in sorted(m):
    print(k, dict(m[k]))
