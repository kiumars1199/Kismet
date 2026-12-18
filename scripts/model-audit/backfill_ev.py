"""Gamma market id -> event id for ledger rows logged before event_id existed."""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, sys.argv[1])
from pipeline.common import GAMMA, http  # noqa
SP = sys.argv[2]
ids = sorted({r['id'] for r in map(json.loads, open(os.path.join(SP, 'live', 'ledger.jsonl'))) if not r.get('event_id')})
out_p = os.path.join(SP, 'raw', 'event_ids.json')
have = json.load(open(out_p)) if os.path.exists(out_p) else {}


def one(i):
    try:
        m = http('GET', f'{GAMMA}/markets/{i}')
        ev = (m.get('events') or [{}])[0].get('id')
        return i, ev
    except Exception:  # noqa
        return i, None


with ThreadPoolExecutor(8) as ex:
    for i, ev in ex.map(one, [i for i in ids if i not in have]):
        have[i] = ev
json.dump(have, open(out_p, 'w'))
print('mapped', sum(1 for v in have.values() if v), 'of', len(have))
