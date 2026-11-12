"""COF 1.2.3: `cof import` reads a CHARX (Character Card V3 container) — the card mapped as a PNG / JSON card is, the icon
as the avatar (an age is required), emotions as expressions, backgrounds as environments, foreign assets kept, remote
URIs never fetched; the way back of `cof export --format charx` through x_cof.json; hostile archives refused."""
import io
import json
import shutil
import socket
import struct
import subprocess
import sys
import zipfile
import zlib
from pathlib import Path

import pytest

from cof_cli import platform_import as PI
from cof_cli.cli import main
from cof_cli.convert import png_build
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"


def cof(*args):
    return subprocess.run([sys.executable, "-m", "cof_cli.cli", *map(str, args)], capture_output=True, text=True, cwd=ROOT / "cli")


def load(d): return json.loads((d / "manifest.json").read_text("utf-8"))


def tiny_png(rgb=(200, 80, 40)) -> bytes:
    raw = b"\x00" + bytes(rgb)
    return png_build([(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)), (b"IDAT", zlib.compress(raw)), (b"IEND", b"")])


def tiny_webp() -> bytes:
    body = b"WEBPVP8 " + struct.pack("<I", 18) + b"\x00" * 18
    return b"RIFF" + struct.pack("<I", len(body)) + body


def exported_charx(tmp_path, preset=None) -> tuple[Path, dict]:
    """Example 10 packed from a COPY (`cof pack` rewrites the folder it packs), exported as CHARX."""
    work = tmp_path / "clara"; shutil.copytree(CLARA, work)
    packed = tmp_path / "clara.cof"
    assert cof("pack", work, "-o", packed).returncode == 0
    out = tmp_path / "clara.charx"
    r = cof("export", packed, "--format", "charx", "-o", out, *(["--preset", preset] if preset else []))
    assert r.returncode == 0, r.stdout + r.stderr
    return out, json.loads(zipfile.ZipFile(out).read("card.json"))


def test_round_trip_of_example_10(tmp_path):
    charx, card = exported_charx(tmp_path)
    data = card["data"]
    r = cof("import", charx, "-o", tmp_path / "nope")
    assert r.returncode == 3 and "age" in r.stderr and "x_cof.json says the source preset's age was 29" in r.stderr and not (tmp_path / "nope").exists()
    imp = tmp_path / "imp"
    r = cof("import", charx, "-o", tmp_path / "unknown", "--age", "29")                      # without --original: unknown origin (CB-13)
    assert r.returncode == 0 and load(tmp_path / "unknown")["tags"]["ip"]["original"] is False, r.stdout + r.stderr
    r = cof("import", charx, "-o", imp, "--age", "29", "--original")
    assert r.returncode == 0, r.stdout + r.stderr
    assert "restored: 5 lorebook entries back as canon memories" in r.stdout and "back as 22 psyche nodes" in r.stdout
    assert "NOT RESTORED  voice" in r.stdout and "NOT RESTORED  motion" in r.stdout
    m = load(imp)
    rep = Report(); validate_dir(imp, rep, recompute=False); assert rep.ok, rep.errors
    back = json.loads((imp / "elements/personality/p1/card.json").read_text("utf-8"))["data"]
    for k in ("name", "description", "first_mes", "scenario", "mes_example", "tags", "creator", "group_only_greetings"):
        assert back.get(k) == data.get(k), k
    assert "Who she is" not in back["personality"] and "assets" not in back                 # the psyche is nodes again, not text twice
    assert "character_book" not in back                                                       # its five entries were the canon memories
    assert set(back["extensions"].get("cof", {})) & {"psyche_nodes", "preset", "rights"} == set()
    src = load(CLARA)
    assert m["presets"]["default"]["slots"]["memories"] and sorted(m["presets"]["default"]["slots"]["memories"]) == sorted(src["presets"]["default"]["slots"]["memories"])
    for vid in ("ev1", "ev3"):
        a = json.loads((CLARA / src["elements"]["memories"]["variants"][vid]["memory"]).read_text("utf-8"))
        b = json.loads((imp / m["elements"]["memories"]["variants"][vid]["memory"]).read_text("utf-8"))
        assert a["gist"] == b["gist"] and a.get("when") == b.get("when") and a.get("salience") == b.get("salience")
    assert len(m["presets"]["default"]["slots"]["psyche"]) == 22
    n = json.loads((imp / m["elements"]["psyche"]["variants"]["stance1"]["node"]).read_text("utf-8"))
    assert n["valence"] == 60 and n["links"] == [{"to": "memories/ev3", "type": "because"}]
    assert m["rights"]["permissions"] == src["rights"]["permissions"] and m["presets"]["default"]["identity_override"]["gender"] == "female"
    assert m["presets"]["default"]["primary_image"] == "a-face-f1-front" and m["elements"]["appearance"]["variants"]["f1"]["age"]["value"] == 29
    assert m["elements"]["appearance"]["variants"]["e1"]["kind"] == "environment"
    again = tmp_path / "again.charx"                                                           # and back out: the same card
    assert cof("export", imp, "--format", "charx", "-o", again).returncode == 0
    assert json.loads(zipfile.ZipFile(again).read("card.json"))["data"] == data
    imp2 = tmp_path / "imp2"                                                                   # without the faces: no age needed
    r = cof("import", charx, "-o", imp2, "--no-avatar")
    assert r.returncode == 0, r.stdout + r.stderr
    assert "f1" not in load(imp2)["elements"].get("appearance", {}).get("variants", {}) and "e1" in load(imp2)["elements"]["appearance"]["variants"]


def test_round_trip_keeps_the_preset_language_and_its_own_lorebook(tmp_path):
    charx, card = exported_charx(tmp_path, "fr")
    imp = tmp_path / "imp"
    assert cof("import", charx, "-o", imp, "--no-avatar").returncode == 0
    m = load(imp)
    assert m["languages"] == ["fr"] and m["elements"]["personality"]["variants"]["p1"]["language"] == "fr"
    again = tmp_path / "again.charx"
    assert cof("export", imp, "--format", "charx", "-o", again).returncode == 0
    d2 = json.loads(zipfile.ZipFile(again).read("card.json"))["data"]
    assert d2["personality"] == card["data"]["personality"] and d2["personality"].startswith("## Qui elle est")


def third_party_charx(path: Path, extra: dict | None = None, assets: list | None = None) -> dict:
    """A RisuAI-style CHARX made by hand: a full V3 card, embeded:// assets, a ccdefault: icon, a legacy __asset: emotion,
    a remote background, a user icon, a platform asset, a script, and an app-data file at the root."""
    card = {"spec": "chara_card_v3", "spec_version": "3.0", "data": {
        "name": "Ysolde Varnak", "description": "A lighthouse keeper on an invented northern coast.", "personality": "Dry, patient, curious.",
        "scenario": "A storm night at the lighthouse.", "first_mes": "Mind the stairs. They count you.", "alternate_greetings": ["Another one lost?"],
        "group_only_greetings": ["Everyone in, before the wave."], "mes_example": "<START>\n{{char}}: The lamp first. Then the tea.",
        "system_prompt": "Stay in character.", "post_history_instructions": "Keep answers short.", "creator_notes": "Made for tests.",
        "creator_notes_multilingual": {"fr": "Fait pour les tests."}, "tags": ["lighthouse", "original"], "creator": "cof tests",
        "nickname": "Sol", "character_version": "2.1", "source": ["https://example.invalid/ysolde"], "creation_date": 1700000000, "modification_date": 1710000000,
        "character_book": {"name": "Coast", "extensions": {}, "entries": [{"keys": ["lamp"], "content": "The lamp has burned for ninety years.", "extensions": {},
                                                                           "enabled": True, "insertion_order": 10, "use_regex": False, "constant": False}]},
        "extensions": {"risuai": {"utilityBot": False}},
        "assets": assets if assets is not None else [
            {"type": "icon", "uri": "embeded://assets/icon/images/main.png", "name": "main", "ext": "png"},
            {"type": "icon", "uri": "ccdefault:", "name": "alt", "ext": "png"},
            {"type": "emotion", "uri": "embeded://assets/emotion/images/happy.png", "name": "happy", "ext": "png"},
            {"type": "emotion", "uri": "__asset:assets/emotion/images/sad.webp", "name": "sad", "ext": "webp"},
            {"type": "background", "uri": "https://example.invalid/storm.png", "name": "main", "ext": "png"},
            {"type": "user_icon", "uri": "embeded://assets/user_icon/images/traveller.png", "name": "Traveller", "ext": "png"},
            {"type": "x_risu_sound", "uri": "embeded://assets/other/audio/waves.mp3", "name": "waves", "ext": "mp3"},
            {"type": "other", "uri": "embeded://assets/other/code/lamp.lua", "name": "lamp", "ext": "lua"}]}}
    card["data"].update(extra or {})
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("card.json", json.dumps(card))
        z.writestr("assets/icon/images/main.png", tiny_png())
        z.writestr("assets/emotion/images/happy.png", tiny_png((250, 220, 90)))
        z.writestr("assets/emotion/images/sad.webp", tiny_webp())
        z.writestr("assets/user_icon/images/traveller.png", tiny_png((10, 10, 10)))
        z.writestr("assets/other/audio/waves.mp3", b"ID3" + b"\x00" * 64)
        z.writestr("assets/other/code/lamp.lua", "print('never run')")
        z.writestr("x_meta/1.json", json.dumps({"type": "png"}))
    return card


def test_third_party_charx(tmp_path, monkeypatch):
    src = tmp_path / "ysolde.charx"
    card = third_party_charx(src)

    def no_network(*a, **k):
        raise AssertionError("a CHARX import never opens a connection")
    monkeypatch.setattr(socket.socket, "connect", no_network)
    imp = tmp_path / "imp"
    assert main(["import", str(src), "-o", str(imp)]) == 3                                   # faces: an age, or --no-avatar
    assert not imp.exists()
    assert main(["import", str(src), "-o", str(imp), "--age", "40"]) == 0
    m = load(imp)
    rep = Report(); validate_dir(imp, rep, recompute=False); assert rep.ok, rep.errors
    back = json.loads((imp / "elements/personality/p1/card.json").read_text("utf-8"))
    want = {k: v for k, v in card["data"].items() if k != "assets"}
    assert back["spec"] == "chara_card_v3" and back["data"] == want                         # every V3 field as the card import keeps them
    assert m["name"] == "Ysolde Varnak" and m["nickname"] == "Sol" and m["metadata"]["dc:creator"] == ["cof tests"]
    f1 = m["elements"]["appearance"]["variants"]["f1"]
    A = {a["id"]: a for a in m["assets"]}
    assert f1["kind"] == "face" and f1["age"] == {"value": 40, "unit": "years", "basis": "declared"} and f1["images"][0] == "a-face-f1-front"
    assert A["a-face-f1-front"]["path"] == "elements/appearance/f1/head.front.png" and (imp / A["a-face-f1-front"]["path"]).read_bytes() == tiny_png()
    expr = {A[i]["emotion"]: A[i] for i in f1["images"] if A[i]["role"] == "expression"}
    assert set(expr) == {"happy", "sad"} and expr["sad"]["mediaType"] == "image/webp"
    assert m["presets"]["default"]["primary_image"] == "a-face-f1-front"
    ext = {(e["type"], e["name"]): e for e in m["extensions"]["charx"]["assets"]}
    assert ext[("background", "main")]["uri"] == "https://example.invalid/storm.png" and "cof" not in ext[("background", "main")]
    assert ext[("user_icon", "Traveller")]["cof"] == "extensions/charx/assets/user_icon/images/traveller.png"
    assert (imp / ext[("x_risu_sound", "waves")]["cof"]).read_bytes().startswith(b"ID3")
    assert ("other", "lamp") not in ext and not list(imp.rglob("*.lua"))                     # code never imported
    assert not list(imp.rglob("1.json"))                                                       # app data at the root: not the character
    assert "content-unreviewed" in m["tags"]["manual"] and "import:card/charx" in m["provenance"]["source"]
    assert "environment" not in {v.get("kind") for v in m["elements"]["appearance"]["variants"].values()}


def test_third_party_charx_cli_report_and_inspect(tmp_path):
    src = tmp_path / "ysolde.charx"
    third_party_charx(src)
    r = cof("import", src, "-o", tmp_path / "imp", "--age", "40")
    assert r.returncode == 0, r.stdout + r.stderr
    assert "remote URI never fetched" in r.stdout and "ccdefault:" in r.stdout and "code or markup (.lua) never imported" in r.stdout
    r = cof("import", src, "--inspect")
    assert r.returncode == 0 and "· charx ·" in r.stdout and "## entry card.json" in r.stdout and "data.assets (type, URI scheme: count)" in r.stdout
    assert "icon, embeded:// 1" in r.stdout and "background, https:// 1" in r.stdout and "PNG without a character card" in r.stdout
    for secret in ("Ysolde", "lighthouse", "storm.png", "traveller", "Traveller", "example.invalid"):
        assert secret not in r.stdout, secret                                                   # values and names redacted


def test_hostile_charx_refused(tmp_path, monkeypatch):
    def write(name, members):
        p = tmp_path / name
        with zipfile.ZipFile(p, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("card.json", json.dumps({"spec": "chara_card_v3", "spec_version": "3.0", "data": {"name": "Hostile", "assets": []}}))
            for n, b in members:
                z.writestr(zipfile.ZipInfo(n), b)
        return p
    trav = write("trav.charx", [("../../evil.png", tiny_png())])
    r = cof("import", trav, "-o", tmp_path / "t")
    assert r.returncode == 1 and "unsafe path" in r.stderr and "Nothing written" in r.stderr and not (tmp_path / "t").exists()
    assert not (tmp_path.parent / "evil.png").exists()
    p = tmp_path / "bomb.charx"                                                                 # 20 MB of zeros in a few KB
    with zipfile.ZipFile(p, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("card.json", json.dumps({"spec": "chara_card_v3", "data": {"name": "Bomb"}}))
        z.writestr("assets/icon/images/main.png", b"\x00" * (20 * 2**20))
    r = cof("import", p, "-o", tmp_path / "b")
    assert r.returncode == 1 and "too compressed" in r.stderr and not (tmp_path / "b").exists()
    huge = write("huge.charx", [("assets/other/other/blob.bin", bytes(range(256)) * 64)])      # a member above the limit (lowered for the test)
    monkeypatch.setattr(PI, "MAX_ZIP_ENTRY", 4096)
    assert main(["import", str(huge), "-o", str(tmp_path / "h")]) == 1 and not (tmp_path / "h").exists()
    monkeypatch.setattr(PI, "MAX_ZIP_ENTRIES", 3)                                               # too many members: the archive limit
    many = write("many.charx", [(f"assets/other/other/{i}.bin", b"x") for i in range(5)])
    assert main(["import", str(many), "-o", str(tmp_path / "n")]) == 1 and not (tmp_path / "n").exists()


def test_charx_with_a_conversation_in_the_card_and_a_minor_age(tmp_path):
    """A conversation inside the card never stays (as for a PNG card); intimate images exported on request do not come back
    under a minor age (hard rule 1)."""
    src = tmp_path / "c.charx"
    third_party_charx(src, extra={"extensions": {"chat_history": [{"role": "user", "content": "hello"}]}},
                      assets=[{"type": "icon", "uri": "embeded://assets/icon/images/main.png", "name": "main", "ext": "png"}])
    imp = tmp_path / "imp"
    r = cof("import", src, "-o", imp, "--age", "30")
    assert r.returncode == 0 and "chat_history" in r.stdout, r.stdout + r.stderr
    assert "chat_history" not in (imp / "elements/personality/p1/card.json").read_text("utf-8")
    with zipfile.ZipFile(src, "a") as z:
        z.writestr("x_cof.json", json.dumps({"cof": "1.2", "intimate_images": ["assets/icon/images/main.png"]}))
    r = cof("import", src, "-o", tmp_path / "minor", "--age", "15")
    assert r.returncode == 2 and "hard rule 1" in r.stderr and not (tmp_path / "minor").exists()
