"""The honest backtest: edge = fair - real buy price - fee, scored at the price somebody could have paid.

Leak rules (docs/launch/handoff.md):
- the fair snapshot is the last one at or before the buy time, never later, with a staleness cap;
- a closing-line fair may only meet a buy price in the last 15 minutes before the scheduled start;
- every buy is at or before the scheduled start;
- no buyable price = not scored; a pick is the FIRST candle whose edge reaches MIN_EDGE (what the live ledger counts);
- walk-forward: the fair model here has no fitted parameters (de-vigged sharp odds), so "walk-forward" is one time split with a
  7-day embargo; the last 25% of time is out of sample and nothing is tuned on it;
- t is clustered by event (engine.backtest.clustered_t).
"""
from dataclasses import dataclass
from typing import Optional

import numpy as np

from engine.backtest import clustered_t
from engine.fair.contract import BuyPrice, FairPoint, OddsSnapshot, edge
from engine.honest_backtest.devig import DEVIG

# Pre-registered (set before any outcome was looked at; do not tune after seeing out-of-sample results).
MIN_EDGE = 0.02
STALE_CAP_S = 72 * 3600
CLOSING_WINDOW_S = 15 * 60
EMBARGO_S = 7 * 86400
OOS_FRACTION = 0.25
GATE_MIN_PICKS, GATE_MIN_T = 100, 2.0
PAYOUT_BANDS = [("1.1-1.5x", 1.1, 1.5), ("1.5-3x", 1.5, 3.0), ("3-5x", 3.0, 5.0), ("5x+", 5.0, float("inf"))]
EDGE_BANDS = [("2-5", 0.02, 0.05), ("5-10", 0.05, 0.10), ("10+", 0.10, 9.0)]


def fair_points(snap: OddsSnapshot, method="shin"):
    probs, z = DEVIG(snap.decimal_odds)
    return {o: FairPoint(source=snap.source, method=method, event_key=snap.event_key, market=snap.market, line=snap.line,
                         side=o, prob=p, ts=snap.ts, detail={"z": z, "closing": snap.closing})
            for o, p in zip(snap.outcomes, probs)}


@dataclass
class Pick:
    sport: str
    league: str
    event_key: str
    market_id: str
    side: str
    start_ts: int
    buy_ts: int
    fair: float
    price: float
    fee: float
    edge: float
    won: int
    high_price: Optional[float] = None       # worst ask in the same candle (conservative check)
    high_fee: Optional[float] = None
    mode: str = "collect"
    venue: str = "kalshi"

    @property
    def pnl(self):
        return self.won - self.price - self.fee

    @property
    def pnl_high(self):
        return None if self.high_price is None else self.won - self.high_price - self.high_fee

    @property
    def payout(self):
        return 1.0 / self.price


def eligible(fp: FairPoint, buy: BuyPrice, start_ts, mode):
    """May this fair point be paired with this buy price? (the leak rules)"""
    if buy.ts > start_ts:
        return False                                   # strictly pre-game
    if mode == "collect":
        if fp.detail.get("closing"):
            return False                               # a closing line is never a buy-time snapshot
        return fp.ts <= buy.ts and buy.ts - fp.ts <= STALE_CAP_S
    if mode == "closing":
        if not fp.detail.get("closing"):
            return False
        return start_ts - CLOSING_WINDOW_S <= buy.ts
    raise ValueError(mode)


def find_pick(fair_prob, fp, buys, highs, start_ts, mode, **meta):
    """First eligible buy whose edge >= MIN_EDGE. fair_prob is the probability for the side being bought."""
    high_by_ts = {h.ts: h for h in (highs or [])}
    for b in sorted(buys, key=lambda x: x.ts):
        if not eligible(fp, b, start_ts, mode):
            continue
        e = edge(fair_prob, b)
        if e >= MIN_EDGE:
            h = high_by_ts.get(b.ts)
            return Pick(fair=fair_prob, price=b.price, fee=b.fee, edge=e, buy_ts=b.ts, start_ts=start_ts, mode=mode,
                        high_price=h.price if h else None, high_fee=h.fee if h else None, **meta)
    return None


def payout_band(price):
    x = 1.0 / price
    for name, lo, hi in PAYOUT_BANDS:
        if lo <= x < hi:
            return name
    return None                                         # under 1.1x: outside the product's range


def edge_band(e):
    for name, lo, hi in EDGE_BANDS:
        if lo <= e < hi:
            return name
    return None


def stats(picks, high=False):
    n = len(picks)
    if n == 0:
        return dict(picks=0, events=0, pts=None, t=None, win_rate=None, avg_price=None, avg_claimed_edge=None)
    pnl = np.array([(p.pnl_high if high and p.pnl_high is not None else p.pnl) for p in picks])
    evs = {}
    ev = np.array([evs.setdefault(p.event_key, len(evs)) for p in picks])
    return dict(picks=n, events=len(evs), pts=round(float(pnl.mean() * 100), 2), t=(round(clustered_t(pnl, ev), 2) if len(evs) >= 2 else None),
                win_rate=round(float(np.mean([p.won for p in picks])), 4), avg_price=round(float(np.mean([p.price for p in picks])), 4),
                avg_claimed_edge=round(float(np.mean([p.edge for p in picks]) * 100), 2))


def split(picks, oos_fraction=OOS_FRACTION, embargo=EMBARGO_S):
    """(in_sample, out_of_sample, cutoff_ts). OOS = the last 25% of the time span of the picks' start times; in-sample stops
    `embargo` before the cutoff so no in-sample bet is still open when the out-of-sample period begins."""
    if not picks:
        return [], [], None
    lo, hi = min(p.start_ts for p in picks), max(p.start_ts for p in picks)
    cut = lo + (1 - oos_fraction) * (hi - lo)
    ins = [p for p in picks if p.start_ts < cut - embargo]
    oos = [p for p in picks if p.start_ts >= cut]
    return ins, oos, int(cut)


def passes_gate1(s):
    return bool(s["picks"] >= GATE_MIN_PICKS and s["t"] is not None and s["t"] >= GATE_MIN_T and s["pts"] is not None and s["pts"] > 0)


def cells(picks, sports):
    """{(sport, payout, edge): [picks]} for every defined cell (empty ones included)."""
    out = {(s, pb[0], eb[0]): [] for s in sports for pb in PAYOUT_BANDS for eb in EDGE_BANDS}
    for p in picks:
        pb, eb = payout_band(p.price), edge_band(p.edge)
        if pb and eb and (p.sport, pb, eb) in out:
            out[(p.sport, pb, eb)].append(p)
    return out


def report(picks, sports=("soccer",)):
    ins, oos, cut = split(picks)
    ci, co = cells(ins, sports), cells(oos, sports)
    rows = []
    for key in ci:
        si, so = stats(ci[key]), stats(co[key])
        so_high = stats(co[key], high=True)
        rows.append(dict(sport=key[0], payout=key[1], edge=key[2], in_sample=si, out_of_sample=so,
                         out_of_sample_at_high=so_high, passes_gate1=passes_gate1(so),
                         passes_gate1_at_high=passes_gate1(so_high)))
    tested = [r for r in rows if r["in_sample"]["picks"] or r["out_of_sample"]["picks"]]
    return dict(cutoff_ts=cut, embargo_days=EMBARGO_S // 86400, min_edge=MIN_EDGE, stale_cap_h=STALE_CAP_S // 3600,
                cells_defined=len(rows), cells_tested=len(tested), cells=rows,
                expected_false_passes=round(len(tested) * 0.0228, 2),   # P(t >= 2) one-sided under no edge, normal approx
                gate1_passing=[(r["sport"], r["payout"], r["edge"]) for r in rows if r["passes_gate1"]],
                all=dict(in_sample=stats(ins), out_of_sample=stats(oos), out_of_sample_at_high=stats(oos, high=True)))
