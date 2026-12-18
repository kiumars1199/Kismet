"""One row per first-flagged graded ledger bet, with the book mid at flag time (CLOB history = mid), the collapsed
market type and horizon, so the walk-forward's segments, bands and shrinkage can be applied to the live record."""
import json, os, sys, math
REPO, SP = sys.argv[1], sys.argv[2]
sys.path.insert(0, REPO)
from engine.dataset import market_type  # noqa
from engine.scan import nearest_h  # noqa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ledger_stats import load_first  # noqa

mk = {}
for l in open(os.path.join(SP, 'raw', 'ledger_markets.jsonl')):
    m = json.loads(l); mk[m['id']] = m
out, miss = [], 0
for r in load_first(os.path.join(SP, 'live', 'ledger.jsonl')):
    m = mk.get(r['id'])
    if not m:
        miss += 1; continue
    pts = sorted(m['hist'], key=lambda x: x['t'])
    a = None
    for p in pts:
        if p['t'] <= r['flagged_at']:
            a = p
        else:
            break
    if a is None or r['flagged_at'] - a['t'] > 3 * 3600:
        miss += 1; continue
    mid = float(a['p']) if r['side_index'] == 0 else 1 - float(a['p'])
    h = nearest_h((r['closes_at'] - r['flagged_at']) / 3600)
    out.append(dict(id=r['id'], side=r['side_index'], cat=r['category'], niche=r['niche'],
                    mt=market_type(r['category'], m.get('sportsMarketType'), m.get('negRisk')), h=h,
                    mid=mid, ask=r['ask'], fee=r['fee'], q=r['win_prob'], edge=r['edge'], y=int(r['result'] == 'won'),
                    ev=str(r.get('event_id') or r['id']), flagged_at=r['flagged_at']))
json.dump(out, open(os.path.join(SP, 'raw', 'ledger_ds.json'), 'w'))
print('ledger rows', len(out), 'skipped', miss)
