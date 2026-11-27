"""Final check of lots 1 and 2 (m-2): a backslash in a name does not stop `cof import`.

`_summary_text` used the character's name as the replacement string of `re.sub` (resolving `{{char}}` in the description), so a name
with `\\e` stopped the import (« bad escape \\e … nothing written »), and `\\1` or `\\g<0>` would have been read as group references.
Every imported name field (the card's name, nickname and creator; a PersonaText export's name; a Character.AI export's name with a hybrid card's char_name) is
written exactly as given, and the summary says the name literally.
"""
import json
import zipfile
from pathlib import Path

import pytest

from cof_cli.cli import main

NAMES = ["Wren \\e Calloway", "Wren \\1", "Wren \\g<0>", "\\", "C:\\Users\\wren"]


def _manifest(out: Path) -> dict:
    if out.is_dir():
        return json.loads((out / "manifest.json").read_text("utf-8"))
    return json.loads(zipfile.ZipFile(out).read("manifest.json"))


def _card(name: str, kind: str) -> dict:
    data = {"name": name, "nickname": name + " (nick)", "creator": name + " (creator)", "description": "{{char}} is a bookbinder. <BOT> mends maps.",
            "personality": "Calm.", "scenario": "", "first_mes": "Hello, I am {{char}}.", "mes_example": "", "creator_notes": "",
            "system_prompt": "", "post_history_instructions": "", "alternate_greetings": [], "tags": [], "character_version": "", "extensions": {}}
    if kind == "personatext":
        data["extensions"] = {"source": "personatext", "personatext": {"appearance": "Brown hair."}, "export": {"exporter_version": "2.3.1"},
                              "chat_history": [{"role": "assistant", "content": "Hello.", "timestamp": "2026-11-06T18:00:00Z"},
                                               {"role": "user", "content": "Hi.", "timestamp": "2026-11-06T18:01:00Z"}]}
    if kind == "cai":      # a PersonaText export of a Character.AI character, with the CAI Tools root duplicates (char_name …) of a hybrid card
        data["extensions"] = {"source": "character.ai", "character_ai": {"character_id": "abc"}, "export": {"exporter_version": "2.3.1"}}
        return {"spec": "chara_card_v2", "spec_version": "2.0", "data": data, "char_name": name, "char_persona": data["description"], "char_greeting": "Hello."}
    return {"spec": "chara_card_v2", "spec_version": "2.0", "data": data}


@pytest.mark.parametrize("kind", ["card", "personatext", "cai"])
@pytest.mark.parametrize("name", NAMES)
def test_import_keeps_a_backslash_name_literally(tmp_path, name, kind):
    src = tmp_path / "in.json"
    src.write_text(json.dumps(_card(name, kind), ensure_ascii=False), "utf-8")
    out = tmp_path / "o"
    assert main(["import", str(src), "-o", str(out), "--adult"]) == 0
    m = _manifest(out)
    di = (m.get("identities") or {}).get(m.get("default_identity")) or m
    assert di.get("name") == name == m.get("name"), (di.get("name"), m.get("name"))
    assert di.get("nickname", m.get("nickname")) == name + " (nick)"
    summ = di.get("summary") or m.get("summary") or ""
    assert summ.startswith(name + " is a bookbinder."), summ
