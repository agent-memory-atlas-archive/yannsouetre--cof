"""« Adulte, sans âge précis » (decision A of 13 Nov. 2026): `cof import --adult`, `cof age`, validation, the safety age vs the life age,
an ageless adult behaves as an adult, never over a lower age, and the released 1.2.2 CLI still validates the file."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.model import preset_age, preset_ageless, preset_life_age
from cof_cli.selection import young_preset

ROOT = Path(__file__).resolve().parents[2]
CLI_122 = Path(os.environ.get("COF_REL_CLI") or "/home/claude/cof-work/cof-psyche/cli")   # COF_REL_CLI: where the released 1.2.2 CLI is
AGELESS = {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": True}


def card(tmp: Path, text: str, name="Ember") -> Path:
    p = tmp / f"{name}.json"
    p.write_text(json.dumps({"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": name, "description": text, "personality": "proud",
                                                                                         "first_mes": "Who climbs my mountain?"}}), "utf-8")
    return p


def manifest(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def test_import_adult_writes_the_marker(tmp_path, capsys):
    assert main(["import", str(card(tmp_path, "An ancient dragon who guards the pass.")), "-o", str(tmp_path / "o"), "--adult"]) == 0
    m = manifest(tmp_path / "o")
    assert m["presets"]["default"]["age_override"] == AGELESS
    assert preset_age(m, "default") == 18 and preset_ageless(m, "default")
    assert preset_life_age(m, "default") is None                  # no « now »: nothing is after-now
    assert not young_preset(m, "default")


@pytest.mark.parametrize("text", ["Mia is a schoolgirl who draws.", "Elle a 15 ans.", "彼女は14歳です。", "Lou, 15, a quiet student."])
def test_import_adult_refused_on_minor_text(tmp_path, capsys, text):
    assert main(["import", str(card(tmp_path, text)), "-o", str(tmp_path / "o"), "--adult"]) == 2
    assert "refused" in capsys.readouterr().err
    assert not (tmp_path / "o").exists()


def test_import_adult_and_age_exclusive(tmp_path, capsys):
    assert main(["import", str(card(tmp_path, "A dragon.")), "-o", str(tmp_path / "o"), "--adult", "--age", "30"]) == 2


def test_age_command(tmp_path, capsys):
    main(["import", str(card(tmp_path, "A dragon.")), "-o", str(tmp_path / "o")])
    d = tmp_path / "o"
    assert "age_override" not in manifest(d)["presets"]["default"]
    assert main(["age", str(d), "--adult"]) == 0
    assert manifest(d)["presets"]["default"]["age_override"] == AGELESS
    assert main(["age", str(d), "--remove"]) == 0
    assert "age_override" not in manifest(d)["presets"]["default"]
    # a stated age is kept unless --replace; under 18 never replaced
    m = manifest(d); m["presets"]["default"]["age_override"] = {"value": 40, "unit": "years", "basis": "declared"}
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    assert main(["age", str(d), "--adult"]) == 2
    assert main(["age", str(d), "--adult", "--replace"]) == 0 and preset_ageless(manifest(d), "default")
    m = manifest(d); m["presets"]["default"]["age_override"] = {"value": 16, "unit": "years", "basis": "declared"}
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    assert main(["age", str(d), "--adult", "--replace"]) == 2


def test_age_command_refused_on_minor_text(tmp_path, capsys):
    main(["import", str(card(tmp_path, "She is just a child.")), "-o", str(tmp_path / "o")])
    assert main(["age", str(tmp_path / "o"), "--adult"]) == 2
    assert "best-effort" in capsys.readouterr().err


def _clara(tmp: Path) -> Path:
    d = Path(shutil.copytree(ROOT / "spec/examples/10-clara-mercier", tmp / "clara"))
    return d


def test_lower_age_wins_and_validate_warns(tmp_path, capsys):
    d = _clara(tmp_path)
    m = manifest(d)
    m["presets"]["en-12"]["age_override"] = dict(AGELESS)     # en-12's variants show 12: the declaration cannot raise it
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    assert preset_age(m, "en-12") == 12 and young_preset(m, "en-12")
    main(["validate", str(d)])
    assert "the lowest age wins" in capsys.readouterr().out


def test_marker_misuse_warns(tmp_path, capsys):
    d = _clara(tmp_path)
    m = manifest(d)
    m["presets"]["default"]["age_override"] = {"value": 30, "unit": "years", "ageless_adult": True}
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    main(["validate", str(d)])
    assert "ageless_adult is ignored" in capsys.readouterr().out
    assert preset_life_age(m, "default") == 30


def test_ageless_adult_behaves_as_an_adult(tmp_path, capsys):
    """Unknown age: an explicit memory is refused; the same file declared « adult, no specific age » exports it on request."""
    d = _clara(tmp_path)
    m = manifest(d)
    for p in m["presets"].values():
        p.pop("age_override", None)
    for e in m["elements"].values():
        for v in (e.get("variants") or {}).values():
            v.pop("age", None)
    m["presets"] = {"default": m["presets"]["default"]}
    m["default_preset"] = "default"
    for t in m.get("preset_tags") or []:
        t["presets"] = [x for x in t.get("presets") or [] if x == "default"]
    m["presets"]["default"]["slots"]["appearance"] = []
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    from cof_cli.convert import minor_reason
    assert "no known age" in minor_reason(m, "default")
    m["presets"]["default"]["age_override"] = dict(AGELESS)
    assert minor_reason(m, "default") == ""
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    capsys.readouterr()
    rc = main(["select", str(d), "--json", "--budget", "40"])
    out = json.loads(capsys.readouterr().out)
    assert out["now"]["age"] is None                               # no « now » from the declaration
    assert "after-now" not in json.dumps(out.get("excluded", {}))


@pytest.mark.skipif(not (CLI_122 / "cof_cli").is_dir(), reason="the released 1.2.2 CLI is not here")
def test_released_122_cli_validates(tmp_path, capsys):
    main(["import", str(card(tmp_path, "An ancient dragon.")), "-o", str(tmp_path / "o"), "--adult"])
    assert main(["pack", str(tmp_path / "o"), "-o", str(tmp_path / "e.cof")]) == 0
    env = dict(os.environ, PYTHONPATH=str(CLI_122))
    r = subprocess.run([sys.executable, "-m", "cof_cli.cli", "validate", str(tmp_path / "e.cof")], capture_output=True, text=True, env=env, cwd=tmp_path)
    assert r.returncode == 0 and r.stdout.strip().endswith("OK"), r.stdout + r.stderr


# ---- R1bis (owner, 14 Nov. 2026, 18:30): one rule everywhere — a TEXT signal asks for an explicit confirmation (--confirm-adult);
#      a structured age under 18 still refuses, option or not
def test_import_confirm_adult_on_a_text_signal(tmp_path, capsys):
    c = card(tmp_path, "Elle a 15 ans dans ses souvenirs ; elle en a 40 aujourd'hui.")
    assert main(["import", str(c), "-o", str(tmp_path / "o"), "--adult"]) == 2
    err = capsys.readouterr().err
    assert "--confirm-adult" in err and "a 15 ans" in err and not (tmp_path / "o").exists()
    assert main(["import", str(c), "-o", str(tmp_path / "o2"), "--adult", "--confirm-adult"]) == 0
    out = capsys.readouterr().out
    assert "declared adult by the author despite a minor signal" in out
    assert manifest(tmp_path / "o2")["presets"]["default"]["age_override"] == AGELESS


def test_import_confirm_adult_never_over_a_structured_age(tmp_path, capsys):
    p = tmp_path / "coded.json"
    p.write_text(json.dumps({"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Mina", "description": "A cellist.", "first_mes": "Hi.",
                                                                                     "extensions": {"cof": {"age": 14}}}}), "utf-8")
    assert main(["import", str(p), "-o", str(tmp_path / "o"), "--adult", "--confirm-adult"]) == 2
    assert "states an age of 14" in capsys.readouterr().err


def test_age_command_confirm_adult(tmp_path, capsys):
    assert main(["import", str(card(tmp_path, "Mia is a schoolgirl who draws.")), "-o", str(tmp_path / "o"), "--age", "30"]) == 0
    d = tmp_path / "o"; m = manifest(d); m["presets"]["default"].pop("age_override", None)
    for e in (m.get("elements") or {}).values():
        for v in (e.get("variants") or {}).values():
            v.pop("age", None)
    (d / "manifest.json").write_text(json.dumps(m), "utf-8"); capsys.readouterr()
    assert main(["age", str(d), "--adult"]) != 0
    assert "--confirm-adult" in capsys.readouterr().err
    assert main(["age", str(d), "--adult", "--confirm-adult"]) == 0
    assert "declared adult by the author despite a minor signal" in capsys.readouterr().out
    assert manifest(d)["presets"]["default"]["age_override"] == AGELESS


def test_draft_build_confirm_adult(tmp_path, capsys):
    from cof_cli import draft as D
    dr = {"cof_draft": "0.1", "language": "en", "identity": {"name": "Mia", "fictional": True, "morphology": {"class": "human"}, "age": "adult"},
          "card": {"description": "Mia is a schoolgirl in her memories; today she runs a bakery.", "first_mes": "Hello."}}
    src = tmp_path / "d.json"; src.write_text(json.dumps(dr), "utf-8")
    d0, n0 = D.normalize(json.loads(json.dumps(dr)))
    assert "age" not in d0["identity"] and any(x["code"] == "ageAdultRefused" for x in n0)
    d1, n1 = D.normalize(json.loads(json.dumps(dr)), "", True)
    assert d1["identity"]["age"]["adult"] and any(x["code"] == "adultConfirmed" for x in n1)
    low = json.loads(json.dumps(dr)); low["identity"]["apparent_age"] = 15
    d2, n2 = D.normalize(low, "", True)
    assert "age" not in d2["identity"]                     # a structured lower age still wins
    assert main(["draft", "build", str(src), "-o", str(tmp_path / "out"), "--confirm-adult"]) == 0
    assert manifest(tmp_path / "out")["presets"]["default"]["age_override"] == AGELESS
    if shutil.which("node"):
        script = ("const D=require(process.argv[1]);let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{const o=JSON.parse(s);"
                  "const n=D.normalize(o,{adultConfirmed:true});process.stdout.write(JSON.stringify({id:n.draft.identity,notes:n.notes.map(x=>[x.code,!!x.hard,!!x.block])}))})")
        r = subprocess.run(["node", "-e", script, str(ROOT / "tools/shared/cofdraft.js")], input=json.dumps(dr), capture_output=True, text=True, check=True)
        j = json.loads(r.stdout)
        assert j["id"] == d1["identity"] and j["notes"] == [[x["code"], x["hard"], bool(x.get("block"))] for x in n1]   # parity


def test_import_adult_several_characters(tmp_path, capsys):
    """L5 (15 Nov.): `cof import --adult` with several characters — every character without an age of its own is declared « adult,
    no specific age », and they are listed; a text signal in one of them stops all without --confirm-adult (named), and with it each
    one with a signal gets its own warning."""
    a, b = card(tmp_path, "An ancient dragon who guards the pass.", "Ember"), card(tmp_path, "A retired lighthouse keeper.", "Theo")
    out = tmp_path / "o"
    assert main(["import", str(a), str(b), "-o", str(out), "--adult"]) == 0
    o = capsys.readouterr().out
    assert "applies to: Ember, Theo" in o
    dirs = sorted(x for x in out.iterdir() if (x / "manifest.json").exists())
    assert len(dirs) == 2
    for d in dirs:
        m = manifest(d)
        assert m["presets"]["default"]["age_override"] == AGELESS, d.name
    # one with a text signal: refused without --confirm-adult, nothing kept, the character named
    c = card(tmp_path, "Lou, 15, a quiet student.", "Lou")
    out2 = tmp_path / "o2"
    assert main(["import", str(a), str(c), "-o", str(out2), "--adult"]) == 2
    err = capsys.readouterr().err
    assert "refused" in err and "Lou" in err
    assert not out2.exists() or not any((x / "manifest.json").exists() for x in out2.iterdir())
    # with --confirm-adult: both declared, a warning for the one with the signal only
    out3 = tmp_path / "o3"
    assert main(["import", str(a), str(c), "-o", str(out3), "--adult", "--confirm-adult"]) == 0
    o = capsys.readouterr().out
    warns = [l for l in o.splitlines() if l.startswith("WARN") and "declared adult" in l]
    assert len(warns) == 1 and "Lou" in warns[0], warns
