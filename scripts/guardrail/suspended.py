"""model-audit 9.1: ledger bets on games Gamma now marks suspended or postponed (period SUS/POST/PPD/CAN/ABD).
Gamma rewrites gameStartTime to the rescheduled date, so these read as pre-game. Compare the flag time with the
original date in the event slug (…-YYYY-MM-DD). Usage: suspended.py W   (needs W/live/meta.json from fetch_meta.py)"""
import json
import re
import sys
import time

import requests

W = sys.argv[1]
META = json.load(open(f"{W}/live/meta.json"))
L = [json.loads(x) for x in open(f"{W}/live/ledger.jsonl")]
STOP = ("SUS", "POST", "PPD", "CAN", "ABD")
ids = sorted({r["id"] for r in L if (META.get(r["id"]) or {}).get("event", {}).get("period") in STOP})
ev = {}
for i in range(0, len(ids), 40):
    for closed in ("false", "true"):
        d = requests.get("https://gamma-api.polymarket.com/markets",
                         params=[("id", x) for x in ids[i:i + 40]] + [("closed", closed), ("limit", 100)], timeout=60).json()
        for m in d:
            ev[m["id"]] = m["events"][0]
by = {}
for r in L:
    if r["id"] not in ev:
        continue
    e = ev[r["id"]]
    by.setdefault(e["id"], dict(e=e, rows=[]))["rows"].append(r)
for k, v in by.items():
    e = v["e"]
    m = re.search(r"(\d{4}-\d{2}-\d{2})", e.get("slug") or "")
    fl = sorted({time.strftime("%m-%d %H:%M", time.gmtime(r["flagged_at"])) for r in v["rows"]})
    graded = [r for r in v["rows"] if r.get("result") in ("won", "lost")]
    print(f"{e.get('title')} | slug date {m.group(1) if m else None} | now start {e.get('startTime')} | "
          f"period {e.get('period')} score {e.get('score')} | rows {len(v['rows'])} graded {len(graded)} | flagged {fl}")
