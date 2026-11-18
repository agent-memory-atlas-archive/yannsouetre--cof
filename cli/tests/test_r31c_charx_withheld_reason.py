"""r31-C (leftover of r31 R12 / R6, cli.py): `cof export --format charx --keep-intimate` leaves out an intimate image when the
author refused sexual usage (R12, 5b88085) and an explicit memory when a real person's consent lacks the scope `intimate`
(R6) — but the « left out » warning still said « (--keep-intimate) », although the flag WAS given. It now names the reason
(convert.explicit_block): the author's rights, or the real person's consent.

Fixtures: the R12 one (cli/tests/test_r31a_r12_keep_intimate_images.py) and f06 with x1 marked `explicit: nudity`
(cli/tests/test_r31c_agent_withheld_consent.py), each with its control."""
import pytest

from cof_cli.cli import main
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
    d = _copy(tmp_path, False)
    assert main(["export", str(d), "--format", "charx", "-o", str(tmp_path / "x.charx"), "--keep-intimate"]) == 0
    line = _left(capsys.readouterr().out)
    assert "1 explicit memory (the real person's consent does not cover the scope `intimate`" in line, line
    assert "--keep-intimate" not in line, line


@pytest.mark.parametrize("intimate", [False, True])
def test_explicit_memory_without_the_flag_names_the_flag(tmp_path, capsys, intimate):
    d = _copy(tmp_path, intimate)
    assert main(["export", str(d), "--format", "charx", "-o", str(tmp_path / "x.charx")]) == 0
    line = _left(capsys.readouterr().out)
    assert "1 explicit memory (--keep-intimate)" in line, line


def test_explicit_memory_control_scope_intimate(tmp_path, capsys):
    d = _copy(tmp_path, True)
    assert main(["export", str(d), "--format", "charx", "-o", str(tmp_path / "x.charx"), "--keep-intimate"]) == 0
    assert "explicit memory" not in _left(capsys.readouterr().out)
