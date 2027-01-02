"""OddsPapi v4 (api.oddspapi.io) free tier: pre-game odds, ONE request per league batch, about daily per league.

Quota: 250 requests a month, every request is logged in data/odds/request_log.jsonl and the client refuses at 230.
Key: env ODDSPAPI_KEY, sent as the `apiKey` query parameter. It is never printed, logged or kept in an exception: every
error is re-raised as OddsPapiError with the key scrubbed and the original exception dropped (requests puts the full
URL, key included, in its messages). Off without a key.

/v4/odds-by-tournaments takes exactly ONE bookmaker per call and up to 5 tournaments, so we ask for pinnacle (the sharp
book) and, only if a league has none, spend a second call on another sharp. Responses carry participant ids, not names:
/v4/participants (one call per sport) is cached forever in data/odds/oddspapi/. /v4/markets (one call) is the id catalogue.
Ids, markets, sports and tournaments are cached; only the odds call recurs.
"""
from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timezone

import requests

from engine.fair.contract import OddsSnapshot

from . import common

HOST = "https://api.oddspapi.io"
STOP_AT = 230          # free tier is 250 a month: hard stop, counted in data/odds/request_log.jsonl (the volume)
DAILY_CAP = 6          # M5: at most 6 metered requests per UTC day (one board per league, leagues rotate when the cap bites)
SHARPS = ("pinnacle", "betfair-ex", "singbet")   # preference order; pinnacle first
MIN_WAIT_S = {"odds-by-tournaments": 1.1, "participants": 1.1, "tournaments": 1.1, "markets": 1.1, "sports": 1.1}


class OddsPapiError(RuntimeError):
    pass


class NoKey(OddsPapiError):
    pass


class OddsPapi:
    def __init__(self, key: str | None = None, budget: common.RequestBudget | None = None, session=None):
        self.key = key if key is not None else os.environ.get("ODDSPAPI_KEY", "")
        self.budget = budget or common.RequestBudget("oddspapi", STOP_AT, daily_cap=DAILY_CAP)
        self.session = session or requests
        self.cache = common.data_dir() / "oddspapi"
        self._last: dict[str, float] = {}

    @property
    def enabled(self) -> bool:
        return bool(self.key)

    def _raw(self, endpoint: str, params: dict | None = None):
        wait = MIN_WAIT_S.get(endpoint, 1.1) - (time.time() - self._last.get(endpoint, 0))
        if wait > 0:
            time.sleep(wait)
        self._last[endpoint] = time.time()
        try:
            r = self.session.get(f"{HOST}/v4/{endpoint}", params={**(params or {}), "apiKey": self.key}, timeout=60)
        except Exception as e:  # noqa: BLE001 - the message can carry the URL and so the key
            err = OddsPapiError(f"{endpoint}: request failed: {common.scrub(e, self.key)[:200]}")
            err.__cause__ = err.__context__ = None
            err.__suppress_context__ = True
            raise err from None
        if r.status_code != 200:
            body = common.scrub(getattr(r, "text", ""), self.key)[:200]
            raise OddsPapiError(f"{endpoint}: HTTP {r.status_code} {body}")
        try:
            return r.json()
        except ValueError:
            raise OddsPapiError(f"{endpoint}: not JSON") from None

    def remote_usage(self) -> int:
        """Requests OddsPapi itself counts this month, from /v4/account (unmetered). The response echoes the API key,
        so only the usage number is read from it; the response is never printed, logged or kept."""
        try:
            acc = self._raw("account")
            subs = acc["subscriptions"]
            cur = acc.get("current_subscription_id")
            sub = next((x for x in subs if x.get("subscription_id") == cur), subs[0])
            return int(sub["request_count"])
        except OddsPapiError:
            raise
        except (KeyError, IndexError, TypeError, ValueError):
            raise OddsPapiError("account: usage fields missing; refusing metered calls") from None

    def _get(self, endpoint: str, params: dict | None = None):
        """A metered call. First reconcile the local log with OddsPapi's own count (a fresh checkout or another
        KISMET_ODDS_DIR would otherwise start the 230 stop from zero): the larger of the two counts. If the account
        call fails, no metered call is made."""
        if not self.key:
            raise NoKey("ODDSPAPI_KEY is not set; OddsPapi is off")
        self.budget.reconcile(self.remote_usage(), endpoint="reconcile")
        self.budget.spend(endpoint=endpoint)       # logs first, refuses at STOP_AT
        return self._raw(endpoint, params)

    def _cached(self, name: str, fn, max_age_s: float):
        p = self.cache / name
        if p.exists() and time.time() - p.stat().st_mtime < max_age_s:
            return json.loads(p.read_text())
        data = fn()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(data))
        return data

    def sports(self):
        return self._cached("sports.json", lambda: self._get("sports"), 30 * 86400)

    def markets(self):
        return self._cached("markets.json", lambda: self._get("markets"), 90 * 86400)

    def tournaments(self, sport_id: int):
        return self._cached(f"tournaments_{sport_id}.json", lambda: self._get("tournaments", {"sportId": sport_id}), 14 * 86400)

    def participants(self, sport_id: int):
        return self._cached(f"participants_{sport_id}.json", lambda: self._get("participants", {"sportId": sport_id}), 60 * 86400)

    def league_odds(self, tournament_ids: list[int], bookmaker: str = "pinnacle"):
        """The fixture board for up to 5 tournaments from one book: ONE request."""
        ids = ",".join(str(i) for i in tournament_ids[:5])
        return self._get("odds-by-tournaments", {"tournamentIds": ids, "bookmaker": bookmaker})


# --- parsing (pure, tested on a saved response) -------------------------------------------------------------------

def _ts(s) -> int | None:
    try:
        return int(datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp())
    except ValueError:
        return None


SIDE = {"1": "home", "X": "draw", "2": "away", "Over": "over", "Under": "under"}
ORDER = {"home": 0, "draw": 1, "away": 2, "over": 0, "under": 1}


def catalogue(markets: list[dict]) -> dict[str, dict]:
    """/v4/markets -> {marketId: {type, line, outcomes: {outcomeId: our side}}} for the full-game markets we use.
    Soccer takes `fulltime` (regulation, 1X2). The other sports take `result`, which includes overtime: that is what
    a Kalshi or Polymarket game-winner, spread or total settles on. Outcome order in the catalogue varies (['2','1']),
    so outcomes are re-ordered to home/draw/away and over/under."""
    out = {}
    for m in markets:
        want = "fulltime" if m.get("sportId") == 10 else "result"
        if m.get("playerProp") or m.get("period") != want:
            continue
        t = m.get("marketType")
        outs = m.get("outcomes") or []
        names = {str(o.get("outcomeName")) for o in outs}
        if t in ("1x2", "moneyline") and names in ({"1", "X", "2"}, {"1", "2"}) and len(outs) == len(names):
            kind = "moneyline"
            if t == "1x2" and m.get("sportId") != 10:
                continue            # regulation-time 3-way in a US sport: not what the venues settle on
        elif t == "totals" and names == {"Over", "Under"} and not str(m.get("marketName", "")).lower().startswith(("both", "team")):
            kind = "total"
        elif t == "spreads" and names == {"1", "2"}:
            kind = "spread"
        else:
            continue
        pairs = sorted(((SIDE[str(o["outcomeName"])], str(o["outcomeId"])) for o in outs), key=lambda p: ORDER[p[0]])
        out[str(m["marketId"])] = {"type": kind, "line": None if kind == "moneyline" else float(m.get("handicap") or 0),
                                   "sports": m.get("sportId"), "period": m["period"],
                                   "outcomes": {oid: side for side, oid in pairs}}
    return out


def parse_fixtures(fixtures: list[dict], cat: dict[str, dict], names: dict, sport: str, book: str,
                   now: int | None = None, max_age_s: int = 36 * 3600) -> list[OddsSnapshot]:
    """Fixture board -> OddsSnapshots, one per (fixture, market id) with every outcome priced and active.
    ts is the newest changedAt among the outcomes (the price's own age). Fixtures already started are skipped."""
    now = int(time.time()) if now is None else now
    out: list[OddsSnapshot] = []
    for fx in fixtures if isinstance(fixtures, list) else []:
        start = _ts(fx.get("startTime"))
        home, away = names.get(str(fx.get("participant1Id"))), names.get(str(fx.get("participant2Id")))
        if start is None or not home or not away or fx.get("statusId", 0) != 0:
            continue
        books = fx.get("bookmakerOdds") or {}
        real_book = book if book in books else next(iter(books), book)     # label the book the prices came from
        if real_book not in SHARPS:   # audit, Dec 12: another book's prices would still be labelled "sharp" downstream
            continue
        bo = books.get(real_book)
        if not bo or bo.get("suspended"):
            continue
        for mid, mk in (bo.get("markets") or {}).items():
            spec = cat.get(str(mid))
            if not spec or not mk.get("marketActive", True):
                continue
            prices, tss = [], []
            for oid, side in spec["outcomes"].items():
                pl = ((mk.get("outcomes") or {}).get(oid) or {}).get("players", {}).get("0")
                if not pl or not pl.get("active", True) or not isinstance(pl.get("price"), (int, float)) or pl["price"] <= 1:
                    prices = None
                    break
                prices.append(float(pl["price"]))
                tss.append(_ts(pl.get("changedAt")) or now)
            if not prices:
                continue
            out.append(OddsSnapshot(source="oddspapi", book=real_book.split("+")[0], sport=sport, event_key=str(fx["fixtureId"]),
                                    home=home, away=away, start_ts=start, market=spec["type"], line=spec["line"],
                                    outcomes=tuple(spec["outcomes"].values()), decimal_odds=tuple(prices), ts=max(tss)))
    return out


# --- the daily job ------------------------------------------------------------------------------------------------

MAX_TOURNAMENTS = 5          # one odds-by-tournaments call takes at most 5 ids
_FIXTURE_COUNTS = ("upcomingFixtures", "futureFixtures", "liveFixtures")


class Resolver:
    """Picks a league's tournament ids by NAME from /v4/tournaments (cached 14 days: about 2 extra metered requests per
    2 weeks for both college leagues) instead of hard-coded numeric ids.

    A tournament counts when `include` (a regex, case-insensitive) hits its tournamentName + categoryName and `exclude`
    does not. If the payload carries fixture counts (upcomingFixtures / futureFixtures / liveFixtures) only tournaments
    with at least one are kept; if no tournament has such a field, every name match is kept. `prefer` (a regex) ranks
    first, then more upcoming fixtures, then lower id. At most MAX_TOURNAMENTS ids."""

    def __init__(self, include: str, exclude: str = "", prefer: str = ""):
        self.include, self.exclude, self.prefer = (re.compile(x, re.I) if x else None for x in (include, exclude, prefer))

    def pick(self, tournaments) -> list[int]:
        if isinstance(tournaments, dict):                 # tolerate {"tournaments": [...]} / {"data": [...]}
            tournaments = tournaments.get("tournaments") or tournaments.get("data") or []
        hits = []
        for t in tournaments if isinstance(tournaments, list) else []:
            if not isinstance(t, dict):
                continue
            tid = t.get("tournamentId", t.get("id"))
            text = f"{t.get('tournamentName') or t.get('name') or ''} {t.get('categoryName') or ''}"
            if not isinstance(tid, int) or isinstance(tid, bool) or not self.include.search(text):
                continue
            if self.exclude and self.exclude.search(text):
                continue
            n = [t[k] for k in _FIXTURE_COUNTS if isinstance(t.get(k), (int, float))]
            hits.append((tid, text, n, sum(n)))
        if any(h[2] for h in hits):
            hits = [h for h in hits if h[3] > 0]
        hits.sort(key=lambda h: (not (self.prefer and self.prefer.search(h[1])), -h[3], h[0]))
        return [h[0] for h in hits[:MAX_TOURNAMENTS]]


_WOMEN = r"women|ncaaw|\bwnba\b|\(w\)|\bw\b"

# our sport slug -> (OddsPapi sportId, [tournamentIds] or a Resolver). One odds request per entry per run, at most daily.
# Ids are fixed for the first four; college football (American football, sportId 14) and men's college basketball
# (basketball, sportId 11) are looked up by name because their ids are not known offline.
LEAGUES: dict[str, tuple[int, list[int] | Resolver]] = {
    "soccer": (10, [17, 8, 23, 35, 7]),   # Premier League, LaLiga, Serie A, Bundesliga, Champions League
    "nba": (11, [132]),
    "nfl": (14, [31]),
    "nhl": (15, [234]),
    "cfb": (14, Resolver(r"ncaa|college football", exclude=_WOMEN, prefer=r"fbs|division i\b|college football|bowl")),
    "ncaab": (11, Resolver(r"ncaa|college basketball", exclude=_WOMEN, prefer=r"division i\b|\bmen")),
}


def resolve_tournaments(c, sid: int, spec) -> list[int]:
    """A fixed id list as is; a Resolver reads /v4/tournaments (cached)."""
    return list(spec) if isinstance(spec, (list, tuple)) else spec.pick(c.tournaments(sid))


REFRESH_S = 20 * 3600


def _snap_path(sport: str):
    return common.data_dir() / "oddspapi" / f"snapshots_{sport}.json"


def save_snapshots(sport: str, snaps: list[OddsSnapshot], fetched_at: int | None = None) -> None:
    import dataclasses
    p = _snap_path(sport)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"fetched_at": int(fetched_at or time.time()),
                             "snapshots": [dataclasses.asdict(s) for s in snaps]}))


def load_snapshots(sports=None) -> list[OddsSnapshot]:
    out: list[OddsSnapshot] = []
    for sport in sports or LEAGUES:
        try:
            d = json.loads(_snap_path(sport).read_text())
        except (FileNotFoundError, ValueError):
            continue
        for r in d.get("snapshots", []):
            r["outcomes"], r["decimal_odds"] = tuple(r["outcomes"]), tuple(r["decimal_odds"])
            out.append(OddsSnapshot(**r))
    return out


FAIL_COOLDOWN_S = 24 * 3600   # a league whose request failed is not tried again for a day


def _attempts_path():
    return common.data_dir() / "oddspapi" / "attempts.json"


def load_attempts() -> dict:
    """{sport: {"at": unix time of the last odds attempt, "ok": bool}}, kept on the volume beside the request log."""
    try:
        d = json.loads(_attempts_path().read_text())
        return {k: v for k, v in d.items() if isinstance(v, dict) and isinstance(v.get("at"), (int, float))}
    except (OSError, ValueError, AttributeError):
        return {}


def _short(err) -> str:
    """A failure reason safe for the public meta: already key-scrubbed by the caller, every URL cut out, at most 120 chars."""
    return re.sub(r"https?://\S+", "<url>", str(err))[:120]


def _status_path():
    return common.data_dir() / "oddspapi" / "status.json"


def write_status(**fields) -> None:
    """Dec 5: what the last `engine fair` run did, for the public meta (engine/scan.odds_budget): when it ran, whether it
    finished, a key-scrubbed URL-free error, and per league why it did or didn't call OddsPapi. Never raises."""
    try:
        d = load_status()
        d.update(fields)
        p = _status_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(d))
        os.replace(tmp, p)
    except Exception:  # noqa: BLE001
        pass


def load_status() -> dict:
    try:
        d = json.loads(_status_path().read_text())
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def record_attempt(sport: str, ok: bool, now: float | None = None, err: str | None = None) -> None:
    d = load_attempts()
    d[sport] = {"at": time.time() if now is None else now, "ok": bool(ok), **({} if ok or not err else {"err": _short(err)})}
    p = _attempts_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(d))
    os.replace(tmp, p)


def _rotation(sports) -> list[str]:
    """Leagues in the order they get a request: least recently ATTEMPTED first (success or failure; never tried = first,
    ties and pre-attempt-log leagues by snapshot age). A league that keeps failing therefore cannot sit at the front and
    burn the daily cap every scan: its attempt moves it to the back."""
    att = load_attempts()

    def key(sport):
        if sport in att:
            return att[sport]["at"]
        try:
            return _snap_path(sport).stat().st_mtime
        except OSError:
            return 0.0
    return sorted(sports, key=key)


def _cooling_down(sport, att, now) -> bool:
    a = att.get(sport)
    return bool(a) and not a.get("ok") and now - a["at"] < FAIL_COOLDOWN_S


def refresh(client: OddsPapi | None = None, sports=None, force: bool = False, log=print) -> dict[str, int]:
    """For each league whose snapshots are older than ~20 h: 1 odds request (names and the market catalogue come from
    cache; their first fetch costs 1 request each, once). Returns {sport: snapshot count}. A budget stop or an API error
    ends that league and goes on; with no key it does nothing."""
    c = client or OddsPapi()
    got: dict[str, int] = {}
    why: dict[str, str] = {}
    if not c.enabled:
        log("oddspapi: no ODDSPAPI_KEY, skipped")
        write_status(leagues={s: "no key" for s in (sports or LEAGUES)})
        return got
    att = load_attempts()
    for sport in _rotation(sports or LEAGUES):
        sid, spec = LEAGUES[sport]
        p = _snap_path(sport)
        if not force and p.exists() and time.time() - p.stat().st_mtime < REFRESH_S:
            why[sport] = "fresh"
            continue
        if _cooling_down(sport, att, time.time()):
            log(f"oddspapi {sport}: failed within the last 24 h, waiting")
            why[sport] = "waiting after a failure"
            continue
        try:
            tids = resolve_tournaments(c, sid, spec)
            if not tids:                       # nothing to ask for: no odds request is spent
                log(f"oddspapi {sport}: no tournament found")
                why[sport] = "no tournament found"
                continue
            cat = catalogue(c.markets())
            names = c.participants(sid)       # cached ids first, so a budget stop never wastes the odds call
            board = c.league_odds(tids, "pinnacle")
            snaps = parse_fixtures(board, cat, names, sport, "pinnacle")
        except common.BudgetExceeded as e:
            log(f"oddspapi {sport}: {common.scrub(e, c.key)}; no more requests until the cap resets")
            why[sport] = "budget: " + _short(common.scrub(e, c.key))
            break                              # the day or month is spent: the rest of the leagues wait for their turn
        except OddsPapiError as e:
            record_attempt(sport, False, err=common.scrub(e, c.key))   # moves it to the back and starts its cooldown
            log(f"oddspapi {sport}: {common.scrub(e, c.key)}")
            why[sport] = "failed: " + _short(common.scrub(e, c.key))
            continue
        except Exception as e:  # noqa: BLE001  anything else (a parse bug): logged and shown, never a silent stop
            record_attempt(sport, False, err=f"{type(e).__name__}: {common.scrub(e, c.key)}")
            why[sport] = "failed: " + _short(f"{type(e).__name__}: {common.scrub(e, c.key)}")
            log(f"oddspapi {sport}: {why[sport]}")
            continue
        record_attempt(sport, True)
        save_snapshots(sport, snaps)
        got[sport] = len(snaps)
        why[sport] = f"ok: {len(snaps)} games"
        log(f"oddspapi {sport}: {len(snaps)} snapshots, month requests used {c.budget.used()}")
    write_status(leagues=why)
    return got
