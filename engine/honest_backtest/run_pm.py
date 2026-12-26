"""Polymarket side of the soccer backtest: Gamma events -> moneyline markets -> BUY prints (pipeline.buyprices.polymarket)."""
import json
from collections import Counter
from datetime import datetime, timedelta, timezone

from engine.honest_backtest import core, footballdata, teams
from engine.honest_backtest.run import SEASONS
from pipeline.buyprices import polymarket as pm

# football-data division -> Polymarket Gamma tag slug (a wrong slug just returns no events)
PM_TAGS = {"E0": "epl", "SP1": "la-liga", "D1": "bundesliga", "I1": "serie-a", "F1": "ligue-1", "E1": "efl-championship",
           "N1": "eredivisie", "P1": "primeira-liga", "SC0": "scottish-premiership", "T1": "super-lig"}


def iso(ts):
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def list_events(client, tag, lo_ts, hi_ts, step_days=5):
    out, t = {}, lo_ts
    while t < hi_ts:
        t2 = min(t + step_days * 86400, hi_ts)
        off = 0
        while True:
            d = client.get_json(f"{pm.GAMMA}/events", {"tag_slug": tag, "closed": "true", "limit": 50, "offset": off,
                                                      "end_date_min": iso(t), "end_date_max": iso(t2)}) or []
            for e in d:
                out[e["slug"]] = e
            if len(d) < 50:
                break
            off += 50
        t = t2
    return list(out.values())


def run_league(client, div, tag, cache_dir, max_games=None, log=print, cov=None):
    cov = cov if cov is not None else Counter()
    fixtures = [f for s in SEASONS for f in footballdata.load(s, div, cache_dir) if f.collect]
    if not fixtures:
        return []
    lo, hi = min(f.start_ts for f in fixtures), max(f.start_ts for f in fixtures)
    lo = max(lo, int(datetime(2025, 3, 1, tzinfo=timezone.utc).timestamp()))
    picks, games = [], 0
    for e in sorted(list_events(client, tag, lo, hi + 86400), key=lambda e: e["endDate"]):
        if max_games is not None and games >= max_games:
            break
        mk = [m for m in e.get("markets", []) if isinstance(m.get("clobTokenIds"), str)]
        if len(mk) != 3 or " vs" not in e.get("title", ""):
            cov["pm_events_not_3way"] += 1
            continue
        cov["pm_events_listed"] += 1
        tm = tuple(x.strip() for x in e["title"].replace("vs.", "vs").split(" vs ", 1))
        d = int(datetime.fromisoformat(e["endDate"].replace("Z", "+00:00")).replace(hour=0, minute=0, second=0).timestamp())
        hit = teams.match_fixture(tm, d, fixtures)
        if hit is None:
            cov["pm_events_without_fixture"] += 1
            continue
        fx, _ = hit
        outs = {m["conditionId"]: ("draw" if (m.get("groupItemTitle") or "").lower().startswith("draw") else
                                   teams.outcome_of(m.get("groupItemTitle"), fx)) for m in mk}
        if sorted(o for o in outs.values() if o) != ["away", "draw", "home"]:
            cov["pm_events_label_unusable"] += 1
            continue
        truth = {}
        for m in mk:
            pr = json.loads(m["outcomePrices"])
            truth[outs[m["conditionId"]]] = float(pr[0]) == 1.0
        if truth[{"H": "home", "D": "draw", "A": "away"}[fx.result]] is not True:
            cov["pm_events_result_disagrees_with_csv"] += 1
            continue
        cov["pm_events_matched"] += 1
        games += 1
        fair = core.fair_points(fx.collect)
        for m in mk:
            out = outs[m["conditionId"]]
            cov["pm_markets_matched"] += 1
            yes_tok, no_tok = json.loads(m["clobTokenIds"])
            rows = pm.fetch_buys(client, m["conditionId"], since_ts=fx.collect.ts, until_ts=fx.start_ts)
            any_buy = False
            for side, tok in (("yes", yes_tok), ("no", no_tok)):
                prob = fair[out].prob if side == "yes" else 1 - fair[out].prob
                # "polymarket" = conservative price (PRIMARY); "polymarket_raw" = the print as it came (maker fills included)
                for venue, cons in (("polymarket", True), ("polymarket_raw", False)):
                    buys = [b for b in pm.buy_prices(rows, m, tok, conservative=cons) if b.ts >= fx.collect.ts]
                    any_buy |= bool(buys)
                    p = core.find_pick(prob, fair[out], buys, [], fx.start_ts, "collect", sport="soccer", league=div, venue=venue,
                                       event_key=fx.key, market_id=m["conditionId"], side=side, won=int(truth[out] == (side == "yes")))
                    if p:
                        picks.append(p)
            cov["pm_markets_with_buyable_price"] += int(any_buy)
        if games % 10 == 0:
            log(f"pm {div}: {games} games, {len(picks)} picks")
    return picks
