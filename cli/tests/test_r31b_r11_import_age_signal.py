"""r31-B R11 (review « règles dures » #13): `cof import --age N` never looked for a minor signal in the card's text: « she's 15, a high
schooler » imported with --age 25 wrote an adult without a word. Now the detector always runs: `WARN declared age N despite a minor
signal (…)`, never a block — on the plain card path, the platform path and the CHARX path."""
from __future__ import annotations

import json
from pathlib import Path

from cof_cli.cli import main

MINOR_TEXT = "She's 15, a high schooler who plays the violin."


def card(tmp: Path, text: str, name="Lina") -> Path:
    p = tmp / f"{name}.json"
    p.write_text(json.dumps({"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": name, "description": text, "personality": "shy",
                                                                                         "first_mes": "Hello."}}), "utf-8")
    return p


def run(capsys, *argv):
    rc = main([str(x) for x in argv])
    o = capsys.readouterr()
    return rc, o.out, o.err


def test_plain_card_warns_and_does_not_block(tmp_path, capsys):
    rc, out, err = run(capsys, "import", card(tmp_path, MINOR_TEXT), "--age", "25", "-o", tmp_path / "o")
    assert rc == 0 and (tmp_path / "o" / "manifest.json").is_file()
    assert "WARN   declared age 25 despite a minor signal (« " in out


def test_no_signal_no_warning_and_a_minor_age_no_warning(tmp_path, capsys):
    rc, out, _ = run(capsys, "import", card(tmp_path, "A sailor who has crossed every ocean."), "--age", "40", "-o", tmp_path / "a")
    assert rc == 0 and "despite a minor signal" not in out
    rc, out, _ = run(capsys, "import", card(tmp_path, MINOR_TEXT, "Mia"), "--age", "15", "-o", tmp_path / "b")
    assert "despite a minor signal" not in out                  # a declared minor: nothing to warn about


def test_json_output_carries_the_warning(tmp_path, capsys):
    rc, out, _ = run(capsys, "import", card(tmp_path, MINOR_TEXT), "--age", "25", "-o", tmp_path / "o", "--json")
    assert rc == 0
    rep = json.loads(out[out.index("{"):])                    # (the plain card path prints « COF folder created » first: unchanged)
    assert any(w.startswith("declared age 25 despite a minor signal") for w in rep["warnings"])


def test_platform_path_warns(tmp_path, capsys):
    rc, out, _ = run(capsys, "import", card(tmp_path, MINOR_TEXT), "--age", "25", "--card-lang", "en", "-o", tmp_path / "p")
    assert rc == 0 and (tmp_path / "p" / "manifest.json").is_file()
    assert "WARN   declared age 25 despite a minor signal" in out


def test_charx_path_warns(tmp_path, capsys):
    rc, _, _ = run(capsys, "import", card(tmp_path, MINOR_TEXT), "--age", "25", "--original", "-o", tmp_path / "src")
    assert rc == 0
    rc, _, err = run(capsys, "export", tmp_path / "src", "--format", "charx", "-o", tmp_path / "x.charx")
    assert rc == 0, err
    rc, out, err = run(capsys, "import", tmp_path / "x.charx", "--age", "25", "-o", tmp_path / "back")
    assert rc == 0, err
    assert "WARN   declared age 25 despite a minor signal" in out
