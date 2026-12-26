"""Build backtest candidate rows: for each past market, side and decision time, the REAL buy price and the fair
probability computed only from data available at that price's timestamp.

Row = dict(topic, venue, market_id, side 'yes'|'no', h (hours before expiry of the decision grid point), buy_ts, price,
fee, expiry, event (cluster key), won, kind, + estimator inputs).  Rows go to data/estimators/<topic>_rows.jsonl.

Leak rules (tests in engine/tests/test_estimators_build.py):
  * the decision grid is fixed from the expiry, never from prices or outcomes;
  * the price is the first BUY print / candle ask at or after the grid time (a price somebody could have paid);
  * spot and vol use only candles that CLOSED at or before buy_ts; the forecast is the NBM cycle issued >= 2 h
    before buy_ts;
  * `won` is read last and is never an input to fair.

usage: python -m engine.estimators.build crypto bitcoin 2026-01-01 2026-11-25
       python -m engine.estimators.build weather 2026-03-01 2026-11-25
"""
from __future__ import annotations

import datetime
import json
import os
import random
import sys

from engine.estimators import crypto, venue_data as V, weather as W
from pipeline.spot import feeds, fetch as spotfetch, http
from pipeline.weather import nbm

CRYPTO_HOURS = (24, 12, 6, 3, 1)
GRAN = 300
KALSHI_WEATHER = {   # series -> (station for NBM, city)
    "KXHIGHNY": ("KNYC", "New York"), "KXHIGHCHI": ("KMDW", "Chicago"), "KXHIGHMIA": ("KMIA", "Miami"),
    "KXHIGHPHIL": ("KPHL", "Philadelphia"), "KXHIGHAUS": ("KAUS", "Austin"), "KXHIGHDEN": ("KDEN", "Denver"),
}
WEATHER_HOURS = (40, 28, 16)     # before the market's close_time (local midnight ending the target day)
SYM = {"bitcoin": "BTC", "ethereum": "ETH"}


def within_for(h: float) -> int:
    """How long after the grid time a print still counts as 'the price at that time'."""
    return int(min(0.25 * h * 3600, 3600))


def crypto_rows_for_market(m: dict, ev_slug: str, trades: list[dict], c5: dict, hours=CRYPTO_HOURS) -> list[dict]:
    """Candidate rows for one resolved Polymarket price-threshold market. `trades` = data-api rows for its condition."""
    spec, _ = crypto.parse(m.get("question"), m.get("description"), _iso(m.get("endDate")))
    if spec is None:
        return []
    try:
        op = [float(x) for x in json.loads(m["outcomePrices"])]
        outs = [o.lower() for o in json.loads(m["outcomes"])]
    except (KeyError, ValueError):
        return []
    if outs != ["yes", "no"] or sorted(op) != [0.0, 1.0]:
        return []                                  # unresolved or split resolution
    yes_won = op[0] == 1.0
    rows = []
    for h in hours:
        flag = spec["expiry"] - 60 - h * 3600
        for idx, side in ((0, "yes"), (1, "no")):
            t = V.first_buy(trades, idx, flag, within_for(h), spec["expiry"] - 60)
            if t is None:
                continue
            ts, price = int(t["timestamp"]), float(t["price"])
            if not 0.0 < price < 1.0:
                continue
            spot = feeds.spot_at(c5, ts, gran=GRAN)
            vol = crypto.realized_vol(feeds.hourly_closes_before(c5, ts, crypto.VOL_HOURS, gran=GRAN))
            if spot is None or vol is None:
                continue
            fee, fsrc = V.pm_fee_market(m, price, "crypto")
            fair = {mth: crypto.prob(spec, spot, vol, ts, mth) for mth in crypto.CDFS}
            if side == "no":
                fair = {k: 1 - v for k, v in fair.items()}
            rows.append(dict(topic="crypto", venue="polymarket", market_id=m["conditionId"], side=side, h=h, buy_ts=ts,
                             price=price, fee=fee, fee_src=fsrc, size=t.get("size"),
                             kind="pm_buy_trade", expiry=spec["expiry"], event=crypto.cluster(spec),
                             won=(yes_won if side == "yes" else not yes_won), sym=spec["sym"], strike=spec["lo"],
                             spec_kind=spec["kind"], spot=spot, sigma=vol, fair=fair, slug=ev_slug))
    return rows


def _iso(s):
    return V._ts(s)


def day_list(start: datetime.date, end: datetime.date, step: int = 1, offset: int = 0, seed: int = 7) -> list[datetime.date]:
    """start..end every `step`-th day from `offset`, in a fixed shuffled order: stopping a run early leaves a sample
    spread evenly over time (not just its first weeks)."""
    days = [start + datetime.timedelta(days=i) for i in range((end - start).days + 1)][offset::step]
    random.Random(seed).shuffle(days)
    return days


def build_crypto(asset: str, days: list, out: str, get=http.cached_get, log=print) -> int:
    c5 = spotfetch.load(SYM[asset], GRAN)
    if not c5:
        raise SystemExit(f"no spot data: run pipeline.spot.fetch {SYM[asset]} first")
    n = 0
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "a") as f:
        for d in days:
            ev = V.pm_event(f"{asset}-above", d, get)
            if ev:
                for m in ev["markets"]:
                    spec, _ = crypto.parse(m.get("question"), m.get("description"), _iso(m.get("endDate")))
                    if spec is None:
                        continue
                    trades = V.pm_trades(m["conditionId"], spec["expiry"] - 25 * 3600, get=get)
                    for r in crypto_rows_for_market(m, ev["slug"], trades, c5):
                        f.write(json.dumps(r) + "\n")
                        n += 1
                f.flush()
                log(f"{asset} {d}: {n} rows")
    return n


# ---------------------------------------------------------------- weather

def weather_rows_for_market(series: str, m: dict, candles: list[dict], cycles: dict, hours=WEATHER_HOURS, series_fee=None) -> list[dict]:
    """Candidate rows for one resolved Kalshi KXHIGH market.  `cycles(ts)` -> (cycle_dict, issued_ts) for the latest NBM
    cycle available (issued + 2 h) at or before ts, or None. Stores the raw forecast; fair is applied per walk-forward
    block in engine.estimators.backtest because the error model is refit there."""
    station, city = KALSHI_WEATHER[series]
    spec = W.kalshi_spec(m)
    day = W.event_date(m["event_ticker"])
    if spec is None or day is None or m.get("result") not in ("yes", "no"):
        return []
    try:
        obs = float(m["expiration_value"])
    except (KeyError, TypeError, ValueError):
        return []
    close = V._ts(m["close_time"])
    yes_won = m["result"] == "yes"
    rows = []
    for h in hours:
        flag = close - h * 3600
        for side in ("yes", "no"):
            q = V.ask_at(candles, flag, within_for(h), side)
            if q is None:
                continue
            ts, price, kind = q
            if ts >= close - 3600:
                continue
            cyc = cycles(ts)
            if cyc is None:
                continue
            cycle, issued = cyc
            fc = nbm.max_forecast(cycle, station, day)
            if fc is None:
                continue
            fee, fsrc = V.kalshi_fee(price, series_fee)
            rows.append(dict(topic="weather", venue="kalshi", market_id=m["ticker"], side=side, h=h, buy_ts=ts, price=price,
                             fee=fee, fee_src=fsrc, size=None, kind=kind, expiry=close, event=f"weather:{day}",
                             won=(yes_won if side == "yes" else not yes_won), station=station, city=city,
                             lo=None if spec["lo"] == -W.INF else spec["lo"], hi=None if spec["hi"] == W.INF else spec["hi"],
                             forecast=fc[0], nbm_xnd=fc[1], issued=issued, lead_h=(close - issued) / 3600, obs=obs,
                             day=str(day), obs_ts=close))
    return rows


def cycle_provider(stations: set[str], root=None):
    """cycles(ts): the latest NBM cycle (hourly cycles 00..23Z; we use 00/06/12/18Z) issued at least 2 h before ts."""
    def cycles(ts):
        t = ts - nbm.AVAILABLE_AFTER_S
        t -= t % (6 * 3600)
        for back in range(0, 4):             # fall back up to 3 cycles if one is missing from the archive
            tt = t - back * 6 * 3600
            dt = datetime.datetime.fromtimestamp(tt, datetime.timezone.utc)
            c = nbm.fetch_cycle(dt.date(), dt.hour, stations, root=root)
            if c:
                return c, tt
        return None
    return cycles


def event_ticker(series: str, d: datetime.date) -> str:
    return f"{series}-{d:%y}{d:%b}".upper() + f"{d.day:02d}"


def build_weather(days: list, out: str, series=None, get=http.cached_get, log=print) -> int:
    series = series or list(KALSHI_WEATHER)
    stations = {KALSHI_WEATHER[s][0] for s in series}
    cyc = cycle_provider(stations)
    n = 0
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "a") as f:
        for d in days:
            for s in series:
                for m in V.kalshi_event_markets(event_ticker(s, d), get):
                    close = V._ts(m["close_time"])
                    cut = V._ts((get(f"{V.KALSHI}/historical/cutoff", None, cache_dir="kalshi/cutoff", min_gap=V.KALSHI_GAP) or {}).get("market_settled_ts"))
                    candles = V.kalshi_candles(s, m["ticker"], close - 48 * 3600, close, 60, bool(cut and close < cut), get)
                    for r in weather_rows_for_market(s, m, candles, cyc, series_fee=V.kalshi_series_fee(s, get)):
                        f.write(json.dumps(r) + "\n")
                        n += 1
            f.flush()
            log(f"weather {d}: {n} rows")
    return n


def weather_pairs_for_market(series: str, m: dict, cycles, hours=WEATHER_HOURS) -> list[dict]:
    """Forecast/observed training pairs (no prices): one per station, day and cycle, from a settled market's observed
    value and the NBM cycles available `hours` before close. Used only to fit the error model."""
    station, _ = KALSHI_WEATHER[series]
    day = W.event_date(m["event_ticker"])
    try:
        obs = float(m["expiration_value"])
    except (KeyError, TypeError, ValueError):
        return []
    close = V._ts(m["close_time"])
    out = []
    for h in hours:
        cyc = cycles(close - h * 3600)
        if cyc is None:
            continue
        fc = nbm.max_forecast(cyc[0], station, day)
        if fc is not None:
            out.append(dict(station=station, day=str(day), issued=cyc[1], lead_h=(close - cyc[1]) / 3600, forecast=fc[0], obs=obs, obs_ts=close))
    return out


def build_weather_pairs(days: list, out: str, series=None, get=http.cached_get, log=print) -> int:
    series = series or list(KALSHI_WEATHER)
    cyc = cycle_provider({KALSHI_WEATHER[s][0] for s in series})
    n = 0
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "a") as f:
        for d in days:
            for s in series:
                ms = V.kalshi_event_markets(event_ticker(s, d), get)
                for r in (weather_pairs_for_market(s, ms[0], cyc) if ms else []):   # one market per event: the observed value is shared
                    f.write(json.dumps(r) + "\n")
                    n += 1
            f.flush()
            log(f"pairs {d}: {n}")
    return n


if __name__ == "__main__":
    a = sys.argv[1:]
    root = os.path.join(http.CACHE_ROOT, "estimators")
    D = datetime.date.fromisoformat
    if a[0] == "crypto":     # crypto <asset> <start> <end> [step] [offset]
        build_crypto(a[1], day_list(D(a[2]), D(a[3]), *(int(x) for x in a[4:6])), os.path.join(root, f"crypto_{a[1]}_rows.jsonl"))
    elif a[0] == "pairs":    # pairs <start> <end> [step] [offset] [series,series]
        build_weather_pairs(day_list(D(a[1]), D(a[2]), *(int(x) for x in a[3:5])), os.path.join(root, "weather_pairs.jsonl"),
                            series=a[5].split(",") if len(a) > 5 else None)
    else:                    # weather <start> <end> [step] [offset] [series,series]
        build_weather(day_list(D(a[1]), D(a[2]), *(int(x) for x in a[3:5])), os.path.join(root, "weather_rows.jsonl"),
                      series=a[5].split(",") if len(a) > 5 else None)
