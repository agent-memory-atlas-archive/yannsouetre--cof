"""Last corrections of lot 1 (re-check « final 2 », F-2 and m-2): `cof import` of a file WITHOUT a portrait, with one conversation the
keyword pass flags (the suites' innocent sentence: a kitten at the vet), against what the import page writes for the same file.

- F-2: `--adult` writes the adult declaration with or without a portrait, as the page's « Adulte, sans âge précis » does: age 18 with the
  « adult, no specific age » mark (ageless_adult), the conversation and its transcript written with `mentions:sexual`. The CHECK line
  never names an option the user just used.
- m-2: with no adult preset (`--age 15`, no age) nothing of the unwritten conversation is left — no period « My conversation with … »
  (ep1) when it was the only one, the remaining ones counted in the period's gist, and the report says what was written and what was not.
The reviewer's cases (`pt/cm.py`): an own-site PersonaText file with no `avatar_data_url`, and a card + one chat `.jsonl`.
"""
import json
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.memories import SEXUAL_MENTION_TAG
from cof_cli.validate import Report, validate_dir

FLAGGED = ["The vet says we cannot tell the kitten's sex yet.", "Then we wait.", "We wait, and we name it later."]
PLAIN = ["The orchard needs pruning before the frost.", "Can I help?", "Bring the ladder, then."]


def _own_noav(d: Path, chats=(FLAGGED,)) -> list[Path]:
    hist = []
    for j, lines in enumerate(chats):
        for i, x in enumerate(lines):
            hist.append({"role": "user" if i % 2 else "assistant", "content": x, "timestamp": f"2026-11-0{6 + j}T18:0{i}:00Z"})
    card = {"spec": "chara_card_v2", "spec_version": "2.0", "data": {
        "name": "Wren Calloway", "description": "Wren Calloway keeps a small animal shelter.", "personality": "Calm.", "scenario": "",
        "first_mes": "Hello.", "mes_example": "", "creator_notes": "", "system_prompt": "", "post_history_instructions": "",
        "alternate_greetings": [], "tags": ["t"], "creator": "retouches", "character_version": "1",
        "extensions": {"source": "personatext", "personatext": {"appearance": "Brown hair.", "sex": "female", "nsfw": False},
                       "export": {"exporter_version": "2.3.1"}, "chat_history": hist}}}
    f = d / "flag_own_noav.personatext.json"
    f.write_text(json.dumps(card), "utf-8")
    return [f]


def _card_chat(d: Path) -> list[Path]:
    card = {"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Wren Calloway", "description": "Wren keeps a small animal shelter.",
            "personality": "Calm.", "scenario": "", "first_mes": "Hello.", "mes_example": "", "tags": [], "extensions": {}}}
    c = d / "card.json"; c.write_text(json.dumps(card), "utf-8")
    out = [json.dumps({"chat_metadata": {}, "user_name": "Sam", "character_name": "Wren Calloway"})]
    for i, x in enumerate(FLAGGED):
        out.append(json.dumps({"name": "Sam" if i % 2 else "Wren Calloway", "is_user": bool(i % 2), "is_system": False,
                               "send_date": f"2026-11-06T18:0{i}:00.000Z", "mes": x, "extra": {}}))
    j = d / "chat_flag.jsonl"; j.write_text("\n".join(out) + "\n", "utf-8")
    return [c, j]


def _run(tmp: Path, capsys, files, *opt) -> tuple[Path, str, dict]:
    out = tmp / "out"
    capsys.readouterr()
    assert main(["import", *map(str, files), "-o", str(out), *opt]) == 0
    text = capsys.readouterr().out
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    return out, text, m


def _facts(out: Path, m: dict) -> dict:
    V = ((m.get("elements") or {}).get("memories") or {}).get("variants") or {}
    nodes = {k: json.loads((out / v["memory"]).read_text("utf-8")) for k, v in V.items()}
    kitten = any(b"kitten's sex" in p.read_bytes() for p in out.rglob("*") if p.is_file())
    return {"age": m["presets"]["default"].get("age_override"), "kinds": {k: v["kind"] for k, v in V.items()}, "nodes": nodes, "kitten": kitten,
            "slots": (m["presets"]["default"].get("slots") or {}).get("memories") or []}


def _valid(out: Path):
    r = Report(); validate_dir(out, r)
    assert not r.errors, r.errors


@pytest.mark.parametrize("kind", ["own", "card"])
def test_adult_without_portrait_writes_the_ageless_adult_and_the_flagged_conversation(tmp_path, capsys, kind):
    files = _own_noav(tmp_path) if kind == "own" else _card_chat(tmp_path)
    out, text, m = _run(tmp_path, capsys, files, "--adult")
    F = _facts(out, m)
    assert F["age"] == {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": True}, F["age"]     # = the page's COFAGE.agelessAge()
    moments = [k for k, x in F["kinds"].items() if x == "moment"]
    assert len(moments) == 1 and SEXUAL_MENTION_TAG in F["nodes"][moments[0]]["tags"] and moments[0] in F["slots"], F
    assert F["kitten"], "the transcript is written"
    assert "content not written" not in text and "Use --adult" not in text, text
    assert any(t.get("id") == "adult" for t in m.get("preset_tags") or []), m.get("preset_tags")
    _valid(out)


@pytest.mark.parametrize("kind", ["own", "card"])
def test_age_18_without_portrait_writes_the_conversation(tmp_path, capsys, kind):
    files = _own_noav(tmp_path) if kind == "own" else _card_chat(tmp_path)
    out, text, m = _run(tmp_path, capsys, files, "--age", "18")
    F = _facts(out, m)
    assert F["age"]["value"] == 18 and "ageless_adult" not in F["age"] and F["kitten"] and "content not written" not in text
    _valid(out)


@pytest.mark.parametrize("opt", [["--age", "15"], []])
def test_the_check_line_never_names_the_option_just_used(tmp_path, capsys, opt):
    out, text, m = _run(tmp_path, capsys, _own_noav(tmp_path), *opt)
    line = [x for x in text.splitlines() if "CHECK" in x and "not written: no preset is adult" in x]
    assert len(line) == 1, text
    if opt:
        assert "--age" not in line[0] and "Use --adult, or an age of 18 or more, to keep them." in line[0], line
    else:
        assert "Use --adult, or --age with an adult age, to keep them." in line[0], line


def test_adult_with_a_character_stating_a_minor_age_never_suggests_adult(tmp_path, capsys):
    """Two characters with --adult, one whose card states its own age (15): its flagged conversation is not written, and the line
    does not tell the user to use --adult, which they did."""
    a = tmp_path / "a"; a.mkdir(); b = tmp_path / "b"; b.mkdir()
    fa = _own_noav(a)[0]
    fb = _own_noav(b)[0]
    cb = json.loads(fb.read_text("utf-8")); cb["data"]["name"] = "Lina Brook"; cb["data"]["description"] = "Lina Brook keeps bees."
    cb["data"]["extensions"]["cof"] = {"age": 15}
    fb.write_text(json.dumps(cb), "utf-8")
    out = tmp_path / "out"
    capsys.readouterr()
    assert main(["import", str(fa), str(fb), "-o", str(out), "--adult"]) == 0
    text = capsys.readouterr().out
    lines = [x for x in text.splitlines() if "CHECK" in x and "not written" in x]
    assert lines and all("--adult" not in x for x in lines), text
