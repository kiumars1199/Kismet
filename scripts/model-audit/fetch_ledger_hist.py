"""For a sample of graded first-flag ledger rows: Gamma market record + CLOB hourly history of token 0.
Writes raw/ledger_markets.jsonl (one row per market: gamma subset + history points)."""
import json, os, random, sys, time
from concurrent.futures import ThreadPoolExecutor

REPO = sys.argv[1]; SP = sys.argv[2]; N = int(sys.argv[3])
sys.path.insert(0, REPO); sys.path.insert(0, os.path.join(REPO, 'pipeline'))
from pipeline.common import GAMMA, http  # noqa
import fetch_prices  # noqa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ledger_stats import load_first  # noqa

rows = load_first(os.path.join(SP, 'live', 'ledger.jsonl'))
random.Random(1).shuffle(rows)
ids = []
for r in rows:
    if r['id'] not in ids:
        ids.append(r['id'])
ids = ids[:N]
out_p = os.path.join(SP, 'raw', 'ledger_markets.jsonl')
os.makedirs(os.path.dirname(out_p), exist_ok=True)
have = set()
if os.path.exists(out_p):
    have = {json.loads(l)['id'] for l in open(out_p)}
ids = [i for i in ids if i not in have]
print('to fetch', len(ids), flush=True)

KEEP = ('id', 'question', 'endDate', 'closedTime', 'gameStartTime', 'startDate', 'createdAt', 'outcomePrices',
        'clobTokenIds', 'sportsMarketType', 'negRisk', 'outcomes', 'umaEndDate')


def batch(chunk):
    ms = []
    for i in chunk:
        try:
            ms.append(http('GET', f'{GAMMA}/markets/{i}'))
        except Exception as e:  # noqa
            print('gamma', i, e)
    toks = [json.loads(m['clobTokenIds'])[0] for m in ms]
    hist = fetch_prices.history(toks, 60)
    for m, t in zip(ms, toks):
        if not hist.get(t):
            # windowed fallback around the flag
            try:
                end = time.time()
                h2 = fetch_prices.history([t], 60, end - 14 * 86400 * 2, end - 14 * 86400) or {}
                h2.update(fetch_prices.history([t], 60, end - 14 * 86400, end) or {})
            except Exception:  # noqa
                h2 = {}
            hist[t] = h2.get(t) or []
    return [dict({k: m.get(k) for k in KEEP}, hist=hist.get(t) or []) for m, t in zip(ms, toks)]


chunks = [ids[i:i + 20] for i in range(0, len(ids), 20)]
with ThreadPoolExecutor(4) as ex, open(out_p, 'a') as f:
    for k, res in enumerate(ex.map(batch, chunks)):
        for r in res:
            f.write(json.dumps(r) + '\n')
        f.flush()
        print('chunk', k, len(chunks), flush=True)
