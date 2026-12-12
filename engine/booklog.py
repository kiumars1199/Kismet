"""Book log (T-mdl2a, docs/launch/model-audit.md §7): the order books the scan saw, kept for a future backtest.

History prices are book mids, and most mids are not prices anyone could buy at. This log keeps what the scan
actually saw (best bid, best ask, size near the top), so a later backtest can charge the real ask.

Where: `<data_dir>/books/YYYY-MM-DD.jsonl.gz` (UTC day), one gzip member appended per scan. data/ is the Railway
volume and is never uploaded: ops/upload.py publishes output/ only, so this adds nothing to Storage or egress
(#146). Nothing here is shown to users.

Rows (keys kept short; prices are side 0 = the market's first outcome; side 1's ask is 1 - bid):
  {"k": "m", "i": id, "tok": [t0, t1], "ev": event id, "n": niche, "mt": type, "c": closes_at, "q": question}
      once per market per day file, so each file decodes on its own
  {"i": id, "t": unix s, "b": bid, "a": ask, "m": mid}
      written when the quote changed since the last row, or `heartbeat_min` after it
  ... + {"bs": size at best bid, "as": size at best ask, "bd": shares bid within `depth_window` of the best bid,
         "ad": shares offered within `depth_window` of the best ask}
      when the CLOB book was read this scan (then b/a come from the book itself). The books are read on a budget,
      `depth_per_scan` tokens and `depth_secs` seconds per scan, oldest depth sample first (the backtest's pinned
      tradable segments count as 6 h older, so they are sampled more often), so every market gets a depth sample
      every few hours.

Size: the files are capped by age (`keep_days`) and total size (`max_mb`); the oldest day goes first. Config key
`book_log` (absent = off):
  {"dir": "books", "keep_days": 180, "max_mb": 1000, "heartbeat_min": 60, "depth_per_scan": 400, "depth_secs": 20,
   "depth_window": 0.02}

The scan must never fail or stall because of this log: every entry point swallows its own errors and logs them.
"""
import datetime
import gzip
import json
import os
import time

DEFAULTS = dict(dir="books", keep_days=180, max_mb=1000, heartbeat_min=60, depth_per_scan=400, depth_secs=20,
                depth_window=0.02)
STATE = "state.json"
PINNED_HEAD = 6 * 3600


def opts(cfg):
    """The book_log config merged over DEFAULTS, or None when the log is off."""
    if os.environ.get("KISMET_BOOK_LOG", "").strip().lower() in ("off", "0", "false"):
        return None  # the GitHub refresh has no disk that survives the run: logging there is wasted work
    raw = cfg.get("book_log") if hasattr(cfg, "get") else None
    if not raw:
        return None
    return {**DEFAULTS, **(raw if isinstance(raw, dict) else {})}


def day_of(ts):
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%d")


def depth(book, window):
    """(best bid, best ask, size at best bid, size at best ask, bid shares within window, ask shares within window)
    from a CLOB /books entry. Missing sides give None."""
    def lv(side):
        out = []
        for x in book.get(side) or []:
            try:
                out.append((float(x["price"]), float(x["size"])))
            except (KeyError, TypeError, ValueError):
                pass
        return sorted(out, key=lambda p: p[0], reverse=(side == "bids"))
    bids, asks = lv("bids"), lv("asks")
    bb = bids[0][0] if bids else None
    ba = asks[0][0] if asks else None
    eps = 1e-9
    return (bb, ba, bids[0][1] if bids else None, asks[0][1] if asks else None,
            round(sum(s for p, s in bids if p >= bb - window - eps), 2) if bids else None,
            round(sum(s for p, s in asks if p <= ba + window + eps), 2) if asks else None)


def rotate(folder, now, keep_days, max_bytes, log=print):
    """Delete day files older than keep_days, then the oldest until the folder is under max_bytes. Today's file is
    never deleted. Returns the names removed."""
    today = day_of(now)
    cutoff = day_of(now - keep_days * 86400)
    files = sorted(n for n in os.listdir(folder) if n.endswith(".jsonl.gz"))
    gone = []
    for n in files:
        if n[:10] < cutoff and n[:10] != today:
            os.remove(os.path.join(folder, n))
            gone.append(n)
    files = [n for n in files if n not in gone]
    total = sum(os.path.getsize(os.path.join(folder, n)) for n in files)
    for n in files:
        if total <= max_bytes or n[:10] == today:
            break
        total -= os.path.getsize(os.path.join(folder, n))
        os.remove(os.path.join(folder, n))
        gone.append(n)
    if gone:
        log(f"book log: removed {len(gone)} old day files ({', '.join(gone[:3])}{'…' if len(gone) > 3 else ''})")
    return gone


def read(path):
    """Every row of one day file (all gzip members), skipping a half-written tail."""
    out = []
    try:
        with gzip.open(path, "rt") as f:
            for line in f:
                try:
                    out.append(json.loads(line))
                except ValueError:
                    pass
    except (EOFError, OSError):
        pass  # a member cut off by a kill mid-write: keep what decoded
    return out


def _fetch_books(tokens):
    from .execution import books
    return books(tokens)


class BookLog:
    """Collects the quotes one scan sees (quote), then writes them (flush). Both never raise."""

    def __init__(self, cfg, now, log=print, fetch_books=None):
        self.o = opts(cfg)
        self.now, self.log = now, log
        self.fetch_books = fetch_books or _fetch_books
        self.quotes = {}
        self.pinned = set(((cfg.get("tradable") or {}).get("segments") or {}).keys()) if self.o else set()
        self.folder = None
        if self.o:
            try:
                self.folder = os.path.join(os.path.dirname(cfg.path("data", "x")), self.o["dir"])
                os.makedirs(self.folder, exist_ok=True)
            except OSError as err:
                self.log(f"book log: off ({err})")
                self.o = None

    def quote(self, e, m, niche, mt, h, bid, ask):
        if not self.o:
            return
        try:
            toks = json.loads(m.get("clobTokenIds") or "[]")
            refs = self._refs(m)
            self.quotes[str(m["id"])] = dict(
                b=round(float(bid), 4), a=round(float(ask), 4), tok=toks if len(toks) == 2 else None,
                ev=e.get("id"), n=niche, mt=mt, h=h, q=(m.get("question") or "")[:140],
                c=int(min(refs)) if refs else None)
        except Exception as err:  # noqa: BLE001  never fail the scan on the log
            self.log(f"book log: quote skipped ({type(err).__name__})")

    @staticmethod
    def _refs(m):
        from pipeline.common import parse_ts
        return [r for r in (parse_ts(m.get(k)) for k in ("endDate", "gameStartTime")) if r]

    def _state(self):
        try:
            with open(os.path.join(self.folder, STATE)) as f:
                s = json.load(f)
            return s if isinstance(s, dict) else {}
        except (OSError, ValueError):
            return {}

    def _depth_pick(self, last):
        """Market ids whose books to read this scan, oldest depth sample first. The backtest's pinned tradable
        segments count as PINNED_HEAD seconds older, so they are sampled more often without starving the rest."""
        cand = [(i, q) for i, q in self.quotes.items() if q["tok"]]
        pinned = lambda q: f"{q['n']}|{q['mt']}|{q['h']}" in self.pinned  # noqa: E731
        cand.sort(key=lambda iq: (last.get(iq[0]) or [0, 0, 0, 0])[3] - PINNED_HEAD * pinned(iq[1]))
        return [i for i, _ in cand[: int(self.o["depth_per_scan"])]]

    def _books(self, ids):
        """{market id: depth tuple} for as many of ids as fit in the time budget."""
        out, t0 = {}, time.time()
        for k in range(0, len(ids), 100):
            if time.time() - t0 > self.o["depth_secs"]:
                break
            chunk = ids[k:k + 100]
            tok0 = {self.quotes[i]["tok"][0]: i for i in chunk}
            try:
                got = self.fetch_books(list(tok0))
            except Exception as err:  # noqa: BLE001
                self.log(f"book log: depth fetch failed ({type(err).__name__})")
                break
            for t, b in (got or {}).items():
                if t in tok0 and b:
                    out[tok0[t]] = depth(b, self.o["depth_window"])
        return out

    def flush(self):
        """Write this scan's rows. Returns the number of quote rows written (0 when off or on error)."""
        if not self.o or not self.quotes:
            return 0
        try:
            return self._flush()
        except Exception as err:  # noqa: BLE001  never fail the scan on the log
            self.log(f"book log: write failed ({type(err).__name__}: {err})")
            return 0

    def _flush(self):
        now = int(self.now)
        today = day_of(now)
        st = self._state()
        last = st.get("last") or {}
        seen = set(st.get("seen") or []) if st.get("day") == today else set()
        rotate(self.folder, now, self.o["keep_days"], self.o["max_mb"] * 1e6, self.log)
        books = self._books(self._depth_pick(last))
        hb = self.o["heartbeat_min"] * 60
        lines = []
        n_quotes = 0
        for i, q in self.quotes.items():
            d = books.get(i)
            b, a = q["b"], q["a"]
            if d and d[0] is not None and d[1] is not None and d[0] < d[1]:
                b, a = d[0], d[1]
            prev = last.get(i)
            changed = not prev or prev[0] != b or prev[1] != a or now - prev[2] >= hb
            if not (changed or d):
                continue
            if i not in seen:
                lines.append(dict(k="m", i=i, tok=q["tok"], ev=q["ev"], n=q["n"], mt=q["mt"], c=q["c"], q=q["q"]))
                seen.add(i)
            row = dict(i=i, t=now, b=b, a=a, m=round((b + a) / 2, 4))
            if d:
                row.update(bs=d[2], **{"as": d[3]}, bd=d[4], ad=d[5])
            lines.append(row)
            n_quotes += 1
            last[i] = [b, a, now, now if d else (prev[3] if prev and len(prev) > 3 else 0)]
        # markets gone from the scan for a day are dropped from the state, so it never grows without bound
        last = {i: v for i, v in last.items() if i in self.quotes or now - v[2] < 86400}
        if lines:
            body = ("\n".join(json.dumps(x, separators=(",", ":")) for x in lines) + "\n").encode()
            with open(os.path.join(self.folder, f"{today}.jsonl.gz"), "ab") as f:
                f.write(gzip.compress(body, compresslevel=6, mtime=0))
        tmp = os.path.join(self.folder, STATE + ".tmp")
        with open(tmp, "w") as f:
            json.dump(dict(day=today, seen=sorted(seen), last=last), f, separators=(",", ":"))
        os.replace(tmp, os.path.join(self.folder, STATE))
        size = sum(os.path.getsize(os.path.join(self.folder, n)) for n in os.listdir(self.folder)
                   if n.endswith(".jsonl.gz"))
        self.log(f"book log: {n_quotes} quotes ({len(books)} with depth) of {len(self.quotes)} markets; "
                 f"{size / 1e6:.1f} MB on disk")
        return n_quotes
