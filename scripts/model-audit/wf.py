"""Walk-forward on the bounded whole-event sample, production code paths, with switches:
  --embargo   train only on markets resolved >= 7 days before the fold (a 168h bet is entered up to 7 days before it)
  --tradable  train AND test only on rows whose mid was tradable: segment (niche, type, horizon) with live p90 spread
              <= 4c (markets.json, no outcomes) and, for neg-risk events, sibling Yes mids summing to <= 1.15;
              cost = mid + fee + max(0.5c, the segment's live MEAN half-spread)
Saves per-bet out-of-sample predictions (npz) for band tables and the shrinkage fit."""
import argparse, json, os, sys, collections, time
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('repo'); ap.add_argument('sp'); ap.add_argument('--name', required=True)
ap.add_argument('--embargo', action='store_true'); ap.add_argument('--tradable', action='store_true')
ap.add_argument('--hl', default='90'); ap.add_argument('--first-fold', default='2026-08-04')
a = ap.parse_args()
sys.path.insert(0, a.repo)
from engine import config, dataset, backtest  # noqa
from engine.model import Model, DAY  # noqa
from pipeline.common import jl_read  # noqa

SP = a.sp
cfg = config.load(os.path.join(a.repo, 'config', 'demo.json'))
cfg = config.Config({**cfg, 'data_dir': os.path.join(SP, 'data'), 'output_dir': os.path.join(SP, 'wf_out')})
os.makedirs(cfg['output_dir'], exist_ok=True)
import shutil
shutil.copy(os.path.join(SP, 'live', 'spreads.json'), os.path.join(cfg['output_dir'], 'spreads.json'))
t0 = time.time()
b = dataset.load(cfg)
print('bets', b.n, 'load s', round(time.time() - t0), flush=True)
V = b.vocab

# ---- extras keyed by (market id, h)
mk = {m['id']: m for m in jl_read(cfg.path('data', 'sample.jsonl'))}
snap = {}
for s in jl_read(cfg.path('data', 'snapshots.jsonl')):
    snap.setdefault((s['id'], s['h']), s)
evsum = collections.defaultdict(float); evn = collections.Counter()
for (i, h), s in snap.items():
    m = mk.get(i)
    if m and m.get('neg_risk'):
        evsum[(m['event_id'], h)] += s['p']; evn[(m['event_id'], h)] += 1
negr = np.zeros(b.n, bool); ysum = np.zeros(b.n)
for j in range(b.n):
    m = mk[str(b.mid[j])]
    if m.get('neg_risk'):
        negr[j] = True; ysum[j] = evsum[(m['event_id'], int(b.h[j]))]

# ---- live spreads by (niche, market type, horizon) from one live scan: no outcomes
M = json.load(open(os.path.join(SP, 'live', 'markets.json')))['markets']
seg = collections.defaultdict(list)
for r in M:
    if r.get('venue') == 'us':
        continue
    mid0 = next((s['mid'] for s in r['sides'] if s['side_index'] == 0), None)
    if mid0 is not None and 0.05 <= mid0 < 0.95:
        seg[(r['niche'], r['market_type'], r['horizon_h'])].append(r['spread'])
TIGHT = {k: (float(np.mean(v)) / 2) for k, v in seg.items() if len(v) >= 15 and np.percentile(v, 90) <= 0.04}
print('tight segments', len(TIGHT), sorted(TIGHT), flush=True)
segkey = [(V['niche'][n], V['mt'][t], int(h)) for n, t, h in zip(b.niche, b.mt, b.h)]
tight = np.array([k in TIGHT for k in segkey])
half_live = np.array([TIGHT.get(k, np.nan) for k in segkey])
ok_nr = ~negr | (ysum <= 1.15)
trad = tight & ok_nr
print(f'tradable rows {trad.sum()} of {b.n} ({trad.mean():.1%}); tight seg {tight.mean():.1%}; neg-risk ok {ok_nr.mean():.1%}', flush=True)

if a.tradable:
    b = b.take(trad); half_live = half_live[trad]; trad = trad[trad]
hl = None if a.hl == 'None' else float(a.hl)
end = b.ts.max() - cfg.settle_days * DAY
first = time.mktime(time.strptime(a.first_fold, '%Y-%m-%d')) - time.timezone
ANCHOR = 1794873600  # 2026-11-17 00:00 UTC: the live ledger's first day; folds from here on are the holdout
starts = [ANCHOR + k * 7 * DAY for k in range(-60, 10) if first <= ANCHOR + k * 7 * DAY < end]
keep = collections.defaultdict(list)
fee_rate = b.fee_rate
for s in starts:
    train = b.ts < (s - 7 * DAY if a.embargo else s)
    test = (b.ts >= s) & (b.ts < min(s + 7 * DAY, end))
    if train.sum() < 1000 or test.sum() == 0:
        continue
    m = Model(cfg, V, hl).fit(b.take(train), asof=s)
    tb = b.take(test)
    q, lo, _ = m.predict_bets(tb)
    if a.tradable:
        fee = tb.fee_rate * tb.p * (1 - tb.p)
        cost = tb.p + fee + np.maximum(cfg.taker_slippage, half_live[test])
        okp = (tb.p >= cfg.price_min) & (tb.p < cfg.price_max) & ~np.isnan(q)
        fm = okp & (q - cost >= cfg.flag_min_edge) & (lo - cost > 0)
    else:
        fm, cost = backtest.flag_mask(cfg, tb, q, lo)
    fm = backtest.cap_mask(fm, tb.ev, tb.h, q - cost, cfg.get('max_best_per_event', 2))
    for k, v in dict(q=q, lo=lo, p=tb.p, y=tb.y, cost=cost, flag=fm, ev=tb.ev, h=tb.h, cat=tb.cat, niche=tb.niche,
                     mt=tb.mt, ts=tb.ts, fold=np.full(tb.n, s), mid=tb.mid, side=tb.side, trad=trad[test],
                     half=half_live[test], fee=tb.fee_rate * tb.p * (1 - tb.p)).items():
        keep[k].append(v)
    sc = backtest.score(tb, fm, cost)
    print(time.strftime('%Y-%m-%d', time.gmtime(s)), 'test', tb.n, 'flags', sc.get('flags'), 'pnl', sc.get('pnl_cents_per_share'),
          't', sc.get('t_stat'), flush=True)
out = {k: np.concatenate(v) for k, v in keep.items()}
np.savez_compressed(os.path.join(SP, 'wf_out', f'{a.name}.npz'), **out, vocab=json.dumps(V))
print('saved', a.name, 'total s', round(time.time() - t0))
