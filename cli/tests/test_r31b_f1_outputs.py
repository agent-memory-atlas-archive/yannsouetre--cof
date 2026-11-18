"""r31-B F1 (review 18 Nov., REVUE-cli F1 / F7 / F13): a refused `merge` / `extract` never deletes nor overwrites what the run did
not create. The result is built in a temporary folder and checked; the user's `-o` folder is written only after the checks.
An output that IS the input is refused before anything is written (merge, extract, export, psyche text)."""
from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path
from types import SimpleNamespace

from cof_cli.cli import _declare_ageless, main
from test_hard_rule_matrix import EX04, RULES


def tree(d: Path) -> str:
    """A hash of every path and every byte under `d` (empty folders included); a missing folder hashes as such."""
    if not d.exists():
        return "missing"
    h = hashlib.sha256()
    for p in sorted(d.rglob("*")):
        h.update(str(p.relative_to(d)).encode() + (b"/" if p.is_dir() else b"=" + p.read_bytes()))
    return h.hexdigest()


def precious(tmp: Path) -> Path:
    d = tmp / "Documents"
    (d / "sub").mkdir(parents=True)
    (d / "precious.txt").write_text("my thesis", "utf-8")
    (d / "sub" / "manifest.json").write_text("{}", "utf-8")
    return d


def test_refused_merge_leaves_an_existing_output_folder_byte_identical(tmp_path, capsys):
    src, _ = RULES["r1-declared"][1](tmp_path)
    doc = precious(tmp_path)
    before, before_src = tree(doc), tree(src)
    assert main(["merge", str(src), str(EX04), "-o", str(doc)]) == 1
    err = capsys.readouterr().err
    assert "merge refused" in err and "hard rule 1" in err and "nothing written" in err
    assert tree(doc) == before and tree(src) == before_src


def test_refused_merge_into_a_new_folder_leaves_nothing(tmp_path, capsys):
    src, _ = RULES["r2-under18"][1](tmp_path)
    out = tmp_path / "new"
    assert main(["merge", str(src), str(EX04), "-o", str(out)]) == 1
    assert not out.exists()


def test_merge_into_its_own_source_is_refused_up_front(tmp_path, capsys):
    for case in ("r1-declared", "r2-missing"):                      # refused by a hard rule, and accepted by the rules: both refused here
        src, _ = RULES[case][1](tmp_path)
        before = tree(src)
        assert main(["merge", str(src), str(EX04), "-o", str(src)]) == 1, case
        err = capsys.readouterr().err
        assert "this is the input" in err and "Nothing written" in err
        assert tree(src) == before, case


def test_refused_extract_leaves_an_existing_output_folder_byte_identical(tmp_path, capsys):
    src, pid = RULES["r2-under18"][1](tmp_path)
    doc = precious(tmp_path)
    before, before_src = tree(doc), tree(src)
    assert main(["extract", str(src), "--preset", pid, "-o", str(doc)]) == 1
    err = capsys.readouterr().err
    assert "extract refused" in err and "nothing written" in err
    assert tree(doc) == before and tree(src) == before_src


def test_extract_into_its_own_source_is_refused_before_any_write(tmp_path, capsys):
    """F13: `extract D --preset P -o D` wrote x-card.json, x-psyche.json… into D before failing (SameFileError)."""
    d = Path(shutil.copytree(EX04, tmp_path / "d"))
    pid = json.loads((d / "manifest.json").read_text("utf-8")).get("default_preset") or "default"
    before = tree(d)
    assert main(["extract", str(d), "--preset", pid, "-o", str(d)]) == 1
    assert "this is the input" in capsys.readouterr().err
    assert tree(d) == before


def test_accepted_extract_into_an_existing_folder_still_adds_its_files(tmp_path, capsys):
    """Unchanged behaviour when nothing is refused: an existing -o receives the files, its other files stay."""
    d = Path(shutil.copytree(EX04, tmp_path / "d"))
    pid = json.loads((d / "manifest.json").read_text("utf-8")).get("default_preset") or "default"
    doc = precious(tmp_path)
    assert main(["extract", str(d), "--preset", pid, "-o", str(doc)]) == 0
    assert (doc / "precious.txt").read_text("utf-8") == "my thesis"
    assert json.loads((doc / "manifest.json").read_text("utf-8"))["name"]


def test_export_over_its_own_input_is_refused(tmp_path, capsys):
    """F7: `cof export x.cof --format card -o x.cof` replaced the .cof by a JSON card (rc 0)."""
    d = Path(shutil.copytree(EX04, tmp_path / "d"))
    x = tmp_path / "x.cof"
    assert main(["pack", str(d), "-o", str(x)]) == 0
    before = x.read_bytes()
    capsys.readouterr()
    for fmt in ("card", "png"):
        assert main(["export", str(x), "--format", fmt, "-o", str(x)]) == 1
        assert "this is the input" in capsys.readouterr().err
        assert x.read_bytes() == before


def test_refused_ageless_declaration_keeps_a_folder_that_was_there(tmp_path):
    """`_declare_ageless(..., existed=True)` left the folder written with a plain « 18 declared » while saying « Nothing kept »
    (REVUE-regles-dures, « à vérifier »): what the run wrote goes, an (empty) folder the user gave stays, empty."""
    a = SimpleNamespace(adult=True, confirm_adult=False)
    for existed in (False, True):
        d, _ = RULES["r1-ageless-apparent"][1](tmp_path / str(existed))
        m = json.loads((d / "manifest.json").read_text("utf-8"))
        m["default_preset"] = "teen"; m["presets"]["teen"]["age_override"].pop("ageless_adult")
        (d / "manifest.json").write_text(json.dumps(m), "utf-8")
        why = _declare_ageless(a, d, existed)
        assert why and "Nothing kept" in why
        assert (d.is_dir() and not any(d.iterdir())) if existed else not d.exists()
