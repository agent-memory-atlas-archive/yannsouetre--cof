"""Regression check of 13 November 2026 at 4c569b0 — the residual findings (RG-01…RG-04, BC-02, PA-15, CB-28, ED-08):
one test per item that cof-cli can show. The browser sides are in tests/builder/ux_review_test.js and tests/shared/."""
import json
import shutil
import zipfile
from pathlib import Path

import pytest

from cof_cli.cli import main

ROOT = Path(__file__).resolve().parents[2]
TEXT_ONLY = ROOT / "spec" / "examples" / "01-clara-text-only"


def cof(capsys, *args) -> tuple[int, str, str]:
    capsys.readouterr()
    rc = main([str(a) for a in args])
    out = capsys.readouterr()
    return rc, out.out, out.err


def text_of(p: Path) -> str:
    if p.is_dir():
        return "".join(f.read_text("utf-8", "ignore") for f in p.rglob("*") if f.is_file())
    if zipfile.is_zipfile(p):
        z = zipfile.ZipFile(p)
        return "".join(z.read(n).decode("utf-8", "ignore") for n in z.namelist())
    import base64, re
    t = p.read_bytes().decode("latin1")
    return t + "".join(base64.b64decode(x).decode("utf-8", "ignore") for x in re.findall(r"(?:chara|ccv3)\x00([A-Za-z0-9+/=]+)", t))


@pytest.fixture
def unknown_age_inappropriate(tmp_path, capsys):
    """Example 01 with no age anywhere on its preset, and an inappropriate taste node."""
    src = tmp_path / "src"
    shutil.copytree(TEXT_ONLY, src)
    m = json.loads((src / "manifest.json").read_text("utf-8"))
    for p in m["presets"].values():
        p.pop("age_override", None)
    (src / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    a, b = tmp_path / "a.cof", tmp_path / "b.cof"
    assert cof(capsys, "pack", src, "-o", a, "--force")[0] == 0
    assert cof(capsys, "psyche", "add", a, "--kind", "taste", "--gist", "en=INAPPROPRIATE-TASTE-XYZ", "--risk", "inappropriate", "--canon", "-o", b)[0] == 0
    return b


@pytest.mark.parametrize("fmt", ["card", "png", "charx", "agent", "hermes", "soul"])
def test_rg01_unknown_age_inappropriate_left_out_of_every_export(unknown_age_inappropriate, tmp_path, capsys, fmt):
    out = tmp_path / f"out.{fmt}"
    rc, o, e = cof(capsys, "export", "--format", fmt, unknown_age_inappropriate, "-o", out)
    assert rc == 0, o + e
    assert "INAPPROPRIATE-TASTE-XYZ" not in text_of(out)
    assert "inappropriate psyche node" in o + e
