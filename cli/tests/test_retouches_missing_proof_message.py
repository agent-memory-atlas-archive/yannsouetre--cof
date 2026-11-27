"""Last corrections of lot 1 (re-check « final 2 », item 5): `cof validate` refuses a consent whose proof file is not in the container
(final check, F-4) — which hits the folders the published `cof merge` (1.2.2, 1.2.3) wrote for a real person with a proof file. The
error stays; its message names the repair.
"""
import hashlib
import json
import shutil
from pathlib import Path

from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EX11 = ROOT / "spec" / "examples" / "11-duo-clara-martien"


def test_a_missing_proof_file_names_the_repair(tmp_path):
    d = tmp_path / "old-merge"
    shutil.copytree(EX11, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    m["identities"]["martien"]["fictional"] = False
    m["identities"]["martien"]["consent"] = {"subject_is_real_person": True, "scope": ["conversational-persona"], "granted": "2025-05-05",
                                             "proof": [{"type": "signed-document", "path": "rights/consent-martien.pdf",
                                                        "sha256": hashlib.sha256(b"x").hexdigest()}]}
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")   # as 1.2.3's merge wrote it: the record, not the file
    rep = Report(); validate_dir(d, rep)
    assert ("identities.martien.consent.proof[0]: missing file rights/consent-martien.pdf — the proof of a real person's consent is not in the file "
            "— put the file back at that path, or merge again with cof-cli 1.2.3.1 or later") in rep.errors, rep.errors
    (d / "rights").mkdir(exist_ok=True); (d / "rights" / "consent-martien.pdf").write_bytes(b"x")                     # the repair it names
    rep = Report(); validate_dir(d, rep)
    assert not [e for e in rep.errors if "missing file" in e], rep.errors
