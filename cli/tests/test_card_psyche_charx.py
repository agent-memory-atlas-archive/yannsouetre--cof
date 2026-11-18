"""COF 1.2.3, H5-09: the card and PNG exports carry the psyche (« Who she is » in data.personality), the flagship's
default preset (a free-text personality) exports as a card, and `cof export --format charx` writes a Character Card V3
container (card.json, assets referenced as embeded://, the lorebook with the canon memories, x_cof.json)."""
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

from cof_cli.cli import main
from cof_cli.container import refresh_asset_index
from cof_cli.convert import _image_ok, read_card_from_png
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"


def load(d): return json.loads((d / "manifest.json").read_text("utf-8"))
def save(d, m): (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")


def node(d, vid):
    return d / "elements" / "psyche" / vid / "psyche-node.json"


def edit_node(d, vid, **kw):
    p = node(d, vid); n = json.loads(p.read_text("utf-8")); n.update(kw)
    p.write_text(json.dumps(n, ensure_ascii=False, indent=2) + "\n", "utf-8")


def gist(d, vid):
    """The node's text as « Who she is » renders it at least (a short clause below strength 70)."""
    from cof_cli.psyche import short_clause
    return short_clause(json.loads(node(d, vid).read_text("utf-8"))["gist"]["en"])


def cof(*args):
    return subprocess.run([sys.executable, "-m", "cof_cli.cli", *map(str, args)], capture_output=True, text=True, cwd=ROOT / "cli")


def clara(tmp_path) -> Path:
    """Clara with one personal, one dangerous and one secret psyche node, a secret and a personal memory, and an expression image."""
    d = tmp_path / "clara"
    shutil.copytree(CLARA, d)
    edit_node(d, "fear3", visibility="personal")
    edit_node(d, "want3", risk="dangerous")
    m = load(d); m["tags"]["content"] = [t for t in m["tags"]["content"] if t != "none"] + ["psyche-dangerous"]; save(d, m)
    edit_node(d, "wound1", disclosure="secret")
    for extra in (["--disclosure", "secret", "--gist", "en=I burned the letter from my brother before anyone read it.", "--label", "The burned letter"],
                  ["--personal", "--gist", "en=The user told me about their divorce on a rainy night.", "--label", "A rainy night"]):
        r = cof("memory", "add", d, "--date", "2015", "--origin", "authored", "--salience", "90", *extra)
        assert r.returncode == 0, r.stdout + r.stderr
    m = load(d)
    shutil.copy(d / "elements/appearance/a1/body.front.jpg", d / "elements/appearance/a1/expr.joy.jpg")
    m["assets"].append({"id": "a-expr-joy", "path": "elements/appearance/a1/expr.joy.jpg", "role": "expression", "emotion": "joy",
                        "mediaType": "image/jpeg", "bytes": 0, "sha256": "0" * 64, "license": "CC-BY-4.0", "subject": "head", "angle": "front"})
    m["elements"]["appearance"]["variants"]["a1"]["images"].append("a-expr-joy")
    refresh_asset_index(d, m); save(d, m)
    rep = Report(); validate_dir(d, rep, recompute=False)
    assert rep.ok, rep.errors
    return d


def test_card_and_png_carry_the_psyche_without_its_hidden_nodes(tmp_path):
    d = clara(tmp_path)
    author = json.loads((d / "elements/personality/p7/card.json").read_text("utf-8"))["data"]["personality"].strip()
    out = tmp_path / "c.json"
    assert main(["export", str(d), "--preset", "en-agent", "--format", "card", "-o", str(out)]) == 0
    card = json.loads(out.read_text("utf-8"))
    data = card["data"]
    assert card["spec"] == "chara_card_v3" and isinstance(data["group_only_greetings"], list)
    assert data["personality"].startswith(author)                                # the author's text first, kept whole
    assert "\n\n## Who she is\n" in data["personality"]
    assert gist(d, "val1") in data["personality"]
    for vid in ("fear3", "want3", "wound1"):                                      # personal, dangerous, secret
        assert gist(d, vid) not in data["personality"]
    assert "There are things she does not tell." in data["personality"]
    assert "Who she is" not in data["system_prompt"] and "Who she is" not in data.get("post_history_instructions", "")
    cofx = data["extensions"]["cof"]
    assert cofx["psyche_rendered"] is True and "val1" in cofx["psyche_nodes"]
    assert not {"fear3", "want3", "wound1"} & set(cofx["psyche_nodes"])
    assert cofx["psyche_left_out"] == {"personal": 1, "dangerous": 1, "secret": 1}
    assert cofx["behavior"]                                                       # the card's own extension kept
    png = tmp_path / "c.png"
    assert main(["export", str(d), "--preset", "en-agent", "--format", "png", "-o", str(png)]) == 0
    pc = read_card_from_png(png.read_bytes())
    assert pc["data"]["personality"] == data["personality"]
    assert gist(d, "fear3") not in json.dumps(pc, ensure_ascii=False)
    keep = tmp_path / "k.json"                                                    # asked: personal and dangerous come along, secrets stay unless asked too
    assert main(["export", str(d), "--preset", "en-agent", "--format", "card", "--keep-personal", "--keep-dangerous", "-o", str(keep)]) == 0
    kp = json.loads(keep.read_text("utf-8"))["data"]["personality"]
    assert gist(d, "fear3") in kp and gist(d, "want3") in kp and gist(d, "wound1") not in kp


def test_card_warns_what_it_leaves_out_and_what_it_carries_on_request(tmp_path):
    """« Permissive, but it warns » (12 Nov. 2026): one line for what was left out and the flag that includes it, one line
    when the user forces inclusion; --keep-secrets is honoured, secrets rendered marked, with one line saying so."""
    d = clara(tmp_path)
    out = tmp_path / "c.json"
    r = cof("export", d, "--preset", "en-agent", "--format", "card", "-o", out)
    assert r.returncode == 0, r.stdout + r.stderr
    left = [l for l in r.stdout.splitlines() if l.startswith("WARN   left out:")]
    assert len(left) == 1 and "personal 1 psyche node (--keep-personal)" in left[0] and "dangerous 1 psyche node (--keep-dangerous)" in left[0] \
        and "secret 1 psyche node (--keep-secrets)" in left[0], r.stdout
    assert "included on request" not in r.stdout
    r = cof("export", d, "--preset", "en-agent", "--format", "card", "--keep-secrets", "--keep-personal", "-o", out)
    assert r.returncode == 0, r.stdout + r.stderr
    forced = [l for l in r.stdout.splitlines() if l.startswith("WARN   included on request:")]
    assert len(forced) == 1 and "personal 1 psyche node" in forced[0] and "secret 1 psyche node (marked: the character never reveals them)" in forced[0], r.stdout
    data = json.loads(out.read_text("utf-8"))["data"]
    line = next(l for l in data["personality"].splitlines() if gist(d, "wound1") in l)
    assert line.rstrip().endswith("secret") or "· secret" in line
    assert "### What she never tells" in data["personality"] and "These are secrets she never reveals" in data["personality"]
    assert data["personality"].index("### What she never tells") < data["personality"].index(gist(d, "wound1"))          # a secret is never in the open text (H5-11)
    assert "There are things she does not tell." not in data["personality"]
    assert "wound1" in data["extensions"]["cof"]["psyche_nodes"]
    charx = tmp_path / "c.charx"                                                    # the CHARX: secret memories in the lorebook, marked
    r = cof("export", d, "--format", "charx", "--keep-secrets", "-o", charx)
    assert r.returncode == 0, r.stdout + r.stderr
    book = json.loads(zipfile.ZipFile(charx).read("card.json"))["data"]["character_book"]
    e = next(e for e in book["entries"] if "burned the letter" in e["content"])
    assert "secret: Clara Mercier never tells it, hints at it or confirms it" in e["content"]
    assert "secret 1 memory and 1 psyche node (marked" in r.stdout
    assert json.loads(zipfile.ZipFile(charx).read("x_cof.json"))["kept_on_request"] == {"secret_memories": 1, "secret_psyche_nodes": 1}


def test_card_export_is_idempotent_on_a_card_already_holding_the_psyche(tmp_path):
    d = tmp_path / "c"; shutil.copytree(CLARA, d)
    assert cof("psyche", "text", d, "--preset", "en-agent", "--into-card").returncode == 0
    out = tmp_path / "c.json"
    assert main(["export", str(d), "--preset", "en-agent", "--format", "card", "-o", str(out)]) == 0
    assert json.loads(out.read_text("utf-8"))["data"]["personality"].count("## Who she is") == 1


def test_flagship_default_preset_exports_as_a_card(tmp_path):
    out = tmp_path / "clara.json"
    r = cof("export", CLARA, "--format", "card", "-o", out)
    assert r.returncode == 0, r.stdout + r.stderr
    data = json.loads(out.read_text("utf-8"))["data"]
    m = load(CLARA)
    assert data["name"] == "Clara Mercier"
    assert data["description"] == m["elements"]["personality"]["variants"]["p6"]["text"].strip()      # the free text, whole
    assert data["first_mes"] == m["presets"]["default"]["prompts"]["greeting"]["en"]
    assert data["personality"].startswith("## Who she is") and len(data["extensions"]["cof"]["psyche_nodes"]) == 22
    png = tmp_path / "clara.png"
    assert cof("export", CLARA, "--format", "png", "-o", png).returncode == 0
    assert read_card_from_png(png.read_bytes())["data"]["name"] == "Clara Mercier"


def test_minor_preset_card_keeps_its_three_nodes(tmp_path):
    out = tmp_path / "c12.json"
    assert main(["export", str(CLARA), "--preset", "en-12", "--format", "card", "-o", str(out)]) == 0
    assert json.loads(out.read_text("utf-8"))["data"]["extensions"]["cof"]["psyche_nodes"] == ["val4", "taste1", "hab2"]


def test_charx_is_a_v3_container(tmp_path):
    d = clara(tmp_path)
    out = tmp_path / "clara.charx"
    r = cof("export", d, "--format", "charx", "-o", out)
    assert r.returncode == 0, r.stdout + r.stderr
    z = zipfile.ZipFile(out)
    names = set(z.namelist())
    assert "card.json" in names and "x_cof.json" in names
    card = json.loads(z.read("card.json"))
    data = card["data"]
    assert card["spec"] == "chara_card_v3" and card["spec_version"] == "3.0" and data["group_only_greetings"] == []
    rep = Report()
    from cof_cli.validate import validate_card
    validate_card(card, rep, "en", "card.json"); assert not rep.errors
    assert all(n.isascii() for n in names)
    for a in data["assets"]:
        assert a["uri"].startswith("embeded://") and a["uri"][len("embeded://"):] in names
        assert a["uri"][len("embeded://"):].startswith(f"assets/{a['type']}/images/")
    kinds = {(a["type"], a["name"]) for a in data["assets"]}
    assert ("icon", "main") in kinds and ("emotion", "joy") in kinds and ("background", "e1") in kinds
    assert "## Who she is" in data["personality"]
    entries = data["character_book"]["entries"]
    mem = [e for e in entries if (e.get("extensions") or {}).get("cof", {}).get("memory")]
    assert len(mem) == 5                                                           # the five canon memories, not the secret nor the personal one
    text = json.dumps(data["character_book"], ensure_ascii=False)
    assert "burned the letter" not in text and "divorce" not in text
    for e in mem:
        assert e["constant"] is False and e["keys"] and e["enabled"] is True and e["use_regex"] is False and isinstance(e["insertion_order"], int)
    grand = next(e for e in mem if e["extensions"]["cof"]["memory"] == "ev1")
    assert "my grandmother" in grand["keys"] and "the summer I was eight" in grand["content"]
    x = json.loads(z.read("x_cof.json"))
    assert x["preset"] == "default" and x["cof"] == "1.2" and x["source"] == "clara"
    assert x["left_out"]["memories"] == {"personal": 1, "secret": 1}
    assert x["left_out"]["psyche_nodes"] == {"personal": 1, "dangerous": 1, "secret": 1}
    assert "voice" in x["not_carried"] and "motion" in x["not_carried"]
    assert x["rights"]["permissions"]["allowTraining"] == "none"


def test_charx_of_a_cof_file_and_card_round_trip(tmp_path):
    """The card.json inside a CHARX still imports as a plain card, psyche text and lorebook included (the CHARX itself has
    its own reader since 1.2.3: test_charx_import.py)."""
    work = tmp_path / "clara"; shutil.copytree(CLARA, work)                       # `cof pack` refreshes the folder's manifest in place: never the example
    packed = tmp_path / "clara.cof"
    assert cof("pack", work, "-o", packed).returncode == 0
    out = tmp_path / "c.charx"
    assert cof("export", packed, "--preset", "fr", "--format", "charx", "-o", out).returncode == 0
    z = zipfile.ZipFile(out)
    x = json.loads(z.read("x_cof.json"))
    assert x["source"] == "clara.cof" and x["preset"] == "fr" and x["language"] == "fr"
    cj = tmp_path / "card.json"; cj.write_bytes(z.read("card.json"))
    data = json.loads(cj.read_text("utf-8"))["data"]
    assert data["personality"].startswith("## Qui elle est")                     # the preset's language
    assert any("grand-mère" in e["content"] for e in data["character_book"]["entries"])
    imp = tmp_path / "imp"
    r = cof("import", cj, "-o", imp)
    assert r.returncode == 0, r.stdout + r.stderr
    back = json.loads((imp / "elements/personality/p1/card.json").read_text("utf-8"))["data"]
    assert back["personality"] == data["personality"] and back["character_book"]["entries"] == data["character_book"]["entries"]


def test_exports_refuse_only_hard_rule_violations(tmp_path):
    """Hard rule 1: an intimate variant in a minor preset is refused for every format, whatever the flags (--strict or not)."""
    d = tmp_path / "m"; shutil.copytree(ROOT / "tests/fixtures/mixed-age", d)
    m = load(d); m["presets"]["young"]["slots"]["appearance"].append("i1"); save(d, m)
    for fmt in ("charx", "card", "png"):
        out = tmp_path / f"x.{fmt}"
        r = cof("export", d, "--preset", "young", "--format", fmt, "--keep-personal", "--keep-secrets", "--keep-dangerous", "-o", out)
        assert r.returncode == 1 and "hard-rule violation" in r.stderr and "under 18" in r.stderr and not out.exists(), r.stdout + r.stderr
        r = cof("export", d, "--format", fmt, "-o", out)                            # the default (adult) preset: the file breaks a hard rule all the same
        assert r.returncode == 1 and "hard-rule violation" in r.stderr and not out.exists()
    out = tmp_path / "ok.charx"                                                    # the conformant file: the adult preset's intimate images never travel unasked
    assert cof("export", ROOT / "tests/fixtures/mixed-age", "--format", "charx", "-o", out).returncode == 0
    names = zipfile.ZipFile(out).namelist()
    assert not any("intimate" in n or "/i1" in n for n in names)
    r = cof("export", ROOT / "tests/fixtures/mixed-age", "--preset", "young", "--format", "charx", "--keep-intimate", "-o", tmp_path / "y.charx")
    assert r.returncode == 1 and "hard rule 1" in r.stderr and "under 18" in r.stderr and not (tmp_path / "y.charx").exists()


def test_other_validation_errors_warn_and_strict_refuses(tmp_path):
    d = tmp_path / "c"; shutil.copytree(CLARA, d)
    m = load(d); m["presets"]["default"]["label"] = "x" * 200; save(d, m)        # a schema error, no hard rule involved
    rep = Report(); validate_dir(d, rep, recompute=False); assert not rep.ok
    for fmt in ("card", "png", "charx"):
        out = tmp_path / f"c.{fmt}"
        r = cof("export", d, "--format", fmt, "-o", out)
        assert r.returncode == 0 and out.exists() and "WARN   the file does not validate" in r.stdout and "--strict refuses" in r.stdout, r.stdout + r.stderr
        out.unlink()
        r = cof("export", d, "--format", fmt, "--strict", "-o", out)
        assert r.returncode == 1 and "NOT CONFORMANT" in r.stderr and not out.exists()


def test_real_person_and_licensed_character(tmp_path):
    """Hard rule 2: a real person needs a valid consent for a card (conversational-persona, and likeness-image when an image
    goes with it). Hard rule 3: a licensed character whose rights forbid modification is not rewritten into a card."""
    d = tmp_path / "c"; shutil.copytree(CLARA, d)
    m = load(d); m["fictional"] = False; m["identities"]["id1"]["fictional"] = False; save(d, m)
    out = tmp_path / "c.json"
    r = cof("export", d, "--format", "card", "-o", out)
    assert r.returncode == 1 and "hard rule 2" in r.stderr and "conversational-persona" in r.stderr and not out.exists(), r.stdout + r.stderr
    m["identities"]["id1"]["consent"] = {"subject_is_real_person": True, "scope": ["conversational-persona"], "granted": "2026-01-01"}
    m["rights"]["consent"] = m["identities"]["id1"]["consent"]; save(d, m)
    assert cof("export", d, "--format", "card", "-o", out).returncode == 0
    r = cof("export", d, "--format", "charx", "-o", tmp_path / "c.charx")           # an image goes with a CHARX: likeness-image too
    assert r.returncode == 1 and "likeness-image" in r.stderr
    m["identities"]["id1"]["consent"]["expires"] = "2020-01-01"; m["rights"]["consent"] = m["identities"]["id1"]["consent"]; save(d, m)
    r = cof("export", d, "--format", "card", "-o", out)
    assert r.returncode == 1 and "expired" in r.stderr
    d2 = tmp_path / "l"; shutil.copytree(CLARA, d2)
    m = load(d2); m["tags"]["ip"] = {"original": False, "franchise": "The Glass Orchard (an invented saga)", "based_on": None}; save(d2, m)
    r = cof("export", d2, "--format", "card", "-o", out)
    assert r.returncode == 1 and "hard rule 3" in r.stderr, r.stdout + r.stderr
    m["rights"]["permissions"]["modification"] = "allowModification"; save(d2, m)
    r = cof("export", d2, "--format", "card", "-o", out)
    assert r.returncode == 0 and "the rights holder's terms apply" in r.stdout, r.stdout + r.stderr


def test_keep_intimate_images_and_explicit_memories(tmp_path):
    """Images flagged nude and explicit memories stay out of a CHARX unless --keep-intimate (with a warning); never for a minor."""
    from cof_cli.convert import HardRule, export_charx
    d = tmp_path / "c"; shutil.copytree(CLARA, d)
    m = load(d); m["elements"]["appearance"]["variants"]["e1"]["nudity"] = True
    m["tags"]["content"] = sorted(set(m["tags"]["content"]) - {"none"} | {"nudity"}); save(d, m)
    rep = Report(); validate_dir(d, rep, recompute=False); assert rep.ok, rep.errors
    out = tmp_path / "a.charx"
    r = cof("export", d, "--format", "charx", "-o", out)
    assert r.returncode == 0 and "1 intimate or nude image (--keep-intimate)" in r.stdout, r.stdout + r.stderr
    assert not any(n.startswith("assets/background/") for n in zipfile.ZipFile(out).namelist())
    r = cof("export", d, "--format", "charx", "--keep-intimate", "-o", out)      # r31 R12: the author does not allow sexual usage — still out
    assert r.returncode == 0 and not any(n.startswith("assets/background/") for n in zipfile.ZipFile(out).namelist()), r.stdout + r.stderr
    m = load(d); m["presets"]["default"]["permissions_override"] = dict(m["presets"]["default"].get("permissions_override") or {}, allowSexualUsage=True); save(d, m)
    r = cof("export", d, "--format", "charx", "--keep-intimate", "-o", out)
    assert r.returncode == 0 and "WARN   included on request: 1 intimate or nude image" in r.stdout, r.stdout + r.stderr
    x = json.loads(zipfile.ZipFile(out).read("x_cof.json"))
    assert x["intimate_images"] == ["assets/background/images/e1.jpg"] and x["kept_on_request"] == {"intimate_images": 1}
    r = cof("export", d, "--preset", "en-12", "--format", "card", "--keep-intimate", "-o", tmp_path / "y.json")
    assert r.returncode == 1 and "hard rule 1" in r.stderr and not (tmp_path / "y.json").exists()
    try:
        export_charx(d, tmp_path / "y.charx", "en-12", keep_intimate=True); assert False
    except HardRule as e:
        assert "under 18" in str(e)
    mem = tmp_path / "mem"; shutil.copytree(ROOT / "tests/fixtures/memories", mem)       # an explicit memory (the agent export's fixture)
    m = load(mem); m["elements"]["memories"]["variants"]["m3"]["nudity"] = True; m["tags"]["content"] = ["nudity"]; save(mem, m)
    n = json.loads((mem / m["elements"]["memories"]["variants"]["m3"]["memory"]).read_text("utf-8")); n["explicit"] = "nudity"
    (mem / m["elements"]["memories"]["variants"]["m3"]["memory"]).write_text(json.dumps(n), "utf-8")
    done = export_charx(mem, tmp_path / "m.charx", "default")
    assert done["explicit_dropped"] == 1 and not any(e["extensions"]["cof"].get("memory") == "m3" for e in json.loads(zipfile.ZipFile(tmp_path / "m.charx").read("card.json"))["data"].get("character_book", {}).get("entries", []))
    done = export_charx(mem, tmp_path / "m2.charx", "default", keep_intimate=True)          # the author's rights forbid sexual usage (CB-16)
    assert done["explicit_dropped"] == 1 and done["explicit_rights"] == 1 and "explicit_memories" not in done["kept_on_request"]
    m = load(mem); m["rights"]["permissions"]["allowSexualUsage"] = True; save(mem, m)
    done = export_charx(mem, tmp_path / "m2.charx", "default", keep_intimate=True)
    assert done["explicit_dropped"] == 0 and done["kept_on_request"] == {"explicit_memories": 1}


def test_image_filter():
    assert _image_ok(CLARA, {"path": "elements/appearance/a1/body.front.jpg", "mediaType": "image/jpeg"}, {"kind": "intimate"}, keep_intimate=True)
    assert not _image_ok(CLARA, {"path": "elements/appearance/a1/body.front.jpg", "mediaType": "image/jpeg"}, {"kind": "intimate"})
    assert not _image_ok(CLARA, {"path": "elements/appearance/a1/body.front.jpg", "mediaType": "image/jpeg"}, {"kind": "face", "nudity": True})
    assert _image_ok(CLARA, {"path": "elements/appearance/a1/body.front.jpg", "mediaType": "image/jpeg"}, {"kind": "reference-set"})
