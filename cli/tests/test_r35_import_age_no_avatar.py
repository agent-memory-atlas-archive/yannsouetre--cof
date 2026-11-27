"""Review of the r35 merge (C1): `cof import --age N` without an avatar wrote no age, and said nothing — the age the user typed is
their declaration: it is now written as the preset's declared age, with one NOTE line. With an avatar, unchanged (the face carries it)."""
import json
from pathlib import Path

from cof_cli.cli import main
from cof_cli.model import preset_age


def _chat(path: Path) -> Path:
    out = [json.dumps({"chat_metadata": {"integrity": "00000000-0000-4000-8000-000000000000"}, "user_name": "u", "character_name": "u"})]
    for i, x in enumerate(["The orchard needs pruning before the frost.", "Can I help?", "Bring the ladder, then."]):
        out.append(json.dumps({"name": "Sam" if i % 2 else "Wren Calloway", "is_user": bool(i % 2), "is_system": False,
                               "send_date": f"2026-11-07T18:0{i}:00.000Z", "mes": x, "extra": {}}))
    path.write_text("\n".join(out) + "\n", "utf-8")
    return path


def test_age_without_avatar_is_written(tmp_path, capsys):
    for n in (30, 15):
        out = tmp_path / f"o{n}"
        capsys.readouterr()
        assert main(["import", str(_chat(tmp_path / "a.jsonl")), "--age", str(n), "-o", str(out)]) == 0
        text = capsys.readouterr().out
        m = json.loads((out / "manifest.json").read_text("utf-8"))
        pid = m["default_preset"]
        assert m["presets"][pid]["age_override"] == {"value": n, "unit": "years", "basis": "declared"} and preset_age(m, pid) == n
        assert f"NOTE   --age {n}: written as the declared age of preset {pid} (no avatar carries it)" in text, text
