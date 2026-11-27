"""Review of the r35 merge (B-3, hard rule 2): `cof extract` keeps each consent with its person.

The root `rights.consent` of a file is its default character's. `cof extract --preset` of ANOTHER character's preset carried it into
an extract that holds only that other character, which then read « fictional + a real person's consent » (identical with the
released 1.2.2 command line). Now: the root consent leaves with its person, and so do the proof files of the consents that stay
behind; the default character's own extract keeps hers, proof included. Same for `--identity`. The builder's « Exporter le .cof » of the
same preset is the reference (root consent gone when its person is not in the file).
Setup: example 11 (Clara Mercier + the Martian), Clara a real non-public person with a consent and a signed proof file.
"""
import hashlib
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EX11 = ROOT / "spec" / "examples" / "11-duo-clara-martien"
PROOF = b"%PDF-1.4 test consent proof\n"


def _realdef(tmp: Path) -> Path:
    d = tmp / "realdef"
    shutil.copytree(EX11, d)
    (d / "rights").mkdir(exist_ok=True)
    (d / "rights" / "consent-proof.pdf").write_bytes(PROOF)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    cons = {"subject_is_real_person": True, "scope": ["conversational-persona", "likeness-image"], "granted": "2024-01-01", "jurisdictions": ["FR"],
            "proof": [{"type": "signed-document", "path": "rights/consent-proof.pdf", "sha256": hashlib.sha256(PROOF).hexdigest()}]}
    m["fictional"] = False
    m["identities"]["clara-mercier"]["fictional"] = False
    m["identities"]["clara-mercier"]["consent"] = cons
    m["rights"]["consent"] = cons
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    return d


def _check(out: Path):
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    rep = Report(); validate_dir(out, rep)
    return m, rep


def _martien_preset(d: Path) -> str:
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    return next(p for p, x in m["presets"].items() if x.get("identity") == "martien")


def test_extract_another_characters_preset_leaves_the_root_consent_behind(tmp_path):
    d = _realdef(tmp_path)
    out = tmp_path / "x"
    assert main(["extract", str(d), "--preset", _martien_preset(d), "-o", str(out)]) == 0
    m, rep = _check(out)
    assert "martien" in (m.get("identities") or {}) and m.get("default_identity") == "martien", m.get("identities")
    assert not (m.get("rights") or {}).get("consent"), (m.get("rights") or {}).get("consent")
    assert not (m["identities"]["martien"].get("consent")), "the Martian never receives Clara's consent"
    assert not any("fictional true but carries a real person's consent" in w for w in rep.warnings), rep.warnings
    # lot 2 (review of the r35 merge, C5): Clara, named by a kept memory, keeps a minimal record WITH her consent — so its proof travels
    cl = (m.get("identities") or {}).get("clara-mercier")
    assert (out / "rights" / "consent-proof.pdf").exists() == bool(cl and cl.get("consent")), "a proof travels only with its record"
    assert not rep.errors, rep.errors


def test_extract_identity_of_the_other_character_too(tmp_path):
    d = _realdef(tmp_path)
    out = tmp_path / "x"
    assert main(["extract", str(d), "--identity", "martien", "-o", str(out)]) == 0
    m, rep = _check(out)
    assert not (m.get("rights") or {}).get("consent") and not (out / "rights" / "consent-proof.pdf").exists()   # --identity: no cited record (lot 2, C5 is --preset)
    assert not any("real person's consent" in w for w in rep.warnings), rep.warnings


def test_the_default_characters_own_extract_keeps_her_consent_and_its_proof(tmp_path):
    d = _realdef(tmp_path)
    out = tmp_path / "x"
    m0 = json.loads((d / "manifest.json").read_text("utf-8"))
    pid = next(p for p, x in m0["presets"].items() if x.get("identity") in (None, "clara-mercier"))
    assert main(["extract", str(d), "--preset", pid, "-o", str(out)]) == 0
    m, rep = _check(out)
    assert (m.get("rights") or {}).get("consent") == m0["rights"]["consent"]
    assert (out / "rights" / "consent-proof.pdf").read_bytes() == PROOF
