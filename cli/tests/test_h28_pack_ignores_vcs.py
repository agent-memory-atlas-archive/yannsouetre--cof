"""H28 (1.2.4, reported by the first user): `cof pack` packed everything in the folder, a `.git` folder included — a character
versioned in git shipped its whole private history, and `cof validate` answered OK. Now version-control data and OS debris
are left out (and said, in one line with the counts); `cof validate` warns on a folder or a .cof that holds them; the other
commands that walk a folder (diff, import of a folder, the rights folder copied by extract) skip them too.
"""
import json
import shutil
import zipfile
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.container import ignored_kind, pack
from cof_cli.validate import Report, validate_cof, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "spec" / "examples" / "01-clara-text-only"


def _with_git(tmp: Path) -> Path:
    d = tmp / "clara"
    shutil.copytree(EXAMPLE, d)
    g = d / ".git"
    (g / "objects" / "ab").mkdir(parents=True)
    (g / "HEAD").write_text("ref: refs/heads/main\n")
    (g / "config").write_text("[core]\n")
    (g / "objects" / "ab" / "cdef").write_bytes(b"x" * 40)
    (g / "hooks").mkdir()
    (g / "hooks" / "pre-commit.sh").write_text("#!/bin/sh\necho private\n")      # an executable name: never read for a pack
    (d / ".gitignore").write_text("*.tmp\n")
    (d / ".DS_Store").write_bytes(b"\0\0\0\1Bud1")
    sub = next(p for p in d.iterdir() if p.is_dir() and p.name != ".git")
    (sub / "Thumbs.db").write_bytes(b"\0")
    return d


def test_ignored_kind_list():
    assert ignored_kind(".git/HEAD") == "vcs" and ignored_kind("a/.git/x") == "vcs" and ignored_kind(".git") == "vcs"
    assert ignored_kind(".hg/store/x") == "vcs" and ignored_kind(".svn/entries") == "vcs"
    assert ignored_kind(".gitignore") == "vcs" and ignored_kind("memories/.gitattributes") == "vcs"
    assert ignored_kind(".DS_Store") == "os" and ignored_kind("images/Thumbs.db") == "os" and ignored_kind("__MACOSX/x.png") == "os"
    for keep in ("manifest.json", "images/face.png", "git/notes.md", "my.git.png", "memories/ev1.json", "COF.md"):
        assert ignored_kind(keep) is None, keep


def test_pack_leaves_vcs_out_and_says_it(tmp_path, capsys):
    d = _with_git(tmp_path)
    out = tmp_path / "clara.cof"
    assert main(["pack", str(d), "-o", str(out)]) == 0
    said = capsys.readouterr().out
    names = zipfile.ZipFile(out).namelist()
    assert not [n for n in names if ignored_kind(n)], names
    assert ".git/HEAD" not in names and ".gitignore" not in names and ".DS_Store" not in names
    line = [x for x in said.splitlines() if x.startswith("NOTE   left out of the .cof:")]
    assert len(line) == 1, said
    assert ".git/ (4 files)" in line[0] and ".DS_Store (1 file)" in line[0] and ".gitignore (1 file)" in line[0] and "Thumbs.db (1 file)" in line[0]
    assert "never packed" in line[0]
    assert validate_cof(out).ok
    assert not [w for w in validate_cof(out).warnings if "version-control" in w]
    assert (d / ".git" / "HEAD").is_file()                     # the folder itself is untouched


def test_pack_without_vcs_says_nothing(tmp_path, capsys):
    d = tmp_path / "clara"; shutil.copytree(EXAMPLE, d)
    assert main(["pack", str(d), "-o", str(tmp_path / "c.cof")]) == 0
    assert "left out of the .cof" not in capsys.readouterr().out


def test_pack_skips_a_symlink_inside_git(tmp_path):
    d = _with_git(tmp_path)
    (d / ".git" / "link").symlink_to("/etc/hostname")
    skipped = []
    pack(d, tmp_path / "x.cof", skipped=skipped)                # a link in an ignored folder is never read: no refusal
    assert ".git/link" in skipped


def test_validate_folder_warns(tmp_path, capsys):
    d = _with_git(tmp_path)
    rep = Report(); validate_dir(d, rep, recompute=False)
    w = [x for x in rep.warnings if x.startswith("version-control or system files in the folder:")]
    assert len(w) == 1 and ".git/ (4 files)" in w[0] and "`cof pack` leaves them out" in w[0]
    assert rep.ok, rep.errors                                   # the hook named .sh inside .git is not « undeclared executable content »
    assert main(["validate", str(d)]) == 0
    assert "WARN   version-control or system files in the folder" in capsys.readouterr().out


def test_validate_archive_warns(tmp_path, capsys):
    d = tmp_path / "clara"; shutil.copytree(EXAMPLE, d)
    out = tmp_path / "old.cof"
    pack(d, out)
    with zipfile.ZipFile(out, "a") as z:                        # a .cof packed by 1.2.3 from a git folder
        z.writestr(".git/HEAD", "ref: refs/heads/main\n")
        z.writestr(".git/objects/ab/cd", "x")
        z.writestr(".DS_Store", "x")
    rep = validate_cof(out)
    w = [x for x in rep.warnings if x.startswith("the archive carries version-control or system files:")]
    assert len(w) == 1 and ".git/ (2 files)" in w[0] and ".DS_Store (1 file)" in w[0] and "private history" in w[0]
    assert main(["validate", str(out)]) == 0
    assert "WARN   the archive carries version-control" in capsys.readouterr().out


def test_asset_at_an_ignored_path_is_an_error(tmp_path):
    d = tmp_path / "clara"; shutil.copytree(EXAMPLE, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    (d / ".git").mkdir(); (d / ".git" / "a.png").write_bytes(b"\x89PNG")
    m.setdefault("assets", []).append({"id": "x", "path": ".git/a.png", "mediaType": "image/png", "license": "CC0-1.0"})
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    rep = Report(); validate_dir(d, rep, recompute=False)
    assert any("path .git/a.png is a version-control or system name" in e for e in rep.errors), rep.errors


def test_diff_folder_vs_its_cof(tmp_path, capsys):
    d = _with_git(tmp_path)
    out = tmp_path / "clara.cof"
    assert main(["pack", str(d), "-o", str(out)]) == 0
    capsys.readouterr()
    main(["diff", str(d), str(out)])                            # the packed file is the folder, minus what pack never packs
    said = capsys.readouterr().out
    assert "NOTE   left out of the comparison: .DS_Store (1 file), .git/ (4 files)" in said
    diffs = [x for x in said.splitlines() if x[:1] in "+-~"]
    assert diffs == ["+ only in B: mimetype"], said             # the sentinel only (as before H28); nothing of .git


def test_memory_add_on_a_cof_with_git_entries_repacks_clean(tmp_path, capsys):
    d = tmp_path / "clara"; shutil.copytree(EXAMPLE, d)
    out = tmp_path / "old.cof"
    pack(d, out)
    with zipfile.ZipFile(out, "a") as z:
        z.writestr(".git/HEAD", "ref\n")
    rc = main(["memory", "add", str(out), "--gist", "en=A walk by the sea.", "--age", "30"])
    said = capsys.readouterr().out
    assert rc == 0, said
    assert ".git/HEAD" not in zipfile.ZipFile(out).namelist()
    assert "NOTE   left out of the .cof: .git/ (1 file)" in said


def test_import_of_a_folder_never_reads_git(tmp_path, capsys):
    src = tmp_path / "export"
    (src / ".git").mkdir(parents=True)
    (src / ".git" / "HEAD").write_text("ref\n")
    card = {"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Ines Varga", "description": "A cartographer.",
            "personality": "calm", "first_mes": "Hello.", "scenario": "", "mes_example": ""}}
    (src / "ines.json").write_text(json.dumps(card), "utf-8")
    (src / "ines.jsonl").write_text("", "utf-8")
    rc = main(["import", str(src), "-o", str(tmp_path / "out"), "--age", "34", "--no-chats"])
    said = capsys.readouterr()
    assert "version-control or system files never read (.git, .DS_Store…): 1" in said.out + said.err
    assert "HEAD" not in said.out + said.err
    assert rc in (0, 1)


def test_extract_copies_rights_folder_without_debris(tmp_path, capsys):
    d = tmp_path / "clara"; shutil.copytree(EXAMPLE, d)
    (d / "rights").mkdir(exist_ok=True)
    (d / "rights" / "note.txt").write_text("rights note\n")
    (d / "rights" / ".DS_Store").write_bytes(b"\0")
    (d / "rights" / ".git").mkdir(); (d / "rights" / ".git" / "HEAD").write_text("ref\n")
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    pid = next(iter(m["presets"]))
    out = tmp_path / "x"
    assert main(["extract", str(d), "--preset", pid, "-o", str(out)]) == 0, capsys.readouterr()
    assert (out / "rights" / "note.txt").is_file()
    assert not (out / "rights" / ".DS_Store").exists() and not (out / "rights" / ".git").exists()
