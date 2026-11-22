"""H32 (1.2.4): `cof memory add --age`, `cof psyche add --since-age / --until-age` and the picture age `cof psyche add --age`
refused an age above 200, while the format's `age` is {value ≥ 0, no maximum} (a character aged 5000 validates). The bound is
lifted; a finite number, 0 or more, is still required. An age of 18 or more stays adult whatever its size.
"""
import json
import shutil
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.model import lowest_age, preset_age
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "spec" / "examples" / "01-clara-text-only"
MSG = "must be a number of years, 0 or more"


def _copy(tmp: Path) -> Path:
    d = tmp / "c"
    shutil.copytree(EXAMPLE, d)
    return d


def _png(p: Path) -> Path:
    from PIL import Image
    Image.new("RGB", (8, 8), (90, 120, 150)).save(p, "PNG")
    return p


@pytest.mark.parametrize("age", ["201", "5000", "1e6"])
def test_memory_age_above_200(tmp_path, capsys, age):
    d = _copy(tmp_path)
    assert main(["memory", "add", str(d), "--gist", "en=A very old summer.", "--age", age]) == 0, capsys.readouterr()
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    rep = Report(); validate_dir(d, rep, recompute=False)
    assert rep.ok, rep.errors
    nodes = [json.loads((d / v["memory"]).read_text("utf-8")) for v in m["elements"]["memories"]["variants"].values() if v.get("memory")]
    assert [n["when"]["age"] for n in nodes] == [{"value": float(age), "unit": "years"}]


@pytest.mark.parametrize("age", ["-1", "nan", "inf", "-inf"])
def test_memory_age_refused(tmp_path, capsys, age):
    d = _copy(tmp_path)
    before = (d / "manifest.json").read_text("utf-8")
    assert main(["memory", "add", str(d), "--gist", "en=x", f"--age={age}"]) == 2
    assert f"ERROR  --age {MSG}" in capsys.readouterr().err
    assert (d / "manifest.json").read_text("utf-8") == before


@pytest.mark.parametrize("since,until", [("201", "5000"), ("5000", "1e6")])
def test_psyche_since_until_above_200(tmp_path, capsys, since, until):
    d = _copy(tmp_path)
    assert main(["psyche", "add", str(d), "--kind", "value", "--gist", "en=Patience.", "--since-age", since, "--until-age", until]) == 0, capsys.readouterr()
    rep = Report(); validate_dir(d, rep, recompute=False)
    assert rep.ok, rep.errors


@pytest.mark.parametrize("opt", ["--since-age", "--until-age"])
@pytest.mark.parametrize("age", ["-1", "nan", "inf"])
def test_psyche_since_until_refused(tmp_path, capsys, opt, age):
    d = _copy(tmp_path)
    assert main(["psyche", "add", str(d), "--kind", "value", "--gist", "en=x", f"{opt}={age}"]) == 2
    assert f"ERROR  {opt} {MSG}" in capsys.readouterr().err


@pytest.mark.parametrize("age", ["201", "5000", "1e6"])
def test_picture_age_above_200_stays_adult(tmp_path, capsys, age):
    d = _copy(tmp_path)
    m0 = json.loads((d / "manifest.json").read_text("utf-8"))
    pid = next(iter(m0["presets"]))
    before = preset_age(m0, pid)
    img = _png(tmp_path / "pic.png")
    assert main(["psyche", "add", str(d), "--kind", "value", "--gist", "en=Old roots.", "--image", str(img), "--self-shown", "--age", age]) == 0, capsys.readouterr()
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    rep = Report(); validate_dir(d, rep, recompute=False)
    assert rep.ok, rep.errors
    after = preset_age(m, pid)
    assert after is not None and after >= 18                     # an age of 18 or more stays adult, whatever its size
    if before is not None:
        assert after == before                                   # the lowest age wins: an older picture changes nothing
    assert not [e for e in rep.errors + rep.warnings if "minor" in e.lower() and "under 18" in e.lower()]


@pytest.mark.parametrize("age", ["-1", "nan", "inf"])
def test_picture_age_refused(tmp_path, capsys, age):
    d = _copy(tmp_path)
    img = _png(tmp_path / "pic.png")
    assert main(["psyche", "add", str(d), "--kind", "value", "--gist", "en=x", "--image", str(img), "--self-shown", f"--age={age}"]) == 2
    assert f"--age {MSG}" in capsys.readouterr().err


def test_memory_shown_self_at_5000_is_adult(tmp_path, capsys):
    d = _copy(tmp_path)
    img = _png(tmp_path / "pic.png")
    assert main(["memory", "add", str(d), "--gist", "en=A portrait, long ago.", "--age", "5000", "--self-shown", "--media", str(img)]) == 0, capsys.readouterr()
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    pid = next(iter(m["presets"]))
    a = preset_age(m, pid)
    assert a is None or a >= 18
    rep = Report(); validate_dir(d, rep, recompute=False)
    assert rep.ok, rep.errors
