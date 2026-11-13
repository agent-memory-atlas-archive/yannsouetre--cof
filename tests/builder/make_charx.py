#!/usr/bin/env python3
"""Hand-made Character Card V3 containers (.charx) for tests/builder/charx_test.js — a "third-party" card, not written by COF.
Usage: python tests/builder/make_charx.py <out-dir>
Writes:
  maren.charx     card.json (V3, character_book with 2 entries) + an icon, two emotions, a background; a remote icon (never
                  fetched), `ccdefault:`, a user_icon (not read), a missing emotion, an asset URI and a zip member that
                  climb out of the archive (`../`);
  maren-icon.charx  the same card with its icon only (fits the simple mode);
  nocard.charx    no card.json at the root;
  bomb.charx      card.json + 5 000 empty members (over the member limit);
  badjson.charx   card.json that is not JSON;
  amp.charx       one 1 MB member named by the icon and by 120 emotions (imported once per role, BC-08);
  twobig.charx    two distinct 1 MB images (the total image bytes cap, lowered by the test).
Stdlib only (PNG written by hand); a fictional character (no real person, no franchise)."""
import json
import random
import struct
import sys
import zipfile
import zlib
from pathlib import Path


def png(w: int, h: int, rgb: tuple[int, int, int]) -> bytes:
    def chunk(t: bytes, d: bytes) -> bytes:
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def card(assets: list) -> dict:
    return {"spec": "chara_card_v3", "spec_version": "3.0", "data": {
        "name": "Maren Holt", "description": "A ferry pilot on a cold northern strait, forty-one, steady hands, few words.",
        "personality": "Patient, dry humour, distrusts hurry.", "scenario": "The last crossing of the evening.",
        "first_mes": "Tide's turning. Sit down, hold on.", "mes_example": "", "creator_notes": "Hand-made test card.",
        "system_prompt": "", "post_history_instructions": "", "alternate_greetings": [], "tags": ["test"], "creator": "tests",
        "character_version": "1.0", "extensions": {}, "group_only_greetings": [],
        "character_book": {"name": "Strait lore", "extensions": {}, "entries": [
            {"keys": ["ferry", "Aster"], "content": "The ferry is called the Aster; Maren has piloted it for twelve years.", "enabled": True, "insertion_order": 0, "id": 1, "extensions": {}},
            {"keys": ["lighthouse"], "content": "The lighthouse on the north cape has been dark since the storm.", "enabled": True, "insertion_order": 10, "id": 2, "extensions": {}}]},
        "assets": assets}}


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    icon, joy, sad, bg = png(64, 64, (180, 120, 90)), png(64, 64, (230, 200, 60)), png(64, 64, (70, 90, 160)), png(96, 54, (40, 90, 110))
    full = [
        {"type": "icon", "uri": "embeded://assets/icon/images/main.png", "name": "main", "ext": "png"},
        {"type": "icon", "uri": "https://example.invalid/cards/maren-alt.png", "name": "alt", "ext": "png"},
        {"type": "icon", "uri": "ccdefault:", "name": "default", "ext": "png"},
        {"type": "emotion", "uri": "embeded://assets/emotion/images/joy.png", "name": "joy", "ext": "png"},
        {"type": "emotion", "uri": "embeded://assets/emotion/images/sadness.png", "name": "sadness", "ext": "png"},
        {"type": "emotion", "uri": "embeded://assets/emotion/images/missing.png", "name": "missing", "ext": "png"},
        {"type": "emotion", "uri": "embeded://../evil.png", "name": "evil", "ext": "png"},
        {"type": "background", "uri": "embeded://assets/background/images/strait.png", "name": "the strait at dusk", "ext": "png"},
        {"type": "user_icon", "uri": "embeded://assets/other/images/user.png", "name": "user", "ext": "png"},
    ]
    with zipfile.ZipFile(out / "maren.charx", "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("card.json", json.dumps(card(full), indent=2))
        z.writestr("assets/icon/images/main.png", icon)
        z.writestr("assets/emotion/images/joy.png", joy)
        z.writestr("assets/emotion/images/sadness.png", sad)
        z.writestr("assets/background/images/strait.png", bg)
        z.writestr("assets/other/images/user.png", icon)
        z.writestr(zipfile.ZipInfo("../evil.png"), icon)
    with zipfile.ZipFile(out / "maren-icon.charx", "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("card.json", json.dumps(card(full[:1])))
        z.writestr("assets/icon/images/main.png", icon)
    with zipfile.ZipFile(out / "nocard.charx", "w") as z:
        z.writestr("assets/icon/images/main.png", icon)
    with zipfile.ZipFile(out / "bomb.charx", "w") as z:
        z.writestr("card.json", json.dumps(card([])))
        for i in range(5000):
            z.writestr(f"assets/other/x{i}.bin", b"")
    with zipfile.ZipFile(out / "badjson.charx", "w") as z:
        z.writestr("card.json", "{not json")
    # review of 13 Nov. (BC-08): one incompressible 1 MB member named by the icon and 120 emotions; two distinct 1 MB images
    rnd = random.Random(13)
    big = lambda: b"\x89PNG\r\n\x1a\n" + rnd.randbytes(2**20)
    b1, b2 = big(), big()
    with zipfile.ZipFile(out / "amp.charx", "w", zipfile.ZIP_STORED) as z:
        z.writestr("card.json", json.dumps(card([{"type": "icon", "uri": "embeded://b.png", "name": "main", "ext": "png"}] + [{"type": "emotion", "uri": "embeded://b.png", "name": f"e{i}", "ext": "png"} for i in range(120)])))
        z.writestr("b.png", b1)
    with zipfile.ZipFile(out / "twobig.charx", "w", zipfile.ZIP_STORED) as z:
        z.writestr("card.json", json.dumps(card([{"type": "icon", "uri": "embeded://a.png", "name": "main", "ext": "png"}, {"type": "emotion", "uri": "embeded://c.png", "name": "joy", "ext": "png"}])))
        z.writestr("a.png", b1)
        z.writestr("c.png", b2)
    print("written:", ", ".join(sorted(p.name for p in out.glob("*.charx"))))


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "."))
