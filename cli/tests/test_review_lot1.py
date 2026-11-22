"""Fixes after the independent review of lot 1 (22 November 2026), command-line side.

M2  a file the manifest references (a card, a memory node…) that sits under a name `cof pack` leaves out (H28) is an error at
    validation and before packing — never « OK » followed by a .cof that misses the file.
"""
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EX01 = ROOT / "spec" / "examples" / "01-clara-text-only"
EX10 = ROOT / "spec" / "examples" / "10-clara-mercier"


def _copy(src: Path, tmp: Path, name: str) -> Path:
    d = tmp / name
    shutil.copytree(src, d)
    return d


def _move_ref(d: Path, old: str, new: str):
    (d / new).parent.mkdir(parents=True, exist_ok=True)
    (d / old).rename(d / new)
    mp = d / "manifest.json"
    mp.write_text(mp.read_text("utf-8").replace(old, new), "utf-8")


def _validate(d: Path) -> Report:
    rep = Report()
    validate_dir(d, rep)
    return rep


# ---- M2 ---------------------------------------------------------------------------------------------------------------------

def test_m2_card_under_an_ignored_name_is_an_error_and_nothing_is_packed(tmp_path, capsys):
    d = _copy(EX01, tmp_path, "ign")
    _move_ref(d, "elements/personality/p1/card.json", "elements/personality/.hg/card.json")
    rep = _validate(d)
    err = [e for e in rep.errors if "elements/personality/.hg/card.json" in e]
    assert len(err) == 1, rep.errors
    assert err[0].startswith("elements.personality.variants.p1.card: ") and "`cof pack` leaves out" in err[0] and "rename" in err[0]
    capsys.readouterr()
    assert main(["validate", str(d)]) == 1
    out = capsys.readouterr().out
    assert "NOT CONFORMANT" in out and "\nOK" not in out
    cof = tmp_path / "ign.cof"
    assert main(["pack", str(d), "-o", str(cof)]) == 1
    assert not cof.exists(), "nothing written"


def test_m2_memory_node_under_an_ignored_name_is_an_error(tmp_path):
    d = _copy(EX10, tmp_path, "mem")
    _move_ref(d, "elements/memories/ev1/memory.json", "elements/memories/ev1/__MACOSX/memory.json")
    rep = _validate(d)
    assert [e for e in rep.errors if e.startswith("elements.memories.variants.ev1.memory: elements/memories/ev1/__MACOSX/memory.json sits under")], rep.errors
    assert main(["pack", str(d), "-o", str(tmp_path / "mem.cof")]) == 1


def test_m2_a_reference_inside_a_referenced_json_file(tmp_path):
    """a memory node naming a transcript kept under `.git/`: found one level down, in the node file"""
    d = _copy(EX10, tmp_path, "tr")
    node_p = d / "elements" / "memories" / "ev1" / "memory.json"
    node = json.loads(node_p.read_text("utf-8"))
    (d / ".git").mkdir()
    (d / ".git" / "chat.md").write_text("# a transcript\n", "utf-8")
    node["transcript"] = ".git/chat.md"
    node_p.write_text(json.dumps(node, ensure_ascii=False), "utf-8")
    rep = _validate(d)
    assert [e for e in rep.errors if e.startswith("elements/memories/ev1/memory.json.transcript: .git/chat.md sits under")], rep.errors


def test_m2_the_examples_are_unaffected(tmp_path):
    for ex in sorted((ROOT / "spec" / "examples").iterdir()):
        if not (ex / "manifest.json").is_file():
            continue
        rep = _validate(_copy(ex, tmp_path, ex.name))
        assert not [e for e in rep.errors if "sits under a version-control or system name" in e], (ex.name, rep.errors)
