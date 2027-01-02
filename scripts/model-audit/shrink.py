"""Shrink toward the market: q' = p + k(gap) * (q - p), k per model-gap band, fit by log loss on PRE-holdout
out-of-sample rows (folds before Nov 17) in tradable segments only. Then, on data k never saw:
  - walk-forward holdout folds (Nov 17+), flags at the real cost (mid + fee + segment mean half-spread)
  - the live ledger (tradable segments; q' = mid + k(q - mid), cost = the logged ask + fee)
The gate: a band is shown only where BOTH hold out of sample (realized > 0, clustered t >= 2 on the walk-forward
holdout, realized > 0 on the ledger).
usage: shrink.py REPO SP name"""
import json, os, sys, collections
import numpy as np
REPO, SP, nm = sys.argv[1], sys.argv[2], sys.argv[3]
sys.path.insert(0, REPO)
from engine.backtest import clustered_t, cap_mask  # noqa
ANCHOR = 1794873600
GB = [(0.02, 0.05, '2-5'), (0.05, 0.10, '5-10'), (0.10, 0.15, '10-15'), (0.15, 9, '15+')]
KS = np.round(np.arange(0, 1.001, 0.02), 2)


def band_of(g):
    out = np.full(len(g), -1)
    for i, (lo, hi, _) in enumerate(GB):
        out[(g >= lo) & (g < hi)] = i
    return out


def ll(y, x):
    x = np.clip(x, 1e-4, 1 - 1e-4)
    return float(-(y * np.log(x) + (1 - y) * np.log(1 - x)).mean())


def stats(edge, pnl, ev):
    if len(pnl) == 0:
        return dict(n=0)
    e = np.unique(ev, return_inverse=True)[1]
    return dict(n=int(len(pnl)), events=int(e.max() + 1), pred=round(100 * edge.mean(), 1),
                real=round(100 * pnl.mean(), 1), t=round(clustered_t(pnl, e), 2))


z = np.load(os.path.join(SP, 'wf_out', f'{nm}.npz'))
ok = z['trad'].astype(bool) & (z['p'] >= 0.05) & (z['p'] < 0.95) & ~np.isnan(z['q'])
p, q, lo, y = z['p'], z['q'], z['lo'], z['y']
cost = p + z['fee'] + np.maximum(0.005, np.nan_to_num(z['half'], nan=0.005))
hold = z['fold'] >= ANCHOR
band = band_of(q - p)

# ---- fit k per band on pre-holdout rows
k = {}
print(f'== {nm}: shrinkage fit on pre-holdout tradable rows')
for i, (_, _, bn) in enumerate(GB):
    m = ok & ~hold & (band == i)
    if m.sum() < 200:
        k[bn] = 0.0; print(f'  {bn:<6} rows {m.sum():>6}  too few: k = 0'); continue
    losses = [ll(y[m], p[m] + kk * (q[m] - p[m])) for kk in KS]
    k[bn] = float(KS[int(np.argmin(losses))])
    # event-bootstrap spread of k
    ev = np.unique(z['ev'][m], return_inverse=True)[1]; rng = np.random.default_rng(0); bs = []
    idx_by_ev = collections.defaultdict(list)
    for j, e in enumerate(ev):
        idx_by_ev[e].append(j)
    groups = list(idx_by_ev.values())
    yy, pp, qq = y[m], p[m], q[m]
    for _ in range(100):
        pick = np.concatenate([groups[g] for g in rng.integers(0, len(groups), len(groups))])
        bs.append(KS[int(np.argmin([ll(yy[pick], pp[pick] + kk * (qq[pick] - pp[pick])) for kk in KS]))])
    print(f'  {bn:<6} rows {m.sum():>6} events {len(groups):>5} won {y[m].mean():.3f} mid {p[m].mean():.3f} '
          f'q {q[m].mean():.3f}  k = {k[bn]:.2f} (bootstrap 5-95%: {np.percentile(bs, 5):.2f}-{np.percentile(bs, 95):.2f})'
          f'  logloss mid {losses[0]:.4f} q {losses[-1]:.4f} shrunk {min(losses):.4f}')

kk = np.array([k[GB[i][2]] if i >= 0 else 0.0 for i in band])
q2, lo2 = p + kk * (q - p), p + kk * (lo - p)
fm = ok & (q2 - cost >= 0.02) & (lo2 - cost > 0)
fm = cap_mask(fm, z['ev'], z['h'], q2 - cost, 2)
edge2 = q2 - cost; pnl = y - cost
res = {}
for lab, part in (('pre (k fit here: in-sample)', ~hold), ('holdout Nov 17+', hold)):
    print(f'  shrunk flags, {lab}')
    for i, (lo_, hi_, bn) in enumerate(GB):
        m = fm & part & (edge2 >= lo_) & (edge2 < hi_)
        s = stats(edge2[m], pnl[m], z['ev'][m]); res[(lab[:3], bn)] = s
        print(f'    {bn:<6} {s}')
    m = fm & part
    print(f'    all    {stats(edge2[m], pnl[m], z["ev"][m])}')
# unshrunk at real cost, for reference
print('  unshrunk model at the real cost (tradable rows)')
fu = ok & (q - cost >= 0.02) & (lo - cost > 0)
for lab, part in (('pre', ~hold), ('holdout', hold)):
    for i, (lo_, hi_, bn) in enumerate(GB):
        m = fu & part & (q - cost >= lo_) & (q - cost < hi_)
        print(f'    {lab:<8} {bn:<6} {stats((q - cost)[m], pnl[m], z["ev"][m])}')

# ---- the live ledger, tradable segments
M = json.load(open(os.path.join(SP, 'live', 'markets.json')))['markets']
seg = collections.defaultdict(list)
for r in M:
    if r.get('venue') == 'us':
        continue
    m0 = next((s['mid'] for s in r['sides'] if s['side_index'] == 0), None)
    if m0 is not None and 0.05 <= m0 < 0.95:
        seg[(r['niche'], r['market_type'], r['horizon_h'])].append(r['spread'])
TIGHT = {kk_ for kk_, v in seg.items() if len(v) >= 15 and np.percentile(v, 90) <= 0.04}
L = [r for r in json.load(open(os.path.join(SP, 'raw', 'ledger_ds.json'))) if (r['niche'], r['mt'], r['h']) in TIGHT]
lm = np.array([r['mid'] for r in L]); lq = np.array([r['q'] for r in L]); la = np.array([r['ask'] + r['fee'] for r in L])
ly = np.array([r['y'] for r in L]); lev = np.array([r['ev'] for r in L])
lb = band_of(lq - lm)
lk = np.array([k[GB[i][2]] if i >= 0 else 0.0 for i in lb])
le = lm + lk * (lq - lm) - la
lf = le >= 0.02
print(f'== ledger in tradable segments: {len(L)} bets; as flagged: {stats(lq - la, ly - la, lev)}')
for i, (lo_, hi_, bn) in enumerate(GB):
    m = (lq - la >= lo_) & (lq - la < hi_)
    print(f'    as flagged {bn:<6} {stats((lq - la)[m], (ly - la)[m], lev[m])}')
print(f'  after shrinkage: {lf.sum()} still flagged')
for i, (lo_, hi_, bn) in enumerate(GB):
    m = lf & (le >= lo_) & (le < hi_)
    s = stats(le[m], (ly - la)[m], lev[m]); res[('led', bn)] = s
    print(f'    {bn:<6} {s}')

print('== gate (walk-forward holdout realized > 0 with t >= 2 AND ledger realized > 0, both after shrinkage)')
for _, _, bn in GB:
    w, l = res.get(('hol', bn), {}), res.get(('led', bn), {})
    passed = w.get('n', 0) > 0 and w['real'] > 0 and w['t'] >= 2 and l.get('n', 0) > 0 and l['real'] > 0
    print(f'  {bn:<6} {"SHOW" if passed else "hide"}  wf {w.get("real")} (t {w.get("t")}, n {w.get("n")})  '
          f'ledger {l.get("real")} (n {l.get("n")})')
json.dump(k, open(os.path.join(SP, 'wf_out', f'{nm}_k.json'), 'w'))
