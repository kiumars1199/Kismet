"""Production's model.json (fitted Dec 1 on production's own data, so it has SEEN the Nov 17+ outcomes: any leak
favours it) applied to this sample's tradable rows at the real cost; plus its curves next to a model fitted on this
whole-event sample, to see whether production's lift comes from its training rows."""
import json, os, sys, collections
import numpy as np
REPO, SP = sys.argv[1], sys.argv[2]
sys.path.insert(0, REPO)
from engine import config, dataset  # noqa
from engine.model import Model  # noqa
from engine.backtest import clustered_t, cap_mask  # noqa
ANCHOR = 1794873600
cfg = config.load(os.path.join(REPO, 'config', 'demo.json'))
cfg = config.Config({**cfg, 'data_dir': os.path.join(SP, 'data'), 'output_dir': os.path.join(SP, 'wf_out')})
prod = Model.from_json(cfg, json.load(open(os.path.join(SP, 'live', 'model.json'))))
z = np.load(os.path.join(SP, 'wf_out', 'v1.npz'))
V = json.loads(str(z['vocab']))
# rebuild a Bets view of the saved test rows in THIS vocab, then predict with production's model
PV = prod.vocab
remap = lambda f: np.array([PV[f].index(x) if x in PV[f] else -1 for x in V[f]])[z[f]]
cols = dict(p=z['p'], y=z['y'], h=z['h'], ts=z['ts'], cat=remap('cat'), niche=remap('niche'), mt=remap('mt'), ev=z['ev'],
            mid=z['mid'], side=z['side'])
b = dataset.Bets(cols, PV)
b.fee_rate = z['fee'] / np.maximum(z['p'] * (1 - z['p']), 1e-9)
qp, lop, _ = prod.predict_bets(b)
cost = z['p'] + z['fee'] + np.maximum(0.005, np.nan_to_num(z['half'], nan=0.005))
ok = z['trad'].astype(bool) & (z['p'] >= 0.05) & (z['p'] < 0.95) & ~np.isnan(qp)
fm = ok & (qp - cost >= 0.02) & (lop - cost > 0)
fm = cap_mask(fm, z['ev'], z['h'], qp - cost, 2)
pnl = z['y'] - cost; edge = qp - cost
hold = z['fold'] >= ANCHOR
print('production model on tradable rows at the real cost')
for lab, part in (('Aug 4-Nov 16', ~hold), ('Nov 17+ (seen in training)', hold)):
    for lo, hi, nm in [(0.02, 0.05, '2-5'), (0.05, 0.10, '5-10'), (0.10, 0.15, '10-15'), (0.15, 9, '15+'), (0.02, 9, 'all')]:
        m = fm & part & (edge >= lo) & (edge < hi)
        if m.sum():
            e = np.unique(z['ev'][m], return_inverse=True)[1]
            print(f'  {lab:<27} {nm:<6} n {m.sum():>5} ev {e.max() + 1:>4} won {z["y"][m].mean():.3f} mid {z["p"][m].mean():.3f} '
                  f'q {qp[m].mean():.3f} pred {100 * edge[m].mean():5.1f} real {100 * pnl[m].mean():6.1f} t {clustered_t(pnl[m], e):6.2f}')
        else:
            print(f'  {lab:<27} {nm:<6} n 0')
m = ok & (z['side'] == 0)  # one side per snapshot, else won - mid is 0 by construction
print('  calibration on tradable rows, Yes side only (price bucket: n, mid, won, production q)')
for lo, hi in [(0.05, 0.2), (0.2, 0.4), (0.4, 0.6), (0.6, 0.8), (0.8, 0.95)]:
    mm = m & (z['p'] >= lo) & (z['p'] < hi)
    print(f'    {lo:.2f}-{hi:.2f} n {mm.sum():>5} mid {z["p"][mm].mean():.3f} won {z["y"][mm].mean():.3f} q {qp[mm].mean():.3f}')

# curves: production vs this sample's model (fitted as of Nov 17 with the embargo)
b_all = dataset.load(cfg)
mine = Model(cfg, b_all.vocab, 90.0).fit(b_all.take(b_all.ts < ANCHOR - 7 * 86400), asof=ANCHOR)
print('curve at p = 0.70: production -> this sample (fitted Nov 17)')
for cat, niche, mt, h in [('sports', 'soccer', 'moneyline', 168), ('sports', 'soccer', 'moneyline', 72), ('sports', 'soccer', 'moneyline', 24),
                          ('sports', 'soccer', 'props', 168), ('sports', 'nba', 'moneyline', 24), ('weather', 'weather', 'multi-outcome', 24),
                          ('weather', 'weather', 'yes/no', 24)]:
    out = []
    for mod, vb in ((prod, prod.vocab), (mine, b_all.vocab)):
        try:
            one = dataset.Bets(dict(p=np.array([0.7]), y=np.zeros(1), h=np.array([h]), ts=np.zeros(1),
                                    cat=np.array([vb['cat'].index(cat)]), niche=np.array([vb['niche'].index(niche) if niche in vb['niche'] else -1]),
                                    mt=np.array([vb['mt'].index(mt) if mt in vb['mt'] else -1]), ev=np.zeros(1, int), mid=np.zeros(1, int),
                                    side=np.zeros(1, int)), vb)
            one.fee_rate = np.array([0.0])
            out.append(round(float(mod.predict_bets(one)[0][0]), 3))
        except Exception as e:  # noqa
            out.append(f'n/a ({e.__class__.__name__})')
    print(f'  {niche:<8} {mt:<14} {h:>4}h  {out[0]} -> {out[1]}')
