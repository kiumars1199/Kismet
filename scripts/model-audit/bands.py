"""Band tables from walk-forward npz files: flags by predicted edge band, pre-holdout vs holdout (folds >= Nov 17),
plus by category; and the live ledger restricted to the same tradable segments.
usage: bands.py REPO SP name [name ...]"""
import json, os, sys, collections
import numpy as np
REPO, SP, names = sys.argv[1], sys.argv[2], sys.argv[3:]
sys.path.insert(0, REPO)
from engine.backtest import clustered_t  # noqa
ANCHOR = 1794873600
BANDS = [(0.02, 0.05, '2-5'), (0.05, 0.10, '5-10'), (0.10, 0.15, '10-15'), (0.15, 9, '15+')]


def table(edge, pnl, ev, label):
    ev = np.unique(ev, return_inverse=True)[1] if len(ev) else ev
    rows = [f'  {label:<28} {"band":<6} {"n":>6} {"events":>6} {"pred":>6} {"real":>6} {"t":>6}']
    for lo, hi, nm in BANDS + [(0.02, 9, 'all')]:
        m = (edge >= lo) & (edge < hi)
        if m.sum() == 0:
            rows.append(f'  {"":<28} {nm:<6} {0:>6}'); continue
        e = np.unique(ev[m], return_inverse=True)[1]
        rows.append(f'  {"":<28} {nm:<6} {m.sum():>6} {e.max() + 1:>6} {100 * edge[m].mean():>6.1f} '
                    f'{100 * pnl[m].mean():>6.1f} {clustered_t(pnl[m], e):>6.2f}')
    return '\n'.join(rows)


for nm in names:
    z = np.load(os.path.join(SP, 'wf_out', f'{nm}.npz'))
    V = json.loads(str(z['vocab']))
    f = z['flag'].astype(bool)
    edge, pnl = (z['q'] - z['cost']), (z['y'] - z['cost'])
    hold = z['fold'] >= ANCHOR
    folds = np.unique(z['fold'])
    print(f'== {nm}: folds {len(folds)} (holdout {int((folds >= ANCHOR).sum())}), test rows {len(f)}, flags {f.sum()}')
    for lab, m in (('pre-holdout (Aug 4-Nov 16)', f & ~hold), ('holdout (Nov 17+)', f & hold)):
        print(table(edge[m], pnl[m], z['ev'][m], lab))
    for ci, c in enumerate(V['cat']):
        for lab, m in (('pre', f & ~hold), ('holdout', f & hold)):
            mm = m & (z['cat'] == ci)
            if mm.sum() >= 20:
                e = np.unique(z['ev'][mm], return_inverse=True)[1]
                print(f'    {c:<10} {lab:<8} n {mm.sum():>6} won {z["y"][mm].mean():.3f} cost {z["cost"][mm].mean():.3f} '
                      f'q {z["q"][mm].mean():.3f} real {100 * pnl[mm].mean():>6.1f} t {clustered_t(pnl[mm], e):>6.2f}')
    # calibration of the model on ALL in-range test rows (not just flags): does q beat the mid?
    ok = (z['p'] >= 0.05) & (z['p'] < 0.95) & ~np.isnan(z['q'])
    for lab, m in (('pre', ok & ~hold), ('holdout', ok & hold)):
        q, p, y = np.clip(z['q'][m], 1e-4, 1 - 1e-4), np.clip(z['p'][m], 1e-4, 1 - 1e-4), z['y'][m]
        ll = lambda x: float(-(y * np.log(x) + (1 - y) * np.log(1 - x)).mean())
        print(f'    calib {lab:<8} rows {m.sum():>7} logloss model {ll(q):.4f} mid {ll(p):.4f}  brier model '
              f'{((q - y) ** 2).mean():.4f} mid {((p - y) ** 2).mean():.4f}')

# ---- live ledger, all bets and only those in tradable segments (same TIGHT rule as wf.py, from markets.json)
M = json.load(open(os.path.join(SP, 'live', 'markets.json')))['markets']
seg = collections.defaultdict(list)
for r in M:
    if r.get('venue') == 'us':
        continue
    mid0 = next((s['mid'] for s in r['sides'] if s['side_index'] == 0), None)
    if mid0 is not None and 0.05 <= mid0 < 0.95:
        seg[(r['niche'], r['market_type'], r['horizon_h'])].append(r['spread'])
TIGHT = {k for k, v in seg.items() if len(v) >= 15 and np.percentile(v, 90) <= 0.04}
L = json.load(open(os.path.join(SP, 'raw', 'ledger_ds.json')))
edge = np.array([r['edge'] for r in L]); pnl = np.array([r['y'] - r['ask'] - r['fee'] for r in L])
ev = np.array([r['ev'] for r in L]); tight = np.array([(r['niche'], r['mt'], r['h']) in TIGHT for r in L])
print(f'== live ledger (first flags, graded, non-US; {len(L)} rows with a history mid)')
print(table(edge, pnl, ev, 'all'))
print(table(edge[tight], pnl[tight], ev[tight], 'tradable segments only'))
