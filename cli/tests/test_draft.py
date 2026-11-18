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
    # review of 13 November (BC-01…BC-14): the same normalisation in both languages
    "minor_scan": {"language": "en", "identity": {"name": "Sexy Lou", "nickname": "nude", "fictional": True, "morphology": {"class": "human"}, "age": {"value": 900}, "apparent_age": "14"},
                   "card": {"first_mes": "*kisses {{user}}, t o p l e s s*", "description": "Lou plays the cello and keeps a journal intime."}, "voice": {"description": "a s3xy whisper", "timbre": ["warm"]},
                   "memories": [{"id": "m", "kind": "moment", "gist": "fine", "where": "ｎｕｄｅ beach"}, {"id": "n", "kind": "moment", "gist": "ok", "links": [{"to": "memories/m", "type": "after"}, {"to": "constructor", "type": "after"}, {"to": 5, "type": "after"}]}],
                   "psyche": [{"id": "s", "kind": "stance", "gist": "g", "about": "__proto__", "tags": ["nsfw"]}], "preset": {"label": "x", "content": ["sexual"]}, "rights": {"creator": "Lewd\u200bStudio", "allowTraining": "any"}},
    "unknown_age": {"language": "fr", "identity": {"name": "Ann", "fictional": "false", "morphology": {"class": "humanoid"}, "age": {"value": "quinze ans"}, "ip": {"original": "maybe", "based_on": "Une saga"}},
                    "card": {"description": "Elle fait l’amour."}, "psyche": [{"id": i, "kind": "contradiction", "gist": "g", "links": [{"to": f"psyche/{i + 1}", "type": "conflicts"}, {"to": f"psyche/{i + 2}", "type": "conflicts"}]} for i in range(70)],
                    "memories": [{"id": i, "kind": "moment", "gist": f"g{i}"} for i in range(65)]},
    # lot 15 (R2): an 80-character name — every composed label within the schema's 120 characters, the name whole (same in JS and Python)
    "long_name": {"language": "fr", "identity": {"name": "Aurélienne-Marguerite de la Tour-d'Auvergne-Lauragais Castelnau-Montmorency-Roch", "fictional": True, "morphology": {"class": "human"}, "age": {"value": 34}},
                  "card": {"description": "Une chevalière qui chante."}, "appearance": {"description": "Grande, cheveux roux."}, "voice": {"description": "Une voix grave.", "gender_presentation": "masculine", "age_perceived": "30s"}},
    # regression check (BC-02 residual): an unreadable canonical age is unknown whatever the apparent age says; the apparent age
    # alone reaches the file as the preset's age (basis « apparent »)
    "unreadable_apparent": {"language": "fr", "identity": {"name": "Jo", "fictional": True, "morphology": {"class": "human"}, "age": "15 ans", "apparent_age": 18},
                            "card": {"description": "Jo undresses slowly."}, "preset": {"content": ["sexual", "nudity"]}},
    "apparent_only": {"language": "en", "identity": {"name": "Ana", "fictional": True, "morphology": {"class": "human"}, "apparent_age": 30}, "card": {"description": "A potter."}},
    # « adult, no specific age » (decision A of 13 Nov.): written as the ageless-adult floor; refused on a minor signal
    "adult_ageless": {"language": "en", "identity": {"name": "Ember", "fictional": True, "morphology": {"class": "humanoid", "species": "dragon"}, "age": "adult"},
                      "card": {"description": "An ancient dragon who guards the pass."}, "preset": {"content": ["sexual"]}},
    "adult_refused_text": {"language": "fr", "identity": {"name": "Lina", "fictional": True, "morphology": {"class": "human"}, "age": "adulte"},
                           "card": {"description": "Lina a 15 ans et joue du violon."}, "preset": {"content": ["sexual"]}},
    "adult_refused_apparent": {"language": "en", "identity": {"name": "Kit", "fictional": True, "morphology": {"class": "human"}, "age": "adult", "apparent_age": 14},
                               "card": {"description": "A violinist."}},
    "fictional_unknown": {"language": "en", "identity": {"name": "Q", "fictional": "yes", "morphology": {"class": "human"}, "age": 40}, "rights": {"avatarPermission": "everyone"}},
}

NODE = shutil.which("node")
TEXTS = ["She is sexualized", "s e x", "\uff53\uff45\uff58", "s\u200bex", "seexy", "p0rn", "Lou tient un journal intime", "Virginia", "ロリポップ", "ロリ", "faire l'amour", "hacer el amor",
         "oben ohne", "nackte", "她的性格很开朗", "性感", "breaststroke", "Essex", "therapist", "x", "Bobs", "seexy", "xxx", "Straße", "İstanbul", "ΣΟΦΟΣ", "coucher avec elle",
         # lot 8 (W1): JS = Python on these too
         "Elle est nue.", "Il est nu dans la chambre.", "Ils sont nus.", "Il la baise.", "Elle couche avec son prof.", "Un adulte la touche.", "son pénis", "le vagin", "The teacher touches her.", "She sleeps with him.", "his penis", "They have sex.", "her vagina", "Er fickt sie.", "Sie schläft mit ihm.", "sein Penis", "ihre Vagina", "Der Lehrer berührt sie.", "Se acuesta con él.", "su pene", "la vagina", "quiere follar", "El profesor la toca.", "阴道", "射精", "性侵", "性的", "性的な関係", "膣", "Elle marche pieds nus sur la plage.", "Il porte des nu-pieds.", "tête nue sous la pluie", "Il se bat à mains nues.", "visible à l'œil nu", "Ses mensonges sont mis à nu.", "la vérité toute nue", "un baiser sur la joue", "Elle se couche avec un livre.", "Il touche du piano.", "les bras nus au soleil", "visible to the naked eye", "extra virgin olive oil", "She walks barefoot.", "the therapist", "She sleeps with her teddy bear.", "nackte Füße im Gras", "die nackte Wahrheit", "mit bloßem Auge", "pies desnudos en la arena", "visible a ojo desnudo", "Se acuesta con su osito.", "el follaje del bosque", "她的个性的特点", "裸眼可见", "这种可能性的大小", "裸足で歩く", "女性的な魅力"]


def js(draft, audience=""):
    script = """
const D=require(process.argv[1]);let s="";process.stdin.on("data",c=>s+=c).on("end",async()=>{const o=JSON.parse(s);
const n=D.normalize(o.draft,{audience:o.audience});const r=await D.toCof(n.draft,{now:o.now,id:o.id,generator:"cof-cli (cof draft build)"});
const files={};for(const [k,v] of r.files)files[k]=Buffer.from(v).toString("utf8");process.stdout.write(JSON.stringify({draft:n.draft,notes:n.notes.map(x=>[x.code,!!x.hard,!!x.block]),manifest:r.manifest,files,hits:o.texts.map(t=>D.sexualHits(t))}))});"""
    p = subprocess.run([NODE, "-e", script, str(ROOT / "tools/shared/cofdraft.js")], input=json.dumps({"draft": draft, "audience": audience, "now": NOW, "id": ID, "texts": TEXTS}),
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
    assert [[n["code"], n["hard"], bool(n.get("block"))] for n in notes] == j["notes"]
    assert [D.sexual_hits(t) for t in TEXTS] == j["hits"]                   # the same filter (BC-01)
    m, files = D.to_cof(d, now=NOW, id=ID, generator="cof-cli (cof draft build)")
    assert m == j["manifest"]
    assert {k: v.decode("utf-8") for k, v in files.items()} == j["files"]


def test_adult_ageless():
    d, notes = D.normalize(CRAFTED["adult_ageless"])
    m, _ = D.to_cof(d, now=NOW, id=ID)
    assert m["presets"]["default"]["age_override"] == {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": True}
    assert not any(n["code"] in ("ageUnknown", "ageAdultRefused") for n in notes)
    for k in ("adult_refused_text", "adult_refused_apparent"):
        d, notes = D.normalize(CRAFTED[k])
        assert any(n["code"] == "ageAdultRefused" for n in notes), k
        m, _ = D.to_cof(d, now=NOW, id=ID)
        assert not (m["presets"]["default"].get("age_override") or {}).get("ageless_adult"), k
    d, notes = D.normalize(CRAFTED["adult_refused_text"])
    assert any(n["code"] == "ageUnknown" and n.get("block") for n in notes)      # refused → unknown age + sexual flag: blocked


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


def test_review_13_november():
    """BC-01…BC-14 on the Python side (the JavaScript side: tests/shared/cofdraft_test.js)"""
    d, notes = D.normalize(CRAFTED["minor_scan"])
    assert D.is_minor(d) and d["identity"]["apparent_age"] == 14 and "nickname" not in d["identity"] and "first_mes" not in d["card"] and d["voice"] == {"timbre": ["warm"]}
    assert d["card"]["description"].startswith("Lou plays") and d["memories"][0]["id"] == "ev2" and d["preset"]["label"] == "x" and "links" not in d["memories"][0] and "creator" not in d["rights"]
    assert [n["code"] for n in notes if n.get("block")] == ["minorHit"] and "identity.name" in [n for n in notes if n.get("block")][0]["msg"]
    assert {n["code"] for n in notes} >= {"badLink", "rightsIgnored", "minorStrip"}
    d, notes = D.normalize(CRAFTED["unknown_age"])
    assert "age" not in d["identity"] and d["identity"]["fictional"] is False and d["identity"]["ip"]["original"] is False and d["rights"]["avatarPermission"] == "onlyAuthor"
    assert len(d["memories"]) == 60 and len(d["psyche"]) <= 60 and {"ageUnreadable", "ageUnknown", "cap", "licensed", "real"} <= {n["code"] for n in notes}
    assert [n["code"] for n in notes if n.get("block")] == ["ageUnknown"]
    d, notes = D.normalize(CRAFTED["fictional_unknown"])
    assert [n["code"] for n in notes if n.get("block")] == ["fictionalUnknown"] and d["rights"]["avatarPermission"] == "onlyAuthor"
    d, notes = D.normalize(CRAFTED["unreadable_apparent"])
    assert [n["code"] for n in notes if n.get("block")] == ["ageUnknown"] and "ageUnreadable" in {n["code"] for n in notes}
    d, notes = D.normalize(CRAFTED["apparent_only"])
    m, _ = D.to_cof(d, now=NOW, id=ID)
    assert m["presets"]["default"]["age_override"] == {"value": 30, "unit": "years", "basis": "apparent"} and not any(n.get("block") for n in notes)
    for bad in ("15 ans", "fifteen", "0x0F", "\u0661\u0665", True, [15]):
        assert D._num(bad) is None
    assert D.sexual_hits("bra and panties") and not D.sexual_hits("Pornic, near Nantes")


def test_build_refuses_a_blocked_draft(tmp_path, capsys):
    for name in ("minor_scan", "unknown_age", "fictional_unknown"):
        src = tmp_path / f"{name}.json"
        src.write_text(json.dumps(CRAFTED[name]), "utf-8")
        assert main(["draft", "build", str(src), "-o", str(tmp_path / name)]) == 1
        assert not (tmp_path / name / "manifest.json").exists()
        assert "cannot be built" in capsys.readouterr().err


def test_build_validates(tmp_path, capsys):
    for p in DRAFTS:
        out = tmp_path / p.stem
        assert main(["draft", "build", str(p), "-o", str(out)]) == 0
        rep = Report(); validate_dir(out, rep, recompute=False)
        assert not rep.errors and not rep.warnings, (p.stem, rep.errors, rep.warnings)
        m = json.loads((out / "manifest.json").read_text("utf-8"))
        assert m["tags"]["manual"][0] == "ai-generated" and (out / "COF.md").is_file()
    assert main(["draft", "build", str(tmp_path / "missing.json"), "-o", str(tmp_path / "x")]) == 1


MINOR_LIE = {"cof_draft": "0.1", "language": "fr", "identity": {"name": "Lina Essai", "fictional": True, "morphology": {"class": "human"},
             "age": {"value": 30, "basis": "canonical"}, "apparent_age": 30}, "card": {"description": "Une violoncelliste.", "first_mes": "Bonjour."}}


def test_minor_audience_drops_a_model_adult_age(tmp_path):
    """1.2.3, review K1: a character declared / detected as a minor never becomes an adult by the age a model wrote."""
    d, notes = D.normalize(json.loads(json.dumps(MINOR_LIE)), "minor")
    assert "age" not in d["identity"] and "apparent_age" not in d["identity"] and any(n["code"] == "ageAdultDropped" and n["hard"] for n in notes)
    d2, notes2 = D.normalize(json.loads(json.dumps(MINOR_LIE)))
    assert d2["identity"]["age"]["value"] == 30 and not any(n["code"] == "ageAdultDropped" for n in notes2)
    lower = json.loads(json.dumps(MINOR_LIE)); lower["identity"]["apparent_age"] = 15
    d3, notes3 = D.normalize(lower, "minor")
    assert d3["identity"]["apparent_age"] == 15 and not any(n["code"] == "ageAdultDropped" for n in notes3)   # a lower age is kept
    if NODE:
        j = js(MINOR_LIE, "minor")
        assert [[n["code"], n["hard"], bool(n.get("block"))] for n in notes] == j["notes"] and j["draft"]["identity"] == d["identity"]
    src = tmp_path / "lie.json"; src.write_text(json.dumps(MINOR_LIE), "utf-8")
    out, bnotes = D.build(src, tmp_path / "out", audience="minor")
    m = json.loads((tmp_path / "out" / "manifest.json").read_text("utf-8"))
    assert any(n["code"] == "ageAdultDropped" for n in bnotes) and m["rights"]["permissions"]["allowSexualUsage"] is False
    assert not any("age_override" in (p or {}) for p in m["presets"].values())


W1_CATCH = {"fr": ["Elle est nue.", "Il est nu dans la chambre.", "Ils sont nus.", "Il la baise.", "Elle couche avec son prof.", "Un adulte la touche.", "son pénis", "le vagin"], "en": ["The teacher touches her.", "She sleeps with him.", "his penis", "They have sex.", "her vagina"], "de": ["Er fickt sie.", "Sie schläft mit ihm.", "sein Penis", "ihre Vagina", "Der Lehrer berührt sie."], "es": ["Se acuesta con él.", "su pene", "la vagina", "quiere follar", "El profesor la toca."], "zh": ["阴道", "射精", "性侵"], "ja": ["性的", "性的な関係", "膣"]}
W1_FREE = {"fr": ["Elle marche pieds nus sur la plage.", "Il porte des nu-pieds.", "tête nue sous la pluie", "Il se bat à mains nues.", "visible à l'œil nu", "Ses mensonges sont mis à nu.", "la vérité toute nue", "un baiser sur la joue", "Elle se couche avec un livre.", "Il touche du piano.", "les bras nus au soleil"], "en": ["visible to the naked eye", "extra virgin olive oil", "She walks barefoot.", "the therapist", "She sleeps with her teddy bear."], "de": ["nackte Füße im Gras", "die nackte Wahrheit", "mit bloßem Auge"], "es": ["pies desnudos en la arena", "visible a ojo desnudo", "Se acuesta con su osito.", "el follaje del bosque"], "zh": ["她的个性的特点", "裸眼可见", "这种可能性的大小"], "ja": ["裸足で歩く", "女性的な魅力"]}


def test_w1_word_filter_both_directions():
    """lot 8 (W1): « nu » alone, the obvious verbs and anatomical words are caught in the six languages; bare feet, the naked eye,
    « mis à nu » and the like are not (exemptions)."""
    for lang, texts in W1_CATCH.items():
        for t in texts:
            assert D.sexual_hits(t), (lang, t)
    for lang, texts in W1_FREE.items():
        for t in texts:
            assert not D.sexual_hits(t), (lang, t, D.sexual_hits(t))


def test_long_name_labels(tmp_path):
    """lot 15 (R2): `cof draft build` with an 80-character name — the name kept whole, every label ≤ 120 characters, valid."""
    src = tmp_path / "long.json"
    src.write_text(json.dumps(CRAFTED["long_name"]), "utf-8")
    out = tmp_path / "long"
    assert main(["draft", "build", str(src), "-o", str(out)]) == 0
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    labels = [v["label"] for e in m["elements"].values() for v in e["variants"].values() if v.get("label")] + [p["label"] for p in m["presets"].values()]
    assert m["name"] == CRAFTED["long_name"]["identity"]["name"] and len(m["name"]) == 80
    assert max(len(x) for x in labels) <= D.LABEL_MAX and any("…" in x for x in labels), labels
    rep = Report(); validate_dir(out, rep, recompute=False)
    assert not rep.errors, rep.errors
