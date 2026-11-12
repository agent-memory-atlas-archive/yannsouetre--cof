"""`cof draft build` (COF 1.2.3, docs/draft-contract.md): the Python port of tools/shared/cofdraft.js gives the same manifest and
members as the JavaScript for the same draft (through Node, skipped when Node is absent), applies the hard rules, and writes a
folder that `cof validate` accepts."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from cof_cli import draft as D
from cof_cli.cli import main
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
DRAFTS = sorted((ROOT / "tools/shared/drafts").glob("*.json"))
NOW, ID = "2026-11-13T00:00:00Z", "01KA0000000000000000000000"

CRAFTED = {
    "minor": {"language": "en", "identity": {"name": "Lou", "fictional": True, "morphology": {"class": "human"}, "age": {"value": 15}, "tags": ["nsfw", "school"]},
              "card": {"description": "Lou, 15, plays the cello.", "personality": "Shy, flirty and sexy.", "first_mes": "Hi.", "alternate_greetings": ["Hello.", "A naked hello."]},
              "psyche": [{"id": "w", "kind": "want", "gist": "Lou wants an intimate night."}, {"id": "v", "kind": "value", "gist": "Music first.", "links": [{"to": "psyche/w", "type": "because"}]}],
              "memories": [{"kind": "moment", "gist": "A naked swim at night."}, {"kind": "moment", "gist": "My first concert.", "salience": 62.5, "felt_then": {"value": "Pleased", "pleasure": 0.125}}],
              "preset": {"content": ["sexual", "nudity", "violence"]}, "rights": {"allowSexualUsage": True, "allowRedistribution": 1}},
    "real_licensed": {"language": "fr", "identity": {"name": "Héros Réel", "fictional": False, "morphology": {"class": "humanoid", "species": "elfe"}, "age": {"value": "41,5"}, "ip": {"original": True, "franchise": "Saga"}, "real_person_named": "Héros Réel"},
                      "psyche": [{"kind": "contradiction", "gist": "un seul côté", "links": [{"to": "psyche/x", "type": "conflicts"}]}, {"id": "x", "kind": "stance", "gist": "envers vous", "about": "user", "valence": 250},
                                 {"id": "r", "kind": "rule", "gist": "jamais", "risk": "dangerous", "disclosure": "secret"}],
                      "voice": {"timbre": "Warm, Dry", "pitch": "low"}, "preset": {"style": "anime", "language": "en", "scene": "une scène"}},
}

NODE = shutil.which("node")


def js(draft, audience=""):
    script = """
const D=require(process.argv[1]);let s="";process.stdin.on("data",c=>s+=c).on("end",async()=>{const o=JSON.parse(s);
const n=D.normalize(o.draft,{audience:o.audience});const r=await D.toCof(n.draft,{now:o.now,id:o.id,generator:"cof-cli (cof draft build)"});
const files={};for(const [k,v] of r.files)files[k]=Buffer.from(v).toString("utf8");process.stdout.write(JSON.stringify({draft:n.draft,notes:n.notes.map(x=>[x.code,!!x.hard]),manifest:r.manifest,files}))});"""
    p = subprocess.run([NODE, "-e", script, str(ROOT / "tools/shared/cofdraft.js")], input=json.dumps({"draft": draft, "audience": audience, "now": NOW, "id": ID}),
                       capture_output=True, text=True, check=True)
    return json.loads(p.stdout)


@pytest.mark.skipif(not NODE, reason="node not installed")
@pytest.mark.parametrize("name", [p.stem for p in DRAFTS] + list(CRAFTED))
def test_python_equals_javascript(name):
    raw = json.loads((ROOT / "tools/shared/drafts" / f"{name}.json").read_text("utf-8")) if name not in CRAFTED else CRAFTED[name]
    audience = "minor" if name == "minor" else ""
    j = js(raw, audience)
    d, notes = D.normalize(raw, audience)
    assert d == j["draft"]
    assert [[n["code"], n["hard"]] for n in notes] == j["notes"]
    m, files = D.to_cof(d, now=NOW, id=ID, generator="cof-cli (cof draft build)")
    assert m == j["manifest"]
    assert {k: v.decode("utf-8") for k, v in files.items()} == j["files"]


def test_hard_rules():
    d, notes = D.normalize(CRAFTED["minor"], "minor")
    assert d["rights"]["allowSexualUsage"] is False and d["preset"]["content"] == ["violence"]
    assert "personality" not in d["card"] and d["card"]["alternate_greetings"] == ["Hello."] and "nsfw" not in d["identity"]["tags"]
    assert [n["gist"] for n in d["psyche"]] == ["Music first."] and "links" not in d["psyche"][0] and len(d["memories"]) == 1
    assert d["rights"]["allowRedistribution"] is False                      # 1 is not true
    d, notes = D.normalize(CRAFTED["real_licensed"])
    assert d["identity"]["fictional"] is False and d["rights"]["allowImpersonationOfRealPerson"] is False
    assert d["identity"]["ip"] == {"original": False, "franchise": "Saga", "based_on": None}
    assert [n["kind"] for n in d["psyche"]] == ["stance", "rule"] and d["psyche"][0]["valence"] == 100 and d["psyche"][1]["stability"] == "core"
    assert {n["code"] for n in notes} >= {"real", "licensed", "contraSides", "risk", "secret"}


def test_build_validates(tmp_path, capsys):
    for p in DRAFTS:
        out = tmp_path / p.stem
        assert main(["draft", "build", str(p), "-o", str(out)]) == 0
        rep = Report(); validate_dir(out, rep, recompute=False)
        assert not rep.errors and not rep.warnings, (p.stem, rep.errors, rep.warnings)
        m = json.loads((out / "manifest.json").read_text("utf-8"))
        assert m["tags"]["manual"][0] == "ai-generated" and (out / "COF.md").is_file()
    assert main(["draft", "build", str(tmp_path / "missing.json"), "-o", str(tmp_path / "x")]) == 1
