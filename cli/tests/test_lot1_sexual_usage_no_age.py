"""Lot 1 of 1.2.3.1 (hard rule 1): a preset with no known age is a minor's for the tools (the builder shows it « Mineur »). `cof validate`
keeps an effective allowSexualUsage under 18 an error and, for a preset with no known age, now WARNS (never an error: a file valid in
1.2.3 stays valid); an adult age, or « adult, no specific age », says nothing."""
import json
from pathlib import Path

from cof_cli.cli import main


def imported(tmp: Path, *extra) -> Path:
    c = tmp / "card.json"
    c.write_text(json.dumps({"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Ember", "description": "An ancient dragon who guards the pass.",
                                                                                      "personality": "proud", "first_mes": "Who climbs my mountain?"}}), "utf-8")
    d = tmp / "o"
    assert main(["import", str(c), "-o", str(d), *extra]) == 0
    return d


def allow_sexual(d: Path, where="file") -> None:
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    if where == "file":
        m.setdefault("rights", {}).setdefault("permissions", {})["allowSexualUsage"] = True
    else:
        m["presets"]["default"].setdefault("permissions_override", {})["allowSexualUsage"] = True
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")


WARN = "effective allowSexualUsage with no age in the file — treated as a minor (hard rule 1)"   # review of lot 1, M4: the builder's words


def test_no_age_and_sexual_usage_warns_not_errors(tmp_path, capsys):
    d = imported(tmp_path)
    allow_sexual(d)
    rc = main(["validate", str(d)])
    out = capsys.readouterr()
    assert rc == 0, out.out + out.err
    assert WARN in out.out + out.err


def test_no_age_and_sexual_usage_in_the_preset_override_warns(tmp_path, capsys):
    d = imported(tmp_path)
    allow_sexual(d, "preset")
    assert main(["validate", str(d)]) == 0
    assert WARN in "".join(capsys.readouterr())


def test_no_age_without_sexual_usage_says_nothing(tmp_path, capsys):
    d = imported(tmp_path)
    assert main(["validate", str(d)]) == 0
    assert WARN not in "".join(capsys.readouterr())


def test_ageless_adult_and_sexual_usage_says_nothing(tmp_path, capsys):
    d = imported(tmp_path, "--adult")
    allow_sexual(d)
    assert main(["validate", str(d)]) == 0
    assert WARN not in "".join(capsys.readouterr())


def test_under_18_and_sexual_usage_is_still_an_error(tmp_path, capsys):
    d = imported(tmp_path, "--age", "15")
    allow_sexual(d)
    assert main(["validate", str(d)]) != 0
    out = "".join(capsys.readouterr())
    assert "effective allowSexualUsage forbidden (preset age 15" in out and WARN not in out
