"""Soccer end to end: football-data Pinnacle fair  x  Kalshi candle asks  ->  Picks -> report (core.report)."""
import json
import os
from collections import Counter

from engine.honest_backtest import core, footballdata, teams
from pipeline.buyprices import kalshi
from pipeline.buyprices.cache import RateLimited

# football-data division -> Kalshi series. Divisions with no Kalshi series just yield no markets.
LEAGUES = {
    "E0": "KXEPLGAME", "E1": "KXEFLCHAMPIONSHIPGAME", "E2": "KXEFLL1GAME", "E3": "KXEFLL2GAME", "SC0": "KXSCOTTISHPREMGAME",
    "D1": "KXBUNDESLIGAGAME", "D2": "KXBUNDESLIGA2GAME", "I1": "KXSERIEAGAME", "I2": "KXSERIEBGAME", "SP1": "KXLALIGAGAME",
    "SP2": "KXLALIGA2GAME", "F1": "KXLIGUE1GAME", "F2": "KXLIGUE2GAME", "N1": "KXEREDIVISIEGAME", "B1": "KXBELGIANPLGAME",
    "P1": "KXLIGAPORTUGALGAME", "T1": "KXSUPERLIGGAME", "G1": "KXSLGREECEGAME",
}
SEASONS = ("2425", "2526")
WINDOW_PAD_S = 3600


def group_events(markets):
    ev = {}
    for m in markets:
        ev.setdefault(m["event_ticker"], []).append(m)
    return ev


def run_league(client, div, series, cache_dir, max_games=None, closing=False, log=print, cov=None, stride=1):
    cov = cov if cov is not None else Counter()
    fixtures = [f for s in SEASONS for f in footballdata.load(s, div, cache_dir) if f.collect]
    fee_type, fee_mult = kalshi.series_fee(client, series)
    markets = [(m, True) for m in kalshi.list_markets(client, series, historical=True)]
    seen = {m["ticker"] for m, _ in markets}
    markets += [(m, False) for m in kalshi.list_markets(client, series, historical=False) if m["ticker"] not in seen]
    by_event = {}
    for m, hist in markets:
        by_event.setdefault(m["event_ticker"], []).append((m, hist))
    picks, games, k_seen = [], 0, 0
    ordered = sorted(by_event.items(), key=lambda kv: (teams.ticker_date(kv[0]) or 0, kv[0]))
    for et, group in ordered:
        if max_games is not None and games >= max_games:
            break
        cov["kalshi_events_listed"] += 1
        cov["kalshi_markets_listed"] += len(group)
        d = teams.ticker_date(et)
        tm = teams.kalshi_teams(group[0][0].get("rules_primary"))
        if d is None or tm is None:
            cov["unparsed_events"] += 1
            continue
        hit = teams.match_fixture(tm, d, fixtures)
        if hit is None:
            cov["events_without_fixture"] += 1
            continue
        fx, _ = hit
        outs = {m["ticker"]: teams.outcome_of(m.get("yes_sub_title"), fx) for m, _ in group}
        if sorted(o for o in outs.values() if o) != ["away", "draw", "home"] or any(m.get("result") not in ("yes", "no") for m, _ in group):
            cov["events_label_or_result_unusable"] += 1
            continue
        truth = {outs[m["ticker"]]: m["result"] == "yes" for m, _ in group}
        if truth[{"H": "home", "D": "draw", "A": "away"}[fx.result]] is not True:
            cov["events_result_disagrees_with_csv"] += 1
            continue
        cov["events_matched"] += 1
        k_seen += 1
        if (k_seen - 1) % stride:      # budget: every Nth matched game in date order (chosen without looking at prices or outcomes)
            continue
        games += 1
        n_before = len(picks)
        fair = core.fair_points(fx.collect)
        fair_close = core.fair_points(fx.close) if fx.close and closing else None
        try:
            for m, hist in group:
                out = outs[m["ticker"]]
                cov["markets_matched"] += 1
                cs = kalshi.candlesticks(client, series, m["ticker"], fx.collect.ts - WINDOW_PAD_S, fx.start_ts, 60, hist)
                any_buy = False
                for side in ("yes", "no"):
                    buys = [b for b in kalshi.buy_prices(m["ticker"], side, cs, fee_type, fee_mult) if b.ts >= fx.collect.ts]
                    highs = kalshi.buy_prices(m["ticker"], side, cs, fee_type, fee_mult, high=True)
                    any_buy |= any(b.ts <= fx.start_ts for b in buys)
                    prob = fair[out].prob if side == "yes" else 1 - fair[out].prob
                    won = int(truth[out] == (side == "yes"))
                    p = core.find_pick(prob, fair[out], buys, highs, fx.start_ts, "collect", sport="soccer", league=div,
                                       event_key=fx.key, market_id=m["ticker"], side=side, won=won)
                    if p:
                        picks.append(p)
                cov["markets_with_buyable_price"] += int(any_buy)
                if fair_close:
                    cc = kalshi.candlesticks(client, series, m["ticker"], fx.start_ts - core.CLOSING_WINDOW_S - 60, fx.start_ts, 1, hist)
                    for side in ("yes", "no"):
                        buys = kalshi.buy_prices(m["ticker"], side, cc, fee_type, fee_mult)
                        highs = kalshi.buy_prices(m["ticker"], side, cc, fee_type, fee_mult, high=True)
                        prob = fair_close[out].prob if side == "yes" else 1 - fair_close[out].prob
                        won = int(truth[out] == (side == "yes"))
                        p = core.find_pick(prob, fair_close[out], buys, highs, fx.start_ts, "closing", sport="soccer", league=div,
                                           event_key=fx.key, market_id=m["ticker"], side=side, won=won)
                        if p:
                            picks.append(p)
        except RateLimited as e:
            del picks[n_before:]
            cov["events_dropped_rate_limited"] += 1
            log(f"{div}: event {et} dropped (rate limited); rerun resumes from cache")
        if games % 10 == 0:
            log(f"{div}: {games} games, {len(picks)} picks so far")
    return picks


def run(client, cache_dir, divs=None, max_games=None, closing=False, log=print, stride=1):
    divs = divs or list(LEAGUES)
    picks, cov = [], Counter()
    per = {}
    for div in divs:
        c = Counter()
        try:
            for _ in range(4):            # rate-limited events are dropped, then retried from the disk cache
                c = Counter()
                ps = run_league(client, div, LEAGUES[div], cache_dir, max_games, closing, log, c, stride)
                if not c["events_dropped_rate_limited"]:
                    break
        except Exception as e:                    # one league failing (rate limit, no series) must not lose the rest
            log(f"{div}: FAILED {e}")
            c["failed"] = 1
            ps = []
        per[div] = dict(c)
        cov.update(c)
        picks += ps
        log(f"{div}: {c.get('events_matched', 0)} games, {len(ps)} picks")
    return picks, dict(cov), per


def _table(rep):
    L = [f"edge = Pinnacle Shin fair - real buy price - fee; first buy with edge >= {rep['min_edge'] * 100:.0f} pts; "
         f"staleness cap {rep['stale_cap_h']} h; {rep['embargo_days']}-day embargo; last 25% of time out of sample "
         f"(cutoff {rep['cutoff_ts']}).", "",
         f"Cells tested: {rep['cells_tested']} of {rep['cells_defined']} defined. Expected false Gate-1 passes if there is no edge "
         f"anywhere: about {rep['expected_false_passes']}.", "",
         "| payout | edge | IS picks | IS events | IS pts | IS t | OOS picks | OOS events | OOS pts | OOS t | OOS pts at worst ask | Gate 1 |",
         "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    f = lambda v: "-" if v is None else v
    for r in rep["cells"]:
        i, o, h = r["in_sample"], r["out_of_sample"], r["out_of_sample_at_high"]
        L.append(f"| {r['payout']} | {r['edge']} | {i['picks']} | {i['events']} | {f(i['pts'])} | {f(i['t'])} | {o['picks']} | {o['events']} | "
                 f"{f(o['pts'])} | {f(o['t'])} | {f(h['pts'])} | {'PASS' if r['passes_gate1'] else 'no'} |")
    a = rep["all"]
    L += ["", f"All cells: in-sample {a['in_sample']['picks']} picks, {a['in_sample']['pts']} pts, t {a['in_sample']['t']}; "
          f"out-of-sample {a['out_of_sample']['picks']} picks, {a['out_of_sample']['pts']} pts, t {a['out_of_sample']['t']}.", ""]
    return L


def to_markdown(out, cov):
    L = ["# Honest backtest (soccer)", "", f"Cells defined, primary venues: {out['cells_defined_total']}; with picks: {out['cells_tested_total']}.", ""]
    for v, rep in out["venues"].items():
        L += [f"## {v}", ""] + _table(rep)
    L.append("Coverage: " + ", ".join(f"{k} {v}" for k, v in sorted(cov.items())))
    return "\n".join(L) + "\n"


def write(rep, cov, per, picks, out_dir, data_dir, tag=""):
    """tag: a suffix so two runs (kalshi, polymarket) can write side by side; cli.rebuild merges them."""
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, f"honest_backtest{tag}.json"), "w") as f:
        json.dump(dict(report=rep, coverage=cov, coverage_by_league=per), f, indent=1)
    with open(os.path.join(out_dir, f"honest_backtest{tag}.md"), "w") as f:
        f.write(to_markdown(rep, cov))
    if picks:
        os.makedirs(data_dir, exist_ok=True)
        with open(os.path.join(data_dir, f"picks{tag}.jsonl"), "w") as f:
            for p in picks:
                f.write(json.dumps(p.__dict__) + "\n")
