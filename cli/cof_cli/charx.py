"""`cof import` of a CHARX file (Character Card V3 § CHARX, 1.2.3): a ZIP with `card.json` at its root and assets referenced
from `data.assets` as `embeded://<path>` (the spec's spelling), `ccdefault:` (the host's default), `__asset:<path>` (legacy),
base64 `data:` URLs, or remote http(s) URIs — never fetched: kept as references in manifest.extensions.charx, with a note.

The card is mapped exactly as a PNG / JSON card is (convert.card_to_cof_dir): every V3 field kept in the personality's
card.json, `character_book` as the preset's lorebook. Assets: the main `icon` becomes the face's front head view (the
avatar: an age is required, or --no-avatar), `emotion` assets become expression images of that face, `background` assets
environments (the main one applied), `user_icon` / `other` / platform types are kept under extensions/charx/.

The way back of `cof export --format charx`: when `x_cof.json` is present, the lorebook entries that came from canon
memories become memories again, the « Who she is » text appended to `personality` is recognised and replaced by the psyche
nodes it was rendered from, the export's data.extensions.cof keys go back where they came from (rights, intellectual
property, content tags), and what the CHARX could not carry is said.

Untrusted input: the archive is read within platform_import's limits (entries, sizes, ratio) and any unsafe or oversized
member refuses the whole file; nothing is executed, nothing is fetched. Standard library only."""
from __future__ import annotations

import base64
import binascii
import copy
import hashlib
import json
import re
import shutil
import tempfile
from pathlib import Path, PurePosixPath

from . import platform_import as PI
from .convert import card_to_cof_dir, default_permissions

PSYCHE_KINDS = ("value", "belief", "want", "need", "fear", "wound", "stance", "taste", "habit", "contradiction", "rule")
_VID = re.compile(r"[a-z0-9][a-z0-9.-]{0,63}")
_IMAGE_TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}
_EXT_TYPES = {**_IMAGE_TYPES, "gif": "image/gif", "avif": "image/avif", "mp3": "audio/mpeg", "ogg": "audio/ogg", "wav": "audio/wav",
              "mp4": "video/mp4", "webm": "video/webm", "otf": "font/otf", "ttf": "font/ttf", "woff2": "font/woff2", "json": "application/json"}
_CODE_EXT = {"js", "mjs", "lua", "py", "sh", "bat", "cmd", "ps1", "exe", "dll", "so", "wasm", "html", "htm", "svg"}
_COF_EXPORT_KEYS = ("psyche_rendered", "psyche_nodes", "psyche_left_out", "preset", "rights")


class CharxError(ValueError):
    pass


def is_charx_names(names: list[str]) -> bool:
    return "card.json" in names


def read_members(path: Path) -> dict[str, bytes]:
    """Every regular member of the archive, within platform_import's limits; an unsafe path, a member too large or too
    compressed, or an unreadable one refuses the whole file (a CHARX is one character: no partial reading). Refused too
    (review 13 Nov.): two members with the same name (CB-17: which one a reader takes is not defined), a symbolic link
    stored as a member, a name that is not valid UTF-8 (CB-28)."""
    import stat
    import zipfile
    rep = PI.Report()
    try:
        with zipfile.ZipFile(path) as z:
            names = [i.filename for i in z.infolist()]
            links = [i.filename for i in z.infolist() if i.create_system == 3 and stat.S_ISLNK(i.external_attr >> 16)]
    except zipfile.BadZipFile:
        names, links = [], []                   # _zip_entries says it
    except UnicodeDecodeError:
        raise PI.ImportStop(f"{path.name}: refused — a member name is not valid UTF-8. Nothing written.", 1) from None
    dup = sorted({n for n in names if names.count(n) > 1})
    if dup:
        raise PI.ImportStop(f"{path.name}: refused — {len(dup)} member name(s) appear twice in the archive (which copy counts is not defined). Nothing written.", 1)
    if links:
        raise PI.ImportStop(f"{path.name}: refused — {len(links)} member(s) stored as symbolic links. Nothing written.", 1)
    try:
        members = {n: b for n, b in PI._zip_entries(path, rep, skip_account=False)}
    except UnicodeDecodeError:
        raise PI.ImportStop(f"{path.name}: refused — a member name is not valid UTF-8. Nothing written.", 1) from None
    bad = [a for a in rep.alerts if "unsafe path" in a or "too large" in a or "larger than declared" in a or "unreadable" in a or "not a readable zip" in a]
    if bad:
        raise PI.ImportStop(f"{path.name}: refused — " + "; ".join(bad) + ". Nothing written.", 1)
    return members


def _json(b: bytes, what: str):
    """The loader rule of safejson (BOM stripped, NaN / Infinity refused, nesting bounded: a clear error, never a
    RecursionError — CB-18)."""
    from .safejson import JSONRefused, loads
    try:
        return loads(b, what)
    except JSONRefused as e:
        raise CharxError(str(e)) from None


def read_card(members: dict[str, bytes]) -> dict:
    if "card.json" not in members:
        raise CharxError("not a CHARX: no card.json at the root of the archive")
    card = _json(members["card.json"], "card.json")
    if not isinstance(card, dict) or not isinstance(card.get("data"), dict):
        raise CharxError("card.json: not a character card (no `data` object)")
    return card


def _media_type(b: bytes) -> str:
    if b.startswith(PI.PNG_SIG):
        return "image/png"
    if b[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "image/webp"
    return ""


def resolve_assets(card: dict, members: dict[str, bytes]) -> tuple[list[dict], list[str]]:
    """data.assets → [{type, name, ext, uri, data (bytes or None), mediaType, member}], and notes. Never fetches anything."""
    out, notes = [], []
    raw = (card.get("data") or {}).get("assets")
    if raw is None:
        return out, notes
    if not isinstance(raw, list):
        return out, ["data.assets is not a list: ignored"]
    for i, a in enumerate(raw[:2000]):
        if not isinstance(a, dict) or not isinstance(a.get("uri"), str):
            notes.append(f"data.assets[{i}]: not an asset object, ignored"); continue
        typ = str(a.get("type") or "other")[:40]
        name = str(a.get("name") or "")[:120]
        ext = str(a.get("ext") or "").lower()[:12]
        uri = a["uri"].strip()
        item = {"type": typ, "name": name, "ext": ext, "uri": uri, "data": None, "mediaType": "", "member": None}
        low = uri.lower()
        if low.startswith("embeded://") or low.startswith("embedded://") or low.startswith("__asset:"):
            rel = uri.split("://", 1)[1] if "://" in uri else uri[len("__asset:"):]
            rel = rel.lstrip("/")
            cand = [rel] + ([f"assets/{rel}"] if low.startswith("__asset:") else [])
            hit = next((c for c in cand if c in members), None)
            if low.startswith("embedded://"):
                notes.append(f"{typ} {name or i}: `embedded://` is not the spec's spelling (`embeded://`) — read anyway")
            if hit is None:
                notes.append(f"{typ} {name or i}: {uri[:80]} is not in the archive — left out"); continue
            item["data"], item["member"] = members[hit], hit
        elif low.startswith("ccdefault:"):
            notes.append(f"{typ} {name or i}: ccdefault: (the host's default asset) — nothing to import")
            continue
        elif low.startswith("data:"):
            m = re.match(r"data:([\w.+-]+/[\w.+-]+)?(;[\w=.-]+)*;base64,(.*)$", uri, re.S)
            if not m or len(uri) > PI.MAX_AVATAR * 2:
                notes.append(f"{typ} {name or i}: a data: URL that is not base64 or larger than {PI.MAX_AVATAR // 2**20} MB — left out"); continue
            try:
                item["data"] = base64.b64decode(m.group(3), validate=False)
            except (binascii.Error, ValueError):
                notes.append(f"{typ} {name or i}: a data: URL that does not decode — left out"); continue
        elif low.startswith("http://") or low.startswith("https://"):
            notes.append(f"{typ} {name or i}: remote URI never fetched — kept as a reference in manifest.extensions.charx")
            out.append(item); continue
        else:
            notes.append(f"{typ} {name or i}: unsupported URI scheme ({uri.split(':', 1)[0][:20]}) — left out"); continue
        item["mediaType"] = _media_type(item["data"])
        out.append(item)
    return out, notes


def _safe_part(p: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", p).strip("-.") or "x"


def _slug(s: str, used: set) -> str:
    base = re.sub(r"[^a-z0-9-]+", "-", PI._slug(s)).strip("-")[:40] or "x"
    n, k = base, 2
    while n in used:
        n, k = f"{base}-{k}", k + 1
    used.add(n)
    return n


def _asset(aid: str, path: str, b: bytes, mt: str, role: str, **kw) -> dict:
    return {"id": aid, "path": path, "role": role, "mediaType": mt, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(),
            "license": "LicenseRef-Unknown", **kw}


# ---------------------------------------------------------------- the way back (x_cof.json)

def _x_list(x: dict, key: str) -> list[dict]:
    v = x.get(key)
    return [e for e in v if isinstance(e, dict) and isinstance(e.get("id"), str) and isinstance(e.get("node"), dict)] if isinstance(v, list) else []


_MEMORY_HEAD = "Memory — "


def _gist_from_entry(e: dict) -> tuple[str, str]:
    """(label, text) of a lorebook entry written by `cof export --format charx`: « Memory — label (marks): text ».
    Read with plain string searches, in linear time whatever the entry holds (a regex here was quadratic: CB-03)."""
    content = str(e.get("content") or "")
    name = e.get("name")
    label = name.strip() if isinstance(name, str) else ""
    if not content.startswith(_MEMORY_HEAD):
        return label, content.strip()
    rest = content[len(_MEMORY_HEAD):]
    if label and rest.startswith(label):
        after = rest[len(label):]
        if after.startswith(": "):
            return label, after[2:].strip()
        if after.startswith(" ("):
            i = after.find("): ")
            if i >= 0:
                return label, after[i + 3:].strip()
    i = rest.find(": ")
    if i < 0:
        return label, content.strip()
    head, text = rest[:i], rest[i + 2:]
    if head.endswith(")") and " (" in head:
        head = head[:head.rfind(" (")]
    return label or head.strip(), text.strip()


def _clean_node(node: dict, cat: str, mem_ids: set, psy_ids: set, env_ids: set) -> dict:
    """A restored node whose references point only at what the new file holds: links to restored nodes, places to imported
    environments; a person or an object keeps its label (the identity or element it named is not in a CHARX)."""
    n = copy.deepcopy(node)
    for k in ("media", "media_from", "images"):
        n.pop(k, None)

    def ok(ref) -> bool:
        c, _, v = str(ref or "").partition("/")
        return (c == "memories" and v in mem_ids) or (c == "psyche" and v in psy_ids)
    if isinstance(n.get("links"), list):
        n["links"] = [ln for ln in n["links"] if isinstance(ln, dict) and ok(ln.get("to"))]
        if not n["links"]:
            del n["links"]
    if isinstance(n.get("who"), list):
        who = []
        for w in n["who"]:
            if not isinstance(w, dict):
                continue
            if w.get("identity") not in (None, "self"):
                w = {k: v for k, v in w.items() if k != "identity"}
                if not w.get("label"):
                    continue
            who.append(w)
        n["who"] = who
        if not who:
            del n["who"]

    def place(p):
        if not isinstance(p, dict):
            return None
        env = str(p.get("environment") or "")
        if env and env.partition("/")[2] not in env_ids:
            p = {k: v for k, v in p.items() if k != "environment"}
        return p if (p.get("label") or p.get("environment")) else None
    if "where" in n:
        if isinstance(n["where"], list):
            n["where"] = [x for x in (place(p) for p in n["where"]) if x]
            if not n["where"]:
                del n["where"]
        else:
            w = place(n["where"])
            if w:
                n["where"] = w
            else:
                del n["where"]
    if isinstance(n.get("what"), list):
        n["what"] = [{k: v for k, v in o.items() if k != "item"} for o in n["what"] if isinstance(o, dict) and o.get("label")]
        if not n["what"]:
            del n["what"]
    if cat == "psyche" and isinstance(n.get("about"), dict):
        ab = dict(n["about"])
        if ab.get("node") and not ok(ab["node"]):
            ab.pop("node")
        ab.pop("identity", None)
        if ab.get("user") or ab.get("node") or ab.get("label"):
            n["about"] = ab
        else:
            del n["about"]
    return n


_CONTENT = ("none", "nudity", "sexual", "violence", "gore", "drugs", "profanity", "horror", "political", "religious",
            "psyche-inappropriate", "psyche-dangerous")
_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
MAX_X_STRING = 4000                 # characters per string restored from x_cof.json
MAX_X_LIST = 200                    # items per list restored from x_cof.json


def _tidy(v):
    """A value restored from x_cof.json (untrusted, CB-08 / CB-28): control characters removed from strings (tab and
    new line kept), strings and lists bounded; numbers that are not finite dropped."""
    import math as _m
    if isinstance(v, str):
        return _CTRL.sub("", v)[:MAX_X_STRING]
    if isinstance(v, dict):
        return {str(k)[:64]: _tidy(x) for k, x in list(v.items())[:MAX_X_LIST]
                if not (isinstance(x, float) and not _m.isfinite(x))}
    if isinstance(v, list):
        return [_tidy(x) for x in v[:MAX_X_LIST] if not (isinstance(x, float) and not _m.isfinite(x))]
    return v


def _finite(v) -> float | None:
    import math as _m
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    try:
        f = float(v)
    except OverflowError:
        return None
    return f if _m.isfinite(f) else None


def _points(node: dict, key: str) -> None:
    """salience / strength of a restored node: a number clamped to 0–100 (rounded), anything else removed."""
    if key in node:
        v = _finite(node[key])
        if v is None:
            del node[key]
        else:
            node[key] = int(round(min(100.0, max(0.0, v))))


def _sniff(b: bytes) -> tuple[str, str] | None:
    """(extension, media type) of a foreign asset from its first bytes — the allow-list of what an import ever writes
    (CB-11): images png / jpeg / webp / gif, audio ogg / mp3 / wav / flac, plain JSON or plain text (UTF-8, no control
    characters, not markup or a script: no leading `<`, no `#!`). Anything else: None, never written, whatever `ext` says."""
    if b.startswith(PI.PNG_SIG):
        return "png", "image/png"
    if b[:3] == b"\xff\xd8\xff":
        return "jpg", "image/jpeg"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp", "image/webp"
    if b[:6] in (b"GIF87a", b"GIF89a"):
        return "gif", "image/gif"
    if b[:4] == b"OggS":
        return "ogg", "audio/ogg"
    if b[:4] == b"fLaC":
        return "flac", "audio/flac"
    if b[:4] == b"RIFF" and b[8:12] == b"WAVE":
        return "wav", "audio/wav"
    if b[:3] == b"ID3" or (len(b) > 1 and b[0] == 0xFF and (b[1] & 0xE0) == 0xE0 and b[1] not in (0xFF,)):
        return "mp3", "audio/mpeg"
    try:
        t = b.decode("utf-8")
    except UnicodeDecodeError:
        return None
    t = t.lstrip("\ufeff")
    if not t.strip() or _CTRL.search(t) or t.lstrip().startswith(("<", "#!")):
        return None
    try:
        from .safejson import loads
        loads(t, "asset")
        return "json", "application/json"
    except ValueError:
        return "txt", "text/plain"


def _without_psyche(personality: str, psyche_text: str) -> str:
    """data.personality without the « Who she is » text the export appended (`author + "\n\n" + text + "\n"`): the
    author's text as it was, with no new line added (CB-27); "" when it was only the psyche."""
    rest = personality.replace(psyche_text, "")
    return rest.strip() if rest.strip() else ""


# ---------------------------------------------------------------- import

def import_charx(path: Path, dest: Path, *, age=None, basis: str = "declared", no_avatar: bool = False, real: bool = False,
                 lang: str | None = None, original: bool = False) -> dict:
    """One COF folder from one CHARX. Every check that can stop the import runs before anything is written; the folder is
    built in a temporary place and moved at the end. Returns {lines, notes, alerts, restored, not_restored, checks}.
    x_cof.json is untrusted (review 13 Nov., CB-08): it can only make the result MORE restrictive than a plain card
    import — rights at the conservative defaults (only a minUserAge ≥ 1 restored), `original` never set true by it,
    content tags enum-checked, memories never explicit — and its lowest stated age binds the minor rule (CB-07)."""
    members = read_members(path)
    card = read_card(members)
    x = None
    x_err = ""
    if "x_cof.json" in members:
        try:
            x = _json(members["x_cof.json"], "x_cof.json")
        except CharxError as e:
            x, x_err = None, str(e)
        if not isinstance(x, dict):
            x, x_err = None, x_err or "x_cof.json: not an object"
    lines, notes, alerts, restored, not_restored, checks = [], [], [], [], [], []
    if x_err:
        notes.append(f"{x_err} — ignored: read as a plain CHARX")
    if card.get("spec") != "chara_card_v3":
        notes.append(f"card.json declares spec {str(card.get('spec'))[:30]!r}, not chara_card_v3 — read as a card anyway")
    card = copy.deepcopy(card)
    purged = PI._purge_msg_arrays(card)            # a conversation never stays in a card, whatever its key (RFC 0006 § 3.1.2)
    data = card["data"]
    for k, dflt in (("name", "Unnamed"), ("nickname", "")):          # a card field of the wrong type never reaches the manifest (CB-28)
        if k in data and not isinstance(data[k], str):
            notes.append(f"card.json data.{k} is not text — read as empty")
            data[k] = dflt
    for k in ("tags", "alternate_greetings", "group_only_greetings", "source"):   # lists of text only (regression check, CB-28)
        if k in data and not (isinstance(data[k], list) and all(isinstance(x, str) for x in data[k])):
            kept = [x for x in data[k] if isinstance(x, str)] if isinstance(data[k], list) else []
            notes.append(f"card.json data.{k} is not a list of text — {len(kept)} text value(s) kept, the rest dropped")
            data[k] = kept
    assets, anotes = resolve_assets(card, members)
    notes += anotes
    data.pop("assets", None)                       # the images become COF assets; the list is kept in manifest.extensions.charx
    intimate_paths = set(x.get("intimate_images") or []) if x and isinstance(x.get("intimate_images"), list) else set()

    # the age (CB-07): the lowest age a source states binds the minor rule; --age never raises an age stated under 18
    stated = [(v, w) for v, w in ((_finite((x or {}).get("age")), "x_cof.json"),
                                  (_finite(((data.get("extensions") or {}).get("cof") or {}).get("age") if isinstance(data.get("extensions"), dict) and isinstance((data.get("extensions") or {}).get("cof"), dict) else None), "card.json data.extensions.cof"))
              if v is not None]
    low = min(stated, key=lambda t: t[0]) if stated else None
    if low is not None and age is not None and low[0] < 18 and age > low[0]:
        raise PI.ImportStop(f"{data.get('name') or path.stem}: {low[1]} states an age of {low[0]:g} (under 18); --age {age:g} cannot raise it — "
                            f"COF's minor rule takes the lowest age any source states. Give --age {low[0]:g} or lower, or check the file. Nothing written.", 2)
    if low is not None and age is not None and age > low[0]:
        notes.append(f"--age {age:g} is higher than the age {low[1]} states ({low[0]:g}): the lowest is kept")
        age = low[0]
    icons = [a for a in assets if a["type"] == "icon" and a["data"] is not None]
    main_icon = next((a for a in icons if a["name"] == "main"), icons[0] if icons else None)
    faces = [a for a in assets if a["data"] is not None and a["type"] in ("icon", "emotion") and PI._image_ok(a["data"], a["mediaType"])]
    if faces and no_avatar:
        alerts.append(f"{len(faces)} face image(s) (icon, expressions) left out on request (--no-avatar)")
        faces = []
    if faces and age is None:
        hint = f" (x_cof.json says the source preset's age was {x['age']:g})" if x and isinstance(x.get("age"), (int, float)) and not isinstance(x.get("age"), bool) else ""
        raise PI.ImportStop(f"{data.get('name') or path.stem}: the icon and the expressions are faces — COF requires an age for every face{hint}. "
                            "Give it with --age N (declared; add --apparent for an apparent age), or import without them: --no-avatar. Nothing written.", 3)
    if not faces and age is None and low is not None and low[0] < 18:
        age = low[0]                                # no face, no --age: the stated minor age is still recorded (preset age_override)
        notes.append(f"{low[1]} states an age of {low[0]:g}: recorded as the preset's age (minor rules apply)")
    hint_age = None
    if not faces and age is None and low is not None and low[0] >= 18:
        hint_age = int(low[0]) if float(low[0]).is_integer() else low[0]   # ED-07: an adult age the export recorded, kept as a hint, said; it unlocks nothing here
        checks.append(f"restored from {low[1]} (unverified): the preset's age {low[0]:g} — a hint from the source file, check it (--age states it yourself; "
                      "an age under 18 stated by any source always wins)")
    nude_faces = [a for a in faces if a["member"] in intimate_paths]
    if nude_faces and (age is None or age < 18):
        raise PI.ImportStop(f"{len(nude_faces)} image(s) were exported as intimate or nude (x_cof.json) and the age given is under 18 — "
                            "COF hard rule 1: no nudity with a minor. Nothing written.", 2)
    # a card that reads as sexual with an age under 18 (its lorebook aside: explicit memory entries are left out below, CB-08) — 1.2.3
    PI.minor_sexual_stop(str(data.get("name") or path.stem), {"data": {k: v for k, v in data.items() if k != "character_book"}}, age, bool(faces))

    # the way back: lorebook entries that were memories, the rendered psyche, the export's extension keys
    x_mem = {e["id"]: e for e in _x_list(x, "memories")} if x else {}
    x_psy = _x_list(x, "psyche") if x else []
    mem_back: list[tuple[str, dict]] = []          # (vid, {kind, label, node})
    book = data.get("character_book")
    if x and isinstance(book, dict) and isinstance(book.get("entries"), list):
        keep = []
        minor_or_unknown = age is None or age < 18
        for e in book["entries"]:
            ext_ = (e or {}).get("extensions") if isinstance(e, dict) else None
            cofe = ext_.get("cof") if isinstance(ext_, dict) else None
            vid = cofe.get("memory") if isinstance(cofe, dict) else None
            if not isinstance(vid, str) or not _VID.fullmatch(vid) or any(v == vid for v, _ in mem_back):
                keep.append(e); continue
            if e.get("enabled") is False:           # switched off in the CHARX: it stays a disabled lorebook entry (CB-12)
                notes.append(f"memory {vid}: disabled in the lorebook — kept as a disabled lorebook entry, not a memory")
                keep.append(e); continue
            if vid in x_mem:
                xe = x_mem[vid]
                xn = xe.get("node") or {}
                if xn.get("explicit") or xe.get("nudity") is True:      # never an explicit memory from x_cof.json alone (CB-08)
                    if minor_or_unknown:
                        notes.append(f"memory {vid}: marked explicit in x_cof.json and the age is under 18 or unknown — the lorebook entry is left out (hard rule 1)")
                    else:
                        notes.append(f"memory {vid}: marked explicit in x_cof.json — not restored as a memory; it stays a lorebook entry")
                        keep.append(e)
                    continue
                label, text = _gist_from_entry(e)
                gist = xn.get("gist") if isinstance(xn.get("gist"), dict) else {}
                if text and text not in [g.strip() for g in gist.values() if isinstance(g, str)]:
                    xe = {**xe, "node": {**xn, "gist": {"__lang__": text}}, "label": label or xe.get("label")}   # the CHARX wins (CB-12)
                    notes.append(f"memory {vid}: the lorebook entry was edited in the CHARX — its text replaces the gist x_cof.json carried")
                mem_back.append((vid, xe))
            else:
                label, text = _gist_from_entry(e)
                mem_back.append((vid, {"kind": "moment", "label": label or vid, "node": {"gist": {"__lang__": text}, "nature": ["experienced"],
                                                                                           "origin": "authored", "visibility": "canon", "disclosure": "open"}}))
                not_restored.append(f"memory {vid}: only its text (x_cof.json has no node for it) — date, people and place are in the text")
        book["entries"] = keep
        if not keep and str(book.get("name") or "").endswith(" — memories"):
            del data["character_book"]
    personality = str(data.get("personality") or "")
    psyche_text = str(x.get("psyche_text") or "").strip() if x else ""
    psy_back = []
    if x_psy and psyche_text and psyche_text in personality:
        psy_back = [e for e in x_psy if _VID.fullmatch(e["id"]) and e.get("kind") in PSYCHE_KINDS]
        data["personality"] = _without_psyche(personality, psyche_text)
    elif psyche_text and psyche_text in personality:
        not_restored.append("the psyche stays as text in data.personality (x_cof.json carries no node to rebuild it from)")
    elif x_psy and psyche_text:
        not_restored.append("the « Who she is » text was edited in the card: the psyche nodes of x_cof.json are not restored — the text stays in data.personality (CB-28)")
    ext = data.get("extensions") if isinstance(data.get("extensions"), dict) else {}
    cofx = ext.get("cof") if isinstance(ext.get("cof"), dict) else None
    rights = (x or {}).get("rights") if isinstance((x or {}).get("rights"), dict) else (cofx or {}).get("rights") if isinstance((cofx or {}).get("rights"), dict) else None
    if x and cofx is not None:
        for k in _COF_EXPORT_KEYS:
            if k == "psyche_rendered" and not psy_back and psyche_text and psyche_text in str(data.get("personality") or ""):
                continue                                # the text stays: so does the mark that says where it came from
            cofx.pop(k, None)
        if not cofx:
            ext.pop("cof", None)
    if x and rights and isinstance(data.get("creator_notes"), str):
        data["creator_notes"] = re.sub(r"(\n\n)?Rights \(COF\): [^\n]*", "", data["creator_notes"]).strip()

    language = lang or (str(x.get("language")) if x and isinstance(x.get("language"), str) and re.fullmatch(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*", str(x.get("language"))) else None) or "en"
    if dest.exists() and (not dest.is_dir() or any(dest.iterdir())):
        raise PI.ImportStop(f"{dest}: exists and is not an empty folder — choose another -o. Nothing written.", 2)

    tmp = Path(tempfile.mkdtemp(prefix="cof-charx-"))
    try:
        work = tmp / "x"
        removed: list[str] = list(purged)
        card_to_cof_dir(card, work, png=None, age=age if (faces or age is not None and age < 18) else hint_age, fictional=not real, language=language,
                        removed=removed, original=original)
        mpath = work / "manifest.json"
        m = json.loads(mpath.read_text("utf-8"))
        pre = m["presets"]["default"]
        pre["label"] = m["name"]
        if faces and "age_override" in pre:
            pre["age_override"]["basis"] = basis
        app = m["elements"].setdefault("appearance", {}).setdefault("variants", {})
        slots = pre["slots"]
        used: set[str] = set()
        foreign: list[dict] = []
        ext_dir = work / "extensions" / "charx"

        def keep_foreign(a: dict, why: str) -> None:
            entry = {"type": a["type"], "name": a["name"], "ext": a["ext"], "uri": a["uri"] if not a["uri"].lower().startswith("data:") else "data:…"}
            if a["data"] is not None:
                said = {(a["ext"] or "").lower(), PurePosixPath(a["member"] or "").suffix.lstrip(".").lower()} - {""}
                if said & _CODE_EXT:                     # declared code or markup: never, whatever the bytes look like
                    notes.append(f"{a['type']} {a['name']}: code or markup (.{sorted(said & _CODE_EXT)[0]}) never imported — left out"); return
                kind = _sniff(a["data"])                 # what the bytes are, never what `ext` or the name says (CB-11)
                if kind is None:
                    notes.append(f"{a['type']} {a['name'] or '?'}: not an image, audio, JSON or plain text file (by its content) — never imported, left out"); return
                ext_ = kind[0]
                stem = PurePosixPath(a["member"] or f"assets/{a['type']}/{a['name'] or 'asset'}")
                rel = "/".join(_safe_part(p) for p in stem.with_suffix("").parts) + f".{ext_}"
                (ext_dir / rel).parent.mkdir(parents=True, exist_ok=True)
                (ext_dir / rel).write_bytes(a["data"])
                entry["cof"] = f"extensions/charx/{rel}"
            entry["note"] = why
            foreign.append(entry)

        face_imgs, nude_imgs = [], []
        if faces:
            fdir = work / "elements" / "appearance" / "f1"; fdir.mkdir(parents=True, exist_ok=True)
            for a in faces:
                ext_ = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[a["mediaType"]]
                nude = a["member"] in intimate_paths
                vdir = "f2" if nude else "f1"
                (work / "elements" / "appearance" / vdir).mkdir(parents=True, exist_ok=True)
                if a is main_icon and not nude:
                    rel, aid, extra = f"elements/appearance/f1/head.front.{ext_}", "a-face-f1-front", {"subject": "head", "angle": "front", "framing": "head"}
                    role = "view"
                elif a["type"] == "emotion":
                    s = _slug(a["name"] or "emotion", used)
                    rel, aid, role, extra = f"elements/appearance/{vdir}/expr.{s}.{ext_}", f"a-expr-{s}", "expression", {"emotion": a["name"] or s, "subject": "head"}
                else:
                    s = _slug(a["name"] or "icon", used)
                    rel, aid, role, extra = f"elements/appearance/{vdir}/icon.{s}.{ext_}", f"a-icon-{s}", "avatar", {}
                (work / rel).write_bytes(a["data"])
                m["assets"].append(_asset(aid, rel, a["data"], a["mediaType"], role, **extra))
                (nude_imgs if nude else face_imgs).append(aid)
            agev = {"value": age, "unit": "years", "basis": basis}
            if face_imgs:
                face_imgs.sort(key=lambda i: i != "a-face-f1-front")
                app["f1"] = {"kind": "face", "label": "Face (CHARX icon)" if "a-face-f1-front" in face_imgs else "Expressions (CHARX)", "images": face_imgs, "age": agev}
                slots.setdefault("appearance", []).append("f1")
                if "a-face-f1-front" in face_imgs:
                    pre["primary_image"] = "a-face-f1-front"
            if nude_imgs:
                app["f2"] = {"kind": "face", "label": "Face, nudity (CHARX, exported on request)", "images": nude_imgs, "age": agev, "nudity": True}
                pre.setdefault("alternatives", {}).setdefault("appearance", []).append("f2")
                restored.append(f"{len(nude_imgs)} image(s) exported as intimate or nude: variant f2, marked nudity, offered not applied")
        for a in assets:
            if a["type"] in ("icon", "emotion") and a["data"] is not None and not PI._image_ok(a["data"], a["mediaType"]):
                keep_foreign(a, "not a PNG, JPEG or WebP image: kept, not shown")
        bgs = [a for a in assets if a["type"] == "background" and a["data"] is not None]
        main_bg = next((a for a in bgs if a["name"] == "main"), bgs[0] if bgs else None)
        for a in bgs:
            if not PI._image_ok(a["data"], a["mediaType"]):
                keep_foreign(a, "not a PNG, JPEG or WebP image: kept, not shown"); continue
            nude = a["member"] in intimate_paths
            if nude and (age is None or age < 18):
                notes.append(f"background {a['name']}: exported as nude, and no adult age given — left out (hard rule 1)"); continue
            vid = a["name"] if _VID.fullmatch(a["name"] or "") and a["name"] not in app else "e" + str(sum(1 for v in app.values() if v.get("kind") == "environment") + 1)
            while vid in app:
                vid += "x"
            ext_ = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[a["mediaType"]]
            rel = f"elements/appearance/{vid}/background.{ext_}"
            (work / rel).parent.mkdir(parents=True, exist_ok=True)
            (work / rel).write_bytes(a["data"])
            aid = f"a-env-{vid}"
            m["assets"].append(_asset(aid, rel, a["data"], a["mediaType"], "environment"))
            app[vid] = {"kind": "environment", "use": "background", "label": (a["name"] or vid)[:120], "images": [aid], **({"nudity": True} if nude else {})}
            if a is main_bg and not nude:
                slots.setdefault("appearance", []).append(vid)
            else:
                pre.setdefault("alternatives", {}).setdefault("appearance", []).append(vid)
        for a in assets:
            if a["type"] in ("icon", "emotion", "background") and a["data"] is not None:
                continue
            keep_foreign(a, "remote URI, never fetched" if a["data"] is None else f"type {a['type']}: kept as is, not part of the character model")
        if not app:
            m["elements"].pop("appearance", None)
        env_ids = {k for k, v in app.items() if v.get("kind") == "environment"}

        # memories and psyche nodes back from x_cof.json
        mem_ids = {v for v, _ in mem_back}
        psy_ids = {e["id"] for e in psy_back}
        explicit = False
        if mem_back:
            V = m["elements"].setdefault("memories", {}).setdefault("variants", {})
            sl = slots.setdefault("memories", [])
            for vid, e in mem_back:
                node = _clean_node(_tidy(e["node"]), "memories", mem_ids, psy_ids, env_ids)
                node.pop("explicit", None)                       # x_cof.json never makes an explicit memory (CB-08)
                _points(node, "salience")
                if isinstance(node.get("gist"), dict) and "__lang__" in node["gist"]:
                    node["gist"] = {language: node["gist"]["__lang__"]}
                d_ = work / "elements" / "memories" / vid; d_.mkdir(parents=True, exist_ok=True)
                (d_ / "memory.json").write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
                kind = e.get("kind") if e.get("kind") in ("moment", "period") else "moment"
                V[vid] = {"kind": kind, "label": str(e.get("label") or vid)[:120], "memory": f"elements/memories/{vid}/memory.json"}
                ag = e.get("age")
                if isinstance(ag, dict) and _finite(ag.get("value")) is not None and ag.get("unit", "years") in ("years", "months"):
                    V[vid]["age"] = {k: ag[k] for k in ("value", "unit", "basis") if k in ag and isinstance(ag[k], (str, int, float)) and not isinstance(ag[k], bool)}
                sl.append(vid)
            restored.append(f"{len(mem_back)} lorebook entr{'y' if len(mem_back) == 1 else 'ies'} back as canon memories ({', '.join(mem_ids)})")
        if psy_back:
            V = m["elements"].setdefault("psyche", {}).setdefault("variants", {})
            sl = slots.setdefault("psyche", [])
            for e in psy_back:
                node = _clean_node(_tidy(e["node"]), "psyche", mem_ids, psy_ids, env_ids)
                _points(node, "strength")
                d_ = work / "elements" / "psyche" / e["id"]; d_.mkdir(parents=True, exist_ok=True)
                (d_ / "psyche-node.json").write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
                V[e["id"]] = {"kind": e["kind"], "label": str(e.get("label") or e["id"])[:120], "node": f"elements/psyche/{e['id']}/psyche-node.json",
                              **({"strength": e["strength"]} if isinstance(e.get("strength"), int) and not isinstance(e.get("strength"), bool) else {})}
                sl.append(e["id"])
            restored.append(f"the « Who she is » text of data.personality back as {len(psy_back)} psyche nodes")
        if mem_back or psy_back:
            m["cof"] = "1.2"                            # memories may use 1.2 axes (what, where lists): 1.2 covers both (CB-28)
            cov = m.setdefault("coverage", {})
            cov["elements"] = sorted(set(cov.get("elements") or []) | ({"memories"} if mem_back else set()) | ({"psyche"} if psy_back else set()))

        # rights, intellectual property, content: what the export recorded
        # x_cof.json (or the card's data.extensions.cof) is untrusted: it may only make the file MORE restrictive (CB-08)
        if rights:
            perms = rights.get("permissions") if isinstance(rights.get("permissions"), dict) else {}
            base = default_permissions()        # already the most restrictive value of every permission
            got = {}
            mua = perms.get("minUserAge")
            if isinstance(mua, int) and not isinstance(mua, bool) and 1 <= mua <= 99:
                got["minUserAge"] = mua                 # a minimum user age only ever restricts
            looser = sorted(k for k, v in perms.items() if (k in base and v != base[k]) or k == "ageRating")   # a rating is a claim, not a restriction
            if got:
                m["rights"]["permissions"] = {**base, **got}
                checks.append("restored from x_cof.json (unverified): " + ", ".join(f"{k} {v!r}" for k, v in got.items()))
            if looser:
                checks.append("NOT restored — x_cof.json says " + ", ".join(f"{k} {perms[k]!r}" for k in looser)
                              + ": an import never grants rights; set them yourself if you hold them (rights left at the conservative defaults)")
            ip = rights.get("ip")
            if isinstance(ip, dict):
                named = {k: _tidy(ip[k]).strip()[:200] for k in ("franchise", "based_on") if isinstance(ip.get(k), str) and ip[k].strip()}
                if named or ip.get("original") is False:
                    m["tags"]["ip"] = {"original": bool(original) and not named and ip.get("original") is not False,
                                       "franchise": named.get("franchise"), "based_on": named.get("based_on")}
                    if named:
                        checks.append("restored from x_cof.json: tags.ip names " + " / ".join(named.values()) + " (a licensed or derived character: hard rule 3 applies to exports)")
                if ip.get("original") is True and not original:
                    checks.append("NOT restored — x_cof.json says tags.ip.original true: an imported card stays of unknown origin (original false); --original says it is yours")
            if rights.get("fictional") is False and not real:
                m["fictional"] = False
                checks.append("restored from x_cof.json: a real person (fictional false)")
                not_restored.append("a real person: the consent record never travels in a card — record it again (identities / rights.consent)")
        if x and isinstance(x.get("summary"), str) and x["summary"].strip():
            m["summary"] = _tidy(x["summary"]).strip()[:300]           # the identity summary a card has no field for (ED-16)
            restored.append("the character's summary (x_cof.json)")
        if x and x.get("gender") in ("female", "male", "non-binary", "none", "other"):
            pre.setdefault("identity_override", {})["gender"] = x["gender"]     # how « Who she is » speaks of the character (RFC 0003 § 4)
        content = (x or {}).get("content")
        if isinstance(content, list) and content:
            good = [c for c in content if isinstance(c, str) and c in _CONTENT]
            bad = [c for c in content if c not in good]
            sx = [c for c in good if c in ("nudity", "sexual")]
            if sx and (age is None or age < 18):         # ED-03: never restored on a minor or an age-unknown character (hard rule 1)
                good = [c for c in good if c not in sx]
                notes.append(f"x_cof.json content {', '.join(sx)}: not restored — the age is under 18 or unknown (hard rule 1)")
            if [c for c in good if c != "none"]:       # only ever adds warnings to the file: tags.content can only grow
                cur = set(m["tags"]["content"]) | set(good)
                if len(cur) > 1:
                    cur.discard("none")
                m["tags"]["content"] = sorted(cur)
                checks.append("restored from x_cof.json: tags.content " + ", ".join(m["tags"]["content"]))
            if bad:
                notes.append(f"x_cof.json content: {len(bad)} value(s) not in the vocabulary ignored")
        if explicit or nude_imgs:
            need = {"nudity"} | ({"sexual"} if explicit else set())
            m["tags"]["content"] = sorted((set(m["tags"]["content"]) - {"none"}) | need)
        if faces or bgs:
            m["tags"]["manual"] = PI._uniq(m["tags"].get("manual", []) + ["content-unreviewed"])[:30]
        if x:
            for k, label in (("not_carried", "not carried by the CHARX (still only in the source .cof)"),):
                for item in x.get(k) or []:
                    if isinstance(item, str):
                        not_restored.append(f"{item} — {label}")
            lo = x.get("left_out") if isinstance(x.get("left_out"), dict) else {}
            mlo = lo.get("memories") if isinstance(lo.get("memories"), dict) else {}
            plo = lo.get("psyche_nodes") if isinstance(lo.get("psyche_nodes"), dict) else {}
            bits = [f"{n} {k} memor{'y' if n == 1 else 'ies'}" for k, n in mlo.items() if isinstance(n, int) and n] + \
                   [f"{n} {k} psyche node(s)" for k, n in plo.items() if isinstance(n, int) and n] + \
                   ([f"{lo['images_withheld']} image(s)"] if isinstance(lo.get("images_withheld"), int) and lo["images_withheld"] else [])
            if bits:
                not_restored.append("left out by the export, so not in this file: " + ", ".join(bits))
            src_ = f"import:charx/{x.get('source')}" if isinstance(x.get("source"), str) else None
            if src_:
                m["provenance"]["source"] = PI._uniq(list(m["provenance"].get("source") or []) + [src_[:200]])
        m["provenance"]["source"] = PI._uniq(list(m["provenance"].get("source") or []) + ["import:card/charx"])
        charx_ext = {}
        if foreign:
            charx_ext["assets"] = foreign
        if x:
            charx_ext["x_cof"] = {k: x[k] for k in ("cof", "cof_cli", "id", "preset") if isinstance(x.get(k), (str, int, float))}
        if charx_ext:
            m.setdefault("extensions", {})["charx"] = charx_ext
        mpath.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
        if removed:
            alerts.append("embedded chat / avatar not imported: a user's personal data, not part of the character (" + ", ".join(removed) + ")")
        lines.append(f"{path.name}: CHARX — card.json" + (", x_cof.json (a COF export)" if x else "")
                     + f" · {len(face_imgs) + len(nude_imgs)} face image(s), {sum(1 for a in m['assets'] if a['role'] == 'environment')} background(s)"
                     + f", {len(foreign)} foreign asset(s) kept" + (f" · age {age} ({basis})" if faces else ""))
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists():
            dest.rmdir()
        shutil.move(str(work), str(dest))
        return {"lines": lines, "notes": notes, "alerts": alerts, "restored": restored, "not_restored": not_restored, "checks": checks}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def character_from_charx(path: Path) -> PI.Character:
    """A CHARX among several inputs of one import (platform_import.read_file): the card and its main icon only."""
    members = read_members(path)
    card = read_card(members)
    if "x_cof.json" in members:                  # read alone, x_cof.json binds the minor rule (CB-07); here it is not read: say so, or stop
        try:
            xa = _finite((_json(members["x_cof.json"], "x_cof.json") or {}).get("age"))
        except (CharxError, AttributeError):
            xa = None
        if xa is not None and xa < 18:
            raise PI.ImportStop(f"{path.name}: x_cof.json states an age under 18 ({xa:g}) — import this CHARX on its own (`cof import {path.name}`) "
                                "so that its age, memories and rights are read. Nothing written.", 2)
    assets, _ = resolve_assets(card, members)
    icons = [a for a in assets if a["type"] == "icon" and a["data"] is not None and PI._image_ok(a["data"], a["mediaType"])]
    main = next((a for a in icons if a["name"] == "main"), icons[0] if icons else None)
    card = copy.deepcopy(card)
    card["data"].pop("assets", None)
    return PI.Character(card=card, fmt="charx", platform="card", avatar=main["data"] if main else None,
                        avatar_type=main["mediaType"] if main else "", source_file=path.name)
