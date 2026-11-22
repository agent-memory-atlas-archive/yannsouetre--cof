"""P16 + P17 fixtures for tests/builder/face_age_test.js: the cases of cli/tests/test_p16_p17_face_age.py, as .cof files.

    python tests/builder/make_face_age.py <out-dir>      (run with cof-cli importable: cwd cli/ or PYTHONPATH=cli)

Each case is a copy of example 01 with one appearance variant `zz` (one PNG) added, packed WITHOUT validation (several cases
are invalid on purpose). Prints a JSON list [{"name", "file", "cli_errors", "cli_warnings"}] where the two lists are the
lines of `cof validate` that name `appearance.zz` — the verdict the builder's Checks must match.
"""
import json
import shutil
import sys
import tempfile
from pathlib import Path

from cof_cli.container import pack, refresh_asset_index
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EXAMPLE = ROOT / "spec" / "examples" / "01-clara-text-only"

# name: (kind, age, morphology class, in a preset, subject of the picture, age of a parent it derives from, keep the picture)
CASES = {
    "face-backstage": ("face", None, None, False, "head", None, True),
    "body-backstage": ("body", None, None, False, "body", None, True),
    "sheet-backstage": ("character-sheet", None, None, False, "body", None, True),
    "refset-backstage": ("reference-set", None, None, False, "head", None, True),
    "face-backstage-aged": ("face", 30, None, False, "head", None, True),
    "face-backstage-derived-age": ("face", None, None, False, "head", 30, True),
    "face-backstage-humanoid": ("face", None, "humanoid", False, "head", None, True),
    "face-backstage-anthro": ("face", None, "anthropomorphic-animal", False, "head", None, True),
    "face-backstage-mechanical": ("face", None, "mechanical", False, "head", None, True),
    "face-backstage-amorphous": ("face", None, "amorphous", False, "head", None, True),
    "face-in-preset": ("face", None, None, True, "head", None, True),
    "description-picture-head": ("description", None, None, True, "head", None, True),
    "description-picture-detail": ("description", None, None, True, "detail", None, True),
    "description-text-only": ("description", None, None, True, "head", None, False),
}


def _png(p: Path) -> None:
    from PIL import Image
    p.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (16, 16), (120, 110, 100)).save(p, "PNG")


def build(tmp: Path, name, kind, age, cls, in_preset, subject, derives_age, picture) -> Path:
    d = tmp / name
    shutil.copytree(EXAMPLE, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    V = m.setdefault("elements", {}).setdefault("appearance", {}).setdefault("variants", {})
    v = {"kind": kind, "label": "Portrait"}
    if picture:
        _png(d / "elements/appearance/zz/head.front.png")
        m.setdefault("assets", []).append({"id": "a-zz", "path": "elements/appearance/zz/head.front.png", "role": "view", "subject": subject,
                                           "angle": "front", "mediaType": "image/png", "license": "CC0-1.0"})
        v["images"] = ["a-zz"]
    else:
        v["text"] = "Short dark hair, a warm smile."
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
    refresh_asset_index(d, m)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    return d


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    res = []
    with tempfile.TemporaryDirectory() as t:
        for name, spec in CASES.items():
            d = build(Path(t), name, *spec)
            rep = Report(); validate_dir(d, rep, recompute=False)
            f = out / (name + ".cof"); pack(d, f)
            res.append({"name": name, "file": str(f), "cli_errors": [e for e in rep.errors if "appearance.zz" in e or "appearance.zp" in e],
                        "cli_warnings": [w for w in rep.warnings if "appearance.zz (description)" in w]})
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
