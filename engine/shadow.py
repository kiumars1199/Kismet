"""Shadow ledger (T-mdl2b): hidden estimators make picks that are logged and graded like the live ledger, and are never
shown. Nothing here touches markets.json, flags.json, tiers, top.json or the web app; the scan only calls run().

Estimators (`est`):
  model     the production model's raw picks: every side whose model edge at the ask, after fee, is >= min_edge.
            The summary also scores `model_shrunk`: the same rows with q' = mid + k(band)*(q - mid) (k pinned in config
            `shadow.shrink_k`, from docs/launch/model-audit.md §5), kept only where q' still clears min_edge. Logging
            the raw superset keeps the record accruing even when k makes almost nothing pass.
  crypto    engine/est_crypto.py: lognormal close-above/below/between from spot and 7-day realized vol.
  (weather  T-mdl2c)

Files:
  output/shadow_ledger.jsonl   picks: the first time an estimator picks a market side. Same fields as ledger.jsonl
                               (ask, fee, win_prob, edge, token, event_id, result/pnl once graded) plus est, mid,
                               cluster, band. Small; never read by the web app.
  output/shadow_summary.json   per estimator: picks by predicted-edge band (2-5/5-10/10-15/15+) at the ask, with
                               t clustered by `cluster`, by category, and calibration (Brier and log loss of the
                               estimator vs the market mid on every graded estimate), and the graduation checks.
  data/shadow/estimates.jsonl  every estimate (crypto, weather), once per market and horizon (1/6/24/72/168 h),
                               for calibration. Graded alongside; on the volume, never uploaded.

Clusters: crypto = expiry date (all assets and strikes for one day share a price path); model = event id.
In-progress markets are skipped (in_progress); see TODO there.
"""
import json
import math
import os
import time

import numpy as np

from pipeline.common import jl_read, jl_write, parse_ts, taker_fee
from .jsonio import dump_atomic

BANDS = [(0.02, 0.05, "2-5"), (0.05, 0.10, "5-10"), (0.10, 0.15, "10-15"), (0.15, 9.0, "15+")]
HORIZONS = (1, 6, 24, 72, 168)
DEFAULT_K = {"2-5": 0.44, "5-10": 0.14, "10-15": 0.0, "15+": 0.0}   # model-audit.md §5, pre-holdout fit
PRICE_RANGE = (0.03, 0.97)
GRADUATE = dict(min_picks=200, min_days=21, min_t=2.0)


def band(edge):
    return next((b for lo, hi, b in BANDS if lo <= edge < hi), None)


def _ledger(cfg):
    return cfg.path("output", "shadow_ledger.jsonl")


def _estimates(cfg):
    d = os.path.join(os.path.dirname(cfg.path("data", "x")), "shadow")
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "estimates.jsonl")


def in_progress(m, now):
    """True once the event has started or the market has closed: a pre-game estimate against an in-game price is a
    fake edge (docs/launch/decisions.md, Dec 1).
    TODO(T-grd1): call engine.guardrail.is_in_progress once it is on final, so the shadow and live paths agree."""
    for k in ("gameStartTime", "eventStartTime", "endDate"):
        ts = parse_ts(m.get(k))
        if ts is not None and ts <= now:
            return True
    return False


def nearest_h(hours):
    if hours < 0.5 or hours > 240:
        return None
    return min(HORIZONS, key=lambda h: abs(math.log(hours) - math.log(h)))


def side_quotes(cat, bid, ask):
    """[(side_index, price to buy, fee)] from side 0's best bid/ask."""
    out = []
    for side, price in ((0, ask), (1, 1 - bid)):
        out.append((side, round(price, 4), round(taker_fee(cat, price), 4)))
    return out


def picks_from(est, p0, m, e, cat, niche, bid, ask, now, cluster, min_edge, extra=None):
    """Pick rows for every side of one market where the estimate clears min_edge at the ask after fee."""
    toks = _json(m.get("clobTokenIds"))
    outs = _json(m.get("outcomes"))
    mid0 = (bid + ask) / 2
    rows = []
    for side, price, fee in side_quotes(cat, bid, ask):
        p = p0 if side == 0 else 1 - p0
        edge = p - price - fee
        if edge < min_edge or not PRICE_RANGE[0] <= price <= PRICE_RANGE[1]:
            continue
        refs = [r for r in (parse_ts(m.get(k)) for k in ("endDate", "gameStartTime")) if r]
        rows.append(dict(
            est=est, id=str(m["id"]), side_index=side, outcome=outs[side] if len(outs) == 2 else None,
            question=m.get("question"), category=cat, niche=niche, ask=price, fee=fee,
            mid=round(mid0 if side == 0 else 1 - mid0, 4), win_prob=round(p, 4), edge=round(edge, 4),
            band=band(edge), flagged_at=int(now), closes_at=int(min(refs)) if refs else None,
            token=toks[side] if len(toks) == 2 else None, event_id=e.get("id"), cluster=cluster,
            **(extra or {})))
    return rows


def run(cfg, opened, rows, now, log=print, estimators=None):
    """Called once per scan with the scan's raw Gamma list `opened` [(event, market, cat, niche, tags)] and its scored
    `rows`. Writes only the shadow files. Never raises."""
    o = cfg.get("shadow")
    if not o:
        return 0
    try:
        return _run(cfg, o if isinstance(o, dict) else {}, opened, rows, now, log, estimators)
    except Exception as err:  # noqa: BLE001  the shadow must never fail the scan
        log(f"shadow: skipped ({type(err).__name__}: {err})")
        return 0


def _quote(m):
    try:
        b, a = float(m.get("bestBid")), float(m.get("bestAsk"))
    except (TypeError, ValueError):
        return None
    return (b, a) if 0 < b < a < 1 else None


def _run(cfg, o, opened, rows, now, log, estimators):
    min_edge = o.get("min_edge", cfg.flag_min_edge or 0.02)
    live = [(e, m, cat, niche) for e, m, cat, niche, *_ in opened
            if not m.get("closed") and not in_progress(m, now) and _quote(m)]
    by_id = {str(m["id"]): (e, m, cat, niche) for e, m, cat, niche in live}
    picks, ests = [], []
    # (c) the production model, raw; shrunk at summary time
    for r in rows:
        if r.get("venue") == "us" or str(r["id"]) not in by_id:
            continue
        e, m, cat, niche = by_id[str(r["id"])]
        bid, ask = _quote(m)
        side0 = next((s for s in r.get("sides") or [] if s["side_index"] == 0), None)
        side1 = next((s for s in r.get("sides") or [] if s["side_index"] == 1), None)
        if side0 is None and side1 is None:
            continue
        p0 = side0["win_prob"] if side0 else 1 - side1["win_prob"]
        picks += picks_from("model", p0, m, e, cat, niche, bid, ask, now, f"ev:{e.get('id')}", min_edge,
                            extra=dict(model_level=(side0 or side1).get("model_level")))
    # (a) crypto
    est_fns = estimators if estimators is not None else {"crypto": _crypto}
    for name, fn in est_fns.items():
        got, skipped = fn([x for x in live], now, log)
        log(f"shadow {name}: {len(got)} estimates; skipped {skipped}")
        for g in got:
            e, m, cat, niche = by_id[g["id"]]
            bid, ask = _quote(m)
            extra = {k: g[k] for k in ("spot", "sigma", "src", "info") if k in g}
            picks += picks_from(name, g["p"], m, e, cat, niche, bid, ask, now, g["cluster"], min_edge, extra)
            ests.append((name, g, e, m, cat, niche, bid, ask))
    n = _append_picks(cfg, picks)
    k = _append_estimates(cfg, ests, now)
    log(f"shadow: {n} new picks, {k} new estimates")
    return n


def _crypto(live, now, log):
    from . import est_crypto
    return est_crypto.estimate(live, now, log=log)


def _append_picks(cfg, picks):
    p = _ledger(cfg)
    have = {(x["est"], x["id"], x["side_index"]) for x in jl_read(p)}
    new = []
    for r in picks:
        k = (r["est"], r["id"], r["side_index"])
        if k not in have:
            have.add(k)
            new.append(r)
    jl_write(p, new)
    return len(new)


def _append_estimates(cfg, ests, now):
    p = _estimates(cfg)
    have = {(x["est"], x["id"], x["h"]) for x in jl_read(p)}
    new = []
    for name, g, e, m, cat, niche, bid, ask in ests:
        refs = [r for r in (parse_ts(m.get(k)) for k in ("endDate", "gameStartTime")) if r]
        if not refs:
            continue
        h = nearest_h((min(refs) - now) / 3600)
        if h is None or (name, g["id"], h) in have:
            continue
        have.add((name, g["id"], h))
        new.append(dict(est=name, id=g["id"], h=h, ts=int(now), p=round(g["p"], 5), mid=round((bid + ask) / 2, 4),
                        bid=bid, ask=ask, fee=round(taker_fee(cat, ask), 4), side_index=0, category=cat,
                        niche=niche, event_id=e.get("id"), cluster=g["cluster"], closes_at=int(min(refs))))
    jl_write(p, new)
    return len(new)


# ---- grading and summary ----

def grade(cfg, log=print, **kw):
    """Settle open picks and estimates exactly like the live ledger (engine.ledger._grade_file), then write
    output/shadow_summary.json. Runs with `python -m engine grade`."""
    from . import ledger
    now = kw.pop("now", None) or time.time()
    get_market = kw.get("get_market", ledger.get_market)
    get_history = kw.get("get_history", ledger.get_history)
    get_us = kw.get("get_us_settlement", ledger.get_us_settlement)
    markets = {}
    picks, n1 = ledger._grade_file(_ledger(cfg), markets, get_market, get_history, now, log, get_us)
    ests, n2 = ledger._grade_file(_estimates(cfg), markets, get_market, lambda tok: [], now, log, get_us)
    s = summarize(picks, ests, now, (cfg.get("shadow") or {}).get("shrink_k") or DEFAULT_K,
                  (cfg.get("shadow") or {}).get("min_edge", cfg.flag_min_edge or 0.02))
    dump_atomic(cfg.path("output", "shadow_summary.json"), s, indent=1)
    log(f"shadow: graded {n1} picks and {n2} estimates now")
    return s


def clustered_t(pnl, clusters):
    """Mean / cluster-robust SE (same formula as engine.backtest.clustered_t; clusters any hashable)."""
    pnl = np.asarray(pnl, float)
    if len(pnl) < 2:
        return 0.0
    codes = {c: i for i, c in enumerate(dict.fromkeys(clusters))}
    ev = np.array([codes[c] for c in clusters])
    r = pnl - pnl.mean()
    S = np.bincount(ev, weights=r)
    se = math.sqrt((S ** 2).sum()) / len(pnl)
    return float(pnl.mean() / se) if se > 0 else 0.0


def agg(rows):
    g = [r for r in rows if r.get("result") in ("won", "lost") and r.get("pnl") is not None]
    out = dict(picks=len(rows), graded=len(g))
    if not g:
        return out
    pnl = [r["pnl"] for r in g]
    cl = [r.get("cluster") or r["id"] for r in g]
    out.update(clusters=len(set(cl)), events=len({r.get("event_id") or r["id"] for r in g}),
               predicted=round(100 * float(np.mean([r["edge"] for r in g])), 2),
               won=round(float(np.mean([r["result"] == "won" for r in g])), 4),
               ask=round(float(np.mean([r["ask"] for r in g])), 4),
               realized=round(100 * float(np.mean(pnl)), 2), t=round(clustered_t(pnl, cl), 2),
               first_at=min(r["flagged_at"] for r in g), last_at=max(r["flagged_at"] for r in g))
    return out


def by_band(rows):
    out = {b: agg([r for r in rows if band(r["edge"]) == b]) for _, _, b in BANDS}
    out["all"] = agg(rows)
    return out


def shrink(rows, k, min_edge):
    """model rows re-scored with q' = mid + k(band of q - mid)*(q - mid); kept where q' still clears min_edge."""
    out = []
    for r in rows:
        gap = r["win_prob"] - r["mid"]
        kk = k.get(band(gap) or "", 0.0) if gap > 0 else 0.0
        q = r["mid"] + kk * gap
        edge = q - r["ask"] - r["fee"]
        if edge >= min_edge:
            out.append({**r, "win_prob": round(q, 4), "edge": round(edge, 4)})
    return out


def calibration(ests, boot=1000, seed=0):
    """Brier and log loss of the estimator vs the market mid on graded estimates (side 0), with a cluster bootstrap
    90% interval of the paired Brier difference (estimator - market; negative = the estimator is better)."""
    g = [e for e in ests if e.get("result") in ("won", "lost")]
    if not g:
        return dict(n=0)
    y = np.array([e["result"] == "won" for e in g], float)
    p = np.clip(np.array([e["p"] for e in g], float), 1e-4, 1 - 1e-4)
    m = np.clip(np.array([e["mid"] for e in g], float), 1e-4, 1 - 1e-4)
    d = (p - y) ** 2 - (m - y) ** 2
    cl = [e.get("cluster") or e["id"] for e in g]
    keys = list(dict.fromkeys(cl))
    idx = {c: [] for c in keys}
    for i, c in enumerate(cl):
        idx[c].append(i)
    rng = np.random.default_rng(seed)
    sums = np.array([d[idx[c]].sum() for c in keys])
    cnts = np.array([len(idx[c]) for c in keys])
    bs = []
    for _ in range(boot if len(keys) > 1 else 0):
        pick = rng.integers(0, len(keys), len(keys))
        bs.append(sums[pick].sum() / cnts[pick].sum())
    ll = lambda q: float(-np.mean(y * np.log(q) + (1 - y) * np.log(1 - q)))  # noqa: E731
    return dict(n=len(g), clusters=len(keys), brier_est=round(float(np.mean((p - y) ** 2)), 5),
                brier_mkt=round(float(np.mean((m - y) ** 2)), 5), logloss_est=round(ll(p), 5),
                logloss_mkt=round(ll(m), 5), brier_diff=round(float(d.mean()), 5),
                brier_diff_90=[round(float(np.percentile(bs, 5)), 5), round(float(np.percentile(bs, 95)), 5)]
                if bs else None)


def graduation(bands):
    """The checks in docs/launch/model-audit.md §9 that the record can answer by itself (the time holdout is a
    review step): >= 200 graded picks over >= 21 days, clustered t >= 2 at the ask, positive in every band with picks."""
    a = bands["all"]
    shown = [b for _, _, b in BANDS if bands[b].get("graded")]
    days = ((a.get("last_at") or 0) - (a.get("first_at") or 0)) / 86400
    checks = dict(picks=a.get("graded", 0) >= GRADUATE["min_picks"], days=days >= GRADUATE["min_days"],
                  t=(a.get("t") or 0) >= GRADUATE["min_t"],
                  every_band=bool(shown) and all((bands[b].get("realized") or 0) > 0 for b in shown))
    return dict(checks=checks, passes=all(checks.values()))


def summarize(picks, ests, now, k=DEFAULT_K, min_edge=0.02):
    out = dict(updated_at=int(now), note="Shadow estimators: logged and graded, never shown (T-mdl2b).",
               shrink_k=k, estimators={})
    groups = {}
    for r in picks:
        groups.setdefault(r["est"], []).append(r)
    if "model" in groups:
        groups["model_shrunk"] = shrink(groups["model"], k, min_edge)
    for name, rs in sorted(groups.items()):
        b = by_band(rs)
        out["estimators"][name] = dict(
            bands=b, by_category={c: agg([r for r in rs if r["category"] == c])
                                  for c in sorted({r["category"] for r in rs})},
            calibration=calibration([e for e in ests if e["est"] == name]) if name not in ("model", "model_shrunk")
            else None,
            graduation=graduation(b))
    return out


def _json(v):
    try:
        return json.loads(v) if isinstance(v, str) else (v or [])
    except ValueError:
        return []
