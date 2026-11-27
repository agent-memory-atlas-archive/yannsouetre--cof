"""Hard rule 1 (1.2.3.1): imported conversations that the import's keyword pass flags as mentioning sexual content.

The flag is written on the conversation's memory node, as the tag `mentions:sexual` (memories.SEXUAL_MENTION_TAG; never `explicit`).
- `cof import`: the flagged conversation carries the tag; with no adult preset (unknown age, a minor's) it is not written at all, one
  line says so (review of the r35 merge, C2); `--adult` (an age declared after the write) keeps it listed; an unflagged one is listed as before.
- `cof merge` and `cof extract`: a preset of a minor or of unknown age never lists a flagged conversation in what they write.
- `cof validate`: an error when such a preset lists one (as an explicit memory there) — the adult preset is unchanged; removing the
  tag makes the file valid again; `cof pack --force` does not override it.
- `cof select` (selection.select): left out (`inappropriate-minor`) in a minor's preset, an unknown-age one, and with minor_scene.
The texts are innocent (a kitten at the vet): the keyword pass reads « sex » in them.
"""
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.memories import SEXUAL_MENTION_TAG, mentions_sexual
from cof_cli.selection import select
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EX10 = ROOT / "spec" / "examples" / "10-clara-mercier"
FLAGGED_LINES = ["The vet says we cannot tell the kitten's sex yet.", "Then we wait.", "We wait, and we name it later."]
PLAIN_LINES = ["The orchard needs pruning before the frost.", "Can I help?", "Bring the ladder, then."]


def _chat(path: Path, who: str, lines: list, day: str) -> Path:
    out = [json.dumps({"chat_metadata": {"integrity": "00000000-0000-4000-8000-000000000000"}, "user_name": "unused", "character_name": "unused"})]
    for i, x in enumerate(lines):
        out.append(json.dumps({"name": "Sam" if i % 2 else who, "is_user": bool(i % 2), "is_system": False,
                               "send_date": f"2026-11-{day}T18:0{i}:00.000Z", "mes": x, "extra": {}}))
    path.write_text("\n".join(out) + "\n", "utf-8")
    return path


def _node(d: Path, vid: str) -> dict:
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    return json.loads((d / m["elements"]["memories"]["variants"][vid]["memory"]).read_text("utf-8"))


def _tag(d: Path, vid: str, on: bool = True):
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    p = d / m["elements"]["memories"]["variants"][vid]["memory"]
    n = json.loads(p.read_text("utf-8"))
    tags = [t for t in (n.get("tags") or []) if t != SEXUAL_MENTION_TAG] + ([SEXUAL_MENTION_TAG] if on else [])
    if tags:
        n["tags"] = tags
    else:
        n.pop("tags", None)
    p.write_text(json.dumps(n, ensure_ascii=False, indent=2), "utf-8")


def _slots(d: Path, pid: str = "default") -> list:
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    return list((m["presets"][pid].get("slots") or {}).get("memories") or [])


def _import(tmp: Path, capsys, *extra) -> tuple[Path, str]:
    a = _chat(tmp / "a.jsonl", "Wren Calloway", FLAGGED_LINES, "06")
    b = _chat(tmp / "b.jsonl", "Wren Calloway", PLAIN_LINES, "07")
    out = tmp / "out"
    capsys.readouterr()
    assert main(["import", str(a), str(b), "-o", str(out), *extra]) == 0
    return out, capsys.readouterr().out


# ---- cof import ------------------------------------------------------------------------------------------------------------

def test_import_flags_the_conversation_and_an_unknown_age_preset_does_not_write_it(tmp_path, capsys):
    # review of the r35 merge (C2): with no adult preset the flagged conversation is not written at all (node, transcript), as the
    # builder and the import page do (lot 1, review 6 R-A); it was kept in the file in no preset (1.2.3.1). One line says it.
    out, text = _import(tmp_path, capsys)
    V = json.loads((out / "manifest.json").read_text("utf-8"))["elements"]["memories"]["variants"]
    assert "ev1" not in V and not (out / "elements" / "memories" / "ev1").exists(), V
    assert SEXUAL_MENTION_TAG not in (_node(out, "ev2").get("tags") or []), "an unflagged conversation carries no tag"
    assert "ev2" in _slots(out) and "ep1" in _slots(out), _slots(out)
    lines = [x for x in text.splitlines() if "flagged as mentioning sexual content not written" in x]
    assert len(lines) == 1 and "1 conversation(s) flagged as mentioning sexual content not written: no preset is adult (hard rule 1). Use --adult, or --age with an adult age, to keep them." in lines[0], text
    assert "mentioning sexual content are not listed" not in text
    rep = Report(); validate_dir(out, rep)
    assert not rep.errors, rep.errors


def test_import_with_an_adult_age_writes_the_flag(tmp_path, capsys):
    out, text = _import(tmp_path, capsys, "--age", "30")
    assert SEXUAL_MENTION_TAG in _node(out, "ev1")["tags"] and "explicit" not in _node(out, "ev1"), "flag written on the node, never explicit"
    assert "ev1" in _slots(out) and "flagged as mentioning sexual content not written" not in text


def test_import_adult_keeps_the_flagged_conversation_listed(tmp_path, capsys):
    """`--adult` with two characters without an avatar (L5): the age is declared after the write — the flagged conversation of each
    stays listed (the keeping-out runs after every age declaration)."""
    a = _chat(tmp_path / "a.jsonl", "Wren Calloway", FLAGGED_LINES, "06")
    b = _chat(tmp_path / "b.jsonl", "Lina Brook", FLAGGED_LINES, "07")
    out = tmp_path / "out"
    capsys.readouterr()
    assert main(["import", str(a), str(b), "-o", str(out), "--adult"]) == 0
    text = capsys.readouterr().out
    dirs = sorted(p for p in out.iterdir() if (p / "manifest.json").is_file())
    assert len(dirs) == 2
    for d in dirs:
        assert SEXUAL_MENTION_TAG in _node(d, "ev1")["tags"]
        assert "ev1" in _slots(d), (d.name, _slots(d))
    assert "mentioning sexual content are not listed" not in text


def test_removing_the_flag_brings_the_conversation_back(tmp_path, capsys):
    out, _ = _import(tmp_path, capsys, "--age", "30")
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    del m["presets"]["default"]["age_override"]                      # the author removes the age: the preset lists the flagged conversation…
    (out / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    rep = Report(); validate_dir(out, rep)
    assert any("memories.ev1, a conversation flagged as mentioning sexual content" in e and "no age in the file" in e for e in rep.errors), rep.errors   # review of lot 1, M4
    _tag(out, "ev1", on=False)                                        # …after removing the wrong flag: valid
    rep = Report(); validate_dir(out, rep)
    assert not [e for e in rep.errors if "flagged" in e], rep.errors


# ---- cof validate ----------------------------------------------------------------------------------------------------------

def test_validate_error_in_a_minor_preset_none_in_the_adult_one(tmp_path, capsys):
    d = tmp_path / "c"; shutil.copytree(EX10, d)
    _tag(d, "ev1")                                                    # listed by default (29), en-12 and fr-12 (12)
    rep = Report(); validate_dir(d, rep)
    errs = [e for e in rep.errors if "flagged as mentioning sexual content" in e]
    assert sorted(e.split(":")[0] for e in errs) == ["presets.en-12", "presets.fr-12"], errs
    assert all("under 18 (age 12)" in e and "hard rule 1" in e for e in errs), errs
    capsys.readouterr()
    assert main(["pack", str(d), "-o", str(tmp_path / "c.cof"), "--force"]) == 1, "--force never overrides a hard rule"
    assert not (tmp_path / "c.cof").exists()
    _tag(d, "ev1", on=False)
    rep = Report(); validate_dir(d, rep)
    assert not [e for e in rep.errors if "flagged" in e]


def test_validate_error_in_an_unknown_age_preset(tmp_path):
    d = tmp_path / "c"; shutil.copytree(EX10, d)
    _tag(d, "ev2")
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    m["presets"]["unk"] = {"identity": "id1", "label": "no age", "slots": {"memories": ["ev2"]}}
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    rep = Report(); validate_dir(d, rep)
    errs = [e for e in rep.errors if "flagged as mentioning sexual content" in e]
    assert len(errs) == 1 and errs[0].startswith("presets.unk: lists memories.ev2") and "a preset with no age in the file (treated as a minor)" in errs[0], rep.errors


# ---- cof merge, cof extract ------------------------------------------------------------------------------------------------

def _young_flagged_source(tmp: Path) -> Path:
    """Example 10 with ev1 flagged, still listed by en-12 / fr-12 (a file written by hand or by an older tool)."""
    d = tmp / "src"; shutil.copytree(EX10, d)
    _tag(d, "ev1")
    return d


def test_merge_keeps_flagged_conversations_out_of_young_presets(tmp_path, capsys):
    src = _young_flagged_source(tmp_path)
    other = tmp_path / "other"; shutil.copytree(ROOT / "spec" / "examples" / "01-clara-text-only", other)
    out = tmp_path / "merged"
    capsys.readouterr()
    assert main(["merge", str(src), str(other), "-o", str(out)]) == 0
    text = capsys.readouterr().out
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    from cof_cli.memories import load_nodes, preset_memories
    nodes = load_nodes(out, m)
    flagged = {v for v, n in nodes.items() if mentions_sexual(n)}
    assert len(flagged) == 1
    by = {p: set(preset_memories(m, p)) & flagged for p in m["presets"]}
    assert all(not by[p] for p in by if p.endswith("12")), by
    assert any(by[p] for p in by if p.endswith("default") or p == "default"), "the adult preset keeps it " + json.dumps({k: sorted(v) for k, v in by.items()})
    assert "note: 1 conversation(s) mentioning sexual content are not listed in the presets of “Clara Mercier” that are a minor's or have no age in the file (treated as a minor)" in text, text


def test_extract_of_a_minor_preset_leaves_the_flagged_conversation_out(tmp_path, capsys):
    src = _young_flagged_source(tmp_path)
    out = tmp_path / "x"
    capsys.readouterr()
    assert main(["extract", str(src), "--preset", "en-12", "-o", str(out), "--keep-personal"]) == 0
    text = capsys.readouterr().out
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    assert "ev1" not in ((m.get("elements") or {}).get("memories") or {}).get("variants", {}), "removed whole: no preset lists it any more"
    assert "WARN   hard rule 1: 1 conversation(s) mentioning sexual content are not listed" in text, text


# ---- cof select ------------------------------------------------------------------------------------------------------------

def test_select_leaves_the_flagged_conversation_out_of_young_presets_and_minor_scenes(tmp_path):
    d = _young_flagged_source(tmp_path)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    kw = dict(context="", budget=40, today="2026-11-22")
    assert "ev1" in select(d, m, "default", **kw)["memories"]
    for pid, extra in (("en-12", {}), ("default", {"minor_scene": True})):
        r = select(d, m, pid, **kw, **extra)
        assert "ev1" not in r["memories"] and r["excluded"]["memories/ev1"] == "inappropriate-minor", (pid, r["excluded"])
    _tag(d, "ev1", on=False)
    assert select(d, m, "en-12", **kw)["excluded"].get("memories/ev1") != "inappropriate-minor"
