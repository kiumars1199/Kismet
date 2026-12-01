"""model-audit 9.1: Gamma market + event status for every ledger/control market id. Usage: fetch_meta.py W (reads W/live/*.jsonl, writes W/live/meta.json)"""
import json, sys, time, requests
S = sys.argv[1]
ids = []
for fn in ("ledger.jsonl", "control.jsonl"):
    for l in open(f"{S}/live/{fn}"):
        e = json.loads(l)
        if e.get("venue") == "us":
            continue
        ids.append(e["id"])
ids = sorted(set(ids))
out = {}
try:
    out = json.load(open(f"{S}/live/meta.json"))
except FileNotFoundError:
    pass
todo = [i for i in ids if i not in out]
print(len(ids), "todo", len(todo), flush=True)
KEEP_M = ["id", "question", "startDate", "endDate", "gameStartTime", "closedTime", "active", "closed",
          "acceptingOrders", "sportsMarketType", "umaResolutionStatus", "outcomePrices"]
KEEP_E = ["id", "startTime", "startDate", "endDate", "closedTime", "live", "ended", "period", "score", "elapsed",
          "finishedTimestamp", "gameId", "eventDate", "title"]
for i in range(0, len(todo), 40):
    chunk = todo[i:i + 40]
    for closed in ("true", "false"):
        r = None
        for t in range(5):
            r = requests.get("https://gamma-api.polymarket.com/markets",
                             params=[("id", x) for x in chunk] + [("closed", closed), ("limit", 100)], timeout=60)
            if r.status_code == 200:
                break
            time.sleep(2 ** t)
        for m in r.json():
            ev = (m.get("events") or [{}])[0]
            out[m["id"]] = dict({k: m.get(k) for k in KEEP_M}, event={k: ev.get(k) for k in KEEP_E})
    if i % 800 == 0:
        print(i, len(out), flush=True)
        json.dump(out, open(f"{S}/live/meta.json", "w"))
json.dump(out, open(f"{S}/live/meta.json", "w"))
print("done", len(out), "missing", len(set(ids) - set(out)))
