"""H24 (1.2.4): `cof extract` removed, without a word, the psyche nodes that no kept preset holds (and the contradictions that
lost a side). It now says it: one line with the count, the ids with --verbose, and the lists in the --json report. What is
removed is unchanged."""
import json
import shutil
from pathlib import Path

from cof_cli.cli import main

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"


def _psyche(d: Path) -> set:
    return set(((json.loads((d / "manifest.json").read_text("utf-8"))["elements"].get("psyche") or {}).get("variants") or {}))


def test_count_line(tmp_path, capsys):
    assert main(["extract", str(CLARA), "--preset", "fr-12", "-o", str(tmp_path / "x")]) == 0
    out = capsys.readouterr().out
    lines = [l for l in out.splitlines() if l.startswith("NOTE   psyche nodes not carried:")]
    assert len(lines) == 1, out
    n = len(_psyche(CLARA) - _psyche(tmp_path / "x"))
    assert n == 20 and lines[0] == f"NOTE   psyche nodes not carried: {n} — {n} held by no kept preset (--verbose lists them)"


def test_verbose_lists_ids(tmp_path, capsys):
    assert main(["extract", str(CLARA), "--preset", "en-agent", "-o", str(tmp_path / "x"), "--verbose"]) == 0
    out = capsys.readouterr().out
    assert "NOTE   psyche nodes not carried: 1 — 1 held by no kept preset\nNOTE     bel4\n" in out
    assert _psyche(CLARA) - _psyche(tmp_path / "x") == {"bel4"}


def test_json_report(tmp_path, capsys):
    assert main(["extract", str(CLARA), "--preset", "en-agent", "-o", str(tmp_path / "x"), "--json"]) == 0
    out = capsys.readouterr().out
    rep = json.loads(out[out.index("{"):])
    assert rep["info"]["psyche_left_out"] == {"held_by_no_kept_preset": ["bel4"], "contradictions_that_lost_a_side": []}


def test_contradiction_that_lost_a_side(tmp_path, capsys):
    d = tmp_path / "c"; shutil.copytree(CLARA, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    p = m["presets"]["fr-12"]
    p.setdefault("slots", {})["psyche"] = list(dict.fromkeys((p["slots"].get("psyche") or []) + ["contra1", "val1"]))   # bel3, its other side, is not held
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    assert main(["extract", str(d), "--preset", "fr-12", "-o", str(tmp_path / "x"), "-v"]) == 0
    out = capsys.readouterr().out
    line = next(l for l in out.splitlines() if l.startswith("NOTE   psyche nodes not carried:"))
    assert "1 contradiction that lost a side" in line
    ids = next(l for l in out.splitlines() if l.startswith("NOTE     ")).split(", ")
    assert ids[-1].strip() == "contra1" and "contra1" not in _psyche(tmp_path / "x")


def test_nothing_left_out_says_nothing(tmp_path, capsys):
    d = tmp_path / "c"; shutil.copytree(ROOT / "spec" / "examples" / "01-clara-text-only", d)
    pid = next(iter(json.loads((d / "manifest.json").read_text("utf-8"))["presets"]))
    assert main(["extract", str(d), "--preset", pid, "-o", str(tmp_path / "x")]) == 0
    assert "psyche nodes not carried" not in capsys.readouterr().out
