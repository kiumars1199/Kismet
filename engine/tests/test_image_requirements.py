"""Dec 6: the engine image installs only ops/requirements.lock (engine/Dockerfile, --no-deps). rapidfuzz and shin were
missing there, so `engine fair` died on import on Railway and OddsPapi was never called (0 of 230 used).
Every third-party package imported by engine/, pipeline/ and ops/ must be pinned in the lock."""
import ast
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOCAL = {"engine", "pipeline", "ops", "config"}
# import name -> distribution name, where they differ
DIST = {"charset_normalizer": "charset-normalizer"}
# offline-only tools, never run by ops/scheduler.py (read local spreadsheets for research backtests)
OFFLINE = {"openpyxl"}


def third_party_imports():
    # scripts import their sibling modules by bare name (sys.path), e.g. `from common import ...` in pipeline/
    local = LOCAL | {f.stem for top in ("engine", "pipeline", "ops") for f in (ROOT / top).rglob("*.py")}
    found = {}
    for top in ("engine", "pipeline", "ops"):
        for p in (ROOT / top).rglob("*.py"):
            if "tests" in p.parts:
                continue
            for node in ast.walk(ast.parse(p.read_text(), str(p))):
                names = [a.name for a in node.names] if isinstance(node, ast.Import) else (
                    [node.module] if isinstance(node, ast.ImportFrom) and node.module and node.level == 0 else [])
                for n in names:
                    mod = n.split(".")[0]
                    if mod not in sys.stdlib_module_names and mod not in local and mod not in OFFLINE:
                        found.setdefault(mod, str(p.relative_to(ROOT)))
    return found


def test_every_runtime_import_is_pinned_in_the_image_lock():
    lock = {re.split(r"[=<>\s]", l, maxsplit=1)[0].lower() for l in (ROOT / "ops" / "requirements.lock").read_text().splitlines()
            if l.strip() and not l.lstrip().startswith("#")}
    missing = {m: f for m, f in third_party_imports().items() if DIST.get(m, m).lower() not in lock}
    assert not missing, f"imported but not in ops/requirements.lock (the engine image would fail): {missing}"
