"""r31-C (leftover of r31 R12 / R6, cli.py): `cof export --format charx --keep-intimate` leaves out an intimate image when the
author refused sexual usage (R12, 5b88085) and an explicit memory when a real person's consent lacks the scope `intimate`
(R6) — but the « left out » warning still said « (--keep-intimate) », although the flag WAS given. It now names the reason
(convert.explicit_block): the author's rights, or the real person's consent.

Fixtures: the R12 one (cli/tests/test_r31a_r12_keep_intimate_images.py) and f06 (cli/tests/test_r31c_agent_withheld_consent.py:
as is — explicit intimate, scope `nudity` — for the consent reason, printed from export_charx's result since `cof validate`
refuses that file; with x1 `explicit: nudity` for the CLI paths), each with its control."""
import json
import zipfile

import pytest

from cof_cli.cli import _print_card_info, main
from cof_cli.convert import explicit_block, export_charx
from test_r31a_r12_keep_intimate_images import _fixture
from test_r31c_agent_withheld_consent import _copy


def _left(text: str) -> str:
    return next((l for l in text.splitlines() if l.startswith("WARN   left out:")), "")


def test_image_without_allow_sexual_usage_names_the_rights(tmp_path, capsys):
    d = _fixture(tmp_path, False)
    assert main(["export", str(d), "--format", "charx", "-o", str(tmp_path / "x.charx"), "--keep-intimate"]) == 0
    line = _left(capsys.readouterr().out)
    assert "intimate or nude image (the author's rights: allowSexualUsage is not true" in line, line
    assert "--keep-intimate" not in line, line


def test_image_without_the_flag_names_the_flag(tmp_path, capsys):
    d = _fixture(tmp_path, False)
    assert main(["export", str(d), "--format", "charx", "-o", str(tmp_path / "x.charx")]) == 0
    line = _left(capsys.readouterr().out)
    assert "1 intimate or nude image (--keep-intimate)" in line, line


def test_image_control_allow_sexual_usage(tmp_path, capsys):
    d = _fixture(tmp_path, True)
    assert main(["export", str(d), "--format", "charx", "-o", str(tmp_path / "x.charx"), "--keep-intimate"]) == 0
    text = capsys.readouterr().out
    assert "intimate or nude image" not in _left(text), text


def test_explicit_memory_of_a_real_person_names_the_consent(tmp_path, capsys):
    """f06 (explicit intimate, scope `nudity` only) is refused by `cof validate`, so `cof export` stops at the gate; the
    warning is tested where it is printed: export_charx's result with the reason cmd_export hands over (explicit_block)."""
    d = _copy(tmp_path, False)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    done = export_charx(d, tmp_path / "x.charx", "default", keep_intimate=True)
    assert done["explicit_dropped"] == 1 and done["explicit_consent"] == 1, done
    done["explicit_why"] = explicit_block(m, "default", True)
    assert done["explicit_why"] == "consent"
    _print_card_info(done)
    line = _left(capsys.readouterr().out)
    assert "1 explicit memory (the real person's consent does not cover the scope `intimate`" in line, line
    assert "--keep-intimate" not in line, line


@pytest.mark.parametrize("intimate", [False, True])
def test_explicit_memory_without_the_flag_names_the_flag(tmp_path, capsys, intimate):
    d = _copy(tmp_path, intimate, nudity=True)
    assert main(["export", str(d), "--format", "charx", "-o", str(tmp_path / "x.charx")]) == 0
    line = _left(capsys.readouterr().out)
    assert "1 explicit memory (--keep-intimate)" in line, line


@pytest.mark.parametrize("nudity", [False, True])
def test_explicit_memory_kept_with_its_scope(tmp_path, capsys, nudity):
    """nudity: x1 `explicit: nudity` with the scope `nudity` only (r31-C, the validator's rule); else x1 `explicit: intimate`
    with the scope `intimate` added."""
    d = _copy(tmp_path, not nudity, nudity=nudity)
    out = tmp_path / "x.charx"
    assert main(["export", str(d), "--format", "charx", "-o", str(out), "--keep-intimate"]) == 0
    assert "explicit memory" not in _left(capsys.readouterr().out)
    book = json.dumps(json.loads(zipfile.ZipFile(out).read("card.json"))["data"].get("character_book") or {}, ensure_ascii=False)
    assert "souvenir marque explicite" in book, book
