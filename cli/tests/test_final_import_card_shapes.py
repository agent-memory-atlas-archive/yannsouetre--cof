"""Final check of lots 1 and 2 (m-3): two card shapes the import wrote into a file `cof validate` then refused.

- a 2 MB `extensions.export.exporter_version`: the card kept it whole and its card.json tripped the container's compression guard
  (« suspicious compression ratio (> 100:1) »). The card now keeps the version token the import records (A-Z a-z 0-9 _ . + -, 40 at most).
- `extensions` given as a list (or any non-object): the card schema wants an object. It is read as missing: only the card is read.
The import page does the same (tests/builder/import_page_card_shapes_test.js).
"""
import json
import zipfile

import pytest

from cof_cli.cli import main
from cof_cli.validate import validate_cof


def _card(ext):
    return {"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Wren Calloway", "description": "Wren is a bookbinder.", "personality": "Calm.",
            "scenario": "", "first_mes": "Hello.", "mes_example": "", "creator_notes": "", "system_prompt": "", "post_history_instructions": "",
            "alternate_greetings": [], "tags": [], "creator": "", "character_version": "", "extensions": ext}}


CASES = {
    "big-exporter-version": _card({"source": "personatext", "personatext": {"appearance": "Brown hair."}, "export": {"exporter_version": "9" * 2_000_000}}),
    "extensions-list-personatext": _card([{"source": "personatext"}]),
    "extensions-list": _card(["a", "b"]),
    "extensions-string": _card("x"),
}


@pytest.mark.parametrize("case", sorted(CASES))
def test_import_writes_a_file_the_validator_accepts(tmp_path, case):
    src = tmp_path / "in.json"
    src.write_text(json.dumps(CASES[case]), "utf-8")
    out, cof = tmp_path / "o", tmp_path / "o.cof"
    assert main(["import", str(src), "-o", str(out), "--adult"]) == 0
    assert main(["pack", str(out), "-o", str(cof), "--force"]) == 0
    rep = validate_cof(cof)
    assert not rep.errors, rep.errors
    card = json.loads(zipfile.ZipFile(cof).read("elements/personality/p1/card.json"))
    ext = card["data"]["extensions"]
    assert isinstance(ext, dict)
    if case == "big-exporter-version":
        assert ext["export"]["exporter_version"] == "9" * 40
