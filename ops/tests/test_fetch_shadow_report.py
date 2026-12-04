import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import fetch_shadow_report as f  # noqa: E402


class Store:
    def __init__(self, obj):
        self.obj = obj

    def get_json(self, name):
        assert name == "shadow_report.json"
        return self.obj


def test_writes_the_engines_markdown(tmp_path):
    out = tmp_path / "shadow-ledger.md"
    assert f.fetch(Store({"markdown": "# Shadow ledger\nbody", "fixture": False}), str(out), log=lambda *a: None)
    assert out.read_text() == "# Shadow ledger\nbody\n"


def test_nothing_to_write_when_missing_empty_or_fixture(tmp_path):
    out = tmp_path / "x.md"
    for obj in (None, {}, {"markdown": "  "}, {"markdown": "# x", "fixture": True}):
        assert not f.fetch(Store(obj), str(out), log=lambda *a: None)
    assert not out.exists()


def test_no_secrets_means_no_file_and_exit_0(tmp_path, monkeypatch):
    for k in ("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"):
        monkeypatch.delenv(k, raising=False)
    assert f.main([str(tmp_path / "x.md")]) == 0
    assert not (tmp_path / "x.md").exists()
