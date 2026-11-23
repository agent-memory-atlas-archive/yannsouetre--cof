"""Review of 13 November 2026, end to end across tools (hunt D): one regression test per finding ED-01…ED-16 (CLI side;
the builder and player sides are in tests/builder/ and tests/player/)."""
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.selection import select

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"


def load(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def save(d: Path, m: dict) -> None:
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")


def cof(capsys, *args) -> tuple[int, str, str]:
    capsys.readouterr()
    rc = main([str(a) for a in args])
    out = capsys.readouterr()
    return rc, out.out, out.err


def light_clara(tmp_path: Path, name: str = "clara") -> Path:
    d = tmp_path / name
    d.mkdir()
    shutil.copy(CLARA / "manifest.json", d / "manifest.json")
    for f in list((CLARA / "elements").glob("*/*/*.json")) + list((CLARA / "elements").glob("*/*/*.md")):
        rel = f.relative_to(CLARA)
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(f, d / rel)
    return d


def mem_node(d: Path, vid: str) -> dict:
    m = load(d)
    return json.loads((d / m["elements"]["memories"]["variants"][vid]["memory"]).read_text("utf-8"))


# ---- ED-01: a lived memory comes back in the preset it was lived in ---------------------------------------------------

def test_ed01_memory_add_date_today_gets_the_life_age_and_comes_back(tmp_path, capsys):
    from datetime import date
    d = shutil.copytree(CLARA, tmp_path / "c")
    rc, out, err = cof(capsys, "memory", "add", d, "--gist", "en=Today a visitor told me about Lyon", "--date", date.today().isoformat(), "--personal")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert mem_node(d, vid)["when"] == {"age": {"value": 29, "unit": "years"}, "date": date.today().isoformat()}
    r = select(d, load(d), personal=True, budget=60)
    assert f"memories/{vid}" not in r["excluded"]


def test_ed01_an_old_date_keeps_no_age(tmp_path, capsys):
    d = shutil.copytree(CLARA, tmp_path / "c")
    rc, out, err = cof(capsys, "memory", "add", d, "--gist", "en=A summer in Lyon", "--date", "2010-07")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert mem_node(d, vid)["when"] == {"date": "2010-07"}


def test_ed01_lived_memory_is_never_after_now_in_its_preset(tmp_path):
    d = light_clara(tmp_path)
    m = load(d)
    m["elements"]["memories"]["variants"]["ev99"] = {"kind": "moment", "label": "lived today", "memory": "elements/memories/ev99/memory.json"}
    m["presets"]["default"]["slots"]["memories"].append("ev99")
    save(d, m)
    p = d / "elements" / "memories" / "ev99"; p.mkdir(parents=True)
    node = {"gist": {"en": "A visitor talked about Lyon."}, "when": {"date": "2099-01-01"}, "origin": "lived", "visibility": "canon", "disclosure": "open"}
    (p / "memory.json").write_text(json.dumps(node), "utf-8")
    assert select(d, load(d), budget=60)["excluded"].get("memories/ev99") is None
    node["origin"] = "authored"
    (p / "memory.json").write_text(json.dumps(node), "utf-8")
    assert select(d, load(d), budget=60)["excluded"].get("memories/ev99") == "after-now"


# ---- ED-02 / ED-13: the all-audiences purge removes an explicit memory without media whole ---------------------------

def _explicit_text_memory(d: Path, vid: str = "ev99") -> None:
    m = load(d)
    m["elements"]["memories"]["variants"][vid] = {"kind": "moment", "label": "intimate night", "memory": f"elements/memories/{vid}/memory.json",
                                                  "nudity": True, "age": {"value": 29, "unit": "years"}}
    m["presets"]["default"]["slots"]["memories"].append(vid)
    m["presets"]["default"].setdefault("permissions_override", {})["allowSexualUsage"] = True
    m["tags"]["content"] = ["nudity", "sexual"]
    save(d, m)
    p = d / "elements" / "memories" / vid; p.mkdir(parents=True)
    (p / "memory.json").write_text(json.dumps({"gist": {"en": "An intimate night."}, "explicit": "intimate", "when": {"age": {"value": 29, "unit": "years"}},
                                               "who": [{"identity": "self", "shown": True}], "origin": "lived", "visibility": "canon", "disclosure": "open"}), "utf-8")


def test_ed02_all_audiences_removes_an_explicit_text_memory_whole(tmp_path, capsys):
    d = shutil.copytree(CLARA, tmp_path / "c")
    _explicit_text_memory(d)
    rc, out, err = cof(capsys, "extract", d, "--preset", "default", "--all-audiences", "-o", tmp_path / "x")
    assert rc == 0, out + err
    assert "memories.ev99" in out and "(media only)" not in out.split("memories.ev99")[1][:14]
    x = load(tmp_path / "x")
    assert "ev99" not in x["elements"]["memories"]["variants"] and "ev99" not in x["presets"]["default"]["slots"]["memories"]
    assert not (tmp_path / "x" / "elements" / "memories" / "ev99").exists()
    assert x["presets"]["default"]["permissions_override"]["allowSexualUsage"] is False   # ED-13
    assert not {"nudity", "sexual"} & set(x["tags"]["content"])


# ---- ED-03: x_cof.json `content` is what the export carries; never nudity / sexual on a minor ---------------------------

def _text_card(name="Nell") -> dict:
    return {"spec": "chara_card_v3", "spec_version": "3.0", "data": {"name": name, "description": "A keeper of an invented archive.", "personality": "Calm.",
            "scenario": "", "first_mes": "Hello.", "mes_example": "", "tags": [], "creator": "", "character_version": "1", "extensions": {}}}


def test_ed03_x_cof_content_follows_the_export(tmp_path, capsys):
    import zipfile
    d = light_clara(tmp_path)
    m = load(d); m["tags"]["content"] = ["nudity", "sexual", "violence"]; save(d, m)
    for pid, want in (("en-12", ["violence"]), ("default", ["sexual", "violence"])):
        out = tmp_path / f"{pid}.charx"
        rc, o, e = cof(capsys, "export", d, "--format", "charx", "--preset", pid, "-o", out)
        assert rc == 0, o + e
        assert json.loads(zipfile.ZipFile(out).read("x_cof.json"))["content"] == want, pid   # no nude image travels: no `nudity`


def test_ed03_import_never_restores_nudity_on_a_minor(tmp_path, capsys):
    import zipfile
    p = tmp_path / "n.charx"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("card.json", json.dumps(_text_card()))
        z.writestr("x_cof.json", json.dumps({"cof": "1.2", "content": ["nudity", "sexual", "horror"], "age": 12}))
    rc, o, e = cof(capsys, "import", p, "-o", tmp_path / "n")
    assert rc == 0, o + e
    m = load(tmp_path / "n")
    assert m["tags"]["content"] == ["horror"] and "not restored" in o + e


def test_ed03_validate_warns_on_intimate_content_when_every_preset_is_a_minor(tmp_path, capsys):
    from cof_cli.validate import Report, validate_dir
    d = light_clara(tmp_path)
    m = load(d)
    m["tags"]["content"] = ["sexual"]
    for p in m["presets"].values():
        p["age_override"] = {"value": 12, "unit": "years"}
    save(d, m)
    rep = Report(); validate_dir(d, rep)
    assert any("every preset is a minor" in w for w in rep.warnings), rep.warnings


# ---- ED-04: a lived revision keeps the canon node in the slot; it supersedes it only with the personal flag ------------

def _lived_heir(d: Path, vid: str, of: str, kind: str) -> None:
    m = load(d)
    m["elements"]["psyche"]["variants"][vid] = {"kind": kind, "label": f"{of} (lived)", "node": f"elements/psyche/{vid}/psyche-node.json", "derives_from": of, "strength": 40}
    sl = m["presets"]["default"]["slots"]["psyche"]; sl.insert(sl.index(of) + 1, vid)
    save(d, m)
    (d / "elements" / "psyche" / vid).mkdir(parents=True)
    (d / "elements" / "psyche" / vid / "psyche-node.json").write_text(json.dumps({"gist": {"en": f"lived revision of {of}"}, "origin": "lived",
                                                                                  "visibility": "personal", "disclosure": "open", "strength": 40}), "utf-8")


def test_ed04_lived_heir_supersedes_only_with_personal(tmp_path):
    d = light_clara(tmp_path)
    _lived_heir(d, "val9", "val3", "value")
    _lived_heir(d, "hab9", "hab2", "habit")                       # hab2 is core: never superseded
    r = select(d, load(d), budget=40)
    ids = [x["id"] for x in r["selected"]]
    assert "val3" in ids and r["excluded"]["psyche/val9"] == "personal"
    r = select(d, load(d), budget=40, personal=True)
    ids = [x["id"] for x in r["selected"]]
    assert "val9" in ids and r["excluded"]["psyche/val3"] == "derives-from:val9"
    assert "hab2" in ids and r["excluded"]["psyche/hab9"] == "derives-from:hab2"


# ---- ED-06: a head image the PNG export cannot read gives a warning and a grey placeholder, not a crash -----------------

def test_ed06_png_export_falls_back_on_an_unreadable_head_image(tmp_path, capsys):
    import hashlib
    d = light_clara(tmp_path)
    m = load(d)
    head = next(a for a in m["assets"] if a["id"] == m["presets"]["default"]["primary_image"])      # the PNG card's image (no front head view in Clara)
    assert not head["path"].endswith(".png")
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>'
    p = d / head["path"]; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(svg)
    head.update(bytes=len(svg), sha256=hashlib.sha256(svg).hexdigest())
    save(d, m)
    rc, out, err = cof(capsys, "export", d, "--format", "png", "-o", tmp_path / "c.png")
    assert rc == 0, out + err
    assert "grey placeholder" in out and (tmp_path / "c.png").read_bytes().startswith(b"\x89PNG")


# ---- ED-07: an own character after a CHARX round trip: the age as a hint, the player's refusal said ---------------------

def test_ed07_import_says_the_player_refuses_and_keeps_the_age_hint(tmp_path, capsys):
    import zipfile
    p = tmp_path / "n.charx"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("card.json", json.dumps(_text_card()))
        z.writestr("x_cof.json", json.dumps({"cof": "1.2", "age": 34, "rights": {"ip": {"original": True}}}))
    rc, o, e = cof(capsys, "import", p, "-o", tmp_path / "n")
    assert rc == 0, o + e
    assert "will REFUSE to play" in o and "--original" in o and "restored from x_cof.json (unverified): the preset's age 34" in o
    m = load(tmp_path / "n")
    assert m["presets"]["default"]["age_override"]["value"] == 34 and m["tags"]["ip"]["original"] is False
    rc, o, e = cof(capsys, "import", p, "-o", tmp_path / "n2", "--original")
    assert rc == 0 and "will REFUSE" not in o and load(tmp_path / "n2")["tags"]["ip"]["original"] is True


# ---- ED-09: tags that have no slug are dropped with a note --------------------------------------------------------------

def test_ed09_cjk_tags_dropped_with_a_note():
    from cof_cli.draft import normalize
    d, notes = normalize({"language": "ja", "identity": {"name": "葵", "fictional": True, "morphology": {"class": "human"}, "age": 30, "tags": ["魔法", "alps"]},
                          "card": {"description": "x", "first_mes": "y", "tags": ["工房"]}})
    assert d["identity"]["tags"] == ["alps"]
    assert any(n["code"] == "tagsDropped" and "« 魔法 », « 工房 »" in n["msg"] for n in notes), notes


# ---- ED-10: a bigram of two hiragana is no lexical match ---------------------------------------------------------------

def test_ed10_hiragana_bigrams_are_not_tokens():
    from cof_cli.selection import tokens
    t = tokens("火星人に会っています")
    assert {"火星", "星人"} <= t and not {"てい", "いま", "ます"} & t


# ---- ED-16: import summary without macros, the identity summary back; localised scaffolding; --unknown-age-minor --------

def test_ed16_import_summary_resolves_macros_and_restores_the_identity_summary(tmp_path, capsys):
    import zipfile
    card = _text_card("Nell"); card["data"]["description"] = "{{char}} keeps an archive and greets {{user}} warmly. {{random:a,b}}"
    p = tmp_path / "n.json"; p.write_text(json.dumps(card), "utf-8")
    rc, o, e = cof(capsys, "import", p, "-o", tmp_path / "n")
    assert rc == 0 and load(tmp_path / "n")["summary"] == "Nell keeps an archive and greets the user warmly."
    d = light_clara(tmp_path)
    out = tmp_path / "c.charx"
    assert cof(capsys, "export", d, "--format", "charx", "-o", out)[0] == 0
    x = json.loads(zipfile.ZipFile(out).read("x_cof.json"))
    assert x["summary"]
    rc, o, e = cof(capsys, "import", out, "-o", tmp_path / "back", "--age", "29")
    assert rc == 0, o + e
    assert load(tmp_path / "back")["summary"] == x["summary"]


def test_ed16_psyche_scaffolding_in_japanese(tmp_path):
    from cof_cli.psyche import load_nodes, soul_section
    d = light_clara(tmp_path)
    m = load(d)
    m["presets"]["default"].setdefault("identity_override", {})["language"] = "ja"
    for v in m["elements"]["personality"]["variants"].values():
        v["language"] = "ja"
    text, _ = soul_section(m, load_nodes(d, m), "default")
    assert text.startswith("## 彼女という人") and "心理ノード（RFC 0004）" in text and "Rendered from" not in text and "### 価値観" in text


def test_ed16_select_reads_unknown_age_as_minor_by_default(tmp_path, capsys):
    d = light_clara(tmp_path)
    m = load(d)
    for p in m["presets"].values():
        p.pop("age_override", None)
    for e in m["elements"].values():
        for v in (e.get("variants") or {}).values():
            v.pop("age", None)
    save(d, m)
    n = d / m["elements"]["psyche"]["variants"]["taste1"]["node"]
    node = json.loads(n.read_text("utf-8")); node["risk"] = "inappropriate"; n.write_text(json.dumps(node), "utf-8")
    rc, o, e = cof(capsys, "select", d, "--budget", "40", "--json")
    j = json.loads(o)
    assert j["filters"]["safety_age"] is None and j["filters"]["unknown_age_minor"] is True and j["excluded"]["psyche/taste1"] == "inappropriate-minor"
    rc, o, e = cof(capsys, "select", d, "--budget", "40", "--json", "--no-unknown-age-minor")
    assert json.loads(o)["excluded"].get("psyche/taste1") != "inappropriate-minor"


def test_m5_validate_warns_when_the_presets_have_no_age_at_all(tmp_path, capsys):
    """Review 5 m-5 (lot 1 of 1.2.3.1): an undeclared age is a minor's — the warning holds when no preset has an age (still a warning)."""
    import shutil
    from cof_cli.validate import Report, validate_dir
    from cof_cli.model import preset_age
    d = tmp_path / "t"
    shutil.copytree(Path(__file__).resolve().parents[2] / "spec" / "examples" / "01-clara-text-only", d)
    m = load(d)
    m["tags"]["content"] = ["sexual"]
    for p in m["presets"].values():
        p.pop("age_override", None)
    save(d, m)
    assert all(preset_age(load(d), p) is None for p in m["presets"])
    rep = Report(); validate_dir(d, rep)
    assert any("every preset is a minor (ages none declared)" in w for w in rep.warnings), rep.warnings
    assert not rep.errors or not any("every preset" in e for e in rep.errors)
