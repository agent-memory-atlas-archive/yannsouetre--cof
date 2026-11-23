"""Reading the `memories` category (RFC 0002): node files, timeline order, gist language, effective media.

Shared by the validator, `cof export --format agent`, `cof extract` and the coherence checks. Nothing here writes a file.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from .safejson import load_path

from .model import asset_index, first, resolve_preset_slots, resolve_variant, resolved, variant_owner

FIDELITY_WEIGHT = {"vivid": 1.0, "clear": 0.7, "faded": 0.4, "fragment": 0.15}     # RFC 0002 § 4.2, normative table

# Hard rule 1 (1.2.3.1): an imported conversation that the import's keyword pass flags as mentioning sexual content carries this
# tag on its node (`tags`, a free slug: no format change). It is never `explicit` (a transcript shows nobody), but no preset of a
# minor or of unknown age lists it, no reader selects it there and the player does not resume it there. The author removes the tag
# when the flag is wrong. The builder (SEXUAL_MENTION_TAG), the player and tools/shared/cofselect.js read the same slug.
SEXUAL_MENTION_TAG = "mentions:sexual"


def mentions_sexual(node) -> bool:
    """Whether a memory node carries the import's « mentions sexual content » flag (SEXUAL_MENTION_TAG)."""
    tags = node.get("tags") if isinstance(node, dict) else None
    return isinstance(tags, list) and SEXUAL_MENTION_TAG in tags


def load_nodes(src: Path, manifest: dict) -> dict[str, dict]:
    """variant id → node (memory.json content) for every memory variant whose file is readable."""
    out: dict[str, dict] = {}
    for vid in ((manifest.get("elements") or {}).get("memories") or {}).get("variants") or {}:
        rv = resolve_variant(manifest, "memories", vid) or {}
        rel = rv.get("memory")
        if not rel:
            continue
        try:
            node = load_path(src / rel)          # BOM stripped, NaN / Infinity and deep nesting refused (safejson): unreadable
        except Exception:
            continue
        if isinstance(node, dict):
            out[vid] = node
    return out


def _age(a) -> float | None:
    """An age point in years; None unless `value` is a finite number (not a bool, not 1e400 read as infinity) — PA-17."""
    if not isinstance(a, dict) or isinstance(a.get("value"), bool) or not isinstance(a.get("value"), (int, float)):
        return None
    try:
        v = float(a["value"])
    except OverflowError:
        return None
    if v != v or v in (float("inf"), float("-inf")):
        return None
    return v / 12 if a.get("unit") == "months" else v


def _year(d) -> float | None:
    """Partial ISO date → a fractional year (YYYY, YYYY-MM, YYYY-MM-DD)."""
    if not isinstance(d, str):
        return None
    m = re.match(r"^(-?\d{1,4})(?:-(\d{2})(?:-(\d{2}))?)?$", d)
    if not m:
        return None
    y = int(m.group(1)); mo = int(m.group(2) or 7); da = int(m.group(3) or 15)
    return y + (mo - 1) / 12 + (da - 1) / 365


def node_point(kind: str | None, node: dict) -> tuple[float | None, float | None]:
    """(age, date-as-year) of a node: the point of a moment, the start of a period."""
    w = node.get("when") if isinstance(node, dict) else None
    w = w if isinstance(w, dict) else {}                  # `"when": [...]` or a string: the schema says so; no point here (r31-B F5)
    if kind == "period":
        p = w.get("from") or w.get("to") or {}
        p = p if isinstance(p, dict) else {}             # `"when": {"from": "2019"}`: a bare date where an object is expected (F5)
        return _age(p.get("age")), _year(p.get("date"))
    return _age(w.get("age")), _year(w.get("date"))


def birth_years(manifest: dict, nodes: dict[str, dict]) -> list[float]:
    """Every birth year implied by a node carrying both an age and a date (RFC 0002 § 4.3)."""
    out = []
    for vid, node in nodes.items():
        kind = (resolve_variant(manifest, "memories", vid) or {}).get("kind")
        a, y = node_point(kind, node)
        if a is not None and y is not None:
            out.append(y - a)
    return out


def timeline(manifest: dict, nodes: dict[str, dict], vids: list[str]) -> list[str]:
    """Order `vids` by age, else by date (an age derived from the implied birth year when the file gives one),
    else after the node an `after` / `part-of` link points to, else undated (kept last, in file order)."""
    by = birth_years(manifest, nodes)
    birth = sorted(by)[len(by) // 2] if by else None
    key: dict[str, float] = {}
    for vid in vids:
        node = nodes.get(vid) or {}
        kind = (resolve_variant(manifest, "memories", vid) or {}).get("kind")
        a, y = node_point(kind, node)
        if a is None and y is not None and birth is not None:
            a = y - birth
        if a is None and y is not None:
            a = 10_000 + y                      # dated but no age anywhere in the file: dates sort together, after ages
        if a is not None:
            key[vid] = a
    for _ in range(len(vids)):                  # linked nodes take the position of their target (+ epsilon); fixed point
        changed = False
        for vid in vids:
            if vid in key:
                continue
            for ln in (nodes.get(vid) or {}).get("links") or []:
                cat, _, tgt = str(ln.get("to", "")).partition("/")
                if cat == "memories" and tgt in key and ln.get("type") in ("after", "part-of", "about", "same-event", "because"):
                    key[vid] = key[tgt] + 0.001; changed = True; break
        if not changed:
            break
    dated = sorted((v for v in vids if v in key), key=lambda v: (key[v], vids.index(v)))
    return dated + [v for v in vids if v not in key]


def preset_memories(manifest: dict, pid: str | None) -> list[str]:
    """The memory variant ids a preset lists (through `extends`), in slot order."""
    slots = resolve_preset_slots(manifest, pid) if pid else {}
    return list(slots.get("memories") or [])


def preset_language(manifest: dict, pid: str | None) -> str | None:
    """The language of the personality the preset applies, else nothing (RFC 0002 § 3 reading rule, step 1)."""
    if not pid:
        return None
    from .model import resolve_preset_slots, resolve_variant
    for vid in resolve_preset_slots(manifest, pid).get("personality") or []:   # = first(resolved(…), "personality"), without
        v = resolve_variant(manifest, "personality", vid)                        # resolving every memory of the preset (PA-15)
        if v is not None:
            return v.get("language")
    return None


def gist_text(manifest: dict, vid: str, node: dict, pid: str | None = None, cat: str = "memories") -> tuple[str, str]:
    """(language, text): the preset's personality language → the identity's primary language → the only / first entry.
    The same reading rule serves psyche nodes (`cat="psyche"`, RFC 0004 § 3 bis)."""
    gist = node.get("gist") if isinstance(node, dict) else None
    gist = {k: v for k, v in gist.items() if isinstance(k, str) and isinstance(v, str)} if isinstance(gist, dict) else {}
    if not gist:                                 # a gist that is no object, or values that are no text, are ignored (PA-17)
        return "", ""
    want = []
    pl = preset_language(manifest, pid)
    if pl:
        want.append(pl)
    me = variant_owner(manifest, cat, vid)
    il = ((manifest.get("identities") or {}).get(me) or {}).get("language") if me else None
    if il:
        want.append(il)
    low = {k.lower(): k for k in gist}
    for w in want:
        w = w.lower()
        if w in low:
            return low[w], gist[low[w]]
        base = w.split("-")[0]
        for k in low:                            # fr-CA matches fr
            if k.split("-")[0] == base:
                return low[k], gist[low[k]]
    k = next(iter(gist))
    return k, gist[k]


def text_in(obj: dict | None, lang: str) -> str:
    """A language-keyed label in the wanted language, else its first entry."""
    if not isinstance(obj, dict) or not obj:
        return ""
    low = {k.lower(): v for k, v in obj.items()}
    return low.get(lang.lower()) or low.get(lang.split("-")[0].lower()) or next(iter(obj.values()))


def effective_media(manifest: dict, vid: str) -> list[str]:
    """Asset ids of a node's media, following `media_from` (RFC 0002 § 4.5); a cycle yields nothing."""
    seen, cur = set(), vid
    while cur and cur not in seen:
        seen.add(cur)
        rv = resolve_variant(manifest, "memories", cur) or {}
        if rv.get("media"):
            return list(rv["media"])
        cur = str(rv.get("media_from") or "").partition("/")[2]
    return []


def media_source(manifest: dict, vid: str) -> str | None:
    """The memory whose `media` a node shows (itself, or the end of its `media_from` chain); None without media."""
    seen, cur = set(), vid
    while cur and cur not in seen:
        seen.add(cur)
        rv = resolve_variant(manifest, "memories", cur) or {}
        if rv.get("media"):
            return cur
        cur = str(rv.get("media_from") or "").partition("/")[2]
    return None


def when_label(kind: str | None, node: dict, lang: str) -> str:
    """A short, human marker for the timeline: '8 ans', 'age 24–28', '2026-03', or the author's label. A field of the
    wrong type is read as absent (a node file is untrusted: PA-17)."""
    w = node.get("when") if isinstance(node.get("when"), dict) else {}
    lab = text_in(w.get("label"), lang)
    D = lambda p: p.get("date") if isinstance(p.get("date"), str) else ""
    if kind == "period":
        f = w.get("from") if isinstance(w.get("from"), dict) else {}
        t = w.get("to") if isinstance(w.get("to"), dict) else {}
        fa, ta = _age(f.get("age")), _age(t.get("age"))
        if fa is not None or ta is not None:
            fig = f"age {fa:g}" if ta is None else (f"until age {ta:g}" if fa is None else f"age {fa:g}–{ta:g}")
        else:
            fig = " – ".join(x for x in (D(f), D(t)) if x)
    else:
        a = _age(w.get("age"))
        fig = (("~" if w.get("approx") else "") + f"age {a:g}") if a is not None else ""
        if D(w):
            fig = f"{fig}, {D(w)}" if fig else D(w)
    if lab and fig:
        return f"{lab} ({fig})"
    return lab or fig


def shows_other_real_person(manifest: dict, vid: str, node: dict, kept_identities: set[str], identities: dict | None = None) -> bool:
    """Does a media of this node show a real person who is not one of `kept_identities`? (extraction guard, § 4.5)
    `identities`: the table to look real persons up in (the source file's, when the manifest is an extract)."""
    ids = identities if identities is not None else (manifest.get("identities") or {})
    for w in node.get("who") or []:
        if not w.get("shown"):
            continue
        iid = w.get("identity")
        if iid == "self" or iid is None:
            if iid is None and w.get("real"):
                return True
            continue
        if iid in kept_identities:
            continue
        from .selection import reads_as_real
        if iid not in ids or ("fictional" in (ids.get(iid) or {}) and reads_as_real(ids.get(iid))):      # unknown identity = no consent record = real for safety; review 6 F-5: the one reading
            return True
    return False


def media_assets(manifest: dict, vid: str) -> list[dict]:
    A = asset_index(manifest)
    return [A[i] for i in effective_media(manifest, vid) if i in A]
