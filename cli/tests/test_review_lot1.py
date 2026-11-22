"""Fixes after the independent review of lot 1 (22 November 2026), command-line side.

M2  a file the manifest references (a card, a memory node…) that sits under a name `cof pack` leaves out (H28) is an error at
    validation and before packing — never « OK » followed by a .cof that misses the file.
M4  `cof validate` warns (never an error) when tags.ip.original is true and a work is named — the builder's D13 line in the
    command line's words; `cof pack` prints the same note. What `cof merge` and `cof pack` write is unchanged (a later item).
N3  macOS AppleDouble files (« ._photo.png ») are among the names `cof pack` leaves out, counted together in its line.
"""
import json
import shutil
import zipfile
from pathlib import Path

from cof_cli.cli import main
from cof_cli.container import ignored_kind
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


# ---- M4 ---------------------------------------------------------------------------------------------------------------------

def _ip(tmp: Path, name: str, ip: dict) -> Path:
    d = _copy(EX01, tmp, name)
    mp = d / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    m["tags"]["ip"] = ip
    mp.write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    return d


M4_LINE = "tags.ip: declared original, but a work is named (« Star Trek ») — the tools read it as a licensed character, not original"


def test_m4_validate_warns_never_an_error(tmp_path, capsys):
    d = _ip(tmp_path, "ipc", {"original": True, "franchise": "Star Trek", "based_on": None})
    rep = _validate(d)
    assert not rep.errors, rep.errors
    w = [x for x in rep.warnings if x.startswith(M4_LINE)]
    assert len(w) == 1 and "set tags.ip.original to false, or remove the work" in w[0], rep.warnings
    capsys.readouterr()
    assert main(["validate", str(d)]) == 0
    out = capsys.readouterr().out
    assert ("WARN   " + M4_LINE) in out and "\nOK" in out


def test_m4_based_on_counts_too_and_plain_cases_say_nothing(tmp_path):
    assert [x for x in _validate(_ip(tmp_path, "b", {"original": True, "based_on": "  Dune "})).warnings if "declared original, but a work is named (« Dune »)" in x]
    for name, ip in (("orig", {"original": True, "franchise": None, "based_on": None}), ("blank", {"original": True, "franchise": "   "}),
                     ("lic", {"original": False, "franchise": "Star Trek"})):
        assert not [x for x in _validate(_ip(tmp_path, name, ip)).warnings if "declared original, but a work is named" in x], name


def test_m4_pack_prints_the_note_and_writes_the_same_mark(tmp_path, capsys):
    d = _ip(tmp_path, "ipp", {"original": True, "franchise": "Star Trek", "based_on": None})
    out = tmp_path / "ipp.cof"
    capsys.readouterr()
    assert main(["pack", str(d), "-o", str(out)]) == 0
    said = capsys.readouterr().out
    assert ("WARN   " + M4_LINE) in said, said
    ip = json.loads(zipfile.ZipFile(out).read("manifest.json"))["tags"]["ip"]
    assert ip["original"] is True and ip["franchise"] == "Star Trek", "what pack writes is unchanged (a later item)"


# ---- N3 ---------------------------------------------------------------------------------------------------------------------

def test_n3_appledouble_names():
    assert ignored_kind("._manifest.json") == "os" and ignored_kind("elements/personality/p1/._card.json") == "os"
    for keep in ("._", "a._b.png", "x/._/y.png", "images/face.png", "manifest.json"):
        assert ignored_kind(keep) is None, keep


def test_n3_pack_leaves_appledouble_out_and_says_it(tmp_path, capsys):
    d = _copy(EX01, tmp_path, "mac")
    (d / "._manifest.json").write_bytes(b"\0\5\26\7\0\2\0\0Mac OS X")
    (d / "elements" / "personality" / "p1" / "._card.json").write_bytes(b"\0\5\26\7")
    out = tmp_path / "mac.cof"
    capsys.readouterr()
    assert main(["pack", str(d), "-o", str(out)]) == 0
    said = capsys.readouterr().out
    names = zipfile.ZipFile(out).namelist()
    assert not [n for n in names if n.split("/")[-1].startswith("._")], names
    line = [x for x in said.splitlines() if x.startswith("NOTE   left out of the .cof:")]
    assert len(line) == 1 and "._* (2 files)" in line[0], said
    rep = _validate(d)
    assert [w for w in rep.warnings if "version-control or system files in the folder: ._* (2 files)" in w], rep.warnings
    assert "AppleDouble" in (ROOT / "docs" / "IMPLEMENTING.md").read_text("utf-8")
