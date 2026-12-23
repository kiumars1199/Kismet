"""M5 shadow ledger: forward evidence for the fair-value model, never shown to users.

data/shadow_ledger.jsonl   (the Railway volume; append-only, graded rows are rewritten in place by `shadow-grade`)
    On every scan, for matched soccer and US-sports sides: when fair - best real ask - fee >= MIN_GAP (2 pts), one row
    {ts, day, venue, market_id, id, side_index, outcome, event, event_id, sport, ask, size, fee, fair, fair_source,
     fair_status, gap_pts, closes_at, token, kalshi_ticker, mode}.
    "Best real ask": the cheaper (ask + fee) of Polymarket and, when the scan matched it, Kalshi (side.xvenue). A
    Polymarket ask is refined to the live CLOB book (best ask and the shares there); Kalshi's size is not known (null).
    `fair` is the de-vigged sharp-book chance attached by engine/fair/attach.py (side.fair).

    Dedupe (so a 2-minute scan does not write 700 rows a day for one bet):
      * fair rows (mode "fair"): one row per (market, side) per UTC day, the first scan of that day that crosses 2 pts.
        The first-ever such row is the pick (what Gate 1 and the flag ledger count); later days' rows are re-observations
        and the report scores only the first.
      * venue-only rows (mode "venue_only", fair null): one row per (market, side), ever. Written when no fair price is
        attached: ODDSPAPI_KEY missing (fair_status "no_key") or the side did not match a sportsbook line ("no_match").
        At most VENUE_ONLY_PER_SCAN new ones per scan (disk).
    The dedupe index is data/shadow_seen.json (rebuilt from the ledger if missing or unreadable).

`python -m engine shadow-grade`   settles open rows from Gamma (same source as engine/ledger.py): result, pnl per share
                                  = won - ask - fee, ret per $1 staked = pnl / (ask + fee). Only rows whose scheduled
                                  close has passed are looked up.
`python -m engine shadow-report`  Gate 1 numbers (docs/launch/model-audit.md section 11) on the settled fair rows.

Nothing here reads or writes a URL with the OddsPapi key; it never touches OddsPapi itself (the budget lives in
pipeline/odds/common.py and oddspapi.py).
"""
from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone

from pipeline.common import jl_read, taker_fee
from pipeline.fetch_closed import resolved_yes
from pipeline.odds.common import flock
from pipeline.volume import LOW_DISK, free_share

MIN_GAP = 0.02
SPORTS = {"soccer", "nba", "nfl", "nhl", "mlb", "cfb", "ncaab"}          # soccer and US sports
VENUE_ONLY_PER_SCAN = 500
BOOK_TOKENS_PER_SCAN = 300
BOOK_BUDGET_S = 10                                                     # whole CLOB refine, wall clock
BOOK_TIMEOUT_S = 5
GRADE_MAX_LOOKUPS = 200
GRADE_MAX_SECONDS = 60
GRADE_FLUSH_EVERY = 50
RETRY_NOT_CLOSED_S = 3 * 3600                                          # not closed yet / lookup error: try again in 3 h
GRADE_TIMEOUT_S = 10
RETRY_UNRESOLVED_S = 86400                                             # a void / 50-50 market is not asked about for 24 h
VENUE_ONLY_KEEP_S = 30 * 86400                                         # venue-only rows older than this are pruned on grade
MAX_FAIR_AGE_S = 12 * 3600                                             # the report scores only fair prices this fresh
FAIR_STEP_MAX_S = 300                                                  # ops/scheduler.py kills `engine fair` after this
GIVE_UP_S = 30 * 86400                                                 # an unsettled row this long past its close is left alone
GATE_MIN_PICKS, GATE_MIN_T = 100, 2.0                                  # Gate 1 (model-audit.md section 11)


def ledger_path(cfg):
    return cfg.path("data", "shadow_ledger.jsonl")


def _rm(path):
    try:
        os.remove(path)
    except OSError:
        pass


def _lock_path(cfg):
    return ledger_path(cfg) + ".lock"


def _seen_path(cfg):
    return cfg.path("data", "shadow_seen.json")


def _day(ts):
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d")


def key_set(env=None) -> bool:
    return bool((os.environ if env is None else env).get("ODDSPAPI_KEY"))


# --- logging -------------------------------------------------------------------------------------------------------

def _load_seen(cfg, day, rows_fn=jl_read):
    try:
        with open(_seen_path(cfg)) as f:
            d = json.load(f)
        venue = {str(k): float(v) for k, v in d["venue"].items()}
        fair = set(d["fair_today"]) if d.get("day") == day else set()
        return fair, venue
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        fair, venue = set(), {}
        for e in rows_fn(ledger_path(cfg)):                               # self-heal from the ledger itself
            k = f"{e.get('id')}|{e.get('side_index')}"
            if e.get("mode") == "venue_only":
                venue[k] = float(e.get("closes_at") or 0)
            elif e.get("day") == day:
                fair.add(k)
        return fair, venue


def _save_seen(cfg, day, fair, venue, now):
    venue = {k: v for k, v in venue.items() if v > now - 86400}            # a closed market is never re-logged
    tmp = _seen_path(cfg) + ".tmp"
    _rm(tmp)
    with open(tmp, "w") as f:
        json.dump({"day": day, "fair_today": sorted(fair), "venue": venue}, f, separators=(",", ":"))
    os.replace(tmp, _seen_path(cfg))


def _best_venue(s):
    """(venue, ask, fee, ticker) of the cheapest ask + fee across the venues this side is priced on."""
    opts = [("polymarket", s.get("ask"), s.get("fee"), None)]
    x = s.get("xvenue")
    if x and x.get("ask") is not None and x.get("fee") is not None:
        opts.append((x.get("venue") or "kalshi", x["ask"], x["fee"], x.get("ticker")))
    opts = [o for o in opts if o[1] is not None and o[2] is not None and 0 < o[1] < 1]
    return min(opts, key=lambda o: o[1] + o[2]) if opts else None


def candidates(rows, now, ok_key, fair_seen, venue_seen, starts=None, checked=None):
    """Rows to log from this scan's markets. -> (new rows, new fair keys, new venue-only keys)."""
    out, kf, kv = [], set(), {}
    starts = starts or {}
    checked = checked or {}
    day = _day(now)
    for r in rows:
        if r.get("venue") == "us" or r.get("niche") not in SPORTS or not r.get("closes_at") or r["closes_at"] <= now:
            continue
        toks = r.get("tokens") or []
        for s in r.get("sides") or []:
            best = _best_venue(s)
            if best is None:
                continue
            venue, ask, fee, ticker = best
            i = s.get("side_index")
            k = f"{r['id']}|{i}"
            f = s.get("fair") or {}
            base = dict(ts=int(now), day=day, venue=venue, market_id=ticker or r["id"], id=r["id"], side_index=i,
                        outcome=s.get("outcome"), event=r.get("event") or r.get("question"), event_id=r.get("event_id"),
                        sport=r.get("niche"), category=r.get("category"), ask=round(ask, 4), size=None,
                        fee=round(fee, 4), closes_at=r["closes_at"],
                        token=(toks[i] or None) if len(toks) == 2 and i in (0, 1) else None, kalshi_ticker=ticker)
            if f.get("prob") is not None:
                gap = f["prob"] - ask - fee
                if gap < MIN_GAP or k in fair_seen:
                    continue
                kf.add(k)
                out.append(dict(base, mode="fair", fair=round(f["prob"], 4), fair_source=f.get("source"),
                                fair_status="ok", fair_books=f.get("books"), fair_at=f.get("at"),
                                fair_checked_at=checked.get(r.get("niche")),
                                start_ts=starts.get(str(base["token"])),
                                gap_pts=round(gap * 100, 2)))
            elif k not in venue_seen and 0.02 < ask < 0.98 and len(kv) < VENUE_ONLY_PER_SCAN:
                kv[k] = float(r["closes_at"])
                out.append(dict(base, mode="venue_only", fair=None, fair_source=None, gap_pts=None,
                                fair_status="no_match" if ok_key else "no_key"))
    return out, kf, kv


def _books(tokens, log, budget_s=BOOK_BUDGET_S, clock=time.monotonic):
    """{token: book} from the CLOB: one try per chunk, 5 s timeout, 10 s wall clock for all chunks. Whatever is missing
    (failure or out of time) is simply absent: those rows keep the Gamma ask with size null."""
    from pipeline.common import CLOB, http
    out = {}
    start = clock()
    toks = list(dict.fromkeys(tokens))[:BOOK_TOKENS_PER_SCAN]
    for i in range(0, len(toks), 100):
        left = budget_s - (clock() - start)
        if left <= 0:
            log("shadow: books out of time; rest keep the Gamma ask")
            break
        try:
            for b in http("POST", f"{CLOB}/books", tries=1, timeout=min(BOOK_TIMEOUT_S, left),
                          json=[{"token_id": t} for t in toks[i:i + 100]]) or []:
                out[b.get("asset_id")] = b
        except Exception as err:  # noqa: BLE001  best effort
            log(f"shadow: books skipped ({type(err).__name__})")
            break
    return out


def _refine(rows, books):
    """Polymarket rows take the live book's best ask and the shares there; a fair row whose gap closes at that ask is
    dropped. Returns the rows to keep."""
    from .execution import _levels
    keep = []
    for e in rows:
        b = books.get(e["token"]) if e["venue"] == "polymarket" and e.get("token") else None
        lv = _levels(b, "asks") if b else []
        if lv:
            ask, size = lv[0]
            if 0 < ask < 1:
                e["ask"], e["size"] = round(ask, 4), round(size, 2)
                e["fee"] = round(taker_fee(e.get("category"), ask), 4)
                if e["mode"] == "fair":
                    e["gap_pts"] = round((e["fair"] - ask - e["fee"]) * 100, 2)
                    if e["gap_pts"] < MIN_GAP * 100:
                        continue
        keep.append(e)
    return keep


def _free_share(path):
    """Volume-aware share free (pipeline/volume.py, also used by the scheduler): statvfs alone reports the host disk."""
    return free_share(os.path.dirname(path) or ".")


def _low_disk(cfg, day, log, free_fn=_free_share):
    """True (and one log line a day) when the volume has under LOW_DISK free: the ledger then stops growing."""
    if free_fn(ledger_path(cfg)) >= LOW_DISK:
        return False
    mark = cfg.path("data", "shadow_lowdisk")
    try:
        said = open(mark).read().strip()
    except OSError:
        said = ""
    if said != day:
        log(f"shadow: volume under {LOW_DISK:.0%} free; not logging until it recovers")
        with open(mark, "w") as f:
            f.write(day)
    return True


def _append(path, rows):
    """Append rows, first closing a half-written last line (a killed write) so the next row starts on its own line."""
    with open(path, "ab+") as f:
        if f.seek(0, 2):
            f.seek(-1, 2)
            if f.read(1) != b"\n":
                f.write(b"\n")
        for e in rows:
            f.write((json.dumps(e) + "\n").encode())


def _fair_starts(cfg, now):
    """{token: scheduled start} from output/fair.json (side.fair itself carries no start; its shape is a data contract)."""
    from .fair import attach as fair_attach
    return {t: r["_start"] for t, r in fair_attach.load(cfg.path("output", "fair.json"), now).items() if "_start" in r}


def _checked_at(cfg) -> dict:
    """{sport: when its OddsPapi board was last fetched}. `fair_at` is when the bookmaker last CHANGED the price, so a price that
    simply didn't move looks old however recently it was confirmed; this is the other clock. A sport is left out when its board is
    newer than output/fair.json (the fair step was cut off in between), because the prices on hand are not from that board."""
    from pipeline.odds import oddspapi
    with open(cfg.path("output", "fair.json")) as f:
        built = json.load(f)["generated_at"]
    out = {}
    for sport in oddspapi.LEAGUES:
        try:
            at = json.loads(oddspapi._snap_path(sport).read_text())["fetched_at"]
        except (OSError, ValueError, KeyError, TypeError):
            continue
        # the fair step stamps `generated_at` before it fetches, so a board from the same run can be a few minutes newer
        if isinstance(at, (int, float)) and at <= built + FAIR_STEP_MAX_S:
            out[sport] = int(at)
    return out


def log_scan(cfg, rows, now, log=print, books_fn=None, env=None, free_fn=_free_share) -> int:
    """Append this scan's shadow rows. Raises on nothing it can recover from; the caller still wraps it."""
    day = _day(now)
    if _low_disk(cfg, day, log, free_fn):
        return 0
    ok_key = key_set(env)
    fair_seen, venue_seen = _load_seen(cfg, day)
    try:
        starts = _fair_starts(cfg, now)
    except Exception:  # noqa: BLE001  start is extra; rows then fall back to closes_at
        starts = {}
    try:
        checked = _checked_at(cfg)
    except Exception:  # noqa: BLE001  extra evidence; the row is logged without it
        checked = {}
    new, kf, kv = candidates(rows, now, ok_key, fair_seen, venue_seen, starts, checked)
    if not new:
        return 0
    try:
        new = _refine(new, (books_fn or _books)([e["token"] for e in new if e["venue"] == "polymarket" and e.get("token")], log))
    except Exception as err:  # noqa: BLE001  the Gamma ask is still a real quote
        log(f"shadow: book check skipped ({type(err).__name__})")
    # the index first (atomic), then the rows: a crash in between loses rows, never doubles them. Every candidate
    # key counts as seen for the day, including fair rows the live book dropped (they are not re-checked every scan).
    _save_seen(cfg, day, fair_seen | kf, {**venue_seen, **kv}, now)
    with flock(_lock_path(cfg)):
        _append(ledger_path(cfg), new)
    nf = sum(e["mode"] == "fair" for e in new)
    log(f"shadow: {nf} fair rows, {len(new) - nf} venue-only rows{'' if ok_key else ' (ODDSPAPI_KEY not set: venue prices only)'}")
    return len(new)


# --- grading -------------------------------------------------------------------------------------------------------

def _get_market(mid):
    from pipeline.common import GAMMA, http
    return http("GET", f"{GAMMA}/markets/{mid}", tries=2, timeout=GRADE_TIMEOUT_S)


def _rowkey(e):
    return (e.get("id"), e.get("side_index"), e.get("ts"), e.get("mode"))


def _apply(cfg, patch, now):
    """Write `patch` ({rowkey: fields}) into a fresh read of the ledger under the lock, and prune old venue-only rows.
    -> (rows in the file, rows graded in the file)."""
    p = ledger_path(cfg)
    with flock(_lock_path(cfg)):
        entries = jl_read(p)
        keep = [e for e in entries if not (e.get("mode") == "venue_only" and e.get("ts", now) < now - VENUE_ONLY_KEEP_S)]
        for e in keep:
            e.update(patch.get(_rowkey(e), {}))
        if patch or len(keep) != len(entries):
            tmp = p + ".tmp"
            _rm(tmp)
            with open(tmp, "w") as f:
                for e in keep:
                    f.write(json.dumps(e) + "\n")
            os.replace(tmp, p)
        return len(keep), sum("result" in e for e in keep)


def grade(cfg, get_market=None, now=None, log=print, clock=time.monotonic) -> int:
    """Settle open fair rows whose scheduled close has passed.

    Limits per run: GRADE_MAX_LOOKUPS Gamma lookups and GRADE_MAX_SECONDS of wall clock (the rest wait). Applied results
    are written to the file every GRADE_FLUSH_EVERY lookups, so a killed run keeps its work. Lookups go to the rows that
    have waited longest (oldest retry_after, else closes_at); a market that is not closed yet or whose lookup failed is
    left for 3 h, a closed one that did not resolve (void, 50-50) for 24 h, so stuck rows cannot starve newer ones.
    Results go into a fresh read of the file under the ledger lock (a row appended meanwhile is kept); venue-only rows
    older than 30 days are pruned. -> rows graded now."""
    get_market = get_market or _get_market
    now = time.time() if now is None else now
    start, looked = clock(), 0
    due = [e for e in jl_read(ledger_path(cfg))
           if e.get("mode") == "fair" and "result" not in e and (e.get("closes_at") or 0) <= now
           and now - (e.get("closes_at") or 0) <= GIVE_UP_S and (e.get("retry_after") or 0) <= now]
    due.sort(key=lambda e: e.get("retry_after") or e.get("closes_at") or 0)
    markets, patch, graded, since_flush = {}, {}, 0, 0
    try:
        for e in due:
            if e["id"] not in markets:
                if looked >= GRADE_MAX_LOOKUPS or clock() - start > GRADE_MAX_SECONDS:
                    continue                                      # over this run's budget: next run
                looked += 1
                since_flush += 1
                try:
                    markets[e["id"]] = get_market(e["id"])
                except RuntimeError as err:   # retried in 3 h
                    log(f"shadow-grade: {e['id']}: {err}")
                    markets[e["id"]] = None
                if since_flush >= GRADE_FLUSH_EVERY:
                    _apply(cfg, patch, now)
                    patch, since_flush = {}, 0
            m = markets[e["id"]]
            if not m:
                patch[_rowkey(e)] = dict(retry_after=int(now) + RETRY_NOT_CLOSED_S)
                continue
            y = resolved_yes(m) if m.get("closed") else None
            if y is None:
                patch[_rowkey(e)] = dict(retry_after=int(now) + (RETRY_UNRESOLVED_S if m.get("closed") else RETRY_NOT_CLOSED_S))
                continue
            won = (y == 1) if e["side_index"] == 0 else (y == 0)
            cost = e["ask"] + e["fee"]
            patch[_rowkey(e)] = dict(result="won" if won else "lost", pnl=round(int(won) - cost, 4),
                                     ret=round((int(won) - cost) / cost, 4), graded_at=int(now))
            graded += 1
    finally:
        total, done = _apply(cfg, patch, now)          # also on a kill signal that raises: keep what was done
    log(f"shadow-grade: {graded} graded now ({looked} lookups), {done}/{total} graded in total")
    return graded


# --- report --------------------------------------------------------------------------------------------------------

def _stats(es):
    """Gate 1 numbers on settled rows: n, events, hit rate, mean fair, pts per share, return per $1, clustered t."""
    import numpy as np
    from .backtest import clustered_t
    n = len(es)
    if n == 0:
        return dict(n=0, events=0)
    pnl = np.array([e["pnl"] for e in es])
    evs = {}
    ev = np.array([evs.setdefault(e.get("event_id") or e["id"], len(evs)) for e in es])
    return dict(n=n, events=len(evs), hit=sum(e["result"] == "won" for e in es) / n,
                fair=sum(e["fair"] for e in es) / n, ask=sum(e["ask"] for e in es) / n,
                pts=float(pnl.mean() * 100), ret=float(np.mean([e["ret"] for e in es])),
                t=(clustered_t(pnl, ev) if len(evs) >= 2 else None))


def compute(entries, now, env=None, budget=None) -> dict:
    import numpy as np
    fair = [e for e in entries if e.get("mode") == "fair" and e.get("fair") is not None]
    venue = [e for e in entries if e.get("mode") == "venue_only"]
    first, seen = [], set()
    for e in sorted(fair, key=lambda e: e["ts"]):
        k = (e["id"], e["side_index"])
        if k not in seen:
            seen.add(k)
            first.append(e)
    settled = [e for e in first if e.get("result") in ("won", "lost") and e.get("pnl") is not None]
    # out of sample: logged before the market's close and before it was graded. (The fair model has no fitted
    # parameters, so nothing was tuned on any of these rows either.)
    timely = [e for e in settled if e["ts"] < (e.get("start_ts") or e.get("closes_at") or 0)
              and e["ts"] <= e.get("graded_at", e["ts"])]
    ages = [e["ts"] - e["fair_at"] for e in timely if e.get("fair_at") is not None]
    oos = [e for e in timely if e.get("fair_at") is not None and 0 <= e["ts"] - e["fair_at"] <= MAX_FAIR_AGE_S]
    # The same age limit on the other clock (when we last fetched the board). Reported beside Gate 1, never instead of it.
    confirmed = [e for e in timely if e.get("fair_checked_at") is not None and 0 <= e["ts"] - e["fair_checked_at"] <= MAX_FAIR_AGE_S]
    out = dict(
        checked_known=sum(e.get("fair_checked_at") is not None for e in timely), checked=_stats(confirmed),
        rows=len(entries), fair_rows=len(fair), venue_only_rows=len(venue), picks=len(first), settled=len(settled),
        open=len(first) - len(settled), excluded_not_oos=len(settled) - len(timely), excluded_stale=len(timely) - len(oos),
        median_fair_age_s=(float(np.median(ages)) if ages else None),
        no_key_rows=sum(e.get("fair_status") == "no_key" for e in venue),
        first_ts=min((e["ts"] for e in entries), default=None), last_ts=max((e["ts"] for e in entries), default=None),
        all=_stats(oos), soccer=_stats([e for e in oos if e["sport"] == "soccer"]),
        us=_stats([e for e in oos if e["sport"] != "soccer"]),
        with_size=sum(e.get("size") is not None for e in first),
        key_set=key_set(env), generated_at=int(now))
    if budget is not None:
        out["oddspapi"] = dict(month=budget.used(), today=budget.used_today(), stop_at=budget.stop_at, daily_cap=budget.daily_cap)
    return out


def _age(s):
    return "n/a" if s is None else f"{s / 3600:.1f} h"


def _f(x, spec):
    return "n/a" if x is None else format(x, spec)


def _row(label, s):
    if not s["n"]:
        return f"| {label} | 0 | 0 | n/a | n/a | n/a | n/a | n/a |"
    return (f"| {label} | {s['n']} | {s['events']} | {s['hit']:.1%} | {s['fair']:.1%} | {s['pts']:+.2f} | "
            f"{s['ret'] * 100:+.1f}% | {_f(s['t'], '+.2f')} |")


def render(c: dict, fixture: bool = False) -> str:
    when = datetime.fromtimestamp(c["generated_at"], timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    span = ("no rows yet" if c["first_ts"] is None else
            f"{_day(c['first_ts'])} to {_day(c['last_ts'])}")
    L = ["# Shadow ledger: Gate 1 on live data", ""]
    if fixture:
        L += ["> **FIXTURE DATA, NOT REAL.** This report was generated from synthetic rows in",
              "> `engine/tests/fixtures/shadow_ledger_sample.jsonl` to show the layout. None of these numbers describe the",
              "> model or any market. The production report replaces this file.", ""]
    L += [f"Generated {when}. Rows logged {span}. Internal evidence only: nothing here is shown to users, and nothing here is",
          "a claim about future returns.", "",
          "## Status", ""]
    if fixture:
        L += ["- Key status: not applicable to fixture data."]
    elif not c["key_set"]:
        L += ["- **ODDSPAPI_KEY is missing on this engine.** With no key there is no sharp-book fair price, so the ledger logs",
              f"  venue prices only ({c['venue_only_rows']} such rows, {c['no_key_rows']} marked `no_key`) and no fair-value bets can be",
              "  logged or scored until the key is set."]
    else:
        L += ["- ODDSPAPI_KEY is set. Fair prices come from de-vigged Pinnacle boards (engine/fair), refreshed within the",
              "  OddsPapi budget below."]
    if "oddspapi" in c:
        o = c["oddspapi"]
        L += [f"- OddsPapi requests: {o['today']} today (cap {o['daily_cap']} a day), {o['month']} this month (hard stop {o['stop_at']})."]
    L += [f"- Rows logged: {c['rows']} ({c['fair_rows']} fair-value bets, {c['venue_only_rows']} venue-only).",
          f"- Picks (first crossing of 2 pts per market and side): {c['picks']}, of which settled {c['settled']}, open {c['open']}.",
          f"- Scored out of sample: {c['all']['n']} (settled picks logged before their market closed"
          + (f"; {c['excluded_not_oos']} settled picks left out for failing that" if c["excluded_not_oos"] else "") + ").",
          f"- Fair price age at logging: median {_age(c['median_fair_age_s'])}; {c['excluded_stale']} settled picks left out for a fair "
          f"price older than {MAX_FAIR_AGE_S // 3600} h (or of unknown age).",
          f"- Picks with a book size recorded: {c['with_size']} of {c['picks']} (Kalshi sizes are not available).", ""]
    n = c["all"]["n"]
    L += ["## Gate 1 numbers", "",
          "Same method as `model-audit.md` section 11: edge = fair - real ask - fee, scored at the logged ask after the fee,",
          "t clustered by event, a pick is the first crossing of 2 pts for a market and side. Every row was logged before its",
          "market settled and the fair price has no fitted parameters, so all settled rows are out of sample.", "",
          "| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |",
          "|---|---|---|---|---|---|---|---|",
          _row("All", c["all"]), _row("Soccer", c["soccer"]), _row("US sports", c["us"]), "",
          "Pts per share = mean of (win - ask - fee) in points; return per $1 = the same per dollar staked at the ask after fee.",
          "If the model were right, the hit rate would sit near the average fair chance.", ""]
    L += ["## Same limit, counted from when we last checked the price", "",
          "Not Gate 1, and never a pass: a second reading, decided after the first results were seen. Gate 1 above counts a price's age",
          "from when the bookmaker last changed it, so a price that didn't move is left out even if it was confirmed minutes earlier.",
          f"Known for {c['checked_known']} settled picks (logged since Dec 23, 2026).", "",
          "| Group | Picks | Events | Hit rate | Avg fair | Pts per share | Return per $1 | Clustered t |",
          "|---|---|---|---|---|---|---|---|",
          _row(f"Checked within {MAX_FAIR_AGE_S // 3600} h", c["checked"]), "", "## Reading Gate 1", ""]
    if n == 0:
        L += ["**No settled out-of-sample picks yet, so there is nothing to score.**"]
    elif n < 30:
        L += [f"**n is too small ({n}). The numbers above cannot support any reading either way.**"]
    elif n < GATE_MIN_PICKS:
        L += [f"**n = {n} is below Gate 1's {GATE_MIN_PICKS} picks. Report the numbers; draw no conclusion.**"]
    else:
        t = c["all"]["t"]
        L += [f"n = {n} reaches Gate 1's {GATE_MIN_PICKS}-pick floor pooled; Gate 1 itself is per segment (topic x payout range x edge size)",
              f"and needs t >= {GATE_MIN_T:.0f} with a positive result. Pooled t is {_f(t, '+.2f')}. Segment cells are not split here: "
              "re-run the honest-backtest cell split on the ledger before reading this as a pass."]
    L += ["", "## How the ledger works", "",
          "- Logged on every scan for matched soccer and US-sports sides when fair - best real ask - fee is at least 2 pts; the",
          "  best ask is the cheaper of Polymarket (live book) and Kalshi (when matched).",
          "- Scored only when logged before the scheduled start (or close) and the fair price was at most 12 h old.",
          "- One row per market and side per UTC day (first crossing that day); venue-only rows once per market and side.",
          "- Settled from Gamma when the market resolves. Void or disputed markets stay open.",
          "- Lives on the engine volume as `data/shadow_ledger.jsonl`; this report is written weekly by the scheduler.", ""]
    return "\n".join(L)


def build_report(cfg, now=None, env=None, ledger=None, fixture=False, budget="default") -> dict:
    """-> {"markdown", "computed"}. `ledger`: read this file instead of the volume's (fixture runs)."""
    now = time.time() if now is None else now
    if budget == "default":
        from pipeline.odds.common import RequestBudget
        from pipeline.odds import oddspapi
        budget = RequestBudget("oddspapi", oddspapi.STOP_AT, daily_cap=oddspapi.DAILY_CAP) if not fixture else None
    entries = jl_read(ledger or ledger_path(cfg))
    c = compute(entries, now, env, budget)
    return dict(markdown=render(c, fixture), computed=c, generated_at=int(now), fixture=fixture)
