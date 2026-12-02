"""Open markets right now: how many are in progress (event live/ended or start passed) and would still pass the
scan's horizon filter (min(endDate, gameStartTime) >= now + 0.5 h)?"""
import json, sys, time, collections
REPO = sys.argv[1]
sys.path.insert(0, REPO + "/pipeline")
from common import GAMMA, SAMPLE_TAGS, classify, http, parse_ts  # noqa
now = time.time()
seen = set()
c = collections.Counter()
ex = []
for tag in SAMPLE_TAGS:
    for off in range(0, 300, 100):
        evs = http("GET", f"{GAMMA}/events", params=dict(limit=100, offset=off, closed="false", active="true",
                                                         order="volume", ascending="false", tag_slug=tag))
        for e in evs:
            for m in e.get("markets") or []:
                if m.get("id") in seen or m.get("closed") or not m.get("acceptingOrders"):
                    continue
                seen.add(m["id"])
                gst, est = parse_ts(m.get("gameStartTime")), parse_ts(e.get("startTime"))
                gamey = bool(gst or e.get("gameId") or m.get("sportsMarketType"))
                start = gst or (est if gamey else None)
                ip = bool(e.get("live")) or bool(e.get("ended")) or (start is not None and start <= now)
                refs = [r for r in (parse_ts(m.get("endDate")), gst) if r]
                passes = bool(refs) and (min(refs) - now) / 3600 >= 0.5
                c[(ip, passes)] += 1
                if ip and passes:
                    ex.append((e.get("title"), m.get("question"), "live=%s ended=%s period=%s score=%s" % (e.get("live"), e.get("ended"), e.get("period"), e.get("score")), tag, e.get("startTime"), m.get("gameStartTime"), m.get("endDate")))
        if len(evs) < 100:
            break
print("(in_progress, passes_horizon) ->", dict(c))
g = collections.Counter((x[0], x[2], x[3], x[4], x[5], x[6]) for x in ex)
for k, v in g.items():
    print(v, k)
