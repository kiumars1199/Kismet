"""The committed engine path (backtest.run with the demo config's tradable + embargo) on the whole-event sample:
(a) spreads.json with per-horizon keys rebuilt from one live markets.json (what the next scan writes),
(b) the live old-format spreads.json (no per-horizon keys: nothing tradable). Then pick_half_life and the scan's
validation rule on the result."""
import json, os, sys, collections, shutil
import numpy as np
REPO, SP = sys.argv[1], sys.argv[2]
sys.path.insert(0, REPO)
from engine import config, dataset, backtest  # noqa
from engine.scan import spread_stats  # noqa
M = json.load(open(os.path.join(SP, 'live', 'markets.json')))['markets']
sp = collections.defaultdict(list)
for r in M:
    if r.get('venue') == 'us' or r.get('spread') is None:
        continue
    sp[(r['niche'], r['market_type'])].append(r['spread'])
    m0 = next((s['mid'] for s in r['sides'] if s['side_index'] == 0), None)
    if r.get('horizon_h') is not None and m0 is not None and 0.05 <= m0 < 0.95:
        sp[(r['niche'], r['market_type'], r['horizon_h'])].append(r['spread'])
for case in ('a', 'b'):
    out = os.path.join(SP, f'engine_{case}')
    os.makedirs(out, exist_ok=True)
    if case == 'a':
        json.dump(spread_stats(sp), open(os.path.join(out, 'spreads.json'), 'w'))
    else:
        shutil.copy(os.path.join(SP, 'live', 'spreads.json'), os.path.join(out, 'spreads.json'))
    cfg = config.load(os.path.join(REPO, 'config', 'demo.json'))
    cfg = config.Config({**cfg, 'data_dir': os.path.join(SP, 'data'), 'output_dir': out,
                         'walk_forward': {**cfg['walk_forward'], 'folds': 17}})
    b = dataset.load(cfg)
    bt = backtest.run(cfg, b, half_lives=[90.0, None], log=print)
    hl = backtest.pick_half_life(bt)
    print(f'== case {case}: tradable {bt["tradable"]["rows"]} of {bt["tradable"]["of"]}, embargo {bt["embargo_days"]}, '
          f'tested {bt["tested_bets"]}, chosen hl {hl}')
    for k, r in bt['results'].items():
        t = r.get('taker', {})
        print(f'  hl {k}: taker flags {t.get("flags")} pnl {t.get("pnl_cents_per_share")} t {t.get("t_stat")}')
        for v in (r.get('edge_buckets') or []):
            print(f'     edge {v}')
        for c, v in (r.get('by_category') or {}).items():
            print(f'     {c}: flags {v.get("flags")} pnl {v.get("pnl_cents_per_share")} t {v.get("t_stat")}')
    json.dump(bt, open(os.path.join(out, 'backtest.json'), 'w'), default=str)
