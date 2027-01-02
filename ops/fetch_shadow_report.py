"""M5: pull the weekly shadow-ledger report the engine uploaded (`shadow_report.json` in the `scan` bucket) and write it to
docs/launch/shadow-ledger.md. Used by .github/workflows/shadow-ledger.yml, which then opens or updates a PR.

    SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... python ops/fetch_shadow_report.py [out.md]

Exit 0 and no file when there is nothing to write (no secrets, or the engine has not uploaded a report yet): the workflow
then has no diff and opens no PR. Exit 1 only on a download error. The report is the engine's own markdown; a report built
from fixture data is refused (it must never replace a real one).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from upload import Storage  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "launch", "shadow-ledger.md")


def fetch(storage, out, log=print) -> bool:
    rep = storage.get_json("shadow_report.json")
    if not isinstance(rep, dict) or not isinstance(rep.get("markdown"), str) or not rep["markdown"].strip():
        log("no shadow_report.json in the bucket yet")
        return False
    if rep.get("fixture"):
        log("the bucket's report is marked fixture data; not writing it")
        return False
    with open(out, "w") as f:
        f.write(rep["markdown"].rstrip("\n") + "\n")
    log(f"wrote {os.path.basename(out)}")
    return True


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    url = os.environ.get("SUPABASE_URL") or os.environ.get("NEXT_PUBLIC_SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        print("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not both set; nothing to fetch")
        return 0
    try:
        fetch(Storage(url, key), argv[0] if argv else OUT)
    except Exception as e:  # noqa: BLE001  the message of a requests error can hold the URL, never the key, but print only the type
        print(f"download failed: {type(e).__name__}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
