"""r31-C (leftover of r31 R6, cli.py): `cof export --format agent|hermes --keep-intimate` on a real person whose consent lacks
the scope `intimate` leaves the explicit memory out (convert.explicit_block returns « consent »), but the warning said
« (--keep-intimate) » — the flag WAS given. The warning now says the truth: the real person's consent does not cover the
scope `intimate`, and no flag includes it.

Fixture: tests/fixtures/hardrules/f06-real-person-explicit-memory-no-intimate-scope with its memory x1 marked
`explicit: nudity` (the consent holds `nudity`: `cof validate` accepts the file, so the export runs; `cof select`, the
exports and the player still need the scope `intimate` for an explicit memory). Control: the scope `intimate` added."""
import json
import shutil
from pathlib import Path

import pytest

from cof_cli.cli import main

FIX = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "hardrules" / "f06-real-person-explicit-memory-no-intimate-scope"


def _copy(tmp_path: Path, intimate: bool) -> Path:
    d = tmp_path / ("with" if intimate else "without")
    shutil.copytree(FIX, d)
    mj = d / "elements" / "memories" / "x1" / "memory.json"
    mj.write_text(mj.read_text("utf-8").replace('"explicit": "intimate"', '"explicit": "nudity"'), "utf-8")
    assert '"explicit": "nudity"' in mj.read_text("utf-8")
    if intimate:
        p = d / "manifest.json"
        m = json.loads(p.read_text("utf-8"))
        m["identities"]["r"]["consent"]["scope"].append("intimate")
        p.write_text(json.dumps(m, ensure_ascii=False), "utf-8")
    return d


@pytest.mark.parametrize("fmt", ["agent", "hermes"])
def test_consent_reason_is_named(tmp_path, capsys, fmt):
    d = _copy(tmp_path, False)
    assert main(["export", str(d), "--format", fmt, "-o", str(tmp_path / fmt), "--keep-intimate"]) == 0
    out = capsys.readouterr().out
    line = next((l for l in out.splitlines() if "explicit memory" in l and "left out" in l), "")
    assert "consent does not cover the scope `intimate`" in line, out
    assert "--keep-intimate" not in line, out


@pytest.mark.parametrize("fmt", ["agent", "hermes"])
def test_without_the_flag_the_flag_is_named(tmp_path, capsys, fmt):
    d = _copy(tmp_path, False)
    assert main(["export", str(d), "--format", fmt, "-o", str(tmp_path / fmt)]) == 0
    out = capsys.readouterr().out
    line = next((l for l in out.splitlines() if "explicit memory" in l and "left out" in l), "")
    assert "(--keep-intimate)" in line, out


@pytest.mark.parametrize("fmt", ["agent", "hermes"])
def test_control_with_scope_intimate(tmp_path, capsys, fmt):
    d = _copy(tmp_path, True)
    assert main(["export", str(d), "--format", fmt, "-o", str(tmp_path / fmt), "--keep-intimate"]) == 0
    out = capsys.readouterr().out
    assert not [l for l in out.splitlines() if "explicit memory" in l and "left out" in l], out
    assert "included on request: 1 explicit memory" in out, out
