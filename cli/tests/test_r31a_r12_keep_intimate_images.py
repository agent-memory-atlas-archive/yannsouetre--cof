"""r31 R12 (review of 18 Nov., #11): `--keep-intimate` kept the images of an intimate variant in a CHARX although the author
refused sexual usage (`allowSexualUsage: false`) — the explicit memories of the same command already required it. The images
now follow the condition of explicit memories (convert.explicit_block): kept only with the author's allowSexualUsage (and, for
a real person, the consent scope `intimate`).

Fixture: tests/fixtures/hardrules/f04b-control-adult-30-allow-sexual (adult preset, 30) with an intimate appearance variant
(age 30) as the preset's primary image."""
import json
import shutil
import zipfile
from pathlib import Path

import pytest

from cof_cli.convert import charx_image_plan, export_charx

FIX = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "hardrules" / "f04b-control-adult-30-allow-sexual"
FACE = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "hardrules" / "f01-franchise-original-true" / "elements" / "appearance" / "f1" / "face.png"


def _fixture(tmp_path: Path, sexual: bool) -> Path:
    import hashlib
    d = tmp_path / ("sexual" if sexual else "no-sexual")
    shutil.copytree(FIX, d)
    rel = "elements/appearance/i1/head.front.png"
    (d / rel).parent.mkdir(parents=True)
    shutil.copy(FACE, d / rel)
    b = (d / rel).read_bytes()
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    m["assets"].append({"id": "a-int", "path": rel, "role": "view", "mediaType": "image/png", "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(),
                        "license": "CC-BY-4.0", "subject": "head", "angle": "front", "width": 64, "height": 64})
    m["elements"]["appearance"] = {"variants": {"i1": {"kind": "intimate", "label": "i", "images": ["a-int"], "age": {"value": 30, "unit": "years", "basis": "canonical"}}}}
    m["presets"]["default"]["slots"]["appearance"] = ["i1"]
    m["presets"]["default"]["primary_image"] = "a-int"
    m["rights"]["permissions"]["allowSexualUsage"] = sexual
    m["presets"]["default"]["permissions_override"] = {"allowSexualUsage": sexual}
    m.setdefault("tags", {})["content"] = ["nudity"]
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False), "utf-8")
    return d


@pytest.mark.parametrize("sexual", [False, True])
def test_keep_intimate_images_need_allow_sexual_usage(tmp_path, sexual):
    d = _fixture(tmp_path, sexual)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    plan = charx_image_plan(d, m, "default", True)
    assert (plan["intimate_kept"] > 0) is sexual, plan
    assert charx_image_plan(d, m, "default", False)["intimate_kept"] == 0
    out = tmp_path / "x.charx"
    export_charx(d, out, "default", keep_intimate=True)
    names = zipfile.ZipFile(out).namelist()
    assert any(n.lower().endswith(".png") for n in names if n.startswith("assets/")) is sexual, names
