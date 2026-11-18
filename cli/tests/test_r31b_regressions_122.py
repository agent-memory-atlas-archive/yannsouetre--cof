"""r31-B, the two regressions vs 1.2.2 among the tracebacks of the review (REVUE-cli F11): `cof psyche text` (model.py preset_age /
resolved) and `cof export --format card` (model.py resolve_variant) refused cleanly in 1.2.2 and crashed in 1.2.3 on a mistyped
field. Now a clean error that sends to `cof validate`, exit 1."""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from cof_cli.cli import main

ROOT = Path(__file__).resolve().parents[2]
EX10 = ROOT / "spec" / "examples" / "10-clara-mercier"


def _copy(tmp: Path, f) -> Path:
    d = Path(shutil.copytree(EX10, tmp / "d"))
    m = json.loads((d / "manifest.json").read_text("utf-8")); f(m)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False), "utf-8")
    return d


def _first_appearance(m):
    return next(iter(m["elements"]["appearance"]["variants"]))


def test_psyche_text_on_a_mistyped_kind(tmp_path, capsys):
    d = _copy(tmp_path, lambda m: m["elements"]["appearance"]["variants"][_first_appearance(m)].__setitem__("kind", {"x": 1}))
    assert main(["psyche", "text", str(d)]) == 1
    assert "not conformant" in capsys.readouterr().err


def test_export_card_on_a_variant_that_is_a_list(tmp_path, capsys):
    d = _copy(tmp_path, lambda m: m["elements"]["appearance"]["variants"].__setitem__(_first_appearance(m), ["not", "an", "object"]))
    assert main(["export", str(d), "--format", "card", "-o", str(tmp_path / "c.json")]) == 1
    assert "not conformant" in capsys.readouterr().err
