"""python -m engine honest-backtest [--max-games N] [--divs E0,SP1] [--venues kalshi,polymarket] [--closing]"""
import os
from collections import Counter

from engine.honest_backtest import core, run, run_pm
from pipeline.buyprices.cache import CachedClient


def main(cfg, max_games=None, divs=None, closing=False, venues=("kalshi", "polymarket"), log=print):
    cache_dir = cfg.path("data", "buyprices")
    client = CachedClient(cache_dir, min_interval=0.5)
    picks, cov, per = [], Counter(), {}
    if "kalshi" in venues:
        ps, c, p = run.run(client, cache_dir, divs, max_games, closing, log)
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
    for v in venues:
        rep[v] = core.report([p for p in picks if p.mode == "collect" and p.venue == v])
        rep[v]["closing_diagnostic"] = (core.report([p for p in picks if p.mode == "closing" and p.venue == v])
                                        if closing and v == "kalshi" else None)
    out = dict(venues=rep, cells_tested_total=sum(r["cells_tested"] for r in rep.values()))
    run.write(out, dict(cov), per, picks, os.path.dirname(cfg.path("output", "x")), cfg.path("data", "honest_backtest"))
    for v, r in rep.items():
        log(f"{v}: cells tested {r['cells_tested']}/{r['cells_defined']}; gate 1 passing: {r['gate1_passing']}")
    return out
