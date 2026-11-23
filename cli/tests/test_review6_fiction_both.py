"""Review 6, F-5 (lot 1 of 1.2.3.1, hard rule 2): every place that reads `fictional` goes through the one reading — a file that says
`fictional: true` AND carries a real person's consent is a real non-public person, as with `fictional: false`.
- `cof merge` never merges such a character with a fictional homonym and keeps its consent record (both orders);
- `cof export --format card` writes the same rights notice and the same `x_cof.rights.fictional` as for the `fictional: false` file;
- the shared JavaScript (tools/shared/cofsoul.js, the builder's and the player's card and SOUL.md) says the same (node)."""
import json
import shutil
import subprocess
import zipfile
from pathlib import Path

from cof_cli.cli import main

ROOT = Path(__file__).resolve().parents[2]
EX = ROOT / "spec" / "examples" / "01-clara-text-only"
CONSENT = {"subject_is_real_person": True, "scope": ["conversational-persona", "likeness-image", "voice-synthesis"], "granted": "2026-01-01",
           "proof": [{"type": "other", "uri": "https://example.org/proof"}]}


def make(tmp: Path, name: str, fictional: bool, consent: bool) -> Path:
    d = tmp / name
    shutil.copytree(EX, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    m["fictional"] = fictional
    if consent:
        m.setdefault("rights", {})["consent"] = CONSENT
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    out = tmp / (name + ".cof")
    assert main(["pack", str(d), "-o", str(out)]) == 0
    return out


def merged(tmp: Path, a: Path, b: Path, name: str) -> dict:
    out = tmp / name
    assert main(["merge", "-o", str(out), str(a), str(b)]) == 0
    m = json.loads((out / "manifest.json").read_text("utf-8")) if out.is_dir() else json.loads(zipfile.ZipFile(out).read("manifest.json"))
    return m


def test_merge_never_unifies_a_both_character_with_a_fictional_homonym(tmp_path, capsys):
    fic, both, real = make(tmp_path, "fic", True, False), make(tmp_path, "both", True, True), make(tmp_path, "real", False, True)
    for first, second, tag in ((fic, both, "fb"), (both, fic, "bf"), (fic, real, "fr"), (real, fic, "rf")):
        m = merged(tmp_path, first, second, "m-" + tag + ".cof")
        ids = m.get("identities") or {}
        assert len(ids) == 2, (tag, list(ids))                                          # two characters, as with `fictional: false`
        assert sum(1 for i in ids.values() if (i.get("consent") or {}).get("subject_is_real_person")) == 1, (tag, ids)   # the consent record kept
    capsys.readouterr()


def test_card_notice_is_the_real_persons(tmp_path, capsys):
    both, real = make(tmp_path, "both", True, True), make(tmp_path, "real", False, True)
    got = {}
    for f in (both, real):
        out = tmp_path / (f.stem + "-card.json")
        assert main(["export", "--format", "card", "-o", str(out), str(f)]) == 0
        d = json.loads(out.read_text("utf-8")); d = d.get("data", d)
        notes = d.get("creator_notes") or ""
        got[f.stem] = (notes[notes.find("Rights (COF)"):] if "Rights (COF)" in notes else "", d["extensions"]["cof"]["rights"]["fictional"])
    assert got["both"][0].startswith("Rights (COF): Real person (not public)") and got["both"] == got["real"], got
    capsys.readouterr()


def test_shared_javascript_reads_it_the_same(tmp_path):
    js = f"""const S=require({json.dumps(str(ROOT / 'tools' / 'shared' / 'cofsoul.js'))});const fs=require('fs');
const m=JSON.parse(fs.readFileSync({json.dumps(str(EX / 'manifest.json'))},'utf8'));const C={json.dumps(CONSENT)};
const both=JSON.parse(JSON.stringify(m)),real=JSON.parse(JSON.stringify(m));both.fictional=true;both.rights.consent=C;real.fictional=false;real.rights.consent=C;
const pid=m.default_preset||Object.keys(m.presets)[0];console.log(JSON.stringify([S.rightsLine(both,pid),S.rightsLine(real,pid)]));"""
    r = subprocess.run(["node", "-e", js], capture_output=True, text=True)
    a, b = json.loads(r.stdout)
    assert a and a == b and "Real person" in a, (a, b, r.stderr)
