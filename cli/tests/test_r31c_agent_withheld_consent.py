"""r31-C (leftover of r31 R6, cli.py): `cof export --format agent|hermes --keep-intimate` on a real person whose consent lacks
the scope an explicit memory needs leaves the memory out (convert.explicit_block returns « consent »), but the warning said
« (--keep-intimate) » — the flag WAS given. The warning now says the truth: the real person's consent does not cover the
scope `intimate`, and no flag includes it.

Since the scope rule follows the validator (SPEC § 9.2: `explicit: nudity` → scope `nudity` or `intimate`; `explicit:
intimate` → scope `intimate`), every file a real person's consent withholds is also refused by `cof validate` — so the export
gate stops `cof export` before this warning. The warning is tested where it is printed: export_agent / export_hermes run on
f06 (explicit intimate, scope `nudity` only — the export functions do not validate), their result printed by
cli._print_agent_withheld. The CLI paths are tested on f06 with x1 marked `explicit: nudity` (valid; exported with the
scope `nudity`, r31-C) and on the flag-less case.

Fixture: tests/fixtures/hardrules/f06-real-person-explicit-memory-no-intimate-scope."""
import json
import shutil
from pathlib import Path

import pytest

from cof_cli.agents import export_hermes
from cof_cli.cli import _print_agent_withheld, main
from cof_cli.convert import export_agent

FIX = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "hardrules" / "f06-real-person-explicit-memory-no-intimate-scope"


def _copy(tmp_path: Path, intimate: bool, nudity: bool = False) -> Path:
    """f06; `nudity`: x1 marked `explicit: nudity` (valid with the scope `nudity`); `intimate`: the scope `intimate` added."""
    d = tmp_path / (("with" if intimate else "without") + ("-nudity" if nudity else ""))
    shutil.copytree(FIX, d)
    if nudity:
        mj = d / "elements" / "memories" / "x1" / "memory.json"
        mj.write_text(mj.read_text("utf-8").replace('"explicit": "intimate"', '"explicit": "nudity"'), "utf-8")
        assert '"explicit": "nudity"' in mj.read_text("utf-8")
    if intimate:
        p = d / "manifest.json"
        m = json.loads(p.read_text("utf-8"))
        m["identities"]["r"]["consent"]["scope"].append("intimate")
        p.write_text(json.dumps(m, ensure_ascii=False), "utf-8")
    return d


def _left(out: str) -> str:
    return next((l for l in out.splitlines() if "explicit memory" in l and "left out" in l), "")


@pytest.mark.parametrize("fmt", ["agent", "hermes"])
def test_consent_reason_is_named(tmp_path, capsys, fmt):
    d = _copy(tmp_path, False)
    done = (export_agent if fmt == "agent" else export_hermes)(d, tmp_path / fmt, "default", keep_intimate=True)
    assert done["explicit_dropped"] == 1 and done["explicit_why"] == "consent", done
    _print_agent_withheld(done)
    line = _left(capsys.readouterr().out)
    assert "consent does not cover the scope `intimate`" in line, line
    assert "--keep-intimate" not in line, line


@pytest.mark.parametrize("fmt", ["agent", "hermes"])
def test_without_the_flag_the_flag_is_named(tmp_path, capsys, fmt):
    d = _copy(tmp_path, False, nudity=True)
    assert main(["export", str(d), "--format", fmt, "-o", str(tmp_path / fmt)]) == 0
    assert "(--keep-intimate)" in _left(capsys.readouterr().out)


@pytest.mark.parametrize("intimate", [False, True])
@pytest.mark.parametrize("fmt", ["agent", "hermes"])
def test_nudity_memory_goes_with_scope_nudity_or_intimate(tmp_path, capsys, fmt, intimate):
    d = _copy(tmp_path, intimate, nudity=True)
    assert main(["export", str(d), "--format", fmt, "-o", str(tmp_path / fmt), "--keep-intimate"]) == 0
    out = capsys.readouterr().out
    assert not _left(out), out
    assert "included on request: 1 explicit memory" in out, out


@pytest.mark.parametrize("fmt", ["agent", "hermes"])
def test_control_intimate_memory_with_scope_intimate(tmp_path, capsys, fmt):
    d = _copy(tmp_path, True)
    assert main(["export", str(d), "--format", fmt, "-o", str(tmp_path / fmt), "--keep-intimate"]) == 0
    out = capsys.readouterr().out
    assert not _left(out), out
    assert "included on request: 1 explicit memory" in out, out
