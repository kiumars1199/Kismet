"""Historical test of the crypto shadow estimator (T-mdl2b; engine/est_crypto.py), against the market price.

For resolved Polymarket crypto price ladders ("price of X above/below/between ... on <date>", daily, Binance close
at noon ET), at 1/6/24/72 h before expiry:
  mid   last CLOB history point (fidelity 1 min) at or before t0, at most 90 min old. This is the book midpoint;
        no asks exist for the past (the book log starts with T-mdl2a).
  spot  close of the Coinbase 1-minute candle that ENDS at or before t0 (candle time = bucket start, so the candle
        starting at floor(t0/60)*60 - 60).
  vol   168 hourly Coinbase candles that closed before t0, annualized (engine.est_crypto.realized_vol). Fixed before
        any outcome was looked at.
Then Brier / log loss of the estimator vs the mid on the same rows, the paired Brier difference with a 90% cluster
bootstrap (cluster = expiry date across assets), and simulated picks at mid + a half-spread (the pinned segment's
mean, else 1c) + fee, t clustered by expiry date.

Subsets: `all` (mid 5-95c), `buyable` (also: neg-risk ladders whose sibling Yes mids sum to <= 1.15 at t0), and
`pinned` (buyable rows in config/demo.json tradable.segments).

usage: python3 scripts/model-audit/crypto_hist.py REPO W [--start 2026-09-15] [--end 2026-11-30] [--threads 6]
Raw fetches are cached under W/crypto_cache, rows go to W/crypto_rows.jsonl.
"""
import argparse
import concurrent.futures as cf
import datetime
import hashlib
import json
import os
import sys
import time

import numpy as np
import requests

ap = argparse.ArgumentParser()
ap.add_argument("repo")
ap.add_argument("w")
ap.add_argument("--start", default="2026-09-15")
ap.add_argument("--end", default="2026-11-30")
ap.add_argument("--threads", type=int, default=6)
ap.add_argument("--tags", default="bitcoin,ethereum,solana,xrp")  # slug prefixes
A = ap.parse_args()
sys.path.insert(0, A.repo)
from engine import est_crypto, shadow  # noqa: E402
from engine.dataset import market_type  # noqa: E402
from pipeline.common import classify, parse_ts, taker_fee  # noqa: E402

G = "https://gamma-api.polymarket.com"
CLOB = "https://clob.polymarket.com"
CB = "https://api.exchange.coinbase.com"
HS = (1, 6, 24, 72)
CACHE = os.path.join(A.w, "crypto_cache")
os.makedirs(CACHE, exist_ok=True)
SEG = json.load(open(os.path.join(A.repo, "config", "demo.json")))["tradable"]["segments"]
S = requests.Session()


def get(url, params, tries=6):
    key = hashlib.sha1((url + json.dumps(params, sort_keys=True)).encode()).hexdigest()
    p = os.path.join(CACHE, key + ".json")
    if os.path.exists(p):
        return json.load(open(p))
    for i in range(tries):
        try:
            r = S.get(url, params=params, timeout=60)
            if r.status_code == 200:
                d = r.json()
                json.dump(d, open(p, "w"))
                return d
            if r.status_code in (429, 500, 502, 503, 504):
                time.sleep(1.5 * 2 ** i)
                continue
            raise RuntimeError(f"{r.status_code} {url} {r.text[:120]}")
        except (requests.ConnectionError, requests.Timeout):
            time.sleep(2 ** i)
    raise RuntimeError(f"gave up {url}")


def iso(ts):
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# 1. resolved ladders
markets = []
# Gamma caps offset paging (hourly Up-or-Down events flood the tags), so the daily ladders are fetched by slug:
# <asset>-above-on-<month>-<day>[-<year>] and <asset>-price-on-<month>-<day>[-<year>]
day0 = datetime.date.fromisoformat(A.start)
days = [day0 + datetime.timedelta(d) for d in range((datetime.date.fromisoformat(A.end) - day0).days + 1)]


def ladder_events(tag, d):
    out = []
    mon = d.strftime("%B").lower()
    for kind in ("above", "price"):
        for slug in (f"{tag}-{kind}-on-{mon}-{d.day}-{d.year}", f"{tag}-{kind}-on-{mon}-{d.day}"):
            evs = get(f"{G}/events", dict(slug=slug))
            if evs:
                out += evs
                break
    return out


jobs = [(tag, d) for tag in A.tags.split(",") for d in days]
with cf.ThreadPoolExecutor(A.threads) as ex:
    found = list(ex.map(lambda td: ladder_events(*td), jobs))
for evs in found:
    for e in evs:
        t = (e.get("title") or "").lower()
        if not ((" above " in t and " on " in t) or " price on " in t):
            continue
        tags = [x.get("slug") for x in e.get("tags") or [] if x.get("slug")]
        cat, niche = classify(tags)
        for m in e.get("markets") or []:
            spec, why = est_crypto.parse(m.get("question"), m.get("description"), parse_ts(m.get("endDate")))
            try:
                op = [float(x) for x in json.loads(m.get("outcomePrices") or "[]")]
                toks = json.loads(m.get("clobTokenIds") or "[]")
            except ValueError:
                continue
            if spec is None or len(op) != 2 or sorted(op) != [0.0, 1.0] or len(toks) != 2:
                continue
            markets.append(dict(id=str(m["id"]), q=m["question"], ev=str(e["id"]), spec=spec, y=int(op[0] == 1.0),
                                tok=toks[0], cat=cat, niche=niche, nr=bool(m.get("negRisk")),
                                mt=market_type(cat, None, m.get("negRisk"))))
seen = {}
for m in markets:
    seen.setdefault(m["id"], m)
markets = list(seen.values())
print(f"resolved ladder markets: {len(markets)} in {len({m['ev'] for m in markets})} events", flush=True)


# 2. mids at each horizon
def mids(m):
    exp = int(m["spec"]["expiry"])
    h = get(f"{CLOB}/prices-history", dict(market=m["tok"], startTs=exp - 73 * 3600 - 5400, endTs=exp - 3600,
                                           fidelity=1)).get("history") or []
    out = {}
    for hh in HS:
        t0 = exp - hh * 3600
        pts = [x for x in h if t0 - 5400 <= x["t"] <= t0]
        if pts:
            out[hh] = float(max(pts, key=lambda x: x["t"])["p"])
    return m["id"], out


with cf.ThreadPoolExecutor(A.threads) as ex:
    M = dict(ex.map(mids, markets))
print("mids fetched", flush=True)

# 3. Coinbase: hourly series per asset (vol), 1-minute candle per t0 (spot)
lo = min(m["spec"]["expiry"] for m in markets) - 80 * 3600 - 170 * 3600
hi = max(m["spec"]["expiry"] for m in markets)
hourly = {}
for sym in sorted({m["spec"]["sym"] for m in markets}):
    rows = {}
    t = int(lo // 3600) * 3600
    while t < hi:
        for x in get(f"{CB}/products/{sym}-USD/candles", dict(granularity=3600, start=iso(t), end=iso(t + 299 * 3600))):
            rows[int(x[0])] = float(x[4])
        t += 300 * 3600
    hourly[sym] = rows


def spot_at(sym, t0):
    start = int(t0 // 60) * 60 - 60  # this candle closes at floor(t0 / 60) * 60 <= t0
    c = get(f"{CB}/products/{sym}-USD/candles", dict(granularity=60, start=iso(start - 240), end=iso(start)))
    c = [x for x in c if x[0] <= start]
    return float(max(c, key=lambda x: x[0])[4]) if c else None


def vol_at(sym, t0):
    end = int(t0 // 3600) * 3600 - 3600  # last hourly candle start whose close (end + 3600) <= t0
    closes = [hourly[sym][t] for t in range(end - 168 * 3600, end + 1, 3600) if t in hourly[sym]]
    return est_crypto.realized_vol(closes) if len(closes) >= 150 else None


need = sorted({(m["spec"]["sym"], int(m["spec"]["expiry"] - hh * 3600)) for m in markets for hh in M[m["id"]]})
with cf.ThreadPoolExecutor(3) as ex:
    SP = dict(zip(need, ex.map(lambda st: spot_at(*st), need)))
print(f"spots fetched: {len(SP)}", flush=True)

# 4. rows
ysum = {}
for m in markets:
    for hh, p in M[m["id"]].items():
        if m["nr"]:
            ysum[(m["ev"], hh)] = ysum.get((m["ev"], hh), 0.0) + p
rows = []
for m in markets:
    for hh, mid in M[m["id"]].items():
        t0 = m["spec"]["expiry"] - hh * 3600
        s, v = SP.get((m["spec"]["sym"], int(t0))), vol_at(m["spec"]["sym"], t0)
        if s is None or v is None:
            continue
        p = est_crypto.prob(m["spec"], s, v, t0)
        seg = f"{m['niche']}|{m['mt']}|{hh}"
        rows.append(dict(id=m["id"], ev=m["ev"], h=hh, sym=m["spec"]["sym"], kind=m["spec"]["kind"], mid=mid,
                         p=round(p, 5), y=m["y"], spot=s, sigma=round(v, 4), seg=seg, pinned=seg in SEG,
                         half=SEG.get(seg, 0.01), ysum=round(ysum.get((m["ev"], hh), 0), 3) if m["nr"] else None,
                         cluster=est_crypto.cluster(m["spec"]), cat=m["cat"], q=m["q"]))
with open(os.path.join(A.w, "crypto_rows.jsonl"), "w") as f:
    for r in rows:
        f.write(json.dumps(r) + "\n")


# 5. report
def calib(rs):
    return shadow.calibration([dict(result="won" if r["y"] else "lost", p=r["p"], mid=r["mid"], cluster=r["cluster"],
                                    id=r["id"]) for r in rs])


def picks(rs):
    out = []
    for r in rs:
        for side in (0, 1):
            q = r["p"] if side == 0 else 1 - r["p"]
            m = r["mid"] if side == 0 else 1 - r["mid"]
            ask = min(0.999, m + r["half"])
            fee = taker_fee(r["cat"], ask)
            if q - ask - fee >= 0.02:
                won = r["y"] == (1 if side == 0 else 0)
                out.append(dict(edge=q - ask - fee, pnl=won - ask - fee, cluster=r["cluster"], won=won, ask=ask))
    return out


def pick_stats(ps):
    res = {}
    for lo_, hi_, b in shadow.BANDS + [(0.02, 9, "all")]:
        g = [x for x in ps if lo_ <= x["edge"] < hi_]
        if g:
            res[b] = dict(n=len(g), clusters=len({x["cluster"] for x in g}),
                          pred=round(100 * float(np.mean([x["edge"] for x in g])), 2),
                          won=round(float(np.mean([x["won"] for x in g])), 3),
                          ask=round(float(np.mean([x["ask"] for x in g])), 3),
                          real=round(100 * float(np.mean([x["pnl"] for x in g])), 2),
                          t=round(shadow.clustered_t([x["pnl"] for x in g], [x["cluster"] for x in g]), 2))
    return res


rng = [r for r in rows if 0.05 <= r["mid"] <= 0.95]
buy = [r for r in rng if r["ysum"] is None or r["ysum"] <= 1.15]
pin = [r for r in buy if r["pinned"]]
report = {}
for name, rs in (("all", rng), ("buyable", buy), ("pinned", pin)):
    report[name] = dict(n=len(rs), calibration=calib(rs), picks=pick_stats(picks(rs)),
                        by_h={hh: calib([r for r in rs if r["h"] == hh]) for hh in HS},
                        by_kind={k: calib([r for r in rs if r["kind"] == k]) for k in ("above", "below", "between")})
json.dump(report, open(os.path.join(A.w, "crypto_report.json"), "w"), indent=1)
print(json.dumps({k: dict(n=v["n"], calibration=v["calibration"], picks=v["picks"]) for k, v in report.items()},
                 indent=1))
for k in ("buyable",):
    print("by horizon (buyable):")
    for hh, c in report[k]["by_h"].items():
        print(" ", hh, c)
    print("by kind (buyable):")
    for kk, c in report[k]["by_kind"].items():
        print(" ", kk, c)
