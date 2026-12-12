"""Coverage by payout range (T-pay1, docs/launch/model-audit.md "Coverage by payout range").

The unit is a side: each two-outcome market offers two bets, a cheap one and a dear one, and payout = 1 / ask is a
property of the side. Ranges are [lo, hi) on round(1 / ask, 9), as engine.backtest.pays_band.

  python3 payout.py REPO W seen     fresh Gamma pull (same fetch as the scan): pre-scoring drops per range, and Gamma's
                                    feeSchedule per category against pipeline.common.FEE_RATE  -> W/raw/seen.json
  python3 payout.py REPO W scored   the published scan (W/live/markets.json + flags.json), re-predicted with the live
                                    model.json under the current code (monotone nodes, #158 longshot cap), old (pre-#164)
                                    tier rule; one drop reason per side
  python3 payout.py REPO W ledger   the live ledger by payout range (first flag per market and side, event-clustered t)
  python3 payout.py REPO W backtest backtest.json by_pays (old rule)
"""
import json, math, os, sys, time
from collections import Counter, defaultdict

import numpy as np

REPO, W, MODE = sys.argv[1], sys.argv[2], sys.argv[3]
sys.path.insert(0, REPO)
sys.path.insert(0, os.path.join(REPO, 'scripts', 'model-audit'))
from engine import config  # noqa: E402
from engine.model import Model  # noqa: E402

INF = float('inf')
RANGES = [('<1.1x', 1, 1.1), ('1.1-1.5x', 1.1, 1.5), ('1.5-3x', 1.5, 3), ('3-5x', 3, 5),
          ('5-10x', 5, 10), ('10-20x', 10, 20), ('20x+', 20, INF)]
NAMES = [r[0] for r in RANGES]
FIVE_UP = ('5-10x', '10-20x', '20x+')


def rng(ask):
    if not ask or ask <= 0:
        return None
    x = round(1.0 / ask, 9)
    return next((n for n, lo, hi in RANGES if lo <= x < hi), '<1.1x')


def with_5up(d):
    """Add a '5x+' total of the three sub-ranges to a {range: Counter or number} dict."""
    out = dict(d)
    if isinstance(next(iter(d.values())), Counter):
        tot = Counter()
        for k in FIVE_UP:
            tot.update(d.get(k, Counter()))
    else:
        tot = sum(d.get(k, 0) for k in FIVE_UP)
    out['5x+'] = tot
    return out


ORDER = NAMES[:5] + ['5x+'] + NAMES[5:]


def cfg_load():
    return config.load(os.path.join(REPO, 'config', 'demo.json'))


# ---------------------------------------------------------------- seen (fresh Gamma pull)
def seen():
    from pipeline.common import GAMMA, SAMPLE_TAGS, classify, http, parse_ts, FEE_RATE
    from engine.dataset import market_type
    from engine.scan import nearest_h
    cfg = cfg_load()
    V = json.load(open(os.path.join(W, 'live', 'model.json')))['vocab']
    now = time.time()
    seen_ids, rows = set(), []
    fees = defaultdict(Counter)
    for tag in SAMPLE_TAGS:  # engine.scan.fetch_open, inlined so the raw market dicts keep feeSchedule
        for off in range(0, cfg.scan_events_per_tag, 100):
            evs = http('GET', f'{GAMMA}/events', params=dict(limit=100, offset=off, closed='false', active='true',
                                                             order='volume', ascending='false', tag_slug=tag))
            for e in evs:
                tags = [t.get('slug') for t in (e.get('tags') or []) if t.get('slug')]
                cat, niche = classify(tags)
                for m in e.get('markets') or []:
                    if m.get('id') in seen_ids or m.get('closed') or not m.get('acceptingOrders'):
                        continue
                    seen_ids.add(m['id'])
                    fs = m.get('feeSchedule') or {}
                    fees[cat][(fs.get('rate'), fs.get('exponent'), fs.get('takerOnly'), m.get('feesEnabled'))] += 1
                    rows.append((e, m, cat, niche))
            if len(evs) < 100:
                break
    # the raw rows, so later splits don't need another pull
    os.makedirs(os.path.join(W, 'raw'), exist_ok=True)   # before the first write here (later.md: makedirs order)
    keep = ('id', 'outcomes', 'bestBid', 'bestAsk', 'endDate', 'gameStartTime', 'sportsMarketType', 'negRisk',
            'feeSchedule', 'feesEnabled', 'question')
    json.dump(dict(pulled_at=int(now), rows=[dict(event_id=e.get('id'), cat=cat, niche=niche,
                                                  **{k: m.get(k) for k in keep}) for e, m, cat, niche in rows]),
              open(os.path.join(W, 'raw', 'open_pull.json'), 'w'))
    model = Model.from_json(cfg, json.load(open(os.path.join(W, 'live', 'model.json'))))
    per = defaultdict(Counter)
    for e, m, cat, niche in rows:
        outs = json.loads(m.get('outcomes') or '[]')
        bid, ask = m.get('bestBid'), m.get('bestAsk')
        refs = [r for r in (parse_ts(m.get(k)) for k in ('endDate', 'gameStartTime')) if r]
        if len(outs) != 2:
            per['no price']['not two-outcome'] += 1
            continue
        if bid is None or ask is None or not refs or not (0 < float(bid) < float(ask) < 1):
            per['no price']['no two-sided book'] += 2
            continue
        bid, ask = float(bid), float(ask)
        mt = market_type(cat, m.get('sportsMarketType'), m.get('negRisk'))
        hours = (min(refs) - now) / 3600
        h = nearest_h(hours)
        n = V['niche'].index(niche) if niche in V['niche'] else -1
        if h is None:
            why = 'over 10 days' if hours > 240 else 'under 0.5h or started'
        elif cat not in V['cat'] or mt not in V['mt']:
            why = 'no model for category/type'
        elif model.predict((ask + bid) / 2, h, V['cat'].index(cat), n, V['mt'].index(mt)) is None:
            why = 'no model node'
        else:
            why = 'scored'
        for a in (ask, 1 - bid):
            per[rng(a)][why] += 1
    out = dict(pulled_at=int(now), markets=len(rows), per={k: dict(v) for k, v in per.items()},
               fees={c: [dict(rate=k[0], exponent=k[1], taker_only=k[2], fees_enabled=k[3], n=n)
                         for k, n in v.most_common()] for c, v in fees.items()},
               fee_rate_in_code=FEE_RATE)
    os.makedirs(os.path.join(W, 'raw'), exist_ok=True)
    json.dump(out, open(os.path.join(W, 'raw', 'seen.json'), 'w'), indent=1)
    print(f"pulled {len(rows)} markets at {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime(now))}")
    per = with_5up(per)
    whys = ['scored', 'over 10 days', 'under 0.5h or started', 'no model for category/type', 'no model node']
    print(f"{'range':10s} {'sides':>7s} " + ' '.join(f'{w:>26s}' for w in whys))
    for k in ORDER:
        c = per.get(k, Counter())
        n = sum(c.values())
        print(f"{k:10s} {n:7d} " + ' '.join(f"{c[w]:>18d} ({100 * c[w] / max(n, 1):4.1f}%)" for w in whys))
    print('no price:', dict(per.get('no price', {})))
    print('\nGamma feeSchedule by category (rate, exponent, takerOnly, feesEnabled): n   | FEE_RATE in code')
    for c, v in sorted(out['fees'].items()):
        print(f"  {c:12s} {[(x['rate'], x['exponent'], x['taker_only'], x['fees_enabled'], x['n']) for x in v][:4]} "
              f"| {FEE_RATE.get(c, 0.05)}")


# ---------------------------------------------------------------- scored (published scan, re-predicted)
REASONS = ['price filter', 'model below price', 'gap under 2 pts', 'spread', 'fee', 'longshot cap (#158)',
           'history (edge_low)', 'unproven', 'per-event cap', 'BEST']


def scored():
    cfg = cfg_load()  # `validated` is taken from the published row (old backtest record)
    md = json.load(open(os.path.join(W, 'live', 'model.json')))
    raw = Model.from_json(config.Config({**cfg, 'longshot_cap': {}}), md)
    capm = Model.from_json(cfg, md)
    V = md['vocab']
    mk = json.load(open(os.path.join(W, 'live', 'markets.json')))['markets']
    fl = {r['id']: r for r in json.load(open(os.path.join(W, 'live', 'flags.json')))['flags']}
    pmin, pmax, emin = cfg.price_min, cfg.price_max, cfg.flag_min_edge
    et = cfg.edge_tier or {}
    agree, n_s = 0, 0
    sides = []  # one dict per side
    for m in mk:
        h, cat, niche, mt = m['horizon_h'], m['category'], m['niche'], m['market_type']
        c, t = V['cat'].index(cat), V['mt'].index(mt)
        n = V['niche'].index(niche) if niche in V['niche'] else -1
        pub = fl.get(m['id'])
        for s in m['sides']:
            r0, r1 = raw.predict(s['mid'], h, c, n, t), capm.predict(s['mid'], h, c, n, t)
            if r0 is None:
                continue
            q0, lo0 = float(r0[0][0]), float(r0[1][0])
            q1, lo1 = float(r1[0][0]), float(r1[1][0])
            cost = s['ask'] + s['fee']
            n_s += 1
            agree += abs(q0 - s['win_prob']) < 1e-3
            sides.append(dict(m=m, s=s, rng=rng(s['ask']), q0=q0, q=q1, e0=q0 - cost, e=q1 - cost, elo=lo1 - cost, elo0=lo0 - cost,
                              pub_tier=(pub or {}).get('tier') if pub and pub['best']['side_index'] == s['side_index'] else None,
                              book_ok=((pub or {}).get('execution') or {}).get('book_ok'),
                              verdict=((pub or {}).get('execution') or {}).get('verdict')))
    print(f'sides re-predicted {n_s}; raw (cap off) agrees with published win_prob on {100 * agree / n_s:.1f}%')
    # old (pre-#164) rule, with the #158 cap: is_best on the capped numbers, then the per-event cap (k=2, ranked by
    # verdict then capped edge; the ledger's held slots are not reproducible here), then tier "edge" (needs book_ok,
    # known for every row the published scan enriched: capping only shrinks edges, so no new candidate appears).
    vr = {'worth it': 0, 'thin': 1}
    pr_ok = lambda x: pmin <= x['s']['mid'] < pmax and abs(x['s']['mid'] - 0.5) >= 0.005

    def tiers(ek, lk):
        by_m = defaultdict(list)
        for x in sides:
            by_m[x['m']['id']].append(x)
        best_side = {k: max(xs, key=lambda x: x[ek]) for k, xs in by_m.items()}
        passes = {id(x) for x in sides if best_side[x['m']['id']] is x and pr_ok(x) and x[ek] >= emin
                  and x[lk] > 0 and x['m']['validated']}
        ev = defaultdict(list)
        for x in sides:
            if id(x) in passes:
                ev[x['m'].get('event_id') or x['m']['id']].append(x)
        capped = set()
        for xs in ev.values():
            xs.sort(key=lambda x: (vr.get(x['verdict'], 2), -x[ek]))
            capped.update(id(x) for x in xs[cfg.get('max_best_per_event', 2):])
        out = {}
        for x in sides:
            if id(x) in passes and id(x) not in capped:
                out[id(x)] = 'best'
            elif (best_side[x['m']['id']] is x and et.get('price_min', 0.03) <= x['s']['mid'] < pmax
                  and abs(x['s']['mid'] - 0.5) >= 0.005 and x[ek] >= emin
                  and x['s']['model_neff'] >= et.get('min_neff', 40) and x['book_ok']):
                out[id(x)] = 'edge'
        return out, capped, passes

    t0, _, p0 = tiers("e0", "elo0")
    # check against the published scan: its own numbers pass is_best on 1,027 markets (474 best + 553 capped)
    pub_pass = sum(1 for m in mk if pmin <= m['best']['mid'] < pmax and abs(m['best']['mid'] - 0.5) >= 0.005
                   and m['best']['edge'] >= emin and m['best']['edge_low'] > 0 and m['validated'])
    print(f"is_best passes: published numbers {pub_pass}; re-predicted, cap off {len(p0)} (the gap is the #158 "
          f"monotone-node rule); tiers cap off: best {sum(v == 'best' for v in t0.values())}, "
          f"edge {sum(v == 'edge' for v in t0.values())} (published 474 / 2137; also the ledger's held slots)")
    t1, capped, p1 = tiers("e", "elo")
    print(f"is_best passes with the cap: {len(p1)}")
    for x in sides:
        x['tier'] = t1.get(id(x))
        x['tier_raw'] = t0.get(id(x))
        x['ev_capped'] = id(x) in capped
        # one reason per side, the engine's order; the raw model's opinion first, then the cap as a gate
        s = x['s']
        if not pr_ok(x):
            why = 'price filter'
        elif x['q0'] - s['mid'] <= 0:
            why = 'model below price'
        elif x['q0'] - s['mid'] < emin:
            why = 'gap under 2 pts'
        elif x['q0'] - s['ask'] < emin:
            why = 'spread'
        elif x['e0'] < emin:
            why = 'fee'
        elif x['e'] < emin:
            why = 'longshot cap (#158)'
        elif x['elo'] <= 0:
            why = 'history (edge_low)'
        elif not x['m']['validated']:
            why = 'unproven'
        elif x.get('ev_capped'):
            why = 'per-event cap'
        else:
            why = 'BEST'
        x['why'] = why
    nb = sum(x['tier'] == 'best' for x in sides)
    ne = sum(x['tier'] == 'edge' for x in sides)
    assert sum(x['why'] == 'BEST' for x in sides) == nb
    pb = sum(x['pub_tier'] == 'best' for x in sides)
    pe = sum(x['pub_tier'] == 'edge' for x in sides)
    print(f'published tiers (no cap): best {pb}, edge {pe}; re-predicted old rule with cap: best {nb}, edge {ne}')
    # sanity: the same replay with the cap off should land on the published counts
    pos_raw = sum(x['e0'] > 0 for x in sides)
    print(f'markets with a side edge > 0: raw {len({x["m"]["id"] for x in sides if x["e0"] > 0})}, '
          f'capped {len({x["m"]["id"] for x in sides if x["e"] > 0})} (sides raw {pos_raw})')

    agg = defaultdict(Counter)
    for x in sides:
        a = agg[x['rng']]
        a['scored'] += 1
        a['edge>0 raw'] += x['e0'] > 0
        a['edge>0'] += x['e'] > 0
        a['q<mid raw'] += x['q0'] < x['s']['mid']
        a['cap binds'] += abs(x['q'] - x['q0']) > 1e-9
        a['cap binds up'] += x['q'] < x['q0'] - 1e-9  # the model wanted this side higher than the cap allows
        a['tier best'] += x['tier'] == 'best'
        a['tier edge'] += x['tier'] == 'edge'
        a['pub best'] += x['pub_tier'] == 'best'
        a['pub edge'] += x['pub_tier'] == 'edge'
        a['raw best'] += x['tier_raw'] == 'best'
        a['raw edge'] += x['tier_raw'] == 'edge'
        a['raw tier any <40%'] += bool(x['tier_raw']) and x['q0'] < 0.4
        a['tier any <40%'] += bool(x['tier']) and x['q'] < 0.4
        a['why ' + x['why']] += 1
        a['fee_pts_x1000'] += round(x['s']['fee'] * 1e5)
        a['half_spread_x1000'] += round((x['s']['ask'] - x['s']['mid']) * 1e5)
        a['gap_x1000'] += round((x['q0'] - x['s']['mid']) * 1e5)
    agg = with_5up(agg)
    print(f"\n{'range':9s} {'scored':>7s} {'edge>0':>7s} {'(raw)':>6s} {'best':>5s} {'edge':>5s} {'pub b/e':>9s} "
          f"{'q<mid':>6s} {'capbind':>7s} {'fee':>5s} {'hs':>5s} {'gap':>6s} {'<40%':>5s}")
    for k in ORDER:
        a = agg.get(k, Counter())
        n = max(a['scored'], 1)
        print(f"{k:9s} {a['scored']:7d} {a['edge>0']:7d} {a['edge>0 raw']:6d} {a['tier best']:5d} {a['tier edge']:5d} "
              f"{a['pub best']:4d}/{a['pub edge']:<4d} {100 * a['q<mid raw'] / n:5.1f}% {100 * a['cap binds'] / n:6.1f}% "
              f"{a['fee_pts_x1000'] / n / 1000:5.2f} {a['half_spread_x1000'] / n / 1000:5.2f} {a['gap_x1000'] / n / 1000:6.2f} "
              f"{a['tier any <40%']:5d}  raw b/e {a['raw best']}/{a['raw edge']} raw<40% {a['raw tier any <40%']}")
    print('\nfee, hs (ask - mid) and gap (raw q - mid) are mean points per side. <40% = tiered rows the web default floor hides')
    print(f"\n{'range':9s} " + ' '.join(f'{r[:12]:>12s}' for r in REASONS))
    for k in ORDER:
        a = agg.get(k, Counter())
        n = max(a['scored'], 1)
        print(f"{k:9s} " + ' '.join(f"{a['why ' + r]:>6d} {100 * a['why ' + r] / n:4.1f}%" for r in REASONS))
    # tradable (#164) segments: the payout mix of live sides inside the pinned segments
    seg = set((cfg.tradable or {}).get('segments', {}))
    tr = Counter(x['rng'] for x in sides if f"{x['m']['niche']}|{x['m']['market_type']}|{x['m']['horizon_h']}" in seg)
    print('\nsides in the pinned tradable segments (#164) by range:', dict(with_5up(tr)))
    # the cap's room vs the edge a long shot needs: smallest price where a 2-pt edge is possible at all
    print('\nlargest edge the cap allows at a tight book (half-spread 0.5c, sports fee 5%):')
    for p in (0.05, 0.07, 0.10, 0.15, 0.20, 0.25, 0.33, 0.5, 0.67, 0.8, 0.9):
        print(f'  price {p:.2f} ({1 / p:5.1f}x): cap room {100 * 0.35 * min(p, 1 - p):5.2f} pts - 0.5 - fee '
              f'{100 * 0.05 * p * (1 - p):4.2f} = {100 * (0.35 * min(p, 1 - p) - 0.005 - 0.05 * p * (1 - p)):5.2f} pts')
    json.dump({k: dict(v) for k, v in agg.items()}, open(os.path.join(W, 'raw', 'scored_by_range.json'), 'w'), indent=1)


# ---------------------------------------------------------------- ledger
def ledger():
    from ledger_stats import load_first, ct
    rows = load_first(os.path.join(W, 'live', 'ledger.jsonl'))
    by = defaultdict(list)
    for r in rows:
        by[rng(r['ask'])].append(r)
    by = with_5up_lists(by)
    print(f"first graded {len(rows)}")
    print(f"{'range':9s} {'graded':>6s} {'events':>6s} {'pred':>6s} {'won':>6s} {'ask':>6s} {'pred_e':>6s} {'pts':>6s} {'t':>6s}")
    for k in ORDER + ['all']:
        rs = rows if k == 'all' else by.get(k, [])
        if not rs:
            print(f'{k:9s} {0:6d}')
            continue
        y = np.array([r['result'] == 'won' for r in rs], float)
        a = np.array([r['ask'] for r in rs]); f = np.array([r['fee'] for r in rs])
        q = np.array([r['win_prob'] for r in rs]); e = np.array([r['edge'] for r in rs])
        ev = [str(r.get('event_id') or r['id']) for r in rs]
        pnl = y - a - f
        print(f"{k:9s} {len(rs):6d} {len(set(ev)):6d} {100 * q.mean():5.1f}% {100 * y.mean():5.1f}% {100 * a.mean():5.1f}% "
              f"{100 * e.mean():6.1f} {100 * pnl.mean():6.1f} {ct(pnl, ev):6.2f}")


def with_5up_lists(d):
    out = dict(d)
    out['5x+'] = [r for k in FIVE_UP for r in d.get(k, [])]
    return out


# ---------------------------------------------------------------- backtest by_pays
def backtest():
    b = json.load(open(os.path.join(W, 'live', 'backtest.json')))
    hl = str(b.get('chosen_half_life_days'))
    bp = b['results'][hl]['by_pays']
    print(f"backtest.json (old rule, half-life {hl}) by_pays; tradable marker: {bool(b.get('tradable'))}")
    for tier in ('best', 'edge'):
        for k, v in bp[tier].items():
            if v.get('flags'):
                print(f"  {tier:4s} {k:7s} flags {v['flags']:6d} ev {v['events']:5d} predicted {100 * v['predicted_win_rate']:5.1f}% "
                      f"won {100 * v['win_rate']:5.1f}% price {100 * v['avg_price']:5.1f} pnl {v['pnl_cents_per_share']:6.2f} t {v['t_stat']:6.2f}")
            else:
                print(f'  {tier:4s} {k:7s} flags 0')


{'seen': seen, 'scored': scored, 'ledger': ledger, 'backtest': backtest}[MODE]()
