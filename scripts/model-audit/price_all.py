"""Price every market in data/markets.jsonl with the pipeline's own history() + snapshot(); writes data/sample.jsonl
(whole events) and data/snapshots.jsonl in the pipeline format, plus per-snapshot extras (moves24, flat_h).
Resumable via data/done.txt."""
import json, os, sys, threading
from concurrent.futures import ThreadPoolExecutor, as_completed
REPO, D = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(REPO, 'pipeline'))
import fetch_prices as fp  # noqa
from common import jl_read  # noqa

SAMPLE, SNAPS, DONE = (os.path.join(D, f) for f in ('sample.jsonl', 'snapshots.jsonl', 'done.txt'))
if not os.path.exists(SAMPLE):
    os.replace(os.path.join(D, 'markets.jsonl'), SAMPLE)
ms = jl_read(SAMPLE)
done = set(open(DONE).read().split()) if os.path.exists(DONE) else set()
todo = sorted((m for m in ms if m['id'] not in done), key=lambda m: -m['ref_ts'])
print('markets', len(ms), 'todo', len(todo), flush=True)
lock = threading.Lock()


def extras(pts, target):
    pre = [p['p'] for p in pts if target - 86400 <= p['t'] <= target]
    allp = [p for p in pts if p['t'] <= target]
    moves = sum(1 for a, b in zip(pre, pre[1:]) if a != b)
    flat = None
    if allp:
        last = allp[-1]['p']
        for p in reversed(allp):
            if p['p'] != last:
                flat = round((target - p['t']) / 3600, 1); break
        if flat is None:
            flat = round((target - allp[0]['t']) / 3600, 1)
    return moves, flat


def work(batch):
    toks = [m['tokens'][0] for m in batch]
    hist = fp.history(toks, 60)
    miss = [m for m in batch if not hist.get(m['tokens'][0])]
    if miss:
        hist.update(fp.windowed(miss))
    miss = [m for m in batch if not hist.get(m['tokens'][0])]
    if miss:
        hist.update(fp.history([m['tokens'][0] for m in miss], 720))
    out = []
    for m in batch:
        pts = sorted(hist.get(m['tokens'][0]) or [], key=lambda x: x['t'])
        for s in fp.snapshot(pts, m):
            s['moves24'], s['flat_h'] = extras(pts, m['ref_ts'] - s['h'] * 3600)
            out.append(s)
    with lock:
        with open(SNAPS, 'a') as f:
            for s in out:
                f.write(json.dumps(s) + '\n')
        with open(DONE, 'a') as f:
            f.write('\n'.join(m['id'] for m in batch) + '\n')
    return len(out)


batches = [todo[i:i + 20] for i in range(0, len(todo), 20)]
n = 0
with ThreadPoolExecutor(int(sys.argv[3]) if len(sys.argv) > 3 else 8) as ex:
    futs = [ex.submit(work, b) for b in batches]
    for i, f in enumerate(as_completed(futs)):
        try:
            n += f.result()
        except Exception as e:  # noqa
            print('batch error', e, flush=True)
        if i % 250 == 0:
            print(f'batches {i}/{len(batches)} snaps {n}', flush=True)
print('done', n, flush=True)
