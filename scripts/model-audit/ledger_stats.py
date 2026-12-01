import json, sys, math, os
import numpy as np


def load_first(path):
    L = [json.loads(l) for l in open(path)]
    seen = set(); rows = []
    for r in sorted(L, key=lambda r: r['flagged_at']):
        if r.get('venue') == 'us':
            continue
        k = (r['id'], r['side_index'])
        if k in seen:
            continue
        seen.add(k)
        if r.get('result') in ('won', 'lost'):
            rows.append(r)
    evp = os.path.join(os.path.dirname(path), '..', 'raw', 'event_ids.json')
    if os.path.exists(evp):
        EV = json.load(open(evp))
        for r in rows:
            if not r.get('event_id') and EV.get(r['id']):
                r['event_id'] = EV[r['id']]
    return rows


def ct(pnl, ev):
    pnl = np.array(pnl); ev = np.unique(ev, return_inverse=True)[1]
    r = pnl - pnl.mean(); S = np.bincount(ev, weights=r); se = math.sqrt((S ** 2).sum()) / len(pnl)
    return pnl.mean() / se if se > 0 else 0.0


def rep(name, rs):
    if not rs:
        print(f"{name:22s} n=0"); return
    y = np.array([r['result'] == 'won' for r in rs], float); a = np.array([r['ask'] for r in rs]); f = np.array([r['fee'] for r in rs])
    q = np.array([r['win_prob'] for r in rs]); e = np.array([r['edge'] for r in rs]); pnl = y - a - f
    ev = [str(r.get('event_id') or r['id']) for r in rs]
    print(f"{name:22s} n={len(rs):5d} ev={len(set(ev)):5d} pred={q.mean():.3f} won={y.mean():.3f} ask={a.mean():.3f} "
          f"pred_edge={e.mean()*100:5.1f} realized={pnl.mean()*100:5.1f}pts t={ct(pnl, ev):5.2f}")


BANDS = ((0.02, .05), (.05, .10), (.10, .15), (.15, 9))

if __name__ == '__main__':
    rows = load_first(sys.argv[1])
    print('first graded', len(rows), 'from', min(r['flagged_at'] for r in rows), 'to', max(r['flagged_at'] for r in rows))
    rep('all', rows)
    for lo, hi in BANDS:
        rep(f'band {lo}-{hi}', [r for r in rows if lo <= r['edge'] < hi])
    for c in sorted({r['category'] for r in rows}):
        rs = [r for r in rows if r['category'] == c]; rep('cat ' + c, rs)
        for lo, hi in BANDS:
            rep(f'  {c} {lo}-{hi}', [r for r in rs if lo <= r['edge'] < hi])
    for n in sorted({r['niche'] for r in rows}, key=lambda n: -sum(r['niche'] == n for r in rows))[:12]:
        rep('niche ' + n, [r for r in rows if r['niche'] == n])
    for lo, hi in ((0, 3), (3, 12), (12, 48), (48, 120), (120, 1e9)):
        rep(f'htc {lo}-{hi}', [r for r in rows if lo <= (r['closes_at'] - r['flagged_at']) / 3600 < hi])
    a = np.array([r['ask'] for r in rows]); qs = np.quantile(a, np.linspace(0, 1, 11))
    for i in range(10):
        rs = [r for r in rows if qs[i] <= r['ask'] < (qs[i + 1] if i < 9 else 9)]; rep(f'ask {qs[i]:.2f}', rs)
