"""J15 (1.2.4): cli/README.md is also the PyPI page of cof-cli — it is in English; the French text is kept as README.fr.md, each
linking to the other. Every `cof …` example of both parses with the real command line (each was also run on copies when the
translation was made: the three that no longer worked were fixed — `--identity id1`, `memory unlist … ev1`, `--age 52`)."""
import re
import shlex
from pathlib import Path

import pytest

from cof_cli.cli import build_parser

CLI = Path(__file__).resolve().parents[1]


def _examples(name):
    text = (CLI / name).read_text("utf-8")
    return [re.split(r"\s{2,}#", ln)[0].strip() for blk in re.findall(r"```(?:bash)?\n(.*?)```", text, re.S)
            for ln in blk.splitlines() if ln.startswith("cof ")]


def test_readme_is_english_and_linked():
    en, fr = (CLI / "README.md").read_text("utf-8"), (CLI / "README.fr.md").read_text("utf-8")
    assert "Reference tool for COF" in en and "Outil de référence pour COF" in fr
    assert "README.fr.md" in en and "(README.md)" in fr
    assert not re.search(r"\b(le|la|les|des|souvenirs|personnage)\b", en.split("```")[0])
    assert 'readme = "README.md"' in (CLI / "pyproject.toml").read_text("utf-8")


@pytest.mark.parametrize("name", ["README.md", "README.fr.md"])
def test_every_example_parses(name):
    ex = _examples(name)
    assert len(ex) >= 39, len(ex)
    for cmd in ex:
        build_parser().parse_args(shlex.split(cmd)[1:])           # an unknown option or subcommand exits (SystemExit)


def test_same_commands_in_both():
    norm = lambda c: [w for w in shlex.split(c) if w.startswith("-") or w in ("cof",)]
    assert [norm(c) for c in _examples("README.md")] == [norm(c) for c in _examples("README.fr.md")]
