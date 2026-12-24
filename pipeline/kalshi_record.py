"""The record of Today's Kalshi bets: do the likely ones win as often as their price says?

One bet per game, by a fixed rule nobody picks from: the most likely winner. The first crawl that sees a game within WINDOW_S of its
start writes down the side with the highest Yes price among the game's winner markets, if it is a bet Today would list (it pays at least
1.1x after the fee, and the two quotes are at most 10 points apart). The price written is Kalshi's asking price, what a buyer pays. It is
never changed afterwards. When Kalshi settles the market the row gets its result; a row with none GIVE_UP_S after the start is counted as
"no result", so nothing disappears without a trace.

State: data/kalshi_record_state.json (the Railway volume, never uploaded). Output: output/kalshi_record.json, what /results reads.
Called at the end of pipeline.fetch_kalshi.run(); a failure here never fails the crawl.
"""
import json
import os
import re
import time

WINDOW_S = 24 * 3600        # "about a day before": the first crawl inside this window sets the price
ASK_AFTER_S = 2 * 3600      # no game is settled sooner than this after its start
ASK_EVERY_S = 30 * 60       # one game is asked about at most this often
ASK_PER_RUN = 200
GIVE_UP_S = 14 * 86_400
MIN_PAYS, MAX_SPREAD_CENTS = 1.1, 10
RECENT = 12
FEE = 0.07                  # Kalshi's general schedule, the same rule as apps/web/lib/kalshiId.ts
# the same tests as apps/web/lib/kalshiGame.ts: a whole game's winner market, never a half or a map, never esports
GAME = re.compile(r"^KX[A-Z0-9]+GAME$")
ESPORTS = re.compile(r"CS2|CSGO|LOL|DOTA|VALORANT|ESPORT")
PART = re.compile(r"[A-Z]\d(?:Q|H|P|INN|MAP|SET)(?=[A-Z])|QTR|QUARTER|HALF|PERIOD|INNING|F5")
BANDS = ((0, 50), (50, 60), (60, 70), (70, 80), (80, 100))


def cost(ask):
    """What a $1 contract costs with the fee (ask in dollars)."""
    return ask + FEE * ask * (1 - ask)


def _whole_game(m):
    series = str(m.get("ticker", "")).split("-")[0].upper()
    return bool(GAME.match(series)) and not ESPORTS.search(series) and not PART.search(series) and "esport" not in str(m.get("topic", "")).lower()


def favourites(markets, now):
    """{event_ticker: row} for the games starting within WINDOW_S that have a listable most likely winner."""
    games = {}
    for m in markets:
        start = m.get("start_ts")
        if start and 0 < start - now <= WINDOW_S and _whole_game(m) and m.get("event_ticker"):
            games.setdefault(m["event_ticker"], []).append(m)
    out = {}
    for event, ms in games.items():
        if len(ms) < 2 or any(not m.get("yes_ask_cents") or not m.get("yes_bid_cents") for m in ms):
            continue   # one side only, or a side nobody trades: which one is likeliest can't be told
        m = max(ms, key=lambda x: (x["yes_ask_cents"], x["ticker"]))
        ask = m["yes_ask_cents"] / 100
        if not 0 < ask < 1 or 1 / cost(ask) < MIN_PAYS or m["yes_ask_cents"] - m["yes_bid_cents"] > MAX_SPREAD_CENTS:
            continue
        out[event] = {"ticker": m["ticker"], "title": m.get("title", ""), "pick": m.get("subtitle", ""), "topic": m.get("topic", ""),
                      "ask": round(ask, 4), "at": int(now), "start": int(m["start_ts"])}
    return out


def settle(client, open_rows, now, deadline=None):
    """Asks Kalshi for the results of started games. Mutates `open_rows` (asked_at); returns {event: "yes" | "no"}."""
    client.deadline = deadline
    due = sorted((e for e, r in open_rows.items() if now - r["start"] >= ASK_AFTER_S and now - (r.get("asked") or 0) >= ASK_EVERY_S),
                 key=lambda e: (open_rows[e].get("asked") or 0, open_rows[e]["start"]))[:ASK_PER_RUN]
    by_ticker = {open_rows[e]["ticker"]: e for e in due}
    tickers, out = list(by_ticker), {}
    for i in range(0, len(tickers), 20):
        batch = tickers[i:i + 20]
        for m in client.get("/markets", tickers=",".join(batch)).get("markets") or []:
            if m.get("result") in ("yes", "no") and m.get("ticker") in by_ticker:
                out[by_ticker[m["ticker"]]] = m["result"]
        for t in batch:
            open_rows[by_ticker[t]]["asked"] = int(now)
    return out


def _figures(rows):
    n = len(rows)
    if not n:
        return {"n": 0, "won": None, "said": None, "ret": None}
    won = sum(r["won"] for r in rows)
    return {"n": n, "won": round(won / n, 4), "said": round(sum(r["ask"] for r in rows) / n, 4),
            "ret": round(sum((1 / cost(r["ask"]) if r["won"] else 0) - 1 for r in rows) / n, 4)}   # per $1 staked, after the fee


def summary(state, now):
    done = [r for r in state["done"] if r.get("won") is not None]
    bands = []
    for lo, hi in BANDS:
        rows = [r for r in done if lo <= round(r["ask"] * 100, 2) < hi]
        bands.append({"lo": lo, "hi": hi, **_figures(rows)})
    return {"meta": {"updated_at": int(now), "since": state.get("since"), "waiting": len(state["open"]), "no_result": len(state["done"]) - len(done)},
            "all": _figures(done), "bands": bands,
            "recent": [{k: r[k] for k in ("ticker", "title", "pick", "topic", "ask", "start", "won")} for r in sorted(done, key=lambda r: (-r["start"], r["ticker"]))[:RECENT]]}


def load(path):
    """The state, or a new one when there is no file yet. An unreadable file raises: a record is never quietly started over."""
    if not os.path.exists(path):
        return {"since": None, "open": {}, "done": []}
    with open(path) as f:
        return json.load(f)


def _write(path, data):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path + ".tmp", "w") as f:
        json.dump(data, f)
    os.replace(path + ".tmp", path)


def update(markets, client, state_path, out_path, now=None, deadline=None):
    now = time.time() if now is None else now
    state = load(state_path)
    seen = set(state["open"]) | {r["event"] for r in state["done"]}
    for event, row in favourites(markets, now).items():
        if event not in seen:
            state["open"][event] = row
            state["since"] = state["since"] or int(now)
    _write(state_path, state)   # the prices first: a failed result check must not lose them
    try:
        results = settle(client, state["open"], now, deadline)
    except Exception as e:  # noqa: BLE001 — asked again next run
        print(f"[kalshi] record: results not read this time ({type(e).__name__})")
        results = {}
    for event, row in list(state["open"].items()):
        result = results.get(event)
        if result is None and now - row["start"] <= GIVE_UP_S:
            continue
        del state["open"][event]
        row.pop("asked", None)
        state["done"].append({"event": event, **row, "won": None if result is None else result == "yes"})
    _write(state_path, state)
    out = summary(state, now)
    _write(out_path, out)
    return out
