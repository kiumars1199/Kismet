"""python -m engine honest-backtest [--max-games N] [--divs E0,SP1] [--venues kalshi,polymarket] [--closing]"""
import os
from collections import Counter

from engine.honest_backtest import core, run, run_pm
from pipeline.buyprices.cache import CachedClient


def main(cfg, max_games=None, divs=None, closing=False, venues=("kalshi", "polymarket"), log=print, stride=1, tag=""):
    cache_dir = cfg.path("data", "buyprices")
    client = CachedClient(cache_dir, min_interval=0.6, base_delay=1.0, max_delay=60.0, max_tries=14)
    picks, cov, per = [], Counter(), {}
    if "kalshi" in venues:
        ps, c, p = run.run(client, cache_dir, divs, max_games, closing, log, stride)
        picks += ps
        cov.update(c)
        per["kalshi"] = p
    if "polymarket" in venues:
        for div in (divs or list(run_pm.PM_TAGS)):
            if div not in run_pm.PM_TAGS:
                continue
            c = Counter()
            try:
                ps = run_pm.run_league(client, div, run_pm.PM_TAGS[div], cache_dir, max_games, log, c)
            except Exception as e:
                log(f"pm {div}: FAILED {e}")
                ps, c["failed"] = [], 1
            picks += ps
            cov.update(c)
            per.setdefault("polymarket", {})[div] = dict(c)
    rep = {}
    for v in list(venues) + (["polymarket_raw"] if "polymarket" in venues else []):
        rep[v] = core.report([p for p in picks if p.mode == "collect" and p.venue == v])
        rep[v]["closing_diagnostic"] = (core.report([p for p in picks if p.mode == "closing" and p.venue == v])
                                        if closing and v == "kalshi" else None)
    out = totals(rep)
    run.write(out, dict(cov), per, picks, os.path.dirname(cfg.path("output", "x")), cfg.path("data", "honest_backtest"), tag)
    for v, r in rep.items():
        log(f"{v}: cells tested {r['cells_tested']}/{r['cells_defined']}; gate 1 passing: {r['gate1_passing']}")
    return out


def totals(rep):
    """Cells defined / tested over the primary venues only (polymarket_raw is a comparison, not extra cells)."""
    prim = [r for v, r in rep.items() if v != "polymarket_raw"]
    return dict(venues=rep, cells_defined_total=sum(r["cells_defined"] for r in prim),
                cells_tested_total=sum(r["cells_tested"] for r in prim))


def rebuild(cfg, log=print):
    """Merge every data/honest_backtest/picks*.jsonl into output/honest_backtest_all.{json,md} (no network)."""
    import glob
    import json
    picks = []
    for f in sorted(glob.glob(cfg.path("data", "honest_backtest/picks*.jsonl"))):
        picks += [core.Pick(**json.loads(x)) for x in open(f)]
    rep = {v: core.report([p for p in picks if p.mode == "collect" and p.venue == v]) for v in sorted({p.venue for p in picks})}
    cov = Counter()
    for f in glob.glob(os.path.join(os.path.dirname(cfg.path("output", "x")), "honest_backtest*.json")):
        if not f.endswith("_all.json"):
            cov.update(json.load(open(f)).get("coverage", {}))
    out = totals(rep)
    run.write(out, dict(cov), {}, [], os.path.dirname(cfg.path("output", "x")), cfg.path("data", "honest_backtest"), "_all")
    return out
