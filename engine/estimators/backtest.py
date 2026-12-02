"""Honest backtest of the crypto and weather estimators: fair vs REAL buy prices, walk-forward, last 25% held out.

Input rows come from engine.estimators.build (one per market side and decision time, with the real price paid).
Rules:
  * edge = fair - price - that market's own fee (engine.fair.contract.edge on a BuyPrice); a pick needs edge >= 2 pts;
  * one pick per market side: the earliest decision time whose edge qualifies (what a flag would have done);
  * time split per topic: the last 25% of the buy-time span is out-of-sample; nothing is chosen or fitted on it.
    A 7-day embargo separates fitting data from every test row (rows in the 7 days before the cut count in neither set);
  * crypto has no fitted parameters; the only choice (lognormal vs Student-t5) is made on development log loss;
  * weather's error model is refit per calendar month on forecast/observed pairs whose day ended >= 7 days before the
    block (walk-forward), and frozen at the cut for the held-out part;
  * segments: topic x payout range x edge size. t is clustered by event (engine.backtest.clustered_t).
GATE 1 per segment: >= 100 out-of-sample picks, t >= 2, positive mean.
"""
from __future__ import annotations

import datetime
import json
import math
import os
import sys
from collections import defaultdict

import numpy as np

from engine.backtest import clustered_t
from engine.estimators import weather as W
from engine.fair.contract import BuyPrice, edge

EMBARGO_S = 7 * 86400
HOLDOUT = 0.25
MIN_EDGE = 0.02
PAYOUTS = [("1.1-1.5x", 1.1, 1.5), ("1.5-3x", 1.5, 3.0), ("3-5x", 3.0, 5.0), ("5x+", 5.0, math.inf)]
EDGES = [("2-5", 2.0, 5.0), ("5-10", 5.0, 10.0), ("10+", 10.0, math.inf)]
GATE = dict(min_picks=100, min_t=2.0)
MIN_TRAIN_PAIRS = 150


def buy_of(r) -> BuyPrice:
    return BuyPrice(venue=r["venue"], market_id=r["market_id"], token=r["side"], ts=int(r["buy_ts"]), price=r["price"],
                    fee=r["fee"], size=r.get("size"), kind=r["kind"])


def payout_of(r) -> float:
    return 1.0 / (r["price"] + r["fee"])


def load_rows(paths):
    seen, rows = set(), []
    for p in paths:
        with open(p) as f:
            for line in f:
                r = json.loads(line)
                k = (r["market_id"], r["side"], r["h"])
                if k not in seen:
                    seen.add(k)
                    rows.append(r)
    return rows


def split(rows, holdout=HOLDOUT):
    """-> (cut_ts, dev rows, oos rows). Dev excludes the 7-day embargo before the cut."""
    ts = [r["buy_ts"] for r in rows]
    lo, hi = min(ts), max(ts)
    cut = lo + (1 - holdout) * (hi - lo)
    dev = [r for r in rows if r["buy_ts"] < cut - EMBARGO_S]
    oos = [r for r in rows if r["buy_ts"] >= cut]
    return cut, dev, oos


# ---- fair per row ----

def crypto_fair(rows, method):
    for r in rows:
        r["fair_p"] = r["fair"][method]


def logloss(rows, key="fair_p"):
    eps = 1e-6
    s = 0.0
    for r in rows:
        p = min(1 - eps, max(eps, r[key]))
        s += -math.log(p if r["won"] else 1 - p)
    return s / max(1, len(rows))


def brier(rows, key="fair_p"):
    return sum((r[key] - (1.0 if r["won"] else 0.0)) ** 2 for r in rows) / max(1, len(rows))


def pairs_of(rows, extra=()):
    """Unique (station, lead_h, forecast, observed, resolved_ts) from weather rows plus price-free training pairs
    (build.py `pairs`), one per station, day and cycle."""
    seen, out = set(), []
    for r in list(rows) + list(extra):
        k = (r["station"], r["day"], r["issued"])
        if k not in seen:
            seen.add(k)
            out.append((r["station"], r["lead_h"], r["forecast"], r["obs"], r["obs_ts"]))
    return out


def weather_fair(rows, model, key="fair_p"):
    for r in rows:
        spec = dict(lo=-W.INF if r["lo"] is None else r["lo"], hi=W.INF if r["hi"] is None else r["hi"])
        bias, s = model.params(r["station"], r["lead_h"])
        p = W.bucket_prob(r["forecast"] + bias, s, spec["lo"], spec["hi"])
        r[key] = p if r["side"] == "yes" else 1 - p


def weather_walk_forward(all_rows, dev, oos, cut, extra_pairs=()):
    """Assign fair_p to dev rows (monthly walk-forward fits) and oos rows (one frozen fit at the cut). Returns the dev
    rows that had enough training pairs, and the frozen model."""
    pairs = pairs_of(all_rows, extra_pairs)
    out = []
    months = defaultdict(list)
    for r in dev:
        d = datetime.datetime.fromtimestamp(r["buy_ts"], datetime.timezone.utc)
        months[(d.year, d.month)].append(r)
    for (y, m), rs in sorted(months.items()):
        start = int(datetime.datetime(y, m, 1, tzinfo=datetime.timezone.utc).timestamp())
        train = [(st, lead, f, o) for st, lead, f, o, t in pairs if t <= start - EMBARGO_S]
        if len(train) < MIN_TRAIN_PAIRS:
            continue
        weather_fair(rs, W.ErrorModel().fit(train))
        out.extend(rs)
    frozen = W.ErrorModel().fit([(st, lead, f, o) for st, lead, f, o, t in pairs if t <= cut - EMBARGO_S])
    weather_fair(oos, frozen)
    return out, frozen


# ---- picks and stats ----

def picks_of(rows, min_edge=MIN_EDGE):
    """Earliest qualifying decision time per (market, side)."""
    by = defaultdict(list)
    for r in rows:
        by[(r["market_id"], r["side"])].append(r)
    out = []
    for rs in by.values():
        for r in sorted(rs, key=lambda x: x["buy_ts"]):
            e = edge(r["fair_p"], buy_of(r))
            if e >= min_edge:
                out.append(dict(r, edge=e, payout=payout_of(r)))
                break
    return out


def stats(picks):
    n = len(picks)
    if not n:
        return dict(picks=0)
    pnl = np.array([(1.0 if p["won"] else 0.0) - p["price"] - p["fee"] for p in picks])
    ev = {}
    idx = np.array([ev.setdefault(p["event"], len(ev)) for p in picks])
    return dict(picks=n, events=len(ev), pts_per_bet=round(float(pnl.mean() * 100), 2),
                win_rate=round(float(np.mean([p["won"] for p in picks])), 4),
                avg_price=round(float(np.mean([p["price"] for p in picks])), 4),
                avg_pred_edge_pts=round(float(np.mean([p["edge"] for p in picks]) * 100), 2),
                t=round(clustered_t(pnl, idx), 2))


def in_band(p, pay, edg):
    return pay[1] <= p["payout"] < pay[2] and edg[1] <= p["edge"] * 100 < edg[2]


def cells(picks):
    out = {}
    for pay in PAYOUTS:
        for edg in EDGES:
            out[f"{pay[0]} | edge {edg[0]}"] = stats([p for p in picks if in_band(p, pay, edg)])
    return out


def gate1(cell):
    ok = cell.get("picks", 0) >= GATE["min_picks"] and cell.get("t", 0) >= GATE["min_t"] and cell.get("pts_per_bet", 0) > 0
    return bool(ok)


def run_topic(name, rows, method_choices=None, extra_pairs=()):
    """-> report dict for one topic (rows: build.py rows of that topic)."""
    cut, dev, oos = split(rows)
    rep = dict(rows=len(rows), cut_ts=int(cut), cut=_d(cut), span=[_d(min(r["buy_ts"] for r in rows)), _d(max(r["buy_ts"] for r in rows))],
               dev_rows=len(dev), oos_rows=len(oos))
    if name == "crypto":
        ll = {}
        for m in (method_choices or ["lognormal", "student-t5"]):
            crypto_fair(dev, m)
            ll[m] = logloss(dev)
        chosen = min(ll, key=ll.get)
        rep["method"] = dict(dev_log_loss={k: round(v, 5) for k, v in ll.items()}, chosen=chosen)
        crypto_fair(dev, chosen)
        crypto_fair(oos, chosen)
        dev_used, oos_used = dev, oos
        rep["other_method_oos"] = {}
        for m in ll:
            if m != chosen:
                crypto_fair(oos, m)
                rep["other_method_oos"][m] = stats(picks_of(oos))
        crypto_fair(oos, chosen)
    else:
        dev_used, frozen = weather_walk_forward(rows, dev, oos, cut, extra_pairs)
        oos_used = oos
        rep["error_model"] = dict(pairs_fit=frozen.n, pooled_bias=round(frozen.pooled_bias, 2), pooled_spread=round(frozen.pooled_spread, 2),
                                  spread_by_lead_bucket={str(k): round(v, 2) for k, v in sorted(frozen.spread.items())},
                                  bias_by_station={k: round(v, 2) for k, v in sorted(frozen.bias.items())})
    for label, rs in (("in_sample", dev_used), ("out_of_sample", oos_used)):
        pk = picks_of(rs)
        rep[label] = dict(rows=len(rs), all=stats(pk), cells=cells(pk),
                          brier_fair=round(brier(rs), 5) if rs else None,
                          brier_price=round(sum((r["price"] - (1.0 if r["won"] else 0.0)) ** 2 for r in rs) / max(1, len(rs)), 5),
                          log_loss_fair=round(logloss(rs), 5) if rs else None)
    rep["gate1"] = {k: gate1(v) for k, v in rep["out_of_sample"]["cells"].items()}
    return rep


def _d(ts):
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%d")


def run_all(rows_by_topic, extra_pairs=()):
    topics = {name: run_topic(name, rows, extra_pairs=extra_pairs) for name, rows in rows_by_topic.items() if rows}
    n_cells = len(PAYOUTS) * len(EDGES) * len(topics)
    passing = [(t, k) for t, rep in topics.items() for k, ok in rep["gate1"].items() if ok]
    return dict(generated=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                rules=dict(min_edge_pts=MIN_EDGE * 100, embargo_days=7, holdout_fraction=HOLDOUT, gate1=GATE,
                           payout_bands=[p[0] for p in PAYOUTS], edge_bands=[e[0] for e in EDGES]),
                cells_tested=n_cells, expected_false_passes=round(n_cells * 0.023, 2), gate1_passing=passing, topics=topics)


def markdown(report) -> str:
    out = []
    for name, rep in report["topics"].items():
        out.append(f"### {name}\n")
        out.append(f"Span {rep['span'][0]} to {rep['span'][1]}; held out from {rep['cut']} (7-day embargo before it). "
                   f"Rows: {rep['dev_rows']} development, {rep['oos_rows']} held out.\n")
        for label, title in (("in_sample", "In-sample (walk-forward development)"), ("out_of_sample", "Out-of-sample (held out)")):
            blk = rep[label]
            a = blk["all"]
            out.append(f"**{title}.** All picks: {a.get('picks', 0)} picks, {a.get('events', 0)} events, "
                       f"{a.get('pts_per_bet', 'n/a')} pts per bet, t {a.get('t', 'n/a')}. "
                       f"Brier of fair {blk['brier_fair']} vs of the price {blk['brier_price']}.\n")
            out.append("| Payout | Edge (pts) | Picks | Events | Pts per bet | Win rate | t | Gate 1 |")
            out.append("|---|---|---|---|---|---|---|---|")
            for k, c in blk["cells"].items():
                pay, edg = k.split(" | edge ")
                if not c.get("picks"):
                    continue
                g = ("PASS" if rep["gate1"].get(k) else "no") if label == "out_of_sample" else ""
                out.append(f"| {pay} | {edg} | {c['picks']} | {c['events']} | {c['pts_per_bet']} | {c['win_rate']} | {c['t']} | {g} |")
            out.append("")
    return "\n".join(out)


def main(argv):
    root = os.environ.get("KISMET_DATA_DIR", "data")
    est = os.path.join(root, "estimators")
    files = sorted(os.listdir(est))
    rows_by = {
        "crypto": load_rows([os.path.join(est, f) for f in files if f.startswith("crypto_") and f.endswith("_rows.jsonl")]),
        "weather": load_rows([os.path.join(est, f) for f in files if f == "weather_rows.jsonl"]),
    }
    pp = os.path.join(est, "weather_pairs.jsonl")
    extra = [json.loads(l) for l in open(pp)] if os.path.exists(pp) else []
    rep = run_all(rows_by, extra)
    out = argv[0] if argv else "output/estimator_backtest.json"
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    with open(out, "w") as f:
        json.dump(rep, f, indent=1)
    print(markdown(rep))
    print("Gate 1 passing:", rep["gate1_passing"], "cells tested:", rep["cells_tested"])


if __name__ == "__main__":
    main(sys.argv[1:])
