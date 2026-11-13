"""Review of 13 November 2026 (two competing hunters, CLI side): one regression test per finding CB-01…CB-30 and the
Python side of PA-06, PA-16, PA-17. The reproductions of hunt-b/ and hunt-a/ turned into tests; each test names its finding."""
import base64
import hashlib
import json
import os
import shutil
import struct
import time
import zipfile
import zlib
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.convert import (export_charx, export_hard_rules, export_warnings, png_build, png_chunks, read_card_from_png,
                             strip_image_metadata)
from cof_cli.charx import _gist_from_entry, _sniff
from cof_cli.selection import consent_problem, select, tokens
from cof_cli.validate import Report, builder_slug, validate_dir

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"
MIXED = ROOT / "tests" / "fixtures" / "mixed-age"
TEXT_ONLY = ROOT / "spec" / "examples" / "01-clara-text-only"
GRANTED = {"subject_is_real_person": True, "scope": ["conversational-persona", "likeness-image"], "granted": "2026-01-01"}


# ---- helpers ------------------------------------------------------------------------------------------------------------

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
    """Clara without her media: the manifest and the node and card files (the selection, the cards and the agent export
    read only these; a missing image is simply not written)."""
    d = tmp_path / name
    d.mkdir()
    shutil.copy(CLARA / "manifest.json", d / "manifest.json")
    for f in list((CLARA / "elements").glob("*/*/*.json")) + list((CLARA / "elements").glob("*/*/*.md")):
        rel = f.relative_to(CLARA)
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(f, d / rel)
    return d


def node_path(d: Path, cat: str, vid: str) -> Path:
    v = load(d)["elements"][cat]["variants"][vid]
    return d / (v["memory"] if cat == "memories" else v["node"])


def edit_node(d: Path, cat: str, vid: str, **fields) -> None:
    p = node_path(d, cat, vid)
    n = json.loads(p.read_text("utf-8"))
    n.update(fields)
    p.write_text(json.dumps(n, ensure_ascii=False), "utf-8")


def tiny_png(rgb=(200, 10, 10), extra=()) -> bytes:
    raw = b"\x00" + bytes(rgb)
    return png_build([(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)), (b"IDAT", zlib.compress(raw)), *extra, (b"IEND", b"")])


def real(m: dict, consent) -> None:
    m["fictional"] = False
    for i in (m.get("identities") or {}).values():
        i["fictional"] = False
        i["consent"] = consent
    m["rights"]["consent"] = consent


def charx_zip(path: Path, card_data: dict, members=(), x_cof=None) -> Path:
    card = {"spec": "chara_card_v3", "spec_version": "3.0", "data": {"name": "Fuzz", "description": "d", "personality": "p", "scenario": "",
            "first_mes": "hi", "mes_example": "", "creator_notes": "", "system_prompt": "", "post_history_instructions": "",
            "alternate_greetings": [], "tags": [], "creator": "", "character_version": "", "extensions": {}, "group_only_greetings": [], **card_data}}
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("card.json", json.dumps(card))
        for n, b in members:
            z.writestr(n, b)
        if x_cof is not None:
            z.writestr("x_cof.json", json.dumps(x_cof) if not isinstance(x_cof, (str, bytes)) else x_cof)
    return path


# ---- HIGH ---------------------------------------------------------------------------------------------------------------

def test_cb01_hard_rules_gate_every_format(tmp_path, capsys):
    """CB-01: agent, hermes and soul go through the same gate as png / card / charx."""
    d = light_clara(tmp_path)
    m = load(d)
    m["elements"]["memories"]["variants"]["ev1"]["nudity"] = True
    save(d, m)
    edit_node(d, "memories", "ev1", explicit="nudity", gist={"fr": "EXPLICITTEXT", "en": "EXPLICITTEXT"})
    for fmt in ("agent", "hermes", "soul", "card", "charx"):
        out = tmp_path / f"o-{fmt}"
        rc, so, se = cof(capsys, "export", d, "--format", fmt, "--preset", "en-12", "-o", out)
        assert rc == 1 and "hard-rule violation" in se, (fmt, so, se)
        assert not out.exists() or "EXPLICITTEXT" not in "".join(p.read_text("utf-8", "ignore") for p in out.rglob("*") if p.is_file())
    r = light_clara(tmp_path, "real")
    m = load(r); real(m, None); save(r, m)
    for fmt in ("agent", "hermes", "soul"):
        rc, so, se = cof(capsys, "export", r, "--format", fmt, "-o", tmp_path / f"r-{fmt}")
        assert rc == 1 and "hard rule 2" in se, (fmt, se)
    lic = light_clara(tmp_path, "lic")
    m = load(lic); m["tags"]["ip"] = {"original": False, "franchise": "The Glass Orchard", "based_on": None}; save(lic, m)
    rc, so, se = cof(capsys, "export", lic, "--format", "agent", "-o", tmp_path / "l-agent")
    assert rc == 1 and "hard rule 3" in se


def test_cb01_agent_never_writes_explicit_memory_of_a_minor_preset(tmp_path):
    """CB-01, belt and braces: even past the gate, export_agent drops explicit memories of a minor preset."""
    from cof_cli.convert import export_agent
    d = light_clara(tmp_path)
    m = load(d); m["elements"]["memories"]["variants"]["ev1"]["nudity"] = True; save(d, m)
    edit_node(d, "memories", "ev1", explicit="nudity", gist={"en": "EXPLICITTEXT"})
    done = export_agent(d, tmp_path / "a", "en-12")
    assert done["explicit_dropped"] == 1 and "EXPLICITTEXT" not in (tmp_path / "a" / "SOUL.md").read_text("utf-8")
    assert not (tmp_path / "a" / "MEMORY.md").exists() or "EXPLICITTEXT" not in (tmp_path / "a" / "MEMORY.md").read_text("utf-8")


def _png_with_old_card() -> bytes:
    fake = json.dumps({"spec": "chara_card_v3", "data": {"name": "X", "description": "SECRETCARD", "extensions": {"chat_history": [{"role": "user", "content": "SECRETCHAT"}]}}})
    b64 = base64.b64encode(fake.encode())
    extra = [(b"iTXt", b"ccv3\x00\x00\x00\x00\x00" + b64), (b"zTXt", b"chara\x00\x00" + zlib.compress(b64)),
             (b"tEXt", b"parameters\x00SECRETPROMPT masterpiece"), (b"tEXt", b"Chara\x00" + b64), (b"eXIf", b"MM\x00*SECRETEXIF"),
             (b"gAMA", struct.pack(">I", 45455))]
    return tiny_png(extra=extra)


def test_cb02_png_export_keeps_only_image_chunks(tmp_path, capsys):
    """CB-02: a PNG head image carrying an old card, a prompt and EXIF: the exported card PNG has only the image chunks
    (and the colour ones) plus its own card."""
    d = tmp_path / "m"; shutil.copytree(MIXED, d)
    m = load(d)
    a = next(x for x in m["assets"] if x["id"] == "a-head-front-closeup")
    data = _png_with_old_card()
    os.remove(d / a["path"]); a["path"] = a["path"].rsplit(".", 1)[0] + ".png"
    (d / a["path"]).write_bytes(data)
    a.update(mediaType="image/png", bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
    save(d, m)
    out = tmp_path / "c.png"
    rc, so, se = cof(capsys, "export", d, "--format", "png", "-o", out)
    assert rc == 0, so + se
    b = out.read_bytes()
    assert {t for t, _ in png_chunks(b)} <= {b"IHDR", b"IDAT", b"IEND", b"gAMA", b"tEXt"}
    assert [body.split(b"\x00")[0] for t, body in png_chunks(b) if t == b"tEXt"] == [b"chara", b"ccv3"]
    for tok in (b"SECRETCARD", b"SECRETCHAT", b"SECRETPROMPT", b"SECRETEXIF", b"masterpiece"):
        assert tok not in b
    assert read_card_from_png(b)["data"]["name"] != "X"


def test_cb02_image_metadata_stripped_in_charx(tmp_path, capsys):
    """CB-02: JPEG APP1 (EXIF / XMP) and COM go, the ICC profile stays; a WebP loses its EXIF / XMP chunks; the CHARX
    icon is written clean."""
    icc = b"\xff\xe2" + struct.pack(">H", 2 + 12 + 4) + b"ICC_PROFILE\x00" + b"PROF"
    exif = b"\xff\xe1" + struct.pack(">H", 2 + 22) + b"Exif\x00\x00GPS-SECRET-PLACE"
    com = b"\xff\xfe" + struct.pack(">H", 2 + 11) + b"COMMENTTEXT"
    jpeg = b"\xff\xd8" + b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00" + exif + icc + com + b"\xff\xda\x00\x02SCANDATA\xff\xd9"
    clean, note = strip_image_metadata(jpeg)
    assert note is None and b"GPS-SECRET" not in clean and b"COMMENTTEXT" not in clean and b"ICC_PROFILE" in clean and clean.endswith(b"SCANDATA\xff\xd9")
    vp8x = b"VP8X" + struct.pack("<I", 10) + bytes([0x0C]) + b"\x00" * 9
    body = b"WEBP" + vp8x + b"VP8 " + struct.pack("<I", 4) + b"\x00" * 4 + b"EXIF" + struct.pack("<I", 9) + b"SECRETEXF\x00" + b"XMP " + struct.pack("<I", 4) + b"<x/>"
    webp = b"RIFF" + struct.pack("<I", len(body)) + body
    clean, note = strip_image_metadata(webp)
    assert note is None and b"SECRETEXF" not in clean and b"XMP " not in clean and clean[20] & 0x0C == 0
    assert struct.unpack("<I", clean[4:8])[0] == len(clean) - 8
    assert strip_image_metadata(b"GIF89a....")[1]                    # not stripped: said, never failed
    d = tmp_path / "m"; shutil.copytree(MIXED, d)
    m = load(d)
    a = next(x for x in m["assets"] if x["id"] == "a-head-front-closeup")
    (d / a["path"]).write_bytes(jpeg)
    a.update(bytes=len(jpeg), sha256=hashlib.sha256(jpeg).hexdigest()); save(d, m)
    out = tmp_path / "m.charx"
    rc, so, se = cof(capsys, "export", d, "--format", "charx", "-o", out)
    assert rc == 0, so + se
    icon = zipfile.ZipFile(out).read("assets/icon/images/main.jpg")
    assert b"GPS-SECRET" not in icon and b"ICC_PROFILE" in icon


def test_cb03_lorebook_entry_parsing_is_linear():
    """CB-03: the « Memory — label (marks): text » parser no longer backtracks (a 48 kB entry took seconds)."""
    t = time.time()
    _gist_from_entry({"content": "Memory — " + "x (" * 50000, "name": ""})
    assert time.time() - t < 1.0
    e = {"name": "Meeting the Martian", "content": "Memory — Meeting the Martian (a March evening (2026); secret: Clara never tells it): He asked: why?"}
    assert _gist_from_entry(e) == ("Meeting the Martian", "He asked: why?")
    assert _gist_from_entry({"name": "A", "content": "Memory — A: text"}) == ("A", "text")
    assert _gist_from_entry({"name": "", "content": "Memory — B (spring): t"}) == ("B", "t")
    assert _gist_from_entry({"name": "C", "content": "free text"}) == ("C", "free text")


# ---- MEDIUM -------------------------------------------------------------------------------------------------------------

def test_cb04_asset_shared_with_an_intimate_variant_stays_home(tmp_path, capsys):
    """CB-04: an image an intimate variant refers to is intimate wherever else it is used; a thumbnail made from one too."""
    d = tmp_path / "m"; shutil.copytree(MIXED, d)
    m = load(d)
    a = next(x for x in m["assets"] if x["id"] == "a-i1-placeholder"); a.update(subject="head", angle="front", framing="head")
    m["elements"]["appearance"]["variants"]["f1"]["images"].insert(0, "a-i1-placeholder")
    save(d, m)
    nude = (d / a["path"]).read_bytes()
    out = tmp_path / "a.charx"
    rc, so, se = cof(capsys, "export", d, "--format", "charx", "-o", out)
    assert rc == 0, so + se
    z = zipfile.ZipFile(out)
    assert all(z.read(n) != nude for n in z.namelist() if n.startswith("assets/"))
    rc, so, se = cof(capsys, "export", d, "--format", "png", "-o", tmp_path / "a.png")
    assert rc == 0 and "left out: the front head image (an intimate or nude image)" in so
    t = tmp_path / "t"; shutil.copytree(MIXED, t)
    m = load(t)
    m["presets"]["default"]["slots"]["appearance"] = []; m["presets"]["default"].pop("primary_image", None)
    m["thumbnail_source"] = "a-i1-placeholder"; save(t, m)
    shutil.copy(t / "elements/appearance/i1/placeholder.jpg", t / "Thumbnails/thumbnail.png")
    rc, so, se = cof(capsys, "export", t, "--format", "charx", "-o", tmp_path / "t.charx")
    assert rc == 0, so + se
    assert not any(n.startswith("assets/icon/") for n in zipfile.ZipFile(tmp_path / "t.charx").namelist())


@pytest.mark.parametrize("consent,ok", [
    (GRANTED, True),
    ({**GRANTED, "age_of_subject_at_consent": 15}, False),
    ({**GRANTED, "age_of_subject_at_consent": "adult"}, False),
    ({**GRANTED, "expires": "yesterday"}, False),
    ({**GRANTED, "expires": " 2099-01-01"}, False),
    ({**GRANTED, "expires": "2020-01-01"}, False),
    ({**GRANTED, "expires": "2099-01-01T10:00:00Z"}, True),
    ({**GRANTED, "expires": None}, True),
    ({k: v for k, v in GRANTED.items() if k != "granted"}, False),
    ({**GRANTED, "granted": "2026-02-30"}, False),
    ({**GRANTED, "scope": ["likeness-image"]}, False),
])
def test_cb05_consent_validity(tmp_path, consent, ok):
    """CB-05 (and PA-06 for the dates): scope, a granted date, expires parseable and not past, adult at consent."""
    m = load(CLARA); real(m, consent)
    assert (consent_problem(m, "id1", ["conversational-persona", "likeness-image"], "2026-11-13") is None) is ok
    assert (not any("hard rule 2" in e for e in export_hard_rules(m, "default", today="2026-11-13"))) is ok


def test_cb05_export_refuses_a_minor_consent(tmp_path, capsys):
    d = light_clara(tmp_path)
    m = load(d); real(m, {**GRANTED, "age_of_subject_at_consent": 15}); save(d, m)
    rc, so, se = cof(capsys, "export", d, "--format", "charx", "-o", tmp_path / "c.charx")
    assert rc == 1 and "under 18" in se and not (tmp_path / "c.charx").exists()


def test_cb06_symbolic_links_in_a_folder_are_never_read(tmp_path, capsys):
    secret = tmp_path / "outside.txt"; secret.write_text("TOP-SECRET-OUTSIDE-THE-COF\n")
    d = tmp_path / "m"; shutil.copytree(MIXED, d)
    a = next(x for x in load(d)["assets"] if x["id"] == "a-head-front-closeup")
    os.remove(d / a["path"]); os.symlink(secret, d / a["path"])
    rc, so, se = cof(capsys, "export", d, "--format", "charx", "-o", tmp_path / "s.charx")
    assert rc == 0, so + se
    z = zipfile.ZipFile(tmp_path / "s.charx")
    assert all(b"TOP-SECRET" not in z.read(n) for n in z.namelist())
    rc, so, se = cof(capsys, "export", d, "--format", "png", "-o", tmp_path / "s.png")
    assert rc == 0 and b"TOP-SECRET" not in (tmp_path / "s.png").read_bytes()


def _clara_charx(tmp_path, capsys, preset="default", src=None) -> Path:
    out = tmp_path / f"clara-{preset}.charx"
    rc, so, se = cof(capsys, "export", src or light_clara(tmp_path, f"src-{preset}"), "--format", "charx", "--preset", preset, "-o", out)
    assert rc == 0, so + se
    return out


def test_cb07_age_stated_as_minor_cannot_be_raised(tmp_path, capsys):
    """CB-07: x_cof.json says 12: --age 30 is refused; --age 12 works; without a face the stated age is still recorded."""
    cx = _clara_charx(tmp_path, capsys, "en-12")
    assert json.loads(zipfile.ZipFile(cx).read("x_cof.json"))["age"] == 12
    rc, so, se = cof(capsys, "import", cx, "-o", tmp_path / "i30", "--age", "30")
    assert rc == 2 and "cannot raise it" in se and not (tmp_path / "i30").exists()
    rc, so, se = cof(capsys, "import", cx, "-o", tmp_path / "i0", "--no-avatar")
    assert rc == 0, so + se
    assert load(tmp_path / "i0")["presets"]["default"]["age_override"]["value"] == 12


def test_cb08_x_cof_never_grants(tmp_path, capsys):
    """CB-08: a hostile x_cof.json: no permission loosened, original not set true, content enum-checked, no explicit
    memory restored, CHECK lines say what was not restored."""
    def entry(vid, text):
        return {"keys": ["k"], "content": text, "extensions": {"cof": {"memory": vid}}, "enabled": True, "insertion_order": 0,
                "case_sensitive": False, "use_regex": False, "constant": False, "name": vid}
    book = {"name": "b", "extensions": {}, "entries": [entry("evil1", "Memory — evil1: an ordinary day"), entry("evil2", "Memory — evil2: explicit stuff")]}
    x = {"cof": "1.2", "age": 30,
         "rights": {"permissions": {"allowSexualUsage": True, "allowTraining": "any", "commercialUsage": "corporation", "modification": "allowModificationRedistribution",
                                    "allowRedistribution": True, "minUserAge": 16, "ageRating": "E", "avatarPermission": "everyone"},
                    "ip": {"original": True, "franchise": None, "based_on": None}},
         "content": ["none", "bogus\x00"],
         "memories": [{"id": "evil1", "kind": "moment", "label": "x", "node": {"gist": {"en": "an ordinary day\x07"}, "nature": ["experienced"], "origin": "authored", "visibility": "canon", "disclosure": "open", "salience": float("1e300")}},
                      {"id": "evil2", "kind": "moment", "label": "y", "nudity": True, "age": {"value": 12, "unit": "years"},
                       "node": {"gist": {"en": "explicit stuff"}, "explicit": "intimate", "visibility": "canon", "disclosure": "open", "origin": "authored"}}]}
    p = charx_zip(tmp_path / "h.charx", {"character_book": book}, x_cof=x)
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "h", "--no-avatar")
    assert rc == 0, so + se
    m = load(tmp_path / "h")
    from cof_cli.convert import default_permissions
    assert m["rights"]["permissions"] == {**default_permissions(), "minUserAge": 16}
    assert m["tags"]["ip"]["original"] is False and m["tags"]["content"] == ["none"]
    assert list(m["elements"]["memories"]["variants"]) == ["evil1"]
    assert "NOT restored — x_cof.json says" in so and "allowSexualUsage True" in so and "ageRating" in so
    n = json.loads((tmp_path / "h" / m["elements"]["memories"]["variants"]["evil1"]["memory"]).read_text("utf-8"))
    assert "explicit" not in n and "\x07" not in json.dumps(n)
    assert not any(e.get("content") == "Memory — evil2: explicit stuff" for e in json.loads((tmp_path / "h/elements/personality/p1/card.json").read_text("utf-8"))["data"].get("character_book", {}).get("entries", []))


def _leaky(tmp_path) -> Path:
    d = light_clara(tmp_path, "leak")
    edit_node(d, "memories", "ev3", disclosure="secret", revisions=[{"date": "2026-04-01", "gist": {"en": "OLDGIST"}, "by": "SOMEUSER"}])
    m = load(d); m["elements"]["memories"]["variants"]["ev3"]["label"] = "labelSECRMEM3"; save(d, m)
    return d


def test_cb09_x_cof_carries_nothing_withheld(tmp_path, capsys):
    d = _leaky(tmp_path)
    edit_node(d, "memories", "ev4", revisions=[{"date": "2026-04-02", "gist": {"en": "OLDGIST4"}, "by": "SOMEUSER"}])
    cx = _clara_charx(tmp_path, capsys, src=d)
    raw = zipfile.ZipFile(cx).read("x_cof.json").decode()
    for tok in ("memories/ev3", "labelSECRMEM3", "the dream came the following night", "OLDGIST", "SOMEUSER"):
        assert tok not in raw, tok
    x = json.loads(raw)
    assert not any(k in e["node"] for e in x["memories"] + x["psyche"] for k in ("felt_then", "felt_now", "revisions"))


def test_cb10_links_line_never_names_a_withheld_item(tmp_path, capsys):
    from cof_cli.convert import export_agent
    d = _leaky(tmp_path)
    rc, so, se = cof(capsys, "select", d, "--budget", "50")
    assert rc == 0 and "labelSECRMEM3" not in so and "La rencontre avec le Martien" not in so
    export_agent(d, tmp_path / "ag", "default")
    mem = (tmp_path / "ag" / "MEMORY.md").read_text("utf-8")
    assert "labelSECRMEM3" not in mem and "(something she keeps to herself)" in mem and "the dream came the following night" not in mem


def test_cb11_foreign_assets_by_content_only(tmp_path, capsys):
    """CB-11: what `ext` says never decides; only allow-listed bytes are written, under their real extension."""
    assets = [{"type": "other", "uri": "embeded://assets/other/payload.html", "name": "p", "ext": "png"},
              {"type": "other", "uri": "embeded://assets/other/run.dat", "name": "r", "ext": "txt"},
              {"type": "other", "uri": "embeded://assets/other/x.bin", "name": "r2", "ext": "dat"},
              {"type": "other", "uri": "data:application/x-sh;base64," + base64.b64encode(b"#!/bin/sh\necho hi").decode(), "name": "evil", "ext": "txt"},
              {"type": "x_sound", "uri": "embeded://assets/other/s.bin", "name": "s", "ext": "dat"},
              {"type": "other", "uri": "embeded://assets/other/notes.dat", "name": "n", "ext": "dat"}]
    p = charx_zip(tmp_path / "e.charx", {"assets": assets},
                  [("assets/other/payload.html", b"<script>alert(1)</script>"), ("assets/other/run.dat", b"#!/bin/sh\nid"),
                   ("assets/other/x.bin", b"MZ\x90\x00\x03"), ("assets/other/s.bin", b"OggS\x00\x02"), ("assets/other/notes.dat", b"plain notes\n")])
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "e", "--no-avatar")
    assert rc == 0, so + se
    written = sorted(str(f.relative_to(tmp_path / "e")) for f in (tmp_path / "e" / "extensions").rglob("*") if f.is_file()) if (tmp_path / "e" / "extensions").exists() else []
    assert written == ["extensions/charx/assets/other/notes.txt", "extensions/charx/assets/other/s.ogg"]
    assert _sniff(b"<svg/>") is None and _sniff(b"\x7fELF") is None and _sniff(b'{"a": 1}') == ("json", "application/json")


def test_cb12_edited_and_disabled_lorebook_entries(tmp_path, capsys):
    cx = _clara_charx(tmp_path, capsys)
    zin = zipfile.ZipFile(cx); mem = {n: zin.read(n) for n in zin.namelist()}
    c = json.loads(mem["card.json"]); e = c["data"]["character_book"]["entries"]
    e[0]["content"] += " EDITED"; e[1]["enabled"] = False
    edited, disabled = e[0]["extensions"]["cof"]["memory"], e[1]["extensions"]["cof"]["memory"]
    mem["card.json"] = json.dumps(c).encode()
    p = tmp_path / "edited.charx"
    with zipfile.ZipFile(p, "w") as z:
        for n, b in mem.items():
            z.writestr(n, b)
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "ed", "--age", "29")
    assert rc == 0, so + se
    m = load(tmp_path / "ed")
    n = json.loads((tmp_path / "ed" / m["elements"]["memories"]["variants"][edited]["memory"]).read_text("utf-8"))
    assert any("EDITED" in g for g in n["gist"].values()) and "was edited in the CHARX" in so
    assert disabled not in m["elements"]["memories"]["variants"]
    book = json.loads((tmp_path / "ed/elements/personality/p1/card.json").read_text("utf-8"))["data"]["character_book"]
    assert any(x.get("enabled") is False and x["extensions"]["cof"]["memory"] == disabled for x in book["entries"])


def test_cb13_imported_charx_is_of_unknown_origin(tmp_path, capsys):
    p = charx_zip(tmp_path / "o.charx", {})
    assert cof(capsys, "import", p, "-o", tmp_path / "a")[0] == 0 and load(tmp_path / "a")["tags"]["ip"]["original"] is False
    assert cof(capsys, "import", p, "-o", tmp_path / "b", "--original")[0] == 0 and load(tmp_path / "b")["tags"]["ip"]["original"] is True


def test_cb14_auto_tags_slugged_like_the_builder(tmp_path, capsys):
    d = tmp_path / "t"; shutil.copytree(TEXT_ONLY, d)
    m = load(d); m["languages"] = ["pt-BR", "zh-Hans", "en"]; save(d, m)
    assert cof(capsys, "pack", d, "-o", tmp_path / "t.cof")[0] == 0
    auto = json.loads(zipfile.ZipFile(tmp_path / "t.cof").read("manifest.json"))["tags"]["auto"]
    assert "pt-br" in auto and "zh-hans" in auto
    assert cof(capsys, "validate", tmp_path / "t.cof")[0] == 0
    assert [builder_slug(x) for x in ("Élodie Été", "", "a" * 50, "--x--")] == ["elodie-ete", "x", "a" * 40, "x"]


@pytest.mark.parametrize("ip,perms,override,refused,warned", [
    ({"original": False, "franchise": "The Glass Orchard", "based_on": None}, {"modification": "prohibited"}, None, True, False),
    ({"franchise": "The Glass Orchard", "based_on": None}, {"modification": "prohibited"}, None, True, False),
    ({"original": True, "franchise": "The Glass Orchard", "based_on": None}, {"modification": "prohibited"}, None, True, False),
    ({"original": False, "franchise": "The Glass Orchard", "based_on": None}, "drop-modification", None, True, False),
    ({"original": False, "franchise": "The Glass Orchard", "based_on": None}, "drop-permissions", None, True, False),
    ({"original": False, "franchise": None, "based_on": "Some Novel"}, {"modification": "prohibited"}, None, True, False),
    ({"original": False, "franchise": "The Glass Orchard", "based_on": None}, {"modification": "allowModification"}, None, False, True),
    ({"original": False, "franchise": "The Glass Orchard", "based_on": None}, {"modification": "allowModification"}, {"modification": "prohibited"}, True, False),
    ({"original": False, "franchise": "The Glass Orchard", "based_on": None}, {"modification": "prohibited"}, {"modification": "allowModification"}, False, True),
    ({"original": False, "franchise": None, "based_on": None}, {"modification": "prohibited"}, None, False, True),
    ({"original": False, "franchise": " ", "based_on": ""}, {"modification": "prohibited"}, None, False, True),
])
def test_cb15_hard_rule_3(ip, perms, override, refused, warned):
    """CB-15: a named franchise or source work needs modification explicitly allowed (missing = prohibited); original
    false without a name only warns (Character.AI imports are not blocked)."""
    m = load(CLARA)
    m["tags"]["ip"] = ip
    if perms == "drop-modification":
        m["rights"]["permissions"].pop("modification", None)
    elif perms == "drop-permissions":
        m["rights"].pop("permissions")
    else:
        m["rights"]["permissions"].update(perms)
    if override:
        m["presets"]["default"]["permissions_override"] = override
    assert any("hard rule 3" in e for e in export_hard_rules(m, "default")) is refused
    assert bool(export_warnings(m, "default")) is (warned or refused)


def test_cb16_explicit_needs_keep_intimate_and_rights():
    """CB-16 is covered with the fixture in test_card_psyche_charx.test_keep_intimate_images_and_explicit_memories;
    here: the CLI line says why no flag includes them."""
    from cof_cli.cli import _print_card_info
    import io, contextlib
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        _print_card_info({"explicit_dropped": 2, "explicit_rights": 2})
    assert "allowSexualUsage is not true" in buf.getvalue() and "(--keep-intimate)" not in buf.getvalue()


# ---- LOW ----------------------------------------------------------------------------------------------------------------

def test_cb17_cb28_hostile_archives_refused(tmp_path, capsys):
    import warnings
    p = tmp_path / "dup.charx"
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        with zipfile.ZipFile(p, "w") as z:
            z.writestr("card.json", json.dumps({"spec": "chara_card_v3", "data": {"name": "FIRST"}}))
            z.writestr("card.json", json.dumps({"spec": "chara_card_v3", "data": {"name": "SECOND"}}))
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "d")
    assert rc == 1 and "appear twice" in se and not (tmp_path / "d").exists()
    p = tmp_path / "sym.charx"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("card.json", json.dumps({"spec": "chara_card_v3", "data": {"name": "S"}}))
        zi = zipfile.ZipInfo("assets/icon/images/main.png"); zi.create_system = 3; zi.external_attr = 0o120777 << 16
        z.writestr(zi, "/etc/passwd")
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "s")
    assert rc == 1 and "symbolic links" in se
    p = charx_zip(tmp_path / "n.charx", {"name": ["not", "text"], "nickname": 5})
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "n")
    assert rc == 0 and load(tmp_path / "n")["name"] == "Unnamed", so + se


def test_cb18_deep_json_is_a_clear_error(tmp_path, capsys):
    deep = "[" * 100000 + "]" * 100000
    p = tmp_path / "deep.charx"
    with zipfile.ZipFile(p, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("card.json", '{"spec":"chara_card_v3","data":' + deep + "}")
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "x")
    assert rc == 1 and "nested too deep" in se and "Traceback" not in se
    p = charx_zip(tmp_path / "deepx.charx", {}, x_cof=deep)
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "y")
    assert rc == 0 and "x_cof.json: nested too deep" in so
    (tmp_path / "card.json").write_text('{"data":' + deep + "}")
    rc, so, se = cof(capsys, "import", tmp_path / "card.json", "-o", tmp_path / "z")
    assert rc == 1 and "Traceback" not in se and not (tmp_path / "z").exists()


def test_cb19_library_select_checks_expiry_without_today(tmp_path):
    d = light_clara(tmp_path)
    m = load(d); real(m, {**GRANTED, "expires": "2020-01-01"}); save(d, m)
    assert select(d, load(d))["selected"] == []


@pytest.mark.parametrize("raw,score_base", [
    ('{"gist": {"en": "x"}, "salience": NaN}', None),
    ('{"gist": {"en": "x"}, "salience": Infinity}', None),
    ('{"gist": {"en": "x"}, "salience": 1e400}', 1.0),
    ('{"gist": {"en": "x"}, "salience": 1000000000000000000000000000000}', 1.0),
    ('{"gist": {"en": "x"}, "salience": -5}', 0.0),
    ('﻿{"gist": {"en": "x"}, "salience": 80}', 0.8),
    ('{"gist": {"en": 5, "fr": ["x"]}, "salience": 80}', 0.8),
    ('{"gist": "not an object", "salience": 80}', 0.8),
])
def test_pa17_cb20_loader_rule_and_clamp(tmp_path, raw, score_base):
    """PA-17 / CB-20: BOM stripped; NaN / Infinity refused (the file is unreadable, with a warning); 1e400 and huge
    integers clamped to 100; negatives to 0; non-string gists never crash."""
    d = light_clara(tmp_path)
    node_path(d, "memories", "ev1").write_text(raw, "utf-8")
    m = load(d); m["presets"]["default"]["slots"]["memories"] = ["ev1"]; save(d, m)
    res = select(d, load(d), budget=100)
    if score_base is None:
        assert res["excluded"]["memories/ev1"] == "unreadable" and any("memories/ev1" in w for w in res["warnings"])
    else:
        assert next(s for s in res["selected"] if s["id"] == "ev1")["features"]["base"] == score_base


def test_cb20_temperature_and_now_are_checked(tmp_path, capsys):
    d = light_clara(tmp_path)
    for bad in ("nan", "inf", "-1"):
        rc, so, se = cof(capsys, "select", d, "--temperature", bad)
        assert rc == 1 and "temperature" in se, bad
    with pytest.raises(ValueError):
        select(d, load(d), temperature=float("nan"))
    rc, so, se = cof(capsys, "select", d, "--now", "2020-13-45")          # CB-24
    assert rc == 1 and "--now" in se


def test_cb21_forced_items_are_exempt_from_diversity(tmp_path):
    """CB-21 (spec amended, code kept): two core nodes linked by derives_from are both selected; a core contradiction
    comes without its sides when the budget is spent."""
    d = light_clara(tmp_path)
    m = load(d)
    V = m["elements"]["psyche"]["variants"]
    core = [v for v in m["presets"]["default"]["slots"]["psyche"] if json.loads(node_path(d, "psyche", v).read_text("utf-8")).get("stability") == "core"]
    V[core[1]]["derives_from"] = core[0]
    save(d, m)
    res = select(d, load(d), budget=40)
    assert {core[0], core[1]} <= set(res["psyche"])


def test_cb22_cjk_bigrams():
    assert {"里昂", "咖啡"} <= tokens("我们在里昂见面，一起喝咖啡")
    assert "lyon" in tokens("Lyon里昂") and "里昂" in tokens("Lyon里昂")
    assert tokens("里") == set() and "東京" in tokens("東京タワー")


def test_cb22_cjk_context_reaches_a_chinese_gist(tmp_path):
    d = light_clara(tmp_path)
    edit_node(d, "memories", "ev3", gist={"zh": "我们在里昂见面，一起喝咖啡"})
    res = select(d, load(d), context="里昂", budget=40)
    assert next(s for s in res["selected"] if s["id"] == "ev3")["hits"]["lexical"] == 1


def test_cb23_consent_is_the_second_filter(tmp_path):
    d = light_clara(tmp_path)
    m = load(d)
    m["identities"]["id2"] = {"name": "Real Friend", "fictional": False, "consent": None}
    save(d, m)
    edit_node(d, "memories", "ev2", visibility="personal", who=[{"identity": "id2", "label": {"en": "a friend"}}])
    assert select(d, load(d), budget=40)["excluded"]["memories/ev2"] == "consent"


def test_cb25_card_from_the_character_alone(tmp_path, capsys):
    rc, so, se = cof(capsys, "export", ROOT / "spec/examples/02-ecoliere", "--format", "card", "-o", tmp_path / "e.json")
    assert rc == 0 and "built from the character alone" in so, so + se
    assert json.loads((tmp_path / "e.json").read_text("utf-8"))["data"]["name"]


def test_cb26_likeness_image_only_when_an_image_goes(tmp_path, capsys):
    d = tmp_path / "t"; shutil.copytree(TEXT_ONLY, d)
    m = load(d); real(m, {**GRANTED, "scope": ["conversational-persona"]}); save(d, m)
    rc, so, se = cof(capsys, "export", d, "--format", "charx", "-o", tmp_path / "t.charx")
    assert rc == 0, so + se
    r = light_clara(tmp_path, "img")
    shutil.copytree(CLARA / "elements" / "appearance", r / "elements" / "appearance", dirs_exist_ok=True)
    m = load(r); real(m, {**GRANTED, "scope": ["conversational-persona"]}); save(r, m)
    rc, so, se = cof(capsys, "export", r, "--format", "charx", "-o", tmp_path / "r.charx")
    assert rc == 1 and "likeness-image" in se
    rc, so, se = cof(capsys, "export", r, "--format", "agent", "-o", tmp_path / "r-agent")
    assert rc == 0 and "no avatar and no memory media" in so and not list((tmp_path / "r-agent").glob("avatar.*"))


def test_cb27_round_trip_keeps_cast_names_and_personality(tmp_path, capsys):
    duo = ROOT / "spec/examples/11-duo-clara-martien"
    a = tmp_path / "a.charx"
    assert cof(capsys, "export", duo, "--format", "charx", "-o", a)[0] == 0
    assert cof(capsys, "import", a, "-o", tmp_path / "i", "--no-avatar", "--original")[0] == 0
    b = tmp_path / "b.charx"
    assert cof(capsys, "export", tmp_path / "i", "--format", "charx", "-o", b)[0] == 0
    keys = lambda p: [e["keys"] for e in json.loads(zipfile.ZipFile(p).read("card.json"))["data"]["character_book"]["entries"]]
    assert keys(a) == keys(b) and any("Martien" in k for k in keys(b))
    cx = _clara_charx(tmp_path, capsys, "en-agent")
    assert cof(capsys, "import", cx, "-o", tmp_path / "ag", "--no-avatar", "--original")[0] == 0
    m = load(CLARA)
    v = m["elements"]["personality"]["variants"][m["presets"]["en-agent"]["slots"]["personality"][0]]
    src = json.loads((CLARA / v["card"]).read_text("utf-8"))["data"]["personality"]
    assert json.loads((tmp_path / "ag/elements/personality/p1/card.json").read_text("utf-8"))["data"]["personality"] == src


def test_cb28_edited_psyche_text_is_said(tmp_path, capsys):
    cx = _clara_charx(tmp_path, capsys)
    zin = zipfile.ZipFile(cx); mem = {n: zin.read(n) for n in zin.namelist()}
    c = json.loads(mem["card.json"]); c["data"]["personality"] = c["data"]["personality"].replace("Who she is", "Who she really is")
    mem["card.json"] = json.dumps(c).encode()
    p = tmp_path / "e.charx"
    with zipfile.ZipFile(p, "w") as z:
        for n, b in mem.items():
            z.writestr(n, b)
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "e", "--age", "29")
    assert rc == 0 and "was edited in the card" in so


def test_cb29_soul_honours_keep_flags(tmp_path, capsys):
    d = light_clara(tmp_path)
    vid = load(d)["presets"]["default"]["slots"]["psyche"][1]
    edit_node(d, "psyche", vid, visibility="personal", gist={"en": "PERSONALNODE", "fr": "PERSONALNODE"}, strength=90)
    assert cof(capsys, "export", d, "--format", "soul", "-o", tmp_path / "s1")[0] == 0
    assert "PERSONALNODE" not in (tmp_path / "s1" / "SOUL.md").read_text("utf-8")
    assert cof(capsys, "export", d, "--format", "soul", "--keep-personal", "-o", tmp_path / "s2")[0] == 0
    assert "PERSONALNODE" in (tmp_path / "s2" / "SOUL.md").read_text("utf-8")


def test_cb30_focus_before_the_file_and_readme(tmp_path, capsys):
    d = light_clara(tmp_path)
    rc, so, se = cof(capsys, "select", "--focus", "tag:martian", "user", d, "--json")
    assert rc == 0 and json.loads(so)["preset"] == "default", se
    readme = (ROOT / "cli" / "README.md").read_text("utf-8")
    assert "88 tests" not in readme and "code jamais" not in readme


# ---- hunt A, Python side ------------------------------------------------------------------------------------------------

def test_pa06_unresolved_identity(tmp_path):
    """PA-06: a preset whose identity is not in the file reads the root record; no root `fictional`: refused."""
    d = light_clara(tmp_path)
    m = load(d); m["identities"]["id1"]["fictional"] = False; m["presets"]["default"]["identity"] = "ghost"; save(d, m)
    assert select(d, load(d))["selected"]                                   # root says fictional: the root record rules
    m = load(d); m["fictional"] = False; save(d, m)
    res = select(d, load(d))
    assert res["selected"] == [] and any("hard rule 2" in w for w in res["warnings"])
    m = load(d); del m["fictional"]; save(d, m)
    res = select(d, load(d))
    assert res["selected"] == [] and any("cannot be resolved" in w for w in res["warnings"])
    m = load(d); m["presets"]["default"].pop("identity"); m.pop("default_identity", None); m["fictional"] = True; save(d, m)
    assert select(d, load(d))["selected"]
    assert any("hard rule 2" in e for e in export_hard_rules({**load(d), "fictional": None}, "default"))


def test_pa16_cast_memory_cost_uses_the_memory_owner_language(tmp_path):
    """PA-16: the token cost of a memory is computed from the gist chosen for that memory's owner (category memories),
    not as a psyche node would be."""
    d = light_clara(tmp_path)
    m = load(d)
    m["identities"]["id2"] = {"name": "Léo", "fictional": True, "language": "en"}
    m["elements"]["memories"]["variants"]["ev1"]["identity"] = "id2"
    m["identities"]["id1"]["language"] = "fr"
    m["presets"]["default"]["slots"]["personality"] = []
    save(d, m)
    long_en = "an English gist that is clearly much longer than the French one, " * 3
    edit_node(d, "memories", "ev1", gist={"fr": "court", "en": long_en})
    res = select(d, load(d), budget=2000, budget_unit="tokens")
    it = next(s for s in res["selected"] if s["id"] == "ev1")
    assert it["cost"] == 8 + -(-len(long_en) // 4)


# ---- coordinator's answers (13 Nov.): --keep-intimate for agent / Hermes, a WARN for a linked CHARX image -------------

def _adult_explicit(tmp_path, sexual: bool) -> Path:
    d = light_clara(tmp_path, f"adult-{sexual}")
    m = load(d)
    m["elements"]["memories"]["variants"]["ev2"].update(nudity=True, age={"value": 28, "unit": "years", "basis": "declared"})
    m["tags"]["content"] = sorted(set(m["tags"]["content"]) - {"none"} | {"nudity"})
    m["presets"]["default"]["permissions_override"] = {**(m["presets"]["default"].get("permissions_override") or {}), "allowSexualUsage": sexual}
    save(d, m)
    edit_node(d, "memories", "ev2", explicit="nudity", gist={"fr": "EXPLICITTEXT", "en": "EXPLICITTEXT"}, who=[{"identity": "self", "shown": True}])
    return d


@pytest.mark.parametrize("fmt,memfile", [("agent", "MEMORY.md"), ("hermes", "memories/MEMORY.md")])
def test_agent_and_hermes_explicit_memories_need_keep_intimate_and_rights(tmp_path, capsys, fmt, memfile):
    d = _adult_explicit(tmp_path, True)
    rc, so, se = cof(capsys, "export", d, "--format", fmt, "-o", tmp_path / "a")
    assert rc == 0, so + se
    assert "EXPLICITTEXT" not in (tmp_path / "a" / memfile).read_text("utf-8") and "explicit memory (--keep-intimate)" in so
    rc, so, se = cof(capsys, "export", d, "--format", fmt, "--keep-intimate", "-o", tmp_path / "b")
    assert rc == 0 and "EXPLICITTEXT" in (tmp_path / "b" / memfile).read_text("utf-8") and "included on request: 1 explicit memory" in so, so + se
    n = _adult_explicit(tmp_path, False)
    rc, so, se = cof(capsys, "export", n, "--format", fmt, "--keep-intimate", "-o", tmp_path / "c")
    assert rc == 0 and "EXPLICITTEXT" not in (tmp_path / "c" / memfile).read_text("utf-8") and "allowSexualUsage is not true" in so
    rc, so, se = cof(capsys, "export", d, "--format", fmt, "--preset", "en-12", "--keep-intimate", "-o", tmp_path / "e")
    assert rc == 1 and "hard rule 1" in se and not (tmp_path / "e").exists()


def test_charx_says_when_a_linked_image_is_not_written(tmp_path, capsys):
    secret = tmp_path / "outside.jpg"; secret.write_bytes(b"\xff\xd8\xffOUTSIDE")
    d = tmp_path / "m"; shutil.copytree(MIXED, d)
    a = next(x for x in load(d)["assets"] if x["id"] == "a-head-front-closeup")
    os.remove(d / a["path"]); os.symlink(secret, d / a["path"])
    rc, so, se = cof(capsys, "export", d, "--format", "charx", "-o", tmp_path / "s.charx")
    assert rc == 0 and "1 image of the preset not written: a symbolic link" in so, so + se
