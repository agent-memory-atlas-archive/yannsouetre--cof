"""Final check of lots 1 and 2 (F-4, hard rule 2): `cof merge` keeps the proof files of the consents it keeps, and `cof validate`
refuses a consent whose proof names a file the container does not hold.

Setup (the reviewer's ex/ex.py « both »): example 11, Clara Mercier and the Martian both real non-public persons, each with a consent
and a signed proof under rights/. `cof extract --identity` twice, then `cof merge`: each consent was on its person but the rights/ files
were not written, and merge and validate said OK. A proof is an asset of the file (SPEC § 9.2): a missing one is a missing file — an
error, as « missing asset » is. Two sources holding the same path with different bytes: the second is renamed, its record follows.
"""
import hashlib
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EX11 = ROOT / "spec" / "examples" / "11-duo-clara-martien"
PA, PB = b"%PDF-1.4 proof of Clara\n", b"%PDF-1.4 proof of Martien\n"


def _cons(scope, date, path, data):
    return {"subject_is_real_person": True, "scope": scope, "granted": date, "jurisdictions": ["FR"],
            "proof": [{"type": "signed-document", "path": path, "sha256": hashlib.sha256(data).hexdigest()}]}


def _both(tmp: Path, pa="rights/consent-clara.pdf", pb="rights/consent-martien.pdf") -> Path:
    d = tmp / "both"
    shutil.copytree(EX11, d)
    (d / "rights").mkdir(exist_ok=True)
    (d / pa).write_bytes(PA)
    if pb != pa:
        (d / pb).write_bytes(PB)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    ca = _cons(["conversational-persona", "likeness-image"], "2024-01-01", pa, PA)
    cb = _cons(["likeness-image", "conversational-persona"], "2025-05-05", pb, PB)
    m["fictional"] = False
    m["identities"]["clara-mercier"]["fictional"] = False
    m["identities"]["clara-mercier"]["consent"] = ca
    m["rights"]["consent"] = ca
    m["identities"]["martien"]["fictional"] = False
    m["identities"]["martien"]["consent"] = cb
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    return d


def _proofs_ok(out: Path):
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    recs = [(m.get("rights") or {}).get("consent")] + [I.get("consent") for I in (m.get("identities") or {}).values()]
    named = [(pf["path"], pf.get("sha256")) for c in recs if isinstance(c, dict) for pf in c.get("proof") or [] if pf.get("path")]
    return m, named, all((out / p).is_file() and hashlib.sha256((out / p).read_bytes()).hexdigest() == h for p, h in named)


def test_merge_of_two_identity_extracts_keeps_both_proof_files(tmp_path):
    d = _both(tmp_path)
    xa, xb, out = tmp_path / "xa", tmp_path / "xb", tmp_path / "merged"
    assert main(["extract", str(d), "--identity", "clara-mercier", "-o", str(xa)]) == 0
    assert main(["extract", str(d), "--identity", "martien", "-o", str(xb)]) == 0
    for order in ((xa, xb), (xb, xa)):
        shutil.rmtree(out, ignore_errors=True)
        assert main(["merge", str(order[0]), str(order[1]), "-o", str(out)]) == 0
        m, named, ok = _proofs_ok(out)
        assert {p for p, _ in named} == {"rights/consent-clara.pdf", "rights/consent-martien.pdf"}, named
        assert ok, sorted(p.name for p in (out / "rights").glob("*")) if (out / "rights").is_dir() else "no rights/ folder"
        rep = Report(); validate_dir(out, rep)
        assert not [e for e in rep.errors if "proof" in e], rep.errors


def test_merge_renames_a_colliding_proof_and_its_record_follows(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    a.mkdir(); b.mkdir()
    da, db = _both(a, "rights/consent-proof.pdf", "rights/consent-martien.pdf"), _both(b, "rights/consent-clara.pdf", "rights/consent-proof.pdf")
    xa, xb, out = tmp_path / "xa", tmp_path / "xb", tmp_path / "merged"
    assert main(["extract", str(da), "--identity", "clara-mercier", "-o", str(xa)]) == 0
    assert main(["extract", str(db), "--identity", "martien", "-o", str(xb)]) == 0
    assert main(["merge", str(xa), str(xb), "-o", str(out)]) == 0
    m, named, ok = _proofs_ok(out)
    assert ok and len({p for p, _ in named}) == 2, named      # Clara's rights/consent-proof.pdf and the Martian's, renamed, never one over the other


def test_validate_refuses_a_consent_whose_proof_file_is_missing(tmp_path):
    d = _both(tmp_path)
    (d / "rights" / "consent-martien.pdf").unlink()
    rep = Report(); validate_dir(d, rep)
    assert any(e.startswith("identities.martien.consent.proof[0]: missing file rights/consent-martien.pdf") for e in rep.errors), rep.errors
    assert not any("consent-clara.pdf" in e for e in rep.errors), rep.errors
