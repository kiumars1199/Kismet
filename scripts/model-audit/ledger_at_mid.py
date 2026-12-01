"""The ledger's own bets, scored two ways: at the logged ask (what a user paid) and at the backtest's cost rule
(history price = book mid, + fee, + max(0.5c, half the niche|type median live spread)). If the second is positive and
the first negative, the backtest's cost rule alone turns these losing bets into winners."""
import json, os, sys
import numpy as np
REPO, SP = sys.argv[1], sys.argv[2]
sys.path.insert(0, REPO)
from engine.backtest import clustered_t  # noqa
sp = json.load(open(os.path.join(SP, 'live', 'spreads.json')))
L = json.load(open(os.path.join(SP, 'raw', 'ledger_ds.json')))
y = np.array([r['y'] for r in L]); ask = np.array([r['ask'] + r['fee'] for r in L]); mid = np.array([r['mid'] for r in L])
fee = np.array([r['fee'] for r in L])
slip = np.array([max(0.005, sp.get(f"{r['niche']}|{r['mt']}", {}).get('median', 0.01) / 2) for r in L])
bt = mid + fee + slip
edge = np.array([r['edge'] for r in L]); ev = np.unique([r['ev'] for r in L], return_inverse=True)[1]
cat = np.array([r['cat'] for r in L])
print(f"{'':<10}{'band':<7}{'n':>6}{'won':>7}{'ask':>7}{'mid':>7}{'at ask':>8}{'t':>7}{'bt rule':>9}{'t':>7}")
for c in ['all', 'sports', 'weather']:
    for lo, hi, nm in [(0.02, 0.05, '2-5'), (0.05, 0.10, '5-10'), (0.10, 0.15, '10-15'), (0.15, 9, '15+'), (0, 9, 'all')]:
        m = (edge >= lo) & (edge < hi) & ((cat == c) if c != 'all' else True)
        a, b = y[m] - ask[m], y[m] - bt[m]
        print(f"{c:<10}{nm:<7}{m.sum():>6}{y[m].mean():>7.3f}{(ask - fee)[m].mean():>7.3f}{mid[m].mean():>7.3f}"
              f"{100 * a.mean():>8.1f}{clustered_t(a, ev[m]):>7.2f}{100 * b.mean():>9.1f}{clustered_t(b, ev[m]):>7.2f}")
