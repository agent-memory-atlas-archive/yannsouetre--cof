"""Last corrections of lot 1 (re-check « final 2 », m-2): `cof import` with no adult preset (`--age 15`, no age) and a conversation the
keyword pass flags — nothing of the unwritten conversation is left, as on the import page: no period « My conversation with … » (ep1)
when it was the only one, only the written ones counted in the period's gist, and the report says what was written and what was not.
"""
import json

import pytest

from cof_cli.cli import main

from test_retouches_import_adult_no_portrait import FLAGGED, PLAIN, _own_noav, _card_chat, _run, _facts, _valid


def _jsonl(path, lines, day):
    out = [json.dumps({"chat_metadata": {}, "user_name": "Sam", "character_name": "Wren Calloway"})]
    for i, x in enumerate(lines):
        out.append(json.dumps({"name": "Sam" if i % 2 else "Wren Calloway", "is_user": bool(i % 2), "is_system": False,
                               "send_date": f"2026-11-{day}T18:0{i}:00.000Z", "mes": x, "extra": {}}))
    path.write_text("\n".join(out) + "\n", "utf-8")
    return path


@pytest.mark.parametrize("kind", ["own", "card"])
@pytest.mark.parametrize("opt", [["--age", "15"], []])
def test_no_adult_preset_leaves_nothing_of_the_unwritten_conversation(tmp_path, capsys, kind, opt):
    files = _own_noav(tmp_path) if kind == "own" else _card_chat(tmp_path)
    out, text, m = _run(tmp_path, capsys, files, *opt)
    F = _facts(out, m)
    assert F["kinds"] == {} and not F["kitten"], F                       # neither the conversation nor its period (« ep1 ») — as the page
    assert not (out / "elements" / "memories").exists()
    assert "My conversation with" not in json.dumps(F["nodes"]) and "has-memories" not in m["tags"]["auto"]
    assert (F["age"] or {}).get("value") == (15 if opt else None)
    assert "0 chat(s), 0 message(s) written; 1 flagged conversation(s) not written (see CHECK)" in text, text
    assert "1 chat(s), 3 message(s)" not in text and "they stay personal" not in text, text
    line = [x for x in text.splitlines() if "CHECK" in x and "not written: no preset is adult" in x]
    assert len(line) == 1, text
    if opt:   # the line never names an option the user just used
        assert "--age" not in line[0] and "Use --adult, or an age of 18 or more, to keep them." in line[0], line
    else:
        assert "Use --adult, or --age with an adult age, to keep them." in line[0], line
    _valid(out)


def test_no_adult_preset_keeps_the_unflagged_conversation_and_counts_only_it(tmp_path, capsys):
    files = [_jsonl(tmp_path / "a.jsonl", FLAGGED, "06"), _jsonl(tmp_path / "b.jsonl", PLAIN, "07")]
    out, text, m = _run(tmp_path, capsys, files, "--age", "15")
    F = _facts(out, m)
    assert sorted(F["kinds"].items()) == [("ep1", "period"), ("ev2", "moment")], F["kinds"]
    gist = next(iter(F["nodes"]["ep1"]["gist"].values()))
    assert gist.startswith("My conversation with Wren Calloway on SillyTavern, 3 messages, from 2026-11-07 to 2026-11-07."), gist   # only the written one
    assert not any(x.get("type") == "after" for x in F["nodes"]["ev2"].get("links") or []), F["nodes"]["ev2"]
    assert not F["kitten"] and "1 chat(s), 3 message(s) written; 1 flagged conversation(s) not written (see CHECK)" in text, text
    _valid(out)
