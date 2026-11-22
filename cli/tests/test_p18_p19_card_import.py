"""P19 and P18 (1.2.4, announced to host developers as planned).

P19: `cof import` of a plain card left the provisional labels tags.auto ["humanoid", "imported-ccv3"] in the folder until the first
`cof pack` (they misled a host's adapter): the folder now carries the real automatic tags, the ones `cof pack` writes.
P18: `cof import card.png --keep-png` without an age wrote a non-conforming folder (exit 1); the platform path stops, writes
nothing and proposes --age, --apparent or --no-avatar: the plain path now does the same (exit 3, « the user must answer »).
"""
import json
import zipfile
from pathlib import Path

import pytest

from cof_cli.cli import _placeholder_png, main
from cof_cli.convert import card_to_cof_dir, write_card_to_png
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
CARD = {"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Ada Lind", "description": "An engineer who restores old clocks.",
        "first_mes": "Hello.", "tags": ["Sci-Fi"]}}


def _png(tmp: Path) -> Path:
    p = tmp / "ada.png"
    p.write_bytes(write_card_to_png(_placeholder_png(None), CARD))
    return p


def _auto(d: Path) -> list:
    return json.loads((d / "manifest.json").read_text("utf-8"))["tags"]["auto"]


@pytest.mark.parametrize("args,expect", [([], ["age-unknown", "en", "human"]), (["--keep-png", "--age", "30"], ["adult", "en", "human"]),
                                         (["--age", "70", "--keep-png"], ["elder", "en", "human"]), (["--adult", "--keep-png"], ["adult", "en", "human"])])
def test_import_writes_the_real_auto_tags(tmp_path, capsys, args, expect):
    out = tmp_path / "o"
    assert main(["import", str(_png(tmp_path)), "-o", str(out), *args]) == 0, capsys.readouterr()
    auto = _auto(out)
    assert "imported-ccv3" not in auto and auto == expect, auto
    assert main(["pack", str(out), "-o", str(tmp_path / "o.cof")]) == 0
    assert json.loads(zipfile.ZipFile(tmp_path / "o.cof").read("manifest.json"))["tags"]["auto"] == auto   # what pack writes, already there


def test_json_card_import_tags(tmp_path, capsys):
    src = tmp_path / "ada.json"; src.write_text(json.dumps(CARD), "utf-8")
    assert main(["import", str(src), "-o", str(tmp_path / "o"), "--lang", "fr"]) == 0, capsys.readouterr()
    assert _auto(tmp_path / "o") == ["age-unknown", "fr", "human"]


def test_card_to_cof_dir_never_provisional(tmp_path):
    d = card_to_cof_dir(CARD, tmp_path / "x", age=None)
    assert _auto(d) == ["age-unknown", "en", "human"]


def test_keep_png_without_age_stops_and_writes_nothing(tmp_path, capsys):
    out = tmp_path / "o"
    rc = main(["import", str(_png(tmp_path)), "-o", str(out), "--keep-png"])
    err = capsys.readouterr().err
    assert rc == 3
    assert ("STOP   Ada Lind: the avatar needs an age (COF requires one for every face). Give it with --age N (declared), add --apparent "
            "for an apparent age, or import without the avatar: --no-avatar. Nothing written.") in err
    assert not out.exists()


def test_keep_png_without_age_keeps_an_empty_output_folder(tmp_path, capsys):
    out = tmp_path / "o"; out.mkdir()
    assert main(["import", str(_png(tmp_path)), "-o", str(out), "--keep-png"]) == 3
    assert list(out.iterdir()) == []


def test_the_two_paths_say_the_same(tmp_path, capsys):
    """The platform path (an option such as --original sends a plain card there) stops with the same advice."""
    png = _png(tmp_path)
    assert main(["import", str(png), "-o", str(tmp_path / "a"), "--original"]) == 3
    platform = capsys.readouterr().err
    assert main(["import", str(png), "-o", str(tmp_path / "b"), "--keep-png", "--original"]) == 3
    assert main(["import", str(png), "-o", str(tmp_path / "c"), "--keep-png"]) == 3
    plain = capsys.readouterr().err
    for words in ("the avatar needs an age (COF requires one for every face)", "--apparent", "--no-avatar", "Nothing written."):
        assert words in platform and words in plain


def test_without_keep_png_no_age_is_still_fine(tmp_path, capsys):
    out = tmp_path / "o"
    assert main(["import", str(_png(tmp_path)), "-o", str(out)]) == 0, capsys.readouterr()
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    assert "appearance" not in m["elements"]
    rep = Report(); validate_dir(out, rep, recompute=False)
    assert rep.ok, rep.errors


def test_keep_png_with_age_conforms(tmp_path, capsys):
    out = tmp_path / "o"
    assert main(["import", str(_png(tmp_path)), "-o", str(out), "--keep-png", "--age", "30"]) == 0, capsys.readouterr()
    rep = Report(); validate_dir(out, rep, recompute=False)
    assert rep.ok, rep.errors
