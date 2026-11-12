"""Converters: PNG character cards (chara / ccv3 tEXt chunks) ⇄ COF directory, SOUL.md / IDENTITY.md export."""
from __future__ import annotations

import base64
import copy
import json
import re
import struct
import zlib
from datetime import datetime, timezone
from pathlib import Path

from .container import copy_rel, safe_rel

PNG_SIG = b"\x89PNG\r\n\x1a\n"


# ---------- PNG chunk helpers ----------

def png_chunks(data: bytes):
    if not data.startswith(PNG_SIG):
        raise ValueError("not a PNG")
    pos = 8
    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        yield ctype, body
        if ctype == b"IEND":
            break


def png_build(chunks) -> bytes:
    out = bytearray(PNG_SIG)
    for ctype, body in chunks:
        out += struct.pack(">I", len(body)) + ctype + body + struct.pack(">I", zlib.crc32(ctype + body) & 0xFFFFFFFF)
    return bytes(out)


def read_card_from_png(data: bytes) -> dict:
    """Return the richest card found: ccv3 first, else chara (V2/V1)."""
    found = {}
    for ctype, body in png_chunks(data):
        if ctype == b"tEXt" and b"\x00" in body:
            key, _, val = body.partition(b"\x00")
            k = key.decode("latin-1")
            if k in ("chara", "ccv3"):
                try:
                    found[k] = json.loads(base64.b64decode(val).decode("utf-8"))
                except Exception:
                    pass
    if "ccv3" in found:
        return found["ccv3"]
    if "chara" in found:
        card = found["chara"]
        if "spec" not in card:  # V1 flat → wrap as V2
            card = {"spec": "chara_card_v2", "spec_version": "2.0", "data": card}
        return card
    raise ValueError("no character card ('chara'/'ccv3' chunks) in this PNG")


def write_card_to_png(png: bytes, card: dict) -> bytes:
    """Embed both 'ccv3' (V3) and 'chara' (V2 downgrade) chunks, replacing existing ones."""
    v3 = {**card, "spec": "chara_card_v3", "spec_version": "3.0"}
    v2 = {"spec": "chara_card_v2", "spec_version": "2.0", "data": {k: v for k, v in card.get("data", {}).items()
          if k not in ("assets", "nickname", "creator_notes_multilingual", "source", "group_only_greetings",
                       "creation_date", "modification_date")}}
    chunks = [(t, b) for t, b in png_chunks(png) if not (t == b"tEXt" and (b.startswith(b"chara\x00") or b.startswith(b"ccv3\x00")))]
    iend = chunks.pop()  # IEND
    for key, obj in (("chara", v2), ("ccv3", v3)):
        body = key.encode() + b"\x00" + base64.b64encode(json.dumps(obj, ensure_ascii=False).encode("utf-8"))
        chunks.append((b"tEXt", body))
    chunks.append(iend)
    return png_build(chunks)


# ---------- description text embedded in an image (no card) ----------

def write_text_to_png(png: bytes, text: str, keyword: str = "Description") -> bytes:
    """Embed a UTF-8 text as a PNG iTXt chunk (standard keyword 'Description'), replacing an existing one."""
    chunks = []
    for t, b in png_chunks(png):
        if t == b"iTXt" and b.split(b"\x00", 1)[0].decode("latin1") == keyword:
            continue
        chunks.append((t, b))
    iend = chunks.pop()
    body = keyword.encode("latin1") + b"\x00" + b"\x00\x00" + b"\x00" + b"\x00" + text.encode("utf-8")   # compression flag 0, method 0, no language, no translated keyword
    chunks.append((b"iTXt", body)); chunks.append(iend)
    return png_build(chunks)


def _exif_texts(ex: bytes) -> dict:
    out = {}
    if len(ex) < 8:
        return out
    le = ex[:2] == b"II"; fmt = "<" if le else ">"
    u16 = lambda o: struct.unpack(fmt + "H", ex[o:o + 2])[0]; u32 = lambda o: struct.unpack(fmt + "I", ex[o:o + 4])[0]
    SZ = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8}

    def ifd(off, depth=0):
        if depth > 3 or off + 2 > len(ex):
            return
        for k in range(u16(off)):
            e = off + 2 + 12 * k
            if e + 12 > len(ex):
                break
            tag, typ, cnt = u16(e), u16(e + 2), u32(e + 4); sz = SZ.get(typ, 1) * cnt
            vo = e + 8 if sz <= 4 else u32(e + 8); val = ex[vo:vo + sz]
            if tag == 0x8769:
                ifd(u32(e + 8), depth + 1)
            elif tag == 0x010E:
                out["ImageDescription"] = val.rstrip(b"\x00").decode("utf-8", "replace")
            elif tag == 0x9286:
                h = val[:8]
                out["UserComment"] = (val[8:].decode("utf-16-le" if le else "utf-16-be", "replace") if h.startswith(b"UNICODE") else (val[8:] if h.startswith((b"ASCII", b"JIS")) else val).decode("utf-8", "replace")).rstrip("\x00")
            elif tag == 0x9C9C:
                out["XPComment"] = val.decode("utf-16-le", "replace").rstrip("\x00")
    try:
        ifd(u32(4))
    except Exception:
        pass
    return out


def _xmp_description(xml: str) -> str:
    m = re.search(r"<dc:description>[\s\S]*?<rdf:li[^>]*>([\s\S]*?)</rdf:li>", xml) or re.search(r'dc:description="([^"]*)"', xml)
    return (m.group(1) if m else "").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").replace("&quot;", '"').strip()


def read_text_from_image(data: bytes) -> dict | None:
    """Longest descriptive text found in a PNG (iTXt/tEXt/zTXt Description|Comment, XMP, EXIF incl. 'Raw profile type') or JPEG (EXIF, XMP, COM)."""
    cands = []
    push = lambda source, text: cands.append({"source": source, "text": text.strip()}) if text and len(text.strip()) >= 20 else None
    if data.startswith(PNG_SIG):
        for t, b in png_chunks(data):
            try:
                if t == b"tEXt":
                    k, v = b.split(b"\x00", 1); key = k.decode("latin1")
                    if key.lower() in ("description", "comment", "cof:description"):
                        push("PNG tEXt " + key, v.decode("latin1"))
                    elif key == "XML:com.adobe.xmp":
                        push("PNG XMP", _xmp_description(v.decode("utf-8", "replace")))
                elif t == b"iTXt":
                    k, rest = b.split(b"\x00", 1); key = k.decode("latin1"); cf = rest[0]; rest = rest[2:]
                    _lang, rest = rest.split(b"\x00", 1); _tk, txt = rest.split(b"\x00", 1)
                    if cf:
                        txt = zlib.decompress(txt)
                    if key.lower() in ("description", "comment", "cof:description"):
                        push("PNG iTXt " + key, txt.decode("utf-8", "replace"))
                    elif key == "XML:com.adobe.xmp":
                        push("PNG XMP", _xmp_description(txt.decode("utf-8", "replace")))
                elif t == b"zTXt":
                    k, rest = b.split(b"\x00", 1); key = k.decode("latin1"); txt = zlib.decompress(rest[1:]).decode("latin1")
                    if key.lower() in ("description", "comment"):
                        push("PNG zTXt " + key, txt)
                    elif re.match(r"Raw profile type (APP1|exif)$", key, re.I):
                        hexs = "".join(txt.split("\n")[3:]).replace(" ", ""); ex = bytes.fromhex(hexs)
                        for kk, vv in _exif_texts(ex[6:] if ex.startswith(b"Exif") else ex).items():
                            push("EXIF " + kk, vv)
                    elif re.match(r"Raw profile type xmp$", key, re.I):
                        push("PNG XMP", _xmp_description(bytes.fromhex("".join(txt.split("\n")[3:]).replace(" ", "")).decode("utf-8", "replace")))
                elif t == b"eXIf":
                    for kk, vv in _exif_texts(b).items():
                        push("EXIF " + kk, vv)
            except Exception:
                continue
    elif data[:2] == b"\xff\xd8":
        p = 2
        while p + 4 < len(data) and data[p] == 0xFF:
            marker = data[p + 1]
            if marker in (0xDA, 0xD9):
                break
            ln = struct.unpack(">H", data[p + 2:p + 4])[0]; seg = data[p + 4:p + 2 + ln]
            if marker == 0xE1:
                if seg.startswith(b"Exif\x00\x00"):
                    for kk, vv in _exif_texts(seg[6:]).items():
                        push("EXIF " + kk, vv)
                elif seg.startswith(b"http://ns.adobe.com/xap/1.0/"):
                    push("JPEG XMP", _xmp_description(seg[29:].decode("utf-8", "replace")))
            elif marker == 0xFE:
                push("JPEG COM", seg.decode("utf-8", "replace"))
            p += 2 + ln
    cands.sort(key=lambda c: -len(c["text"]))
    return cands[0] if cands else None


# ---------- card → COF directory ----------

def _slug(s: str) -> str:
    s = re.sub(r"[^A-Za-z0-9._-]+", "-", s).strip("-")
    return s or "character"


def ulid_like() -> str:
    """26-char Crockford base32 ULID (time + randomness)."""
    import os, time
    alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    t = int(time.time() * 1000)
    out = ""
    for _ in range(10):
        out = alphabet[t & 31] + out
        t >>= 5
    rnd = int.from_bytes(os.urandom(10), "big")
    tail = ""
    for _ in range(16):
        tail = alphabet[rnd & 31] + tail
        rnd >>= 5
    return out + tail


def default_permissions() -> dict:
    return {"avatarPermission": "onlyAuthor", "commercialUsage": "personalNonProfit", "modification": "prohibited",
            "allowRedistribution": False, "creditNotation": "required",
            "allowExcessivelyViolentUsage": False, "allowSexualUsage": False, "allowPoliticalOrReligiousUsage": False,
            "allowAntisocialOrHateUsage": False, "allowVoiceCloning": False, "allowTraining": "none",
            "allowImpersonationOfRealPerson": False, "aiDisclosure": True}


# What a card exporter may embed in data.extensions that is not part of the character: a user's whole conversation
# (PersonaText's `chat_history`, [{role, content, timestamp}]) and a base64 copy of the avatar (`avatar_data_url`, up to
# ~3 MB). Never copied into a .cof: a user's personal data does not travel without being asked (RFC 0002 § 5).
CARD_PAYLOADS = ("chat_history", "avatar_data_url")


def strip_card_payloads(card: dict) -> list[str]:
    """Removes, in place, the CARD_PAYLOADS keys from the card's data.extensions; returns the keys it removed (in the
    order of CARD_PAYLOADS). Nothing else is done with them: turning a conversation into personal memories is the job
    of a dedicated import, never a side effect of importing a card."""
    data = card.get("data") if isinstance(card, dict) else None
    ext = data.get("extensions") if isinstance(data, dict) else None
    if not isinstance(ext, dict):
        return []
    removed = [k for k in CARD_PAYLOADS if k in ext]
    for k in removed:
        del ext[k]
    return removed


def card_to_cof_dir(card: dict, dest: Path, *, png: bytes | None = None, age: int | None = None,
                    fictional: bool = True, language: str = "en", removed: list | None = None) -> Path:
    """Character Card (V2/V3) → v0.3 directory: elements.personality.p1 (+ face.f1 from the PNG) + preset 'default'.
    The card is copied without its CARD_PAYLOADS (strip_card_payloads, on a copy: the caller's dict is untouched); the
    keys left out are appended to `removed` when given, for the caller to say so."""
    card = copy.deepcopy(card)
    gone = strip_card_payloads(card)
    if removed is not None:
        removed.extend(gone)
    data = card.get("data", {})
    dest.mkdir(parents=True, exist_ok=True)
    pdir = dest / "elements" / "personality" / "p1"
    pdir.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    v3 = {**card, "spec": "chara_card_v3", "spec_version": "3.0"}
    v3.setdefault("data", {}).setdefault("extensions", {})
    g = v3["data"].get("group_only_greetings")               # a V2 card relabelled V3: the one V3 field the spec says MUST be present (SPEC_V3 § group_only_greetings)
    v3["data"]["group_only_greetings"] = [x for x in g if isinstance(x, str)] if isinstance(g, list) else []
    (pdir / "card.json").write_text(json.dumps(v3, ensure_ascii=False, indent=2) + "\n", "utf-8")

    elements = {"personality": {"variants": {"p1": {"kind": "card", "label": data.get("name") or "Personality", "language": language, "card": "elements/personality/p1/card.json"}}}}
    slots = {"personality": ["p1"]}
    assets = []
    if png:
        fdir = dest / "elements" / "appearance" / "f1"
        fdir.mkdir(parents=True, exist_ok=True)
        (fdir / "head.front.png").write_bytes(png)
        assets.append({"id": "a-face-f1-front", "path": "elements/appearance/f1/head.front.png", "role": "view", "subject": "head", "angle": "front",
                       "framing": "head", "mediaType": "image/png", "bytes": 0, "sha256": "0" * 64, "license": "LicenseRef-Unknown"})
        fv = {"kind": "face", "label": "Face (card thumbnail)", "images": ["a-face-f1-front"]}
        if age is not None:
            fv["age"] = {"value": age, "unit": "years", "basis": "declared"}      # v0.5: age is carried by the representation
        elements["appearance"] = {"variants": {"f1": fv}}
        slots["appearance"] = ["f1"]

    manual = [re.sub(r"[^a-z0-9-]", "-", t.lower()).strip("-") for t in (data.get("tags") or []) if isinstance(t, str)]
    manifest = {
        "cof": "1.0", "id": ulid_like(),
        "name": data.get("name") or "Unnamed", "nickname": data.get("nickname") or "",
        "languages": [language], "summary": (data.get("description") or "")[:300], "fictional": fictional,
        "morphology": {"class": "human", "species": "human"},
        "tags": {"auto": ["humanoid", "imported-ccv3"], "manual": [t for t in manual if t][:30], "content": ["none"],
                 "ip": {"original": True, "franchise": None, "based_on": None}},
        "elements": elements,
        "presets": {"default": {"label": "Default", "slots": slots, **({"age_override": {"value": age, "unit": "years", "basis": "declared"}} if age is not None else {})}},
        "default_preset": "default",
        "priorities": {"visual": ["identity_weights", "images", "avatar", "descriptive"], "voice": ["samples", "described"]},
        "mapping_vocabularies": {}, "assets": assets,
        "size_class": "lite", "container": {"aligned": 0, "executableContent": "none"},
        "rights": {"permissions": default_permissions(), "consent": None},
        "provenance": {"created": now, "modified": now, "generator": "cof-cli", "source": list(data.get("source") or []), "c2pa": None, "signatures": []},
        "metadata": {"@context": {"dc": "http://purl.org/dc/elements/1.1/"}, "dc:creator": [data.get("creator") or ""]},
        "extensions": {},
    }
    (dest / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return dest


# ---------- COF directory → SOUL.md / IDENTITY.md ----------

def export_soul(src: Path, preset: str | None = None, keep_personal: bool = False, keep_dangerous: bool = False) -> tuple[str, str]:
    """SOUL.md and IDENTITY.md of one preset. With a `psyche` category (1.2, RFC 0004 § 3 quinquies) SOUL.md carries a
    "Who she is" section rendered from the nodes the preset holds — personal nodes left out unless `keep_personal`,
    `dangerous` ones unless `keep_dangerous` — and the 1.0 lists (goals, fears, values, behaviours) are then left out of
    the sheet: a reader that finds both prefers the nodes (§ 3 quater)."""
    from .model import asset_index, default_preset_id, effective_permissions, first, preset_identity, preset_primary_image, resolved
    manifest = json.loads((src / "manifest.json").read_text("utf-8"))
    pid = preset or default_preset_id(manifest)
    from .model import preset_owner
    def preset_identity_id(m, q):
        return preset_owner(m, q) or m.get("default_identity") or next(iter(m.get("identities") or {}), None)
    r = resolved(manifest, pid)
    from .cast import identity_view
    ident = identity_view(manifest, pid) or preset_identity(manifest, pid) or {}
    name = ident.get("name") or manifest.get("name")
    p = first(r, "personality") or {}
    data = json.loads((src / p["card"]).read_text("utf-8")).get("data", {}) if p.get("card") else {}
    psyche = json.loads((src / p["psyche"]).read_text("utf-8")) if p.get("psyche") and (src / p["psyche"]).is_file() else {}
    A = asset_index(manifest)
    from .psyche import load_nodes as load_psyche, soul_section as psyche_section
    from .memories import load_nodes as load_memories
    who, _ = psyche_section(manifest, load_psyche(src, manifest), pid, keep_personal, keep_dangerous, memory_nodes=load_memories(src, manifest))

    lines = [f"# SOUL.md — {name}", ""]
    if p.get("kind") == "description" and (p.get("text") or "").strip():
        lines += ["## Persona", p["text"].strip(), ""]
    if data.get("personality"):
        lines += ["## Voice & stance", data["personality"].strip(), ""]
    beh = (data.get("extensions", {}).get("cof", {}) or {}).get("behavior")
    if beh and not who:
        lines += ["## Habits", *[f"- {b}" for b in beh], ""]
    if psyche.get("values") and not who:
        lines += ["## Values", *[f"- {v}" for v in psyche["values"]], ""]
    if psyche.get("goals") and not who:
        lines += ["## Goals", *[f"- {g.get('text')}" for g in psyche["goals"]], ""]
    if psyche.get("fears") and not who:
        lines += ["## Fears", *[f"- {f.get('text')}" for f in psyche["fears"]], ""]
    from .cast import identity_lines, psyche_lines
    lang = (manifest.get("languages") or ["en"])[0]
    pl = psyche_lines(psyche, p.get("language") or lang)
    if pl:
        lines += ["## Archetype & role", *[f"- {x}" for x in pl], ""]
    il = identity_lines(manifest, preset_identity_id(manifest, pid), pid, p.get("language") or lang)
    rel = [x for x in il if x.startswith("Relations")]
    if rel:
        lines += ["## Relations", *[f"- {x}" for x in rel[0].split(": ", 1)[1].split(" · ")], ""]
    if who:                                                   # the psyche, after the sheet (the voice), before the opening line and the boundaries
        lines += [who.rstrip(), ""]
    from .cast import preset_prompts, text_in
    pr = preset_prompts(manifest, pid)
    if pr.get("greeting"):
        lines += ["## Opening line", text_in(pr["greeting"], p.get("language") or lang).strip(), ""]
    if pr.get("scene"):
        lines += ["## Default scene (for image and video generators)", text_in(pr["scene"], p.get("language") or lang).strip(), ""]
    if data.get("system_prompt"):
        lines += ["## Boundaries", data["system_prompt"].strip(), ""]
    perms = effective_permissions(manifest, pid)
    if perms.get("aiDisclosure", True):
        lines += ["## Disclosure", "I am a synthetic character. I say so when asked.", ""]
    soul = "\n".join(lines)[:20000]

    pim = A.get(preset_primary_image(manifest, pid) or "") or {}
    avatar = pim.get("path") or manifest.get("thumbnail") or next((A[i]["path"] for i in (first(r, "appearance", "face") or {}).get("images", []) if i in A and A[i].get("subject") == "head"), "")
    identity = "\n".join([
        f"- Name: {name}",
        *[f"- {x}" for x in il if not x.startswith("Relations")],
        f"- Creature: {(ident.get('morphology') or manifest.get('morphology') or {}).get('species') or 'human'}",
        f"- Vibe: {(ident.get('summary') or manifest.get('summary') or '').strip()}",
        f"- Emoji: {manifest.get('extensions', {}).get('emoji', '🙂')}",
        f"- Avatar: {avatar}",
        "",
    ])
    return soul, identity


def _accessory_link(manifest: dict, ln: dict) -> str | None:
    """The target of a 1.1 memory link to an `accessory` variant (`about` → appearance/x1), else None."""
    from .model import resolve_variant
    cat, _, vid = str((ln or {}).get("to", "")).partition("/")
    return f"{cat}/{vid}" if cat and cat != "memories" and (resolve_variant(manifest, cat, vid) or {}).get("kind") == "accessory" else None


def memory_objects(manifest: dict, node: dict, lang: str) -> list[str]:
    """The objects of a memory as short names (RFC 0005 § 2.2): each `what` entry's label, else the label of the element
    its `item` names; a 1.1 link to an accessory variant is read as an object too (once per element)."""
    from .memories import text_in
    from .model import resolve_variant
    out, seen = [], set()
    entries = [o for o in node.get("what") or [] if isinstance(o, dict)]
    entries += [{"item": r} for r in (_accessory_link(manifest, ln) for ln in node.get("links") or [] if isinstance(ln, dict)) if r]
    for o in entries:
        ref = o.get("item")
        if ref and not o.get("label") and ref in seen:
            continue
        seen.add(ref)
        cat, _, vid = str(ref or "").partition("/")
        name = text_in(o.get("label"), lang) or ((resolve_variant(manifest, cat, vid) or {}).get("label") if ref else "") or ref
        if name and name not in out:
            out.append(name)
    return out


def memory_section(src: Path, manifest: dict, pid: str | None, keep_personal: bool = False, keep_secrets: bool = False, stats: dict | None = None) -> tuple[str, list[tuple[str, dict, dict]], int]:
    """The "Memories" section of MEMORY.md (RFC 0002 § 6.4): canon gists in timeline order, each with its
    when-marker, disclosure and fidelity. Returns (markdown, [(vid, variant, node)] exported, personal nodes dropped).
    `disclosure: secret` nodes stay behind unless `keep_secrets` (hunt 1.2.2 CLI-02, decided B): an agent talks;
    their count goes to `stats["secret_dropped"]` when a dict is given."""
    from .memories import gist_text, load_nodes, preset_memories, text_in, timeline, when_label
    from .model import resolve_variant
    from .model import variant_owner
    nodes = load_nodes(src, manifest)
    vids = [v for v in preset_memories(manifest, pid) if v in nodes]
    if not vids:
        return "", [], 0
    dropped = 0
    secret_dropped = 0
    kept = []
    for vid in timeline(manifest, nodes, vids):
        node = nodes[vid]
        if node.get("visibility") == "personal" and not keep_personal:
            dropped += 1; continue
        if node.get("disclosure") == "secret" and not keep_secrets:
            secret_dropped += 1; continue              # a secret never leaves with an agent that talks, unless asked (CLI-02)
        kept.append((vid, resolve_variant(manifest, "memories", vid) or {}, node))
    if stats is not None:
        stats["secret_dropped"] = secret_dropped
    if not kept:
        return "", [], dropped
    lines = ["## Memories", "",
             "What the character remembers, oldest first. Markers: `secret` is never told, `guarded` only when it matters; "
             "`faded` / `fragment` memories are recalled with hesitation (RFC 0002).", ""]
    for vid, rv, node in kept:
        lang, text = gist_text(manifest, vid, node, pid)
        mark = [when_label(rv.get("kind"), node, lang) or "undated"]
        if rv.get("kind") == "period":
            mark.append("period")
        nat = [n for n in node.get("nature") or [] if n != "experienced"]
        mark += nat
        if node.get("disclosure", "open") != "open":
            mark.append(node["disclosure"])
        if node.get("fidelity", "clear") != "clear":
            mark.append(node["fidelity"])
        if node.get("origin") == "lived":
            mark.append("lived")
        if node.get("explicit"):
            mark.append("explicit: media withheld")
        if node.get("factual") is True and ((manifest.get("identities") or {}).get(variant_owner(manifest, "memories", vid) or "") or {}).get("fictional") is False:
            mark.append("factual")       # meaningful for a real person only (RFC 0002 § 4.2)
        label = rv.get("label") or vid
        lines.append(f"### {label}  ·  {' · '.join(mark)}")
        lines.append("")
        lines.append(text.strip())
        where = text_in((node.get("where") or {}).get("label"), lang)
        who = [text_in(w.get("label"), lang) for w in node.get("who") or [] if w.get("label")]
        objs = memory_objects(manifest, node, lang)
        ctx = [f"where: {where}" if where else "", f"with: {', '.join(who)}" if who else "", f"objects: {', '.join(objs)}" if objs else ""]
        links = []
        for ln in node.get("links") or []:
            if _accessory_link(manifest, ln):         # read as an object of the memory (RFC 0005 § 2.2), listed above
                continue
            tgt = str(ln.get("to", "")).partition("/")[2]
            tl = (resolve_variant(manifest, "memories", tgt) or {}).get("label") or tgt
            lab = text_in(ln.get("label"), lang)
            links.append(f"{ln.get('type')} “{tl}”" + (f" — {lab}" if lab else ""))
        if links:
            ctx.append("links: " + "; ".join(links))
        ctx = [c for c in ctx if c]
        if ctx:
            lines.append("")
            lines.append("_" + " · ".join(ctx) + "_")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n", kept, dropped


def export_agent(src: Path, out: Path, preset: str | None = None, keep_personal: bool = False, keep_dangerous: bool = False, keep_secrets: bool = False) -> dict:
    """A ready-to-use agent workspace from one preset: SOUL.md, IDENTITY.md, avatar, skills/<name>/,
    memories at the root, documents in docs/, and COF.md (rights and provenance the agent host must honour).
    With a `memories` category (1.1): MEMORY.md = the host memory file (files/memory) followed by the canon gists in
    timeline order, and memories/<id>/ holding the media of non-explicit nodes (RFC 0002 § 6.4).
    With a `psyche` category (1.2): SOUL.md gains "Who she is" from the preset's nodes; personal nodes stay behind unless
    `keep_personal`, `dangerous` nodes unless `keep_dangerous` — an agent acts (RFC 0004 § 3 septies).
    Memories of `disclosure: secret` are not written unless `keep_secrets`; with it, AGENTS.md says they are never told."""
    import shutil
    from .model import asset_index, default_preset_id, effective_permissions, preset_identity, resolved
    manifest = json.loads((src / "manifest.json").read_text("utf-8"))
    pid = preset or default_preset_id(manifest)
    out.mkdir(parents=True, exist_ok=True)
    soul, identity = export_soul(src, pid, keep_personal=keep_personal, keep_dangerous=keep_dangerous)
    A = asset_index(manifest)
    av = next((l.split(": ", 1)[1] for l in identity.splitlines() if l.startswith("- Avatar: ")), "")
    if av and (src / av).is_file():
        dst = out / ("avatar" + Path(av).suffix.lower()); shutil.copy(src / safe_rel(av), dst)
        identity = identity.replace(f"- Avatar: {av}", f"- Avatar: {dst.name}")
    (out / "SOUL.md").write_text(soul, "utf-8"); (out / "IDENTITY.md").write_text(identity, "utf-8")
    done = {"skills": [], "memories": [], "documents": []}
    for v in resolved(manifest, pid).get("files", []):
        base = f"elements/files/{v['_id']}/"
        files = [A[i] for i in v.get("files") or [] if i in A and A[i].get("path")]
        kind = v.get("kind")
        if kind == "skill":
            name = v.get("name") or v["_id"]
            entry = src / v["entry"] if v.get("entry") else None
            if entry and entry.is_file():                  # Agent Skills: the folder is named after the front-matter `name`
                import re as _re
                mm = _re.search(r"^name:\s*([A-Za-z0-9._-]+)\s*$", entry.read_text("utf-8", errors="replace"), _re.M)
                if mm:
                    name = mm.group(1)
            if not re.fullmatch(r"[A-Za-z0-9._-]+", name) or name in (".", ".."):     # the folder name comes from the file: never a path
                raise ValueError(f"files.{v['_id']}: skill name {name!r} is not a plain folder name")
            root = out / "skills" / name
            for a in files:
                rel = a["path"][len(base):] if a["path"].startswith(base) else Path(a["path"]).name
                copy_rel(src, a["path"], root, rel)
            done["skills"].append(name)
        else:
            dest = out if kind == "memory" else out / "docs"
            for a in files:
                dest.mkdir(parents=True, exist_ok=True); shutil.copy(src / safe_rel(a["path"]), dest / Path(a["path"]).name)
                done["memories" if kind == "memory" else "documents"].append(Path(a["path"]).name)
    # memories category (1.1): MEMORY.md = host memory file (if any) + the canon gists; media of non-explicit nodes
    mst: dict = {}
    section, kept, dropped = memory_section(src, manifest, pid, keep_personal, keep_secrets, mst)
    done["memory_nodes"], done["personal_dropped"] = len(kept), dropped
    done["secret_dropped"] = mst.get("secret_dropped", 0)
    done["secret_kept"] = sum(1 for _, _, n in kept if n.get("disclosure") == "secret")
    from .psyche import load_nodes as load_psyche, select_nodes
    psy_kept, pst = select_nodes(manifest, load_psyche(src, manifest), pid, keep_personal, keep_dangerous)
    done["psyche_nodes"] = len(psy_kept); done["psyche_personal_dropped"] = pst["personal_dropped"]; done["dangerous_dropped"] = pst["dangerous_dropped"]
    if section:
        from .memories import media_assets
        host = out / "MEMORY.md"
        head = host.read_text("utf-8").rstrip() + "\n\n" if host.is_file() else f"# MEMORY.md — {(preset_identity(manifest, pid) or {}).get('name') or manifest.get('name')}\n\n"
        host.write_text(head + section, "utf-8")
        if "MEMORY.md" not in done["memories"]:
            done["memories"].append("MEMORY.md")
        from .memories import shows_other_real_person
        from .model import preset_owner
        owner_ = preset_owner(manifest, pid)
        from .memories import load_nodes as load_memories, media_source
        from .model import resolve_variant
        all_nodes = load_memories(src, manifest)
        for vid, rv, node in kept:
            if node.get("explicit") or rv.get("nudity") is True:      # a 1.0 nudity flag without `explicit` is nude media too (hunt H1-15)
                continue
            msrc = media_source(manifest, vid)
            if msrc and msrc != vid and not keep_personal and (all_nodes.get(msrc) or {}).get("visibility") == "personal":
                done.setdefault("media_withheld", []).append(vid)        # borrowed from a personal memory: the user's file stays home (hunt H1-09)
                continue
            if msrc and msrc != vid and ((all_nodes.get(msrc) or {}).get("explicit") or (resolve_variant(manifest, "memories", msrc) or {}).get("nudity") is True):
                continue
            if shows_other_real_person(manifest, vid, node, {owner_} if owner_ else set()):      # § 4.5 guard: another real person's likeness never leaves with one character
                done.setdefault("media_withheld", []).append(vid)
                continue
            for a in media_assets(manifest, vid):
                if a.get("path") and (src / a["path"]).is_file():
                    d_ = out / "memories" / safe_rel(vid); d_.mkdir(parents=True, exist_ok=True)
                    shutil.copy(src / safe_rel(a["path"]), d_ / Path(a["path"]).name)
    perms = effective_permissions(manifest, pid)
    ident = preset_identity(manifest, pid) or {}
    note = [f"# COF.md — {ident.get('name') or manifest.get('name')} (preset `{pid}`)", "",
            f"Exported from `{manifest.get('id')}` ({manifest.get('cof')}). The host MUST honour these permissions:", ""]
    note += [f"- `{k}`: {json.dumps(v)}" for k, v in sorted(perms.items())]
    if manifest.get("container", {}).get("executableContent") == "scripts":
        note += ["", "Skills may contain scripts: never run them without the user's explicit approval."]
    (out / "COF.md").write_text("\n".join(note) + "\n", "utf-8")
    if not (out / "AGENTS.md").is_file():          # OpenClaw reads AGENTS.md every session: without it the agent has no instruction to write memory (8 Nov. 2026)
        from .agents import agents_md
        (out / "AGENTS.md").write_text(agents_md(ident.get("name") or manifest.get("name") or "the character", gender=ident.get("gender")), "utf-8")
        done["agents_md"] = True
    if keep_secrets and done["secret_kept"]:
        from .agents import SECRETS_LINE
        am = out / "AGENTS.md"
        txt = am.read_text("utf-8") if am.is_file() else ""
        if SECRETS_LINE not in txt:
            am.write_text(txt.rstrip("\n") + "\n\n" + SECRETS_LINE + "\n", "utf-8")
    return done


# ---------- COF preset → Character Card V3 (export --format card / png / charx) ----------

PSYCHE_IN_CARD_FIELD = "personality"     # the « Who she is » text goes after the card's own personality, never in place of it (RFC 0004 § 3 octies; same field as `cof psyche text --into-card`)


def _rights_line(manifest: dict, pid: str | None) -> str:
    """One line of text for creator_notes when the rights matter beyond the permissions (a real person, a licensed or derived
    character): the card's readers see creator_notes, never the prompt (SPEC § 5)."""
    from .model import effective_permissions, preset_identity
    ident = preset_identity(manifest, pid) or {}
    ip = (manifest.get("tags") or {}).get("ip") or {}
    real = ident.get("fictional") is False
    licensed = ip.get("original") is False or bool(ip.get("franchise")) or bool(ip.get("based_on"))
    if not (real or licensed):
        return ""
    p = effective_permissions(manifest, pid)
    bits = [f"commercial use: {p.get('commercialUsage')}", f"redistribution: {'yes' if p.get('allowRedistribution') else 'no'}",
            f"modification: {p.get('modification')}", f"credit: {p.get('creditNotation')}", f"AI training: {p.get('allowTraining')}"]
    who = []
    if real:
        who.append("a real person: impersonation " + ("allowed by consent" if p.get("allowImpersonationOfRealPerson") else "not allowed") + ", voice cloning " + ("allowed" if p.get("allowVoiceCloning") else "not allowed"))
    if licensed:
        who.append("licensed or derived character" + (f" ({ip.get('franchise')})" if ip.get("franchise") else "") + (f", based on {ip.get('based_on')}" if ip.get("based_on") else "") + ": the rights holder's terms apply")
    return "Rights (COF): " + "; ".join(who + bits) + "."


def preset_card(src: Path, manifest: dict, pid: str | None, keep_personal: bool = False, keep_dangerous: bool = False,
                keep_secrets: bool = False) -> tuple[dict, dict]:
    """The Character Card V3 of one preset, as `cof export --format card / png / charx` write it (H5-09, 1.2.3).
    The personality variant's card.json when there is one (without its CARD_PAYLOADS); a free-text personality
    (`kind: description`) or a preset with only a psyche gets a skeleton card: name, the text as `description`, the
    preset's greeting as `first_mes`. With psyche nodes, the « Who she is » section of SOUL.md (psyche.soul_section, the
    same renderer and the same purges as the agent export: personal, `dangerous` and `secret` nodes left out unless asked —
    secrets kept are marked and said never revealed —, `inappropriate` ones always for a minor preset) is appended to `data.personality` after the author's text,
    never in place of it, and never in system_prompt / post_history_instructions; `data.extensions.cof` records the node ids.
    Returns (card, info); raises ValueError when the preset has nothing to make a card from."""
    from .cast import identity_view, preset_prompts, text_in
    from .memories import load_nodes as load_memories
    from .model import ADULT, effective_permissions, first, preset_age, resolved
    from .psyche import load_nodes as load_psyche, preset_nodes, select_nodes, soul_section
    p = first(resolved(manifest, pid), "personality") or {}
    info: dict = {"payloads_removed": [], "skeleton": False, "psyche_nodes": [], "psyche_left_out": {}}
    nodes = load_psyche(src, manifest)
    age = preset_age(manifest, pid)
    minor = age is not None and age < ADULT
    if minor:                                 # conservative (H5-20 open): a card for a minor preset never carries a node its author declared inappropriate
        bad = [v for v in preset_nodes(manifest, pid) if (nodes.get(v) or {}).get("risk") == "inappropriate"]
        if bad:
            info["psyche_left_out"]["inappropriate"] = len(bad)
            nodes = {k: n for k, n in nodes.items() if k not in bad}
    memory_nodes = load_memories(src, manifest)
    who, st = soul_section(manifest, nodes, pid, keep_personal, keep_dangerous, memory_nodes=memory_nodes, keep_secrets=keep_secrets)
    ident = identity_view(manifest, pid) or {}
    lang = p.get("language") or ident.get("language") or (manifest.get("languages") or ["en"])[0] or "en"
    if p.get("card") and (src / p["card"]).is_file():
        card = json.loads((src / safe_rel(p["card"])).read_text("utf-8"))
        if not isinstance(card, dict) or not isinstance(card.get("data"), dict):
            raise ValueError(f"{p['card']}: not a character card")
        info["payloads_removed"] = strip_card_payloads(card)
    elif (p.get("kind") == "description" and (p.get("text") or "").strip()) or who:
        info["skeleton"] = True
        greeting = text_in(preset_prompts(manifest, pid).get("greeting"), lang).strip()
        creator = ((manifest.get("metadata") or {}).get("dc:creator") or [""])
        card = {"spec": "chara_card_v3", "spec_version": "3.0", "data": {
            "name": ident.get("name") or manifest.get("name") or "Unnamed",
            "description": (p.get("text") or "").strip() if p.get("kind") == "description" else (ident.get("summary") or manifest.get("summary") or "").strip(),
            "personality": "", "scenario": "", "first_mes": greeting, "mes_example": "",
            "creator_notes": "", "system_prompt": "", "post_history_instructions": "", "alternate_greetings": [],
            "tags": [t for t in ((manifest.get("tags") or {}).get("manual") or []) if isinstance(t, str)],
            "creator": creator[0] if isinstance(creator, list) and creator and isinstance(creator[0], str) else "",
            "character_version": "", "extensions": {}, "group_only_greetings": []}}
        nick = ident.get("nickname") or next(iter(ident.get("nicknames") or []), "")
        if nick:
            card["data"]["nickname"] = nick
    else:
        raise ValueError("this preset has no personality variant (card.json or free text) and no psyche node to make a card from")
    card["spec"], card["spec_version"] = "chara_card_v3", "3.0"
    data = card["data"]
    g = data.get("group_only_greetings")              # the one V3 field the spec says MUST be present
    data["group_only_greetings"] = [x for x in g if isinstance(x, str)] if isinstance(g, list) else []
    ext = data.get("extensions") if isinstance(data.get("extensions"), dict) else {}
    data["extensions"] = ext
    cof = ext.get("cof") if isinstance(ext.get("cof"), dict) else {}
    if who:
        vids, _ = select_nodes(manifest, nodes, pid, keep_personal, keep_dangerous)
        ids = [v for v in vids if keep_secrets or (nodes.get(v) or {}).get("disclosure") != "secret"]
        author = str(data.get(PSYCHE_IN_CARD_FIELD) or "").strip()
        if who.strip() not in author:                  # already appended by `cof psyche text --into-card`: not twice
            data[PSYCHE_IN_CARD_FIELD] = (author + "\n\n" + who.strip()).strip() + "\n"
        cof["psyche_rendered"] = True
        cof["psyche_nodes"] = ids
        info["psyche_nodes"] = ids
        info["psyche_text"] = who.strip()
        if st.get("secret_kept"):
            info["psyche_secret_kept"] = st["secret_kept"]
        forced = {"personal": sum(1 for v in ids if (nodes.get(v) or {}).get("visibility") == "personal"),
                  "dangerous": sum(1 for v in ids if (nodes.get(v) or {}).get("risk") == "dangerous"),
                  "secret": st.get("secret_kept", 0)}
        info["psyche_kept_on_request"] = {k: n for k, n in forced.items() if n}
    for k, n in (("personal", st.get("personal_dropped", 0)), ("dangerous", st.get("dangerous_dropped", 0)),
                 ("secret", st.get("secret", 0)), ("contradictions", st.get("contradictions_dropped", 0))):
        if n:
            info["psyche_left_out"][k] = n
    if who and info["psyche_left_out"]:
        cof["psyche_left_out"] = dict(info["psyche_left_out"])
    cof["preset"] = pid
    cof["rights"] = {"permissions": effective_permissions(manifest, pid), "fictional": ident.get("fictional") is not False,
                     **({"ip": (manifest.get("tags") or {}).get("ip")} if ((manifest.get("tags") or {}).get("ip") or {}).get("original") is False else {})}
    ext["cof"] = cof
    line = _rights_line(manifest, pid)
    if line and line not in str(data.get("creator_notes") or ""):
        data["creator_notes"] = (str(data.get("creator_notes") or "").rstrip() + "\n\n" + line).strip()
    info["minor"] = minor
    return card, info


# CHARX (Character Card V3 § CHARX): a ZIP with card.json at the root and assets under assets/{type}/{images|audio|…}/,
# referenced as `embeded://<path>` — the spec's spelling.
CHARX_EXCLUDED = ("voice", "volume3d", "motion", "posture", "identity_weights", "files")      # categories a CHARX has no place for (carried by the .cof only)


def _charx_name(s: str) -> str:
    """An ASCII file name for an asset (CHARX paths are ASCII)."""
    import unicodedata
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9._-]+", "-", s).strip("-.").lower() or "asset"


def is_intimate_image(a: dict | None, v: dict | None) -> bool:
    """An image of an intimate variant, or flagged nude (on the variant or the asset)."""
    v = v or {}
    return v.get("kind") == "intimate" or v.get("nudity") is True or (a or {}).get("nudity") is True


def _image_ok(src: Path, a: dict | None, v: dict | None, keep_intimate: bool = False) -> bool:
    """An image the CHARX may carry: a readable image file; an intimate or nude one only when asked (--keep-intimate,
    never for a minor preset: the caller refuses that before anything is written)."""
    if not a or not a.get("path") or not str(a.get("mediaType", "")).startswith("image/") or not (src / safe_rel(a["path"])).is_file():
        return False
    return keep_intimate or not is_intimate_image(a, v)


def _lorebook(src: Path, p: dict, data: dict) -> dict | None:
    """The preset's lorebook: the card's character_book, else the variant's lorebook.json (`lorebook_v3` or a bare lorebook)."""
    book = data.get("character_book")
    if not isinstance(book, dict) and p.get("lorebook") and (src / safe_rel(p["lorebook"])).is_file():
        try:
            obj = json.loads((src / safe_rel(p["lorebook"])).read_text("utf-8"))
        except ValueError:
            obj = None
        if isinstance(obj, dict):
            book = obj.get("data") if obj.get("spec") == "lorebook_v3" and isinstance(obj.get("data"), dict) else obj
    if not isinstance(book, dict):
        return None
    book = copy.deepcopy(book)
    book["entries"] = [e for e in book.get("entries") or [] if isinstance(e, dict)]
    if not isinstance(book.get("extensions"), dict):
        book["extensions"] = {}
    return book


def memory_keys(manifest: dict, node: dict, lang: str) -> list[str]:
    """Lorebook keys of a memory: its tags, its people, its place and its objects (RFC 0005), each label also cut before a
    comma (« the Saône embankment, Lyon » → « the Saône embankment »)."""
    from .memories import text_in as mtext
    from .model import resolve_variant
    raw = [str(t).replace("-", " ") for t in node.get("tags") or [] if isinstance(t, str)]
    for w in node.get("who") or []:
        if not isinstance(w, dict) or w.get("identity") == "self":
            continue
        raw.append(mtext(w.get("label"), lang) or ((manifest.get("identities") or {}).get(w.get("identity") or "") or {}).get("name") or "")
    where = node.get("where") or {}
    if isinstance(where, dict):
        env = str(where.get("environment") or "").partition("/")[2]
        raw.append(mtext(where.get("label"), lang) or ((resolve_variant(manifest, "appearance", env) or {}).get("label") if env else "") or "")
    raw += memory_objects(manifest, node, lang)
    out: list[str] = []
    for k in raw:
        for x in (k.strip(), k.split(",")[0].strip()):
            if x and x.lower() not in {o.lower() for o in out}:
                out.append(x)
    return out


_NODE_MEDIA_KEYS = ("media", "media_from", "images")      # what a node points to in the .cof that a CHARX does not carry


def _x_node(manifest: dict, vid: str, rv: dict, node: dict, what: str, lang: str) -> dict:
    """A memory or psyche node as x_cof.json carries it for the way back (`cof import` of the CHARX): the variant's kind and
    label and the node file, without its media (not in the CHARX); an object named by an element of the file (`what[].item`,
    a 1.1 link to an accessory) gets that element's label, since the element itself does not travel."""
    from .model import resolve_variant
    n = {k: copy.deepcopy(v) for k, v in node.items() if k not in _NODE_MEDIA_KEYS}
    objs = [o for o in n.get("what") or [] if isinstance(o, dict)]
    for o in objs:
        if o.get("item") and not o.get("label"):
            cat, _, v = str(o["item"]).partition("/")
            lab = (resolve_variant(manifest, cat, v) or {}).get("label")
            if lab:
                o["label"] = {lang: lab}
    for ln in node.get("links") or []:
        ref = _accessory_link(manifest, ln)
        if ref and not any(o.get("item") == ref for o in objs):
            lab = (resolve_variant(manifest, *ref.split("/", 1)) or {}).get("label")
            if lab:
                objs.append({"item": ref, "label": {lang: lab}})
    if objs:
        n["what"] = objs
    out = {"id": vid, "kind": rv.get("kind"), "label": rv.get("label") or vid, "node": n}
    if what == "psyche" and isinstance(rv.get("strength"), int):
        out["strength"] = rv["strength"]
    if what == "memories":
        if isinstance(rv.get("age"), dict):
            out["age"] = rv["age"]                   # the character's age at the time (RFC 0002 § 5)
        if rv.get("nudity") is True:
            out["nudity"] = True
    return out


def export_charx(src: Path, out: Path, preset: str | None = None, keep_personal: bool = False, keep_dangerous: bool = False, source_name: str = "",
                 keep_secrets: bool = False, keep_intimate: bool = False) -> dict:
    """A CHARX file (Character Card V3 container) from one preset: card.json (the preset's card with the psyche, as
    preset_card), data.assets (the main icon — the preset's front head view, else its primary image —, its expression
    images as `emotion` assets, its background), data.character_book (the preset's lorebook followed by one entry per
    canon memory gist) and x_cof.json (what the CHARX could not carry, and the nodes `cof import` restores on the way back).
    Left out unless asked (« permissive, but it warns »): personal memories and nodes (`keep_personal`), `dangerous` nodes
    (`keep_dangerous`), secret memories and nodes (`keep_secrets`: kept, marked, said never revealed), images of an intimate
    variant or flagged nude and explicit memories (`keep_intimate`). Hard rule 1: `keep_intimate` on a minor preset (or one
    of unknown age) raises HardRule — nothing intimate ever leaves with a minor. Returns the counts."""
    import zipfile
    from . import __version__
    from .memories import gist_text, when_label
    from .model import asset_index, default_preset_id, first, preset_age, preset_primary_image, resolve_variant, resolved
    from .psyche import load_nodes as load_psyche
    manifest = json.loads((src / "manifest.json").read_text("utf-8"))
    pid = preset or default_preset_id(manifest)
    if keep_intimate:
        why = minor_reason(manifest, pid)
        if why:
            raise HardRule(f"--keep-intimate refused: {why} — COF hard rule 1, no intimate content or nudity with a minor, whatever the flags")
    card, info = preset_card(src, manifest, pid, keep_personal, keep_dangerous, keep_secrets)
    data = card["data"]
    r = resolved(manifest, pid)
    A = asset_index(manifest)
    owner = {aid: v for v in r.get("appearance", []) for aid in v.get("images") or []}
    files: dict[str, Path] = {}
    assets: list[dict] = []
    withheld = 0
    intimate_kept = 0
    intimate_rels: list[str] = []                  # the images kept on request (--keep-intimate), for the way back (x_cof.json)

    def add(kind: str, name: str, path: str, aid: str | None = None, v: dict | None = None) -> bool:
        ext = Path(path).suffix.lower().lstrip(".") or "bin"
        rel = f"assets/{kind}/images/{_charx_name(name)}.{ext}"
        if rel in files:
            return False
        files[rel] = src / safe_rel(path)
        assets.append({"type": kind, "uri": "embeded://" + rel, "name": name, "ext": ext})
        if aid and is_intimate_image(A.get(aid), v):
            intimate_rels.append(rel)
        return True

    def take(aid: str | None, v: dict | None) -> bool:
        """The image may go: readable, and not intimate unless asked; counts what is withheld and what is kept on request."""
        nonlocal withheld, intimate_kept
        a = A.get(aid or "")
        if not _image_ok(src, a, v, keep_intimate):
            if a and _image_ok(src, a, v, True):
                withheld += 1
            return False
        if is_intimate_image(a, v):
            intimate_kept += 1
        return True

    faces = [v for v in r.get("appearance", []) if v.get("kind") in ("face", "reference-set", "character-sheet", "body")]
    icon = next((aid for v in faces for aid in v.get("images") or [] if (A.get(aid) or {}).get("subject") == "head" and (A.get(aid) or {}).get("angle") == "front"), None)
    icon = icon or preset_primary_image(manifest, pid)
    if icon and take(icon, owner.get(icon)):
        add("icon", "main", A[icon]["path"], icon, owner.get(icon))
    if not any(a["type"] == "icon" for a in assets):
        th = manifest.get("thumbnail")
        if th and pid == default_preset_id(manifest) and not icon and (src / safe_rel(th)).is_file():
            add("icon", "main", th)                    # the file's thumbnail is the default preset's picture
        else:
            assets.append({"type": "icon", "uri": "ccdefault:", "name": "main", "ext": "png"})   # V3: the host's default icon
    seen_names: set[str] = set()
    for v in r.get("appearance", []):
        for aid in v.get("images") or []:
            a = A.get(aid) or {}
            if a.get("role") != "expression":
                continue
            if not take(aid, v):
                continue
            name = str(a.get("emotion") or next(iter(a.get("labels") or []), "") or aid)
            if name in seen_names:
                name = f"{name}-{aid}"
            seen_names.add(name)
            add("emotion", name, a["path"], aid, v)
    env = first(r, "appearance", "environment")
    if env:
        aid = next((x for x in env.get("images") or [] if _image_ok(src, A.get(x), env, True)), None)     # one background: its first image
        if aid and take(aid, env):
            add("background", env["_id"], A[aid]["path"], aid, env)
    data["assets"] = assets

    # lorebook: the preset's own, then the canon memories (one entry per gist, in the preset's language)
    p = first(r, "personality") or {}
    book = _lorebook(src, p, data)
    mst: dict = {}
    _, kept, personal_dropped = memory_section(src, manifest, pid, keep_personal, keep_secrets, mst)
    explicit_dropped = explicit_kept = secret_kept = personal_kept = 0
    name = data.get("name") or "the character"
    entries, x_memories = [], []
    for vid, rv, node in kept:
        if node.get("explicit") or rv.get("nudity") is True:
            if info.get("minor") or not keep_intimate:
                explicit_dropped += 1; continue
            explicit_kept += 1
        lang, text = gist_text(manifest, vid, node, pid)
        if not text.strip():
            continue
        label = rv.get("label") or vid
        mark = [when_label(rv.get("kind"), node, lang)]
        if node.get("disclosure") == "guarded":
            mark.append("guarded: only when it matters")
        elif node.get("disclosure") == "secret":
            mark.append(f"secret: {name} never tells it, hints at it or confirms it")
            secret_kept += 1
        if node.get("visibility") == "personal":
            personal_kept += 1
        if node.get("fidelity", "clear") in ("faded", "fragment"):
            mark.append(f"{node['fidelity']}: recalled with hesitation")
        keys = memory_keys(manifest, node, lang) or [label]
        entries.append({"keys": keys, "content": f"Memory — {label}" + (f" ({'; '.join(m for m in mark if m)})" if any(mark) else "") + f": {text.strip()}",
                        "extensions": {"cof": {"memory": vid}}, "enabled": True, "insertion_order": 0, "case_sensitive": False,
                        "use_regex": False, "constant": False, "name": label, "comment": f"COF memory {vid}"})
        x_memories.append(_x_node(manifest, vid, rv, node, "memories", lang))
    if entries:
        if book is None:
            book = {"name": f"{data.get('name') or 'Character'} — memories", "extensions": {}, "entries": []}
        base = max([e.get("insertion_order", 0) for e in book["entries"] if isinstance(e.get("insertion_order"), (int, float))] or [0])
        next_id = max([e.get("id", 0) for e in book["entries"] if isinstance(e.get("id"), int)] or [0]) + 1
        for i, e in enumerate(entries):
            e["insertion_order"] = int(base) + 10 * (i + 1)
            e["id"] = next_id + i
        book["entries"] += entries
    if book is not None:
        data["character_book"] = book

    psy = load_psyche(src, manifest)
    plang = first_language(manifest, pid)
    x_psyche = [_x_node(manifest, v, resolve_variant(manifest, "psyche", v) or {}, psy[v], "psyche", plang) for v in info["psyche_nodes"] if v in psy]
    from .cast import preset_gender
    gender = preset_gender(manifest, pid)
    from .memories import effective_media
    not_carried = [c for c in CHARX_EXCLUDED if r.get(c)]
    if any(effective_media(manifest, vid) for vid, _, _ in kept):
        not_carried.append("memory media (images, sound, video)")
    if sum(len(v.get("images") or []) for v in r.get("appearance", [])) > len(files):
        not_carried.append("appearance images other than the icon, expressions and background (views, outfits, accessories)")
    not_carried.append("rights as text only (card.json data.extensions.cof.rights and this file)")
    if _consent_scope_of(manifest, pid) is not None:
        not_carried.append("the consent record of a real person (never copied into a card)")
    age = preset_age(manifest, pid)
    on_request = {k: n for k, n in (("personal_memories", personal_kept), ("secret_memories", secret_kept), ("explicit_memories", explicit_kept),
                                    ("secret_psyche_nodes", info.get("psyche_secret_kept", 0)), ("intimate_images", intimate_kept)) if n}
    x_cof = {"cof": manifest.get("cof"), "cof_cli": __version__, "source": source_name or src.name, "id": manifest.get("id"), "preset": pid,
             "language": plang, **({"age": age} if age is not None else {}), **({"gender": gender} if gender else {}),
             "left_out": {"memories": {"personal": personal_dropped, "secret": mst.get("secret_dropped", 0),
                                       **({"explicit": explicit_dropped} if explicit_dropped else {})},
                          "psyche_nodes": dict(info["psyche_left_out"]), "images_withheld": withheld},
             **({"kept_on_request": on_request} if on_request else {}),
             "not_carried": not_carried, "psyche_nodes": info["psyche_nodes"], "memory_entries": len(entries),
             "rights": data["extensions"]["cof"]["rights"], "content": list((manifest.get("tags") or {}).get("content") or []),
             **({"intimate_images": intimate_rels} if intimate_rels else {}),
             # for the way back (`cof import` of this file): the nodes behind the lorebook entries and the « Who she is » text
             "memories": x_memories, "psyche": x_psyche, **({"psyche_text": info["psyche_text"]} if info.get("psyche_text") else {})}
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("card.json", json.dumps(card, ensure_ascii=False, indent=2))
        for rel, path in files.items():
            z.write(path, rel, compress_type=zipfile.ZIP_STORED)
        z.writestr("x_cof.json", json.dumps(x_cof, ensure_ascii=False, indent=2))
    return {**info, "assets": len(assets), "images": len(files), "memory_entries": len(entries), "personal_dropped": personal_dropped,
            "secret_dropped": mst.get("secret_dropped", 0), "explicit_dropped": explicit_dropped, "images_withheld": withheld,
            "kept_on_request": on_request, "not_carried": not_carried, "pid": pid}


# ---------- what an export may never do, and what it only warns about (« permissive, but it warns », 12 Nov. 2026) ----------

class HardRule(ValueError):
    """An export refused by one of COF's three hard rules (minors, real persons' consent, licensed characters' rights):
    never overridable by a flag."""


def first_language(manifest: dict, pid: str | None) -> str:
    """The preset's language (personality, else character, else file)."""
    from .memories import preset_language
    from .model import preset_owner
    me = preset_owner(manifest, pid)
    return (preset_language(manifest, pid) or ((manifest.get("identities") or {}).get(me or "") or {}).get("language")
            or (manifest.get("languages") or ["en"])[0] or "en")


def minor_reason(manifest: dict, pid: str | None) -> str:
    """Why intimate content may not leave with this preset (hard rule 1), or "" when it may: a preset whose lowest age —
    every image counted, declared or apparent — is under 18, a character whose life age in the preset is under 18, or
    no known age at all (an explicit memory needs a known age of 18 or more, RFC 0002 § 5.4)."""
    from .model import ADULT, preset_age, preset_life_age
    a, life = preset_age(manifest, pid), preset_life_age(manifest, pid)
    if a is not None and a < ADULT:
        return f"preset {pid!r} shows a person under {ADULT} (age {a:g})"
    if life is not None and life < ADULT:
        return f"the character is under {ADULT} in preset {pid!r} (age {life:g})"
    if a is None and life is None:
        return f"preset {pid!r} has no known age (intimate content needs a known age of {ADULT} or more)"
    return ""


def _consent_scope_of(manifest: dict, pid: str | None) -> list[str] | None:
    from .model import preset_owner
    from .selection import _consent_scope
    return _consent_scope(manifest, preset_owner(manifest, pid))


# validator errors that are hard-rule violations (the others become warnings for a card / PNG / CHARX export unless --strict)
_HARD_ERROR = re.compile(r"under 18|< 18\b|\(≥ 18\)|18 or (more|over)|unknown age|must declare an age|no known age|severity `illegal`|"
                         r"allowSexualUsage forbidden|real person|consent scope", re.I)


def hard_rule_errors(errors: list[str]) -> list[str]:
    """The validator errors that break a hard rule: minors with intimate content, nudity or sexual usage (and the missing ages
    those rules need), real persons without consent, coherence findings of severity `illegal`."""
    return [e for e in errors if _HARD_ERROR.search(e)]


def export_hard_rules(manifest: dict, pid: str | None, *, keep_intimate: bool = False, images: bool = True, today: str | None = None) -> list[str]:
    """What forbids a card / PNG / CHARX export of this preset, whatever the flags (beyond the validator's own errors):
    hard rule 1 — `keep_intimate` asked for a minor preset (or one of unknown age); hard rule 2 — a real person whose consent
    record is missing, expired, or lacks `conversational-persona` (a card plays the person) or `likeness-image` (when an image
    goes with it); hard rule 3 — a licensed or derived character (tags.ip names a franchise or a work it is based on) whose
    permissions say `modification: prohibited` (an export rewrites the character in another format)."""
    from datetime import date
    from .model import effective_permissions, preset_owner
    from .selection import _consent_expired
    out = []
    if keep_intimate:
        why = minor_reason(manifest, pid)
        if why:
            out.append(f"hard rule 1 (minors): --keep-intimate refused — {why}; no intimate content or nudity ever leaves with a minor")
    scope = _consent_scope_of(manifest, pid)
    if scope is not None:
        need = ["conversational-persona"] + (["likeness-image"] if images else [])
        miss = [s for s in need if s not in scope]
        if _consent_expired(manifest, preset_owner(manifest, pid), today or date.today().isoformat()):
            out.append("hard rule 2 (real persons): the consent record has expired — a real person is not exported without valid consent")
        elif miss:
            out.append(f"hard rule 2 (real persons): a real person, and the consent scope lacks {', '.join(repr(m) for m in miss)}"
                       + (" (no consent record)" if not scope else "") + " — a card plays the person" + (" and shows their likeness" if images else "")
                       + "; record their consent first")
    ip = (manifest.get("tags") or {}).get("ip") or {}
    if ip.get("original") is False and (ip.get("franchise") or ip.get("based_on")):
        if effective_permissions(manifest, pid).get("modification") == "prohibited":
            what = ip.get("franchise") or ip.get("based_on")
            out.append(f"hard rule 3 (licensed characters): a character from {what!r} whose rights say modification: prohibited — "
                       "an export rewrites it in another format; ask the rights holder")
    return out


def export_warnings(manifest: dict, pid: str | None) -> list[str]:
    """Rights the export does not enforce but says (the reader of the card is responsible for them)."""
    from .model import effective_permissions
    out = []
    ip = (manifest.get("tags") or {}).get("ip") or {}
    if ip.get("original") is False and not (ip.get("franchise") or ip.get("based_on")):
        out.append("tags.ip.original is false: the character is not the author's original work — the rights holder's terms apply to what you do with this export")
    elif ip.get("original") is False:
        out.append(f"licensed or derived character ({ip.get('franchise') or ip.get('based_on')}): the rights holder's terms apply to what you do with this export")
    return out
