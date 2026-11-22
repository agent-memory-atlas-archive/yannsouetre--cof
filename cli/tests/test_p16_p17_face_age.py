"""P16 + P17 (1.2.4, hard rule on minors): the validator and a face picture without an age.

SPEC § 2.2: « `age` per variant (…) on everything related to morphology: `appearance` except `clothing` / `accessory` / `feature` /
`environment` / `description` (…). **Required** on `face`, `body`, `character-sheet`, `reference-set` when the identity's morphology
is human-shaped (`human`, `humanoid`, `anthropomorphic-animal`) ».

P16: a `face` (body, sheet, reference set) without an age that no preset reaches was only « backstage » (a warning): now an error,
read as a hard-rule error (`pack --force` never overrides it). P17: a `description` variant is exempt from the age rule and the
specification has no MUST against a picture filed there — a warning (not an error: that would need a decision and a spec change).
Measured on copies of every spec/examples folder, viewer/samples file and tests/ fixture: no verdict changes.
"""
import json
import shutil
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.container import refresh_asset_index
from cof_cli.convert import hard_rule_errors
from cof_cli.validate import Report, validate_cof, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "spec" / "examples" / "01-clara-text-only"


def _png(p: Path) -> None:
    from PIL import Image
    p.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (16, 16), (120, 110, 100)).save(p, "PNG")


def _char(tmp: Path, kind="face", age=None, cls=None, in_preset=False, subject="head", derives_age=None) -> Path:
    d = tmp / "c"
    shutil.copytree(EXAMPLE, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    _png(d / "elements/appearance/zz/head.front.png")
    m.setdefault("assets", []).append({"id": "a-zz", "path": "elements/appearance/zz/head.front.png", "role": "view", "subject": subject,
                                       "angle": "front", "mediaType": "image/png", "license": "CC0-1.0"})
    V = m.setdefault("elements", {}).setdefault("appearance", {}).setdefault("variants", {})
    v = {"kind": kind, "label": "Portrait", "images": ["a-zz"]}
    if age is not None:
        v["age"] = {"value": age, "unit": "years", "basis": "apparent"}
    if derives_age is not None:
        V["zp"] = {"kind": kind, "label": "Parent", "age": {"value": derives_age, "unit": "years", "basis": "apparent"}}
        v["derives_from"] = "zp"
    V["zz"] = v
    if cls:
        m["morphology"] = {"class": cls}
        for ident in (m.get("identities") or {}).values():
            ident["morphology"] = {"class": cls}
    if in_preset:
        pid = next(iter(m["presets"]))
        m["presets"][pid].setdefault("slots", {}).setdefault("appearance", []).append("zz")
        if derives_age is not None:
            m["presets"][pid]["slots"]["appearance"].append("zp")
    refresh_asset_index(d, m)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    return d


def _rep(d):
    rep = Report(); validate_dir(d, rep, recompute=False)
    return rep


@pytest.mark.parametrize("kind", ["face", "body", "character-sheet", "reference-set"])
def test_backstage_without_age_is_an_error(tmp_path, kind):
    rep = _rep(_char(tmp_path, kind=kind))
    errs = [e for e in rep.errors if "appearance.zz" in e and "backstage" in e]
    assert len(errs) == 1 and "must declare an age" in errs[0] and "SPEC § 2.2" in errs[0], rep.errors
    assert hard_rule_errors(errs) == errs                       # read as hard rule 1: `pack --force` and every export stop on it
    assert any("is backstage" in w for w in rep.warnings)       # the backstage warning stays


def test_backstage_with_age_is_valid(tmp_path):
    rep = _rep(_char(tmp_path, age=30))
    assert rep.ok, rep.errors


def test_age_inherited_through_derives_from(tmp_path):
    rep = _rep(_char(tmp_path, derives_age=30))
    assert not [e for e in rep.errors if "appearance.zz" in e], rep.errors


@pytest.mark.parametrize("cls", ["mechanical", "amorphous"])
def test_not_human_shaped_needs_no_age(tmp_path, cls):
    rep = _rep(_char(tmp_path, cls=cls))
    assert not [e for e in rep.errors if "appearance.zz" in e], rep.errors


@pytest.mark.parametrize("cls", ["humanoid", "anthropomorphic-animal"])
def test_human_shaped_classes(tmp_path, cls):
    rep = _rep(_char(tmp_path, cls=cls))
    assert [e for e in rep.errors if "appearance.zz" in e and "backstage" in e], rep.errors


def test_in_a_preset_unchanged(tmp_path):
    rep = _rep(_char(tmp_path, in_preset=True))
    errs = [e for e in rep.errors if "zz" in e]
    assert errs and not [e for e in errs if "backstage" in e]   # the per-preset error, said once, as in 1.2.3
    assert any("must declare an age" in e for e in errs)


def test_pack_force_refuses(tmp_path, capsys):
    d = _char(tmp_path)
    assert main(["pack", str(d), "-o", str(tmp_path / "x.cof"), "--force"]) == 1
    assert "--force never overrides it" in capsys.readouterr().err
    assert not (tmp_path / "x.cof").exists()


def test_validate_cof_too(tmp_path):
    d = _char(tmp_path, age=30)
    from cof_cli.container import pack
    pack(d, tmp_path / "ok.cof")
    assert validate_cof(tmp_path / "ok.cof").ok
    (tmp_path / "b").mkdir()
    d2 = _char(tmp_path / "b")
    pack(d2, tmp_path / "bad.cof")
    rep = validate_cof(tmp_path / "bad.cof")
    assert not rep.ok and any("backstage) must declare an age" in e for e in rep.errors)


@pytest.mark.parametrize("subject,said", [("head", ", 1 showing a head or a body"), ("detail", "")])
def test_description_with_a_picture_warns(tmp_path, subject, said):
    rep = _rep(_char(tmp_path, kind="description", in_preset=True, subject=subject))
    w = [x for x in rep.warnings if x.startswith("appearance.zz (description) holds 1 image(s) (a-zz)")]
    assert len(w) == 1 and said in w[0] and "exempt from the age rule" in w[0], rep.warnings
    assert (", 1 showing" in w[0]) == bool(said)
    assert not [e for e in rep.errors if "zz" in e]             # no MUST in the specification: a warning, the verdict is unchanged


def test_description_without_picture_says_nothing(tmp_path):
    d = _char(tmp_path, kind="description", in_preset=True)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    m["elements"]["appearance"]["variants"]["zz"].pop("images"); m["elements"]["appearance"]["variants"]["zz"]["text"] = "Short dark hair."
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    assert not [w for w in _rep(d).warnings if "(description) holds" in w]


def test_published_examples_keep_their_verdict(tmp_path):
    for ex in sorted((ROOT / "spec" / "examples").iterdir()):
        if (ex / "manifest.json").is_file():
            c = tmp_path / ex.name; shutil.copytree(ex, c)
            rep = _rep(c)
            assert rep.ok, (ex.name, rep.errors)
            assert not [w for w in rep.warnings if "(description) holds" in w], ex.name
    for s in sorted((ROOT / "viewer" / "samples").glob("*.cof")):
        c = tmp_path / s.name; shutil.copy(s, c)
        assert validate_cof(c).ok, s.name
