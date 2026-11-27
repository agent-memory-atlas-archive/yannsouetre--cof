"""Review of the r35 merge (C5): `cof extract --preset` keeps, for a character only named by a kept memory, a minimal identity record —
name, fictional, its rights exactly as recorded (consent, permissions), morphology.class (the schema requires it) — and nothing else;
it used to drop the identity and rewrite the `who` as a plain person, while the builder's « Exporter le .cof » keeps the record.
Example 11 (Clara Mercier + the Martian): Clara's preset names the Martian; with Clara a real person whose consent lives in rights.consent,
the Martian's preset names Clara, who comes with her consent and its proof."""
import hashlib
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EX11 = ROOT / "spec" / "examples" / "11-duo-clara-martien"
ALLOWED = {"name", "fictional", "public_figure", "morphology", "consent", "rights"}


def _ok(out: Path) -> dict:
    rep = Report(); validate_dir(out, rep)
    assert not rep.errors, rep.errors
    return json.loads((out / "manifest.json").read_text("utf-8"))


def test_cited_character_keeps_a_minimal_record(tmp_path):
    out = tmp_path / "x"
    assert main(["extract", str(EX11), "--preset", "default", "-o", str(out)]) == 0
    m = _ok(out)
    src = json.loads((EX11 / "manifest.json").read_text("utf-8"))["identities"]["martien"]
    rec = m["identities"]["martien"]
    assert set(rec) <= ALLOWED and set(rec["morphology"]) == {"class"}, rec
    assert rec["name"] == src["name"] and rec["fictional"] == src["fictional"] and rec.get("rights") == src.get("rights")
    assert not any(p.get("identity") == "martien" for p in m["presets"].values())


def test_cited_real_person_comes_with_her_consent_and_proof(tmp_path):
    d = tmp_path / "realdef"; shutil.copytree(EX11, d)
    proof = b"%PDF-1.4 test consent proof\n"; (d / "rights").mkdir(exist_ok=True); (d / "rights" / "consent-proof.pdf").write_bytes(proof)
    m0 = json.loads((d / "manifest.json").read_text("utf-8"))
    cons = {"subject_is_real_person": True, "scope": ["conversational-persona"], "granted": "2024-01-01",
            "proof": [{"type": "signed-document", "path": "rights/consent-proof.pdf", "sha256": hashlib.sha256(proof).hexdigest()}]}
    m0["fictional"] = False; m0["identities"]["clara-mercier"]["fictional"] = False; m0["rights"]["consent"] = cons
    (d / "manifest.json").write_text(json.dumps(m0, ensure_ascii=False), "utf-8")
    pid = next(p for p, x in m0["presets"].items() if x.get("identity") == "martien")
    out = tmp_path / "x"
    assert main(["extract", str(d), "--preset", pid, "-o", str(out)]) == 0
    m = _ok(out)
    cl = m["identities"].get("clara-mercier")
    assert cl and cl["fictional"] is False and cl.get("consent") == cons and set(cl) <= ALLOWED, cl
    assert not (m.get("rights") or {}).get("consent") and (out / "rights" / "consent-proof.pdf").read_bytes() == proof
