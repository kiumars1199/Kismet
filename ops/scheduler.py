"""Engine loop for the container (docs/14 §4): scan every SCAN_EVERY_SEC (default 120 s), update+fit+grade hourly, backtest daily.

One process runs the jobs in order, so data/ and output/ never see two writers. After every scan
the output is checked and uploaded (ops/upload.py); a failed check keeps the previous data live.

    python ops/scheduler.py            # forever
    python ops/scheduler.py --once     # one tick (for a smoke test)
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import threading
import time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SCAN_EVERY = int(os.environ.get("SCAN_EVERY_SEC") or 120)
# Free stays at least 15 min behind: upload.py rotates its *-prev copies only this far apart (see ROTATE_MIN_SEC there).
# Dec 26: this was 900 - SCAN_EVERY, so 0 at a 15-minute cadence. Every deploy restarts this process, which scans at once: a few merges in a row put
# all three copies inside 15 minutes, and Free and signed-out visitors got no data at all.
ROTATE_MIN_SEC = 900
BACKTEST_HOUR_UTC = int(os.environ.get("BACKTEST_HOUR_UTC", "6"))
# Nov 21 (Q on #6): the site leads with the walk-forward test on an evenly sampled year (data/even). Its fetch and
# test take a long while, so they run in a background thread beside the scans, at most once a week (EVEN_EVERY_DAYS).
EVEN_EVERY_DAYS = float(os.environ.get("EVEN_EVERY_DAYS") or 7)
EVEN_DIR = os.path.join("data", "even")
# M5: the shadow ledger's Gate 1 report, once a week (its last run survives restarts in scheduler_state.json)
SHADOW_REPORT_EVERY_DAYS = float(os.environ.get("SHADOW_REPORT_EVERY_DAYS") or 7)
KALSHI_CACHE = os.path.join(ROOT, "data", "kalshi_cache")
sys.path.insert(0, ROOT)
from pipeline.volume import LOW_DISK, VOLUME_BYTES, dir_bytes, free_share  # noqa: E402,F401  shared with engine/shadow.py


def housekeep(force_report=False):
    """Nov 22: runs before every tick's jobs, so it still frees space when the scan itself keeps failing. Deletes
    Kalshi cache pages past their TTL (never read again), then logs disk use when the volume is low (or at start)."""
    try:
        sys.path.insert(0, ROOT)
        from pipeline.fetch_kalshi import Client, TTL_S
        gone = Client(KALSHI_CACHE).prune(TTL_S)
        if gone:
            print(f"[scheduler] pruned {gone} stale Kalshi cache files", flush=True)
    except Exception as e:  # never let housekeeping stop the scans
        print(f"[scheduler] Kalshi cache prune failed: {e}", flush=True)
    try:
        data = os.path.join(ROOT, "data")
        used = dir_bytes(data)
        free = free_share(data if os.path.isdir(data) else ROOT, volume_bytes=VOLUME_BYTES, used=used)
        if force_report or free < LOW_DISK:
            parts = []
            for top in ("data", "output"):
                d = os.path.join(ROOT, top)
                for n in sorted(os.listdir(d)) if os.path.isdir(d) else []:
                    parts.append((dir_bytes(os.path.join(d, n)) if os.path.isdir(os.path.join(d, n))
                                  else os.path.getsize(os.path.join(d, n)), f"{top}/{n}"))
            biggest = ", ".join(f"{name} {size / 1e9:.2f} GB" for size, name in sorted(parts, reverse=True)[:6])
            print(f"[scheduler] volume data/ {used / 1e9:.2f} of {VOLUME_BYTES / 1e9:.0f} GB ({free:.0%} free); "
                  f"largest: {biggest}", flush=True)
    except OSError as e:
        print(f"[scheduler] disk report failed: {e}", flush=True)


def plan(now, last):
    """Jobs due at unix time `now`, given `last` = {job: unix time it last ran}."""
    hour, day = int(now // 3600), int(now // 86400)
    jobs = []
    if not os.path.exists(os.path.join(ROOT, "data", "sample.jsonl")):
        jobs.append("bootstrap")
    if not os.path.exists(os.path.join(ROOT, "output", "backtest.json")) or (
            int(last.get("backtest", 0) // 86400) < day and time.gmtime(now).tm_hour >= BACKTEST_HOUR_UTC):
        jobs.append("backtest")
    if even_due(now, last):
        jobs.append("backtest_even")
    if last.pop("even_done", False):
        jobs.append("attach_even")  # into backtest.json from the main loop; the scan's upload publishes it
    if int(last.get("fit", -1) // 3600) < hour:
        jobs += ["update", "fit", "grade"]
    jobs.append("scan")
    if int(last.get("shadow_grade", -1) // 3600) < hour:
        jobs.append("shadow_grade")    # M5: hourly, after the scan (best effort: a failure here stops nothing else)
    if (now - last.get("shadow_report", 0) >= SHADOW_REPORT_EVERY_DAYS * 86400
            and now - last.get("shadow_report_try", 0) >= 3600):
        jobs.append("shadow_report")   # M5: weekly, after the scan; a failed try is repeated at most once an hour
    jobs.append("fair")                # Dec 5: every tick, last, whatever the scan's outcome (CMDS["fair"])
    return jobs


def even_due(now, last):
    """The even-weeks job is due when its output is missing or a week old, no copy is running, and the last try (even
    a failed one) was over a day ago. Its file's ran_at survives restarts, so a redeploy doesn't refetch."""
    if last.get("even_running") or now - last.get("backtest_even", 0) < 86400:
        return False
    try:
        with open(os.path.join(ROOT, "output", "backtest_even.json")) as f:
            ran = json.load(f).get("ran_at", 0)
    except (FileNotFoundError, ValueError):
        ran = 0
    return now - ran >= EVEN_EVERY_DAYS * 86400 and time.gmtime(now).tm_hour >= BACKTEST_HOUR_UTC


CMDS = {
    "bootstrap": [["pipeline/fetch_closed.py"], ["pipeline/fetch_prices.py", "--per-niche", "25000", "--threads", "8"]],
    "update": [["-m", "engine", "update"]],
    "fit": [["-m", "engine", "fit"]],
    "backtest": [["-m", "engine", "backtest"]],
    "grade": [["-m", "engine", "grade"]],
    "shadow_grade": [["-m", "engine", "shadow-grade"]],   # M5: its own hourly job after the scan: a failed grade does not skip it, and a failure here stops no other job
    # M5 weekly: write the report, upload data/shadow_report.json (the weekly GitHub workflow turns it into a PR)
    "shadow_report": [["-m", "engine", "shadow-report"], ["ops/upload.py", "--only", "data/shadow_report.json"]],
    # Even sample (docs/qa/nov21.md): same flags as engine.__main__.EVEN_SAMPLE, in data/even (KISMET_DATA_DIR).
    "backtest_even": [["pipeline/fetch_closed.py", "--days", "365", "--window-days", "30", "--per-window", "150"],
                      ["pipeline/fetch_prices.py", "--extend", "--per-niche-month", "300", "--threads", "4"],
                      ["-m", "engine", "backtest-even"]],
    "attach_even": [["-m", "engine", "attach-even"]],  # settles the live flag ledger (ledger_summary.json)
    # Steps run in order and each failure stops the rest, so the fresh Best bets (scan + upload) always go first:
    #   1. scan, then upload everything in output/ except the side files below;
    #   2. Kalshi crawl (no-op unless KALSHI_DATA_PERMISSION=true), then upload kalshi.json, kalshi_index.json and venues.json;
    #   3. F3: every open Polymarket market for search (pmindex rebuilds hourly, else it is a no-op), then upload
    #      polymarket_index.json (once per build) and its small polymarket_index_meta.json LAST (the web re-downloads the big
    #      file only when the meta changes).
    "scan": [["-m", "engine", "scan"], ["ops/upload.py", "output"],
             ["-m", "engine", "kalshi"], ["ops/upload.py", "--only", "output/kalshi.json"],
             ["ops/upload.py", "--only", "output/kalshi_index.json"],   # F3: every open Kalshi market (skipped when the crawl wrote none)
             ["ops/upload.py", "--only", "output/kalshi_record.json"],   # Dec 24: how Today's Kalshi bets did. Only from here: this volume holds the one record
             ["ops/upload.py", "--only", "output/venues.json"],   # F4: the same outcome on every venue
             ["-m", "engine", "history"], ["ops/upload.py", "--only", "output/history.json"],   # F14: price history
             ["-m", "engine", "pmindex"], ["ops/upload.py", "--only", "output/polymarket_index.json"],
             ["ops/upload.py", "--only", "output/polymarket_index_meta.json"]],
    # Dec 5: its own job after every scan, run even when a scan step failed. Inside "scan" it came after ten other steps, and any
    # failure among them stopped it, so OddsPapi was never called (0 of 230 used on Dec 4 and 5) and Kalshi prices went stale.
    "fair": [["-m", "engine", "xvenue"],   # M3: Kalshi's price for the same bet -> output/xvenue.json, attached by the next scan (no-op without KALSHI_DATA_PERMISSION; refreshes at most every 5 min)
             ["-m", "engine", "fair"],     # M2a: refreshes output/fair.json (OddsPapi at most ~daily per league); the next scan attaches it
             ["ops/upload.py", "--only", "output/kalshi_fair.json"]],   # Dec 6: direct Kalshi fair chances for the web (missing file = no-op)
}

# M2a: steps that must never stretch the cycle (slow Gamma / OddsPapi); the step is killed and fair.json stays as it was
STEP_TIMEOUT_S = {
    ("-m", "engine", "fair"): 300,
    ("-m", "engine", "xvenue"): 120,
    ("-m", "engine", "shadow-grade"): 120,
    ("-m", "engine", "shadow-report"): 120,
}
# M3: extras whose failure is logged and skipped, so a Kalshi outage never stops the steps after it (xvenue.json stays as it was)
BEST_EFFORT = {("-m", "engine", "xvenue")}


def run(job):
    for args in CMDS[job]:
        print(f"[scheduler] {job}: python {' '.join(args)}", flush=True)
        env = {**os.environ, "ROTATE_MIN_SEC": os.environ.get("ROTATE_MIN_SEC") or str(ROTATE_MIN_SEC),
               "PYTHONUNBUFFERED": "1"}  # job output reaches the logs even if the job is killed
        if job == "backtest_even":
            env["KISMET_DATA_DIR"] = EVEN_DIR
        try:
            code = subprocess.run([sys.executable, *args], cwd=ROOT, env=env, timeout=STEP_TIMEOUT_S.get(tuple(args))).returncode
        except subprocess.TimeoutExpired:
            code = None
            print(f"[scheduler] {job}: python {' '.join(args)} timed out", flush=True)
        if code != 0 and tuple(args) in BEST_EFFORT:
            print(f"[scheduler] {job}: python {' '.join(args)} failed; skipped", flush=True)
            continue
        if code != 0:
            print(f"[scheduler] {job} failed; previous data stays live", flush=True)
            return False
    for d in (("data",) if job == "bootstrap" else (EVEN_DIR,) if job == "backtest_even" else ()):
        try:  # raw closed markets: only the priced sample is kept (disk)
            os.remove(os.path.join(ROOT, d, "markets.jsonl"))
        except FileNotFoundError:
            pass
    return True


def start_even(last):
    """Run the even-weeks job in a thread; the main loop attaches its result on the tick after it succeeds."""
    def work():
        try:
            last["even_done"] = run("backtest_even")
        finally:
            last["even_running"] = False
    last["even_running"] = True
    threading.Thread(target=work, name="backtest_even", daemon=True).start()


# Nov 21: last-run times survive a restart (on the data volume), so a redeploy resumes the schedule instead of
# rerunning backtest, update, fit and grade before its first scan (~10 min staler bets after every deploy).
STATE = os.path.join(ROOT, "data", "scheduler_state.json")


def load_state(path=None):
    try:
        with open(path or STATE) as f:
            raw = json.load(f)
        return {k: float(v) for k, v in raw.items() if isinstance(k, str) and isinstance(v, (int, float)) and not isinstance(v, bool)} if isinstance(raw, dict) else {}
    except (OSError, ValueError):
        return {}   # missing or unreadable: start from empty, as before


def save_state(last, path=None):
    path = path or STATE
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "w") as f:
            json.dump({k: v for k, v in last.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}, f)   # times only; the even job's run flags stay in memory
        os.replace(tmp, path)   # atomic: a kill mid-write never leaves half a file
    except OSError as e:
        print(f"[scheduler] could not save state: {e}", flush=True)


def tick(last, save=save_state):
    now = time.time()
    for job in plan(now, last):
        if job == "backtest_even":
            last[job] = now
            save(last)
            start_even(last)
            continue
        ok = run(job)
        if job == "shadow_report" and not ok:
            last["shadow_report_try"] = now   # not "done": plan() offers it again after an hour
            save(last)
            continue
        last[job] = now  # a failed job waits for its next slot instead of retrying every tick
        save(last)
        if job == "bootstrap" and not ok:
            return  # no history yet: nothing else can run


ENGINE_UID = 10001


def drop_root():
    """Container start: give the mounted volume to the engine user, then never run as root again."""
    if os.getuid() != 0:
        return
    for d in ("data", os.path.join("data", "output")):  # image: output -> data/output (on the volume)
        p = os.path.join(ROOT, d)
        os.makedirs(p, exist_ok=True)
        for base, dirs, files in os.walk(p):
            for name in [base, *(os.path.join(base, x) for x in dirs + files)]:
                os.lchown(name, ENGINE_UID, ENGINE_UID)
    os.setgroups([])
    os.setgid(ENGINE_UID)
    os.setuid(ENGINE_UID)
    assert os.getuid() == ENGINE_UID and os.geteuid() == ENGINE_UID


def seed_ledger():
    """First start on an empty volume: continue the live flag ledger from the copy baked into the image."""
    dst, seed = os.path.join(ROOT, "output", "ledger.jsonl"), os.path.join(ROOT, "ops", "seed", "ledger.jsonl")
    if not os.path.exists(dst) and os.path.exists(seed):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(seed, dst)


def main(argv=None):
    a = argparse.ArgumentParser(prog="ops/scheduler.py")
    a.add_argument("--once", action="store_true")
    once = a.parse_args(argv).once
    drop_root()
    seed_ledger()
    housekeep(force_report=True)
    last = load_state()
    if last:
        print(f"[scheduler] resumed: {', '.join(f'{k} {int(time.time() - v)}s ago' for k, v in sorted(last.items()))}", flush=True)
    while True:
        start = time.time()
        housekeep()
        tick(last)
        if once:
            return 0
        time.sleep(max(5, SCAN_EVERY - (time.time() - start) % SCAN_EVERY))


if __name__ == "__main__":
    sys.exit(main())
