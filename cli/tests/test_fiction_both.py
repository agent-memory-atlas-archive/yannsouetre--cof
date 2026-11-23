"""Lot 1 of 1.2.3.1 — audit of the gaps between the screens and the file, n° 2 (hard rule 2): a file that says `fictional: true`
and also carries a real person's consent (`subject_is_real_person: true`) — an older file, another tool — is read the protective
way: a real non-public person (selection.fiction_both / person_status / person_use, = cofselect.js), `cof validate` WARNS (never
an error: such files stay valid) and `cof info` says it next to `fictional`. The repository's own files carry no such statement."""
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.selection import fiction_both, person_status, person_use

ROOT = Path(__file__).resolve().parents[2]
EX = ROOT / "spec" / "examples" / "10-clara-mercier"
WARN = "says fictional true but carries a real person's consent (subject_is_real_person)"
GOOD = {"subject_is_real_person": True, "scope": ["conversational-persona"], "granted": "2026-01-01", "proof": [{"type": "other", "uri": "https://example.org/proof"}]}


def both(tmp: Path, consent: dict, where: str = "identity") -> Path:
    d = tmp / "c"
    shutil.copytree(EX, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    assert m["identities"]["id1"]["fictional"] is True
    if where == "identity":
        m["identities"]["id1"]["consent"] = consent
    else:
        m.setdefault("rights", {})["consent"] = consent
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    return d


def test_validate_warns_and_the_file_stays_valid(tmp_path, capsys):
    d = both(tmp_path, GOOD)
    rc = main(["validate", str(d)])
    out = "".join(capsys.readouterr())
    assert rc == 0, out
    assert "identities.id1: " + WARN in out


def test_the_root_record_of_a_single_character_too(tmp_path, capsys):
    d = both(tmp_path, GOOD, where="rights")
    assert main(["validate", str(d)]) == 0
    assert WARN in "".join(capsys.readouterr())


def test_read_as_a_real_non_public_person(tmp_path):
    m = json.loads((both(tmp_path, dict(GOOD, scope=["nudity"])) / "manifest.json").read_text("utf-8"))
    assert fiction_both(m, "id1") is True
    assert person_status(m, "id1") == "private"
    verdict, why, st = person_use(m, "id1", "persona")
    assert verdict == "refused" and "lacks 'conversational-persona'" in why and st == "private"


def test_a_valid_consent_then_decides_and_public_figure_is_ignored(tmp_path):
    m = json.loads((both(tmp_path, GOOD) / "manifest.json").read_text("utf-8"))
    m["identities"]["id1"]["public_figure"] = True
    assert person_status(m, "id1") == "private"                   # the protective reading: never « public » on such a record
    assert person_use(m, "id1", "persona", today="2026-11-23")[0] == "allowed"
    assert person_use(m, "id1", "generated-image", today="2026-11-23")[0] == "refused"


def test_info_says_it(tmp_path, capsys):
    d = both(tmp_path, GOOD)
    out = tmp_path / "c.cof"
    assert main(["pack", str(d), "-o", str(out)]) == 0
    capsys.readouterr()
    assert main(["info", str(out)]) == 0
    info = json.loads(capsys.readouterr().out)
    assert info["fictional"] is True and info["read_as_real_person"] == ["id1"]


def test_an_ordinary_file_says_nothing(tmp_path, capsys):
    m = json.loads((EX / "manifest.json").read_text("utf-8"))
    assert fiction_both(m, "id1") is False
    d = tmp_path / "c"
    shutil.copytree(EX, d)
    assert main(["validate", str(d)]) == 0
    assert WARN not in "".join(capsys.readouterr())
