"""The character draft (COF 1.2.3 tooling contract, docs/draft-contract.md): `cof draft build draft.json -o out/`.

A Python port of tools/shared/cofdraft.js — `normalize` (coercion, ids renumbered as the builder does, links remapped, the three
hard rules applied in code) and `to_cof` (the manifest and members a builder writes). Same output as the JavaScript for the same
draft (tests/test_draft.py compares them through Node). Standard library only. No images here: a folder built from a draft has the
card, the appearance description, the described voice, the memories and the psyche; add images with the builder (or the kit) later.
"""
from __future__ import annotations

import json
import math
import re
import unicodedata
from pathlib import Path

VERSION = "0.1"
ADULT = 18
MORPH = ["human", "humanoid", "anthropomorphic-animal", "quadruped", "avian", "aquatic", "mechanical", "amorphous", "other"]
HUMAN_FORM = {"human", "humanoid", "anthropomorphic-animal"}
GENDERS = ["female", "male", "nonbinary", "other", "unspecified"]
PSY_KINDS = ["value", "belief", "want", "need", "fear", "wound", "stance", "taste", "habit", "contradiction", "rule"]
PSY_PREFIX = {"value": "val", "belief": "bel", "want": "want", "need": "need", "fear": "fear", "wound": "wound", "stance": "stance", "taste": "taste", "habit": "hab", "contradiction": "contra", "rule": "rule"}
STABILITY = ["core", "settled", "shifting", "fragile"]
RISK = ["none", "inappropriate", "dangerous"]
DISCLOSURE = ["open", "guarded", "secret"]
VISIBILITY = ["canon", "personal"]
MEM_LINKS = ["after", "part-of", "about", "because", "same-event"]
PSY_LINKS = ["because", "about", "supports", "conflicts"]
STYLES = ["photo-realistic", "cinematic", "3d-render", "anime", "manga", "comic", "cartoon", "pixel-art", "lego", "clay", "watercolor", "oil-painting", "ink-sketch", "lineart", "low-poly", "voxel", "chibi"]
CONTENT = ["none", "nudity", "sexual", "violence", "gore", "drugs", "profanity", "horror", "political", "religious"]
PERMS = [("avatarPermission", ["onlyAuthor", "onlySeparatelyLicensedPerson", "everyone"]), ("commercialUsage", ["personalNonProfit", "personalProfit", "corporation"]),
         ("modification", ["prohibited", "allowModification", "allowModificationRedistribution"]), ("allowRedistribution", [False, True]), ("creditNotation", ["required", "unnecessary"]),
         ("allowExcessivelyViolentUsage", [False, True]), ("allowSexualUsage", [False, True]), ("allowPoliticalOrReligiousUsage", [False, True]), ("allowAntisocialOrHateUsage", [False, True]),
         ("allowVoiceCloning", [False, True]), ("allowTraining", ["none", "finetune-private", "finetune-public", "any"]), ("allowImpersonationOfRealPerson", [False, True]), ("aiDisclosure", [True, False])]
VOICE_ENUMS = {"gender_presentation": ["", "feminine", "masculine", "androgynous", "neutral", "nonhuman"], "pitch": ["", "very-low", "low", "medium", "high", "very-high"], "rate": ["", "slow", "slow-medium", "medium", "medium-fast", "fast"]}
LANG_RE = re.compile(r"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
DATE_RE = re.compile(r"^-?[0-9]{1,4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?)?$")
SEX_LATIN = ["sex", "sexes", "sexual", "sexually", "sexy", "nude", "nudes", "naked", "nudity", "porn", "porno", "pornographic", "erotic", "erotica", "orgasm", "intercourse", "lewd", "nsfw", "hentai", "fetish", "lingerie", "aroused", "seduce", "seduction", "intimate", "intimacy",
             "sexe", "sexuel", "sexuelle", "sexuels", "sexuelles", "nue", "nues", "nudite", "nudité", "erotique", "érotique", "pornographique", "seduire", "séduire", "deshabille", "déshabillé", "déshabillée", "intime", "intimes", "intimite", "intimité",
             "sexuell", "nackt", "erotisch", "intim", "sexual", "desnudo", "desnuda", "desnudos", "desnudas", "erotico", "erótico", "erotica", "erótica", "íntimo", "íntima"]
SEX_CJK = ["色情", "裸体", "裸體", "性爱", "性愛", "做爱", "做愛", "性行为", "セックス", "エロ", "裸", "性的", "官能", "猥褻", "わいせつ"]
SEX_RE = re.compile(r"(^|[\W_])(" + "|".join(re.escape(w) for w in SEX_LATIN) + r")(?=$|[\W_])", re.I)
NOTES = {
    "minor": "Hard rule: minor character — no intimate, nude or sexual content, and sexual use stays forbidden.",
    "minorStrip": "Hard rule: “{v}” removed (sexual content with a minor character).",
    "real": "Real person: record their consent (rights.consent) before any use as a persona; no image in their likeness without it.",
    "licensed": "Character under third-party rights ({v}): the file is marked “not original”; only the author may embody it until the rights are set.",
    "contraSides": "Contradiction “{v}” left out: it must link exactly two nodes with “conflicts”.",
    "adultContent": "Adult content flagged ({v}): allowed for an adult character; keep it or not, your call.",
    "risk": "{n} psyche node(s) with a declared risk (inappropriate or dangerous): kept and flagged; `cof extract --no-risk` removes them.",
    "secret": "{n} secret item(s): kept (a host never reveals them); your call.",
}


def sexual_hits(text) -> list:
    s = str(text or "")
    out = []
    m = SEX_RE.search(s)
    if m:
        out.append(m.group(2))
    out += [w for w in SEX_CJK if w in s]
    return out


def _s(x, mx=4000) -> str:
    if isinstance(x, bool) or x is None:
        return ""
    if isinstance(x, (int, float)):
        x = _jsnum(x)
    if not isinstance(x, str):
        return ""
    return x.replace("\u0000", "").strip()[:mx]


def _jsnum(x):
    if isinstance(x, float) and x.is_integer():
        return str(int(x))
    return str(x)


def _num(x):
    if isinstance(x, bool):
        return None
    if isinstance(x, str):
        try:
            x = float(x.replace(",", ".", 1))
        except ValueError:
            return None
    if isinstance(x, (int, float)) and math.isfinite(x):
        return x
    return None


def _out(x):
    """a number as JSON writes it in JavaScript (34.0 → 34)"""
    return int(x) if isinstance(x, float) and x.is_integer() else x


def _round(x):  # Math.round
    return math.floor(x + 0.5)


def _clamp(x, lo, hi):
    return min(hi, max(lo, x))


def _pick(x, lst, d):
    return x if x in lst else d


def slug(s) -> str:
    s = unicodedata.normalize("NFKD", str(s or ""))
    s = re.sub(r"[̀-ͯ]", "", s).lower()
    s = re.sub(r"[^a-z0-9:]+", "-", s).strip("-")
    s = re.sub(r"^[^a-z0-9]+", "", s)
    return s[:40]


def _tags(a, n=20) -> list:
    src = a if isinstance(a, list) else a.split(",") if isinstance(a, str) else []
    out = []
    for x in src:
        t = slug(_s(x, 60))
        if t and re.match(r"^[a-z0-9][a-z0-9:-]*$", t) and t not in out:
            out.append(t)
    return out[:n]


def is_minor(d: dict, audience: str = "") -> bool:
    if audience == "minor":
        return True
    a = _num(((d.get("identity") or {}).get("age") or {}).get("value")) if isinstance((d.get("identity") or {}).get("age"), dict) else None
    return a is not None and a < ADULT


def normalize(d0, audience: str = "") -> tuple[dict, list]:
    notes: list = []

    def N(code, hard=False, **p):
        m = NOTES[code]
        for k, v in p.items():
            m = m.replace("{" + k + "}", str(v))
        if not any(x["msg"] == m for x in notes):
            notes.append({"code": code, "msg": m, "hard": hard})

    s = json.loads(json.dumps(d0)) if isinstance(d0, dict) else {}
    d = {"cof_draft": VERSION, "language": _s(s.get("language"), 20) if LANG_RE.match(_s(s.get("language"), 20)) else "en"}
    I0 = s.get("identity") if isinstance(s.get("identity"), dict) else {}
    mo = I0.get("morphology")
    mc0 = mo.get("class") if isinstance(mo, dict) else mo
    I = {"name": _s(I0.get("name"), 120), "fictional": I0.get("fictional") is not False,
         "morphology": {"class": _pick(mc0, MORPH, "other" if audience == "non-human" else "human")}}
    sp = _s(mo.get("species") if isinstance(mo, dict) else I0.get("species"), 80)
    if sp:
        I["morphology"]["species"] = sp
    for k in ("given_name", "family_name", "nickname"):
        v = _s(I0.get(k), 80)
        if v:
            I[k] = v
    if I0.get("gender") in GENDERS:
        I["gender"] = I0["gender"]
    ag = I0.get("age")
    a = _num(ag.get("value") if isinstance(ag, dict) else ag)
    if a is not None and a >= 0:
        I["age"] = {"value": _out(_round(a * 10) / 10), "basis": _pick(ag.get("basis") if isinstance(ag, dict) else "", ["canonical", "apparent"], "canonical" if I["morphology"]["class"] in HUMAN_FORM else "apparent")}
    ip = I0.get("ip") if isinstance(I0.get("ip"), dict) else {}
    fr, bo = _s(ip.get("franchise"), 120) or None, _s(ip.get("based_on"), 120) or None
    I["ip"] = {"original": ip.get("original") is not False and not fr, "franchise": fr, "based_on": bo}
    v = _s(I0.get("summary"), 400)
    if v:
        I["summary"] = v
    tg = _tags(I0.get("tags"), 20)
    if tg:
        I["tags"] = tg
    r = _s(I0.get("real_person_named"), 120)
    if r:
        I["real_person_named"] = r
    d["identity"] = I
    c0 = s.get("card")
    if isinstance(c0, dict):
        c = {}
        for k, mx in (("description", 8000), ("personality", 4000), ("scenario", 4000), ("first_mes", 4000), ("mes_example", 8000)):
            v = _s(c0.get(k), mx)
            if v:
                c[k] = v
        ag2 = [_s(x, 4000) for x in (c0.get("alternate_greetings") if isinstance(c0.get("alternate_greetings"), list) else [])]
        ag2 = [x for x in ag2 if x][:5]
        if ag2:
            c["alternate_greetings"] = ag2
        tg = _tags(c0.get("tags"), 20)
        if tg:
            c["tags"] = tg
        if c:
            d["card"] = c
    mp, seq = {}, {}

    def next_id(p):
        seq[p] = seq.get(p, 0) + 1
        return f"{p}{seq[p]}"
    mems = [n for n in (s.get("memories") if isinstance(s.get("memories"), list) else []) if isinstance(n, dict) and (n.get("kind") or "moment") in ("moment", "period") and _s(n.get("gist"), 1000)]
    psys = [n for n in (s.get("psyche") if isinstance(s.get("psyche"), list) else []) if isinstance(n, dict) and n.get("kind") in PSY_KINDS and _s(n.get("gist"), 1000)]
    for i, n in enumerate(mems):
        nid = next_id("ep" if (n.get("kind") or "moment") == "period" else "ev")
        mp["memories/" + (str(n["id"]) if n.get("id") is not None else f"#{i}")] = "memories/" + nid
        n["_nid"] = nid
    for i, n in enumerate(psys):
        nid = next_id(PSY_PREFIX[n["kind"]])
        mp["psyche/" + (str(n["id"]) if n.get("id") is not None else f"#{i}")] = "psyche/" + nid
        n["_nid"] = nid

    def links(arr, allowed, me):
        out = []
        for l in arr if isinstance(arr, list) else []:
            if not isinstance(l, dict):
                continue
            to = mp.get(str(l.get("to")))
            if to and to != me and l.get("type") in allowed and not any(x["to"] == to and x["type"] == l["type"] for x in out):
                out.append({"to": to, "type": l["type"]})
        return out[:10]
    d["memories"] = []
    for n in mems:
        o = {"id": n["_nid"], "kind": "period" if n.get("kind") == "period" else "moment", "gist": _s(n["gist"], 1000)}
        lb = _s(n.get("label"), 80)
        if lb:
            o["label"] = lb
        if isinstance(n.get("when"), dict):
            w = {}
            for k in ("age", "from_age", "to_age"):
                x = _num(n["when"].get(k))
                if x is not None and x >= 0:
                    w[k] = _out(x)
            dt = _s(n["when"].get("date"), 20)
            if DATE_RE.match(dt):
                w["date"] = dt
            wl = _s(n["when"].get("label"), 120)
            if wl:
                w["label"] = wl
            if w:
                o["when"] = w
        who = []
        for x in n.get("who") if isinstance(n.get("who"), list) else []:
            e = {"label": _s(x.get("label") or x.get("name"), 80)} if isinstance(x, dict) else {"label": _s(x, 80)}
            if isinstance(x, dict) and x.get("real") is True:
                e["real"] = True
            if e["label"]:
                who.append(e)
        if who:
            o["who"] = who[:10]
        wh = _s(n["where"].get("label") if isinstance(n.get("where"), dict) else n.get("where"), 120)
        if wh:
            o["where"] = wh
        if isinstance(n.get("felt_then"), dict):
            f = {}
            vv = slug(_s(n["felt_then"].get("value"), 40))
            if vv:
                f["value"] = vv
            for k in ("pleasure", "arousal"):
                x = _num(n["felt_then"].get(k))
                if x is not None:
                    f[k] = _out(_clamp(_round(x * 100) / 100, -1, 1))
            if f:
                o["felt_then"] = f
        x = _num(n.get("salience"))
        if x is not None:
            o["salience"] = _clamp(_round(x), 0, 100)
        o["visibility"] = _pick(n.get("visibility"), VISIBILITY, "canon")
        o["disclosure"] = _pick(n.get("disclosure"), DISCLOSURE, "open")
        ln = links(n.get("links"), MEM_LINKS, "memories/" + n["_nid"])
        if ln:
            o["links"] = ln
        tg = _tags(n.get("tags"), 10)
        if tg:
            o["tags"] = tg
        d["memories"].append(o)
    d["psyche"] = []
    for n in psys:
        o = {"id": n["_nid"], "kind": n["kind"], "gist": _s(n["gist"], 1000)}
        lb = _s(n.get("label"), 80)
        if lb:
            o["label"] = lb
        x = _num(n.get("strength"))
        o["strength"] = 50 if x is None else _clamp(_round(x), 0, 100)
        o["stability"] = "core" if n.get("core") is True else _pick(n.get("stability"), STABILITY, "core" if n["kind"] == "rule" else "settled")
        o["risk"] = _pick(n.get("risk"), RISK, "none")
        o["disclosure"] = _pick(n.get("disclosure"), DISCLOSURE, "open")
        o["visibility"] = _pick(n.get("visibility"), VISIBILITY, "canon")
        x = _num(n.get("since_age"))
        if x is not None and x >= 0:
            o["since_age"] = _out(x)
        if n["kind"] in ("stance", "taste"):
            x = _num(n.get("valence"))
            if x is not None:
                o["valence"] = _clamp(_round(x), -100, 100)
        if n["kind"] == "stance":
            ab0 = n.get("about")
            ab = _s(("user" if ab0.get("user") else ab0.get("label") or ab0.get("node")) if isinstance(ab0, dict) else ab0, 120)
            if ab:
                o["about"] = mp.get(ab, ab)
        ln = links(n.get("links"), PSY_LINKS, "psyche/" + n["_nid"])
        if ln:
            o["links"] = ln
        tg = _tags(n.get("tags"), 10)
        if tg:
            o["tags"] = tg
        d["psyche"].append(o)
    while True:
        bad = next((n for n in d["psyche"] if n["kind"] == "contradiction" and len([l for l in n.get("links", []) if l["type"] == "conflicts" and l["to"].startswith("psyche/")]) < 2), None)
        if not bad:
            break
        d["psyche"] = [n for n in d["psyche"] if n is not bad]
        N("contraSides", v=bad.get("label") or bad["id"])
        for n in d["psyche"] + d["memories"]:
            if "links" in n:
                n["links"] = [l for l in n["links"] if l["to"] != "psyche/" + bad["id"]]
                if not n["links"]:
                    del n["links"]
    for n in d["psyche"]:
        if n["kind"] == "contradiction":
            k, keep = 0, []
            for l in n["links"]:
                if l["type"] == "conflicts" and l["to"].startswith("psyche/"):
                    k += 1
                    if k > 2:
                        continue
                keep.append(l)
            n["links"] = keep
    P0 = s.get("preset") if isinstance(s.get("preset"), dict) else {}
    content = []
    for c in P0.get("content") if isinstance(P0.get("content"), list) else []:
        if c in CONTENT and c != "none" and c not in content:
            content.append(c)
    d["preset"] = {"label": _s(P0.get("label"), 80) or (I["name"] or "Default"), "style": _pick(P0.get("style"), STYLES, "cartoon"),
                   "language": _s(P0.get("language"), 20) if LANG_RE.match(_s(P0.get("language"), 20)) else d["language"], "content": content}
    v = _s(P0.get("scene"), 600)
    if v:
        d["preset"]["scene"] = v
    e = slug(_s(P0.get("environment"), 40))
    if e:
        d["preset"]["environment"] = e
    A0 = s.get("appearance")
    if isinstance(A0, dict):
        a_ = {}
        v = _s(A0.get("description"), 2000)
        if v:
            a_["description"] = v
        if A0.get("presentation") in ("feminine", "masculine", "androgynous", "neutral"):
            a_["presentation"] = A0["presentation"]
        if A0.get("skin_tone") in ("neutral", "light", "medium", "deep"):
            a_["skin_tone"] = A0["skin_tone"]
        for k in ("build", "hair"):
            x = _s(A0.get(k), 120 if k == "hair" else 40)
            if x:
                a_[k] = x
        if a_:
            d["appearance"] = a_
    V0 = s.get("voice")
    if isinstance(V0, dict):
        vo = {}
        t = _s(V0.get("description"), 1000)
        if t:
            vo["description"] = t
        for k, lst in VOICE_ENUMS.items():
            if V0.get(k) in lst and V0.get(k):
                vo[k] = V0[k]
        for k in ("age_perceived", "accent", "register"):
            x = _s(V0.get(k), 60)
            if x:
                vo[k] = x
        tb0 = V0.get("timbre")
        tb = [_s(x, 30) for x in (tb0 if isinstance(tb0, list) else tb0.split(",") if isinstance(tb0, str) else [])]
        tb = [x for x in tb if x][:6]
        if tb:
            vo["timbre"] = tb
        if vo:
            d["voice"] = vo
    R0 = s.get("rights") if isinstance(s.get("rights"), dict) else {}
    d["rights"] = {}
    for k, vals in PERMS:
        v = R0.get(k, None)
        d["rights"][k] = v if k in R0 and any(type(v) is type(x) and v == x for x in vals) else vals[0]   # Array.includes: no 1 == True
    c = _s(R0.get("creator"), 120)
    if c:
        d["rights"]["creator"] = c
    if isinstance(s.get("generated"), dict):
        g = s["generated"]
        d["generated"] = {"provider": _s(g.get("provider"), 60), "model": _s(g.get("model"), 120), "mode": _pick(g.get("mode"), ["assisted", "automatic", "manual"], "manual"), "date": _s(g.get("date"), 40)}
    if I["fictional"] is False:
        d["rights"]["allowImpersonationOfRealPerson"] = False
        N("real", True)
    if not I["ip"]["original"]:
        N("licensed", True, v=I["ip"]["franchise"] or I["ip"]["based_on"] or "?")
    if is_minor(d, audience):
        N("minor", True)
        d["rights"]["allowSexualUsage"] = False
        d["preset"]["content"] = [x for x in d["preset"]["content"] if x not in ("nudity", "sexual")]

        def strip(label):
            N("minorStrip", True, v=label)
        if "card" in d:
            for k in list(d["card"].keys()):
                if k == "tags":
                    keep = [x for x in d["card"]["tags"] if not sexual_hits(x.replace("-", " ")) and x != "nsfw"]
                    if len(keep) != len(d["card"]["tags"]):
                        strip("card.tags")
                    d["card"]["tags"] = keep
                elif k == "alternate_greetings":
                    keep = [x for x in d["card"][k] if not sexual_hits(x)]
                    if len(keep) != len(d["card"][k]):
                        strip("card.alternate_greetings")
                    d["card"][k] = keep
                elif sexual_hits(d["card"][k]):
                    strip("card." + k)
                    del d["card"][k]
        if "tags" in I:
            keep = [x for x in I["tags"] if not sexual_hits(x.replace("-", " ")) and x != "nsfw"]
            if len(keep) != len(I["tags"]):
                strip("identity.tags")
            I["tags"] = keep
        if I.get("summary") and sexual_hits(I["summary"]):
            strip("identity.summary")
            del I["summary"]
        dropped = set()
        for cat in ("memories", "psyche"):
            keep = []
            for n in d[cat]:
                if sexual_hits(n["gist"] + " " + n.get("label", "")):
                    dropped.add(f"{cat}/{n['id']}")
                    strip(n.get("label") or n["id"])
                else:
                    keep.append(n)
            d[cat] = keep
        for n in d["memories"] + d["psyche"]:
            if "links" in n:
                n["links"] = [l for l in n["links"] if l["to"] not in dropped]
                if not n["links"]:
                    del n["links"]
        if d.get("appearance", {}).get("description") and sexual_hits(d["appearance"]["description"]):
            strip("appearance.description")
            del d["appearance"]["description"]
        if d["preset"].get("scene") and sexual_hits(d["preset"]["scene"]):
            strip("preset.scene")
            del d["preset"]["scene"]
    elif any(x in ("nudity", "sexual") for x in d["preset"]["content"]):
        N("adultContent", v=", ".join(x for x in d["preset"]["content"] if x in ("nudity", "sexual")))
    n_r = len([x for x in d["psyche"] if x["risk"] != "none"])
    if n_r:
        N("risk", n=n_r)
    n_s = len([x for x in d["psyche"] + d["memories"] if x["disclosure"] == "secret"])
    if n_s:
        N("secret", n=n_s)
    if "card" in d and not d["card"]:
        del d["card"]
    return d, notes


def _T(lang, s):
    return {lang: s}


def _card(d):
    c, I = d.get("card") or {}, d["identity"]
    g = d.get("generated") or {}
    gen = f" ({g.get('provider') or '?'} / {g['model']})" if g.get("model") else ""
    return {"spec": "chara_card_v3", "spec_version": "3.0", "data": {
        "name": I["name"], "description": c.get("description") or I.get("summary") or "", "personality": c.get("personality", ""), "scenario": c.get("scenario", ""), "first_mes": c.get("first_mes", ""),
        "mes_example": c.get("mes_example", ""), "creator_notes": "Draft written with a language model in the COF builder" + gen + ", to be reviewed by its author. COF draft " + VERSION + ".",
        "system_prompt": "", "post_history_instructions": "", "alternate_greetings": c.get("alternate_greetings", []), "tags": c.get("tags") or I.get("tags") or [],
        "creator": d["rights"].get("creator", ""), "character_version": "1.0.0", "extensions": {}, "group_only_greetings": []}}


def _mem_node(n, lang):
    o = {"gist": _T(lang, n["gist"]), "nature": ["experienced"]}
    w = n.get("when") or {}
    ww = {}
    if n["kind"] == "period":
        if w.get("from_age") is not None or w.get("age") is not None:
            ww["from"] = {"age": {"value": w["from_age"] if w.get("from_age") is not None else w["age"], "unit": "years"}}
        if w.get("to_age") is not None:
            ww["to"] = {"age": {"value": w["to_age"], "unit": "years"}}
    else:
        if w.get("age") is not None:
            ww["age"] = {"value": w["age"], "unit": "years"}
        if w.get("date"):
            ww["date"] = w["date"]
    if w.get("label"):
        ww["label"] = _T(lang, w["label"])
    if ww:
        o["when"] = ww
    if n.get("where"):
        o["where"] = {"label": _T(lang, n["where"])}
    if n.get("who"):
        o["who"] = [dict({"label": _T(lang, x["label"])}, **({"real": True} if x.get("real") else {})) for x in n["who"]]
    if n.get("felt_then"):
        f, ft = {}, n["felt_then"]
        if ft.get("value"):
            f["category"] = {"set": "everyday", "value": ft["value"]}
        pad = {k: ft[k] for k in ("pleasure", "arousal") if ft.get(k) is not None}
        if pad:
            f["pad"] = pad
        if f:
            o["felt_then"] = f
    if n.get("salience") is not None:
        o["salience"] = n["salience"]
    o["fidelity"] = "clear"
    ln = [{"to": l["to"], "type": l["type"]} for l in n.get("links", []) if l["to"].startswith("memories/") and l["type"] in MEM_LINKS]
    if ln:
        o["links"] = ln
    if n.get("tags"):
        o["tags"] = n["tags"]
    o["origin"], o["visibility"], o["disclosure"] = "authored", n.get("visibility") or "canon", n.get("disclosure") or "open"
    return o


def _psy_node(n, lang):
    o = {"gist": _T(lang, n["gist"]), "strength": n["strength"], "stability": n["stability"]}
    if n.get("risk") and n["risk"] != "none":
        o["risk"] = n["risk"]
    if n.get("since_age") is not None:
        o["since"] = {"age": {"value": n["since_age"], "unit": "years"}}
    if n.get("valence") is not None:
        o["valence"] = n["valence"]
    if n["kind"] == "stance" and n.get("about"):
        ab = n["about"]
        o["about"] = {"user": True} if ab == "user" else {"node": ab} if re.match(r"^(memories|psyche)/[a-z0-9][a-z0-9.-]*$", ab) else {"label": _T(lang, ab)}
    o["origin"], o["visibility"], o["disclosure"] = "authored", n.get("visibility") or "canon", n.get("disclosure") or "open"
    ln = [{"to": l["to"], "type": l["type"]} for l in n.get("links", []) if l["type"] in PSY_LINKS]
    if ln:
        o["links"] = ln
    if n.get("tags"):
        o["tags"] = n["tags"]
    return o


def _json(o) -> bytes:
    return (json.dumps(o, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def to_cof(d: dict, *, now: str, id: str, voice: dict | None = None, generator: str | None = None) -> tuple[dict, dict]:
    """(manifest, {path: bytes}) — the same as COFDRAFT.toCof without media."""
    I, lang = d["identity"], d["language"]
    files: dict = {}
    elements, slots = {}, {}
    age = {"value": I["age"]["value"], "unit": "years", "basis": I["age"].get("basis") or "canonical"} if I.get("age") else None
    style = d["preset"]["style"]
    files["elements/personality/p1/card.json"] = _json(_card(d))
    elements["personality"] = {"variants": {"p1": {"kind": "card", "label": I["name"], "card": "elements/personality/p1/card.json", "language": lang}}}
    slots["personality"] = ["p1"]
    app = {}
    if d.get("appearance", {}).get("description"):
        app["d1"] = {"kind": "description", "label": I["name"] + " — description", "text": d["appearance"]["description"]}
    if app:
        elements["appearance"] = {"variants": app}
        slots["appearance"] = list(app)
    if d.get("voice") or voice:
        kv, V = (json.loads(json.dumps(voice)) if voice else None), d.get("voice") or {}
        canonical = dict({"gender_presentation": "", "age_perceived": "", "accent": "", "pitch": {"range": ""}, "rate": "", "loudness": "", "timbre": [], "expressivity": ""}, **(kv["canonical"] if kv else {}))
        for k in ("gender_presentation", "age_perceived", "accent", "rate"):
            if V.get(k):
                canonical[k] = V[k]
        if V.get("pitch"):
            canonical["pitch"] = dict(canonical["pitch"], range=V["pitch"])
        if V.get("timbre"):
            canonical["timbre"] = [x.lower() for x in V["timbre"]]
        prof = {"canonical": canonical, "speech_style": dict({"register": "neutral", "fillers": [], "laugh": "", "pauses": "short"}, **(kv["speech_style"] if kv else {}), **({"register": V["register"]} if V.get("register") else {})),
                "emotion_range": kv["emotion_range"] if kv else ["neutral"], "samples": []}
        if V.get("description"):
            prof["prompt_renderings"] = {"generic": V["description"]}
        if kv:
            prof["kit"] = dict(kv["kit"], id=kv["id"])
        files["elements/voice/v1/profile.json"] = _json(prof)
        lbl = ((kv["label"].get(lang) or kv["label"]["en"]) if kv and kv.get("label") else "Voice") + " — description only"
        elements["voice"] = {"variants": {"v1": {"kind": "described", "label": lbl, "language": d["preset"]["language"] or lang, "profile": "elements/voice/v1/profile.json"}}}
        slots["voice"] = ["v1"]
    if d["memories"]:
        V = {}
        for n in d["memories"]:
            p = f"elements/memories/{n['id']}/memory.json"
            files[p] = _json(_mem_node(n, lang))
            V[n["id"]] = {"kind": n["kind"], "label": n.get("label") or n["gist"][:60], "memory": p, "identity": "id1"}
        elements["memories"] = {"variants": V}
        slots["memories"] = list(V)
    if d["psyche"]:
        V = {}
        for n in d["psyche"]:
            p = f"elements/psyche/{n['id']}/psyche-node.json"
            files[p] = _json(_psy_node(n, lang))
            V[n["id"]] = {"kind": n["kind"], "label": n.get("label") or n["gist"][:60], "node": p, "identity": "id1", "strength": n["strength"]}
        elements["psyche"] = {"variants": V}
        slots["psyche"] = list(V)
    rec = {"name": I["name"]}
    for k in ("given_name", "family_name", "nickname"):
        if I.get(k):
            rec[k] = I[k]
    if I.get("summary"):
        rec["summary"] = I["summary"]
    rec["fictional"] = I["fictional"]
    rec["morphology"] = dict({"class": I["morphology"]["class"]}, **({"species": I["morphology"]["species"]} if I["morphology"].get("species") else {}))
    if I.get("gender") and I["gender"] != "unspecified":
        rec["gender"] = I["gender"]
    rec["language"] = lang
    preset = {"label": d["preset"]["label"], "identity": "id1", "slots": slots, "style": style}
    if age:
        preset["age_override"] = age
    prompts = {}
    if d["preset"].get("scene"):
        prompts["scene"] = _T(d["preset"]["language"], d["preset"]["scene"])
    if d.get("card", {}).get("first_mes"):
        prompts["greeting"] = _T(d["preset"]["language"], d["card"]["first_mes"])
    if prompts:
        preset["prompts"] = prompts
    content = list(d["preset"]["content"])
    for n in d["psyche"]:
        t = {"inappropriate": "psyche-inappropriate", "dangerous": "psyche-dangerous"}.get(n["risk"])
        if t and t not in content:
            content.append(t)
    manual = []
    for x in ["ai-generated"] + I.get("tags", []):
        if x not in manual:
            manual.append(x)
    perms = {k: d["rights"][k] for k, _ in PERMS}
    cof = "1.2" if d["psyche"] else "1.1" if (d["memories"] or "prompts" in preset or "gender" in rec) else "1.0"
    g = d.get("generated") or {}
    langs = []
    for x in (lang, d["preset"]["language"]):
        if x not in langs:
            langs.append(x)
    manifest = {"cof": cof, "id": id, "name": I["name"], **({"nickname": I["nickname"]} if I.get("nickname") else {}), **({"summary": I["summary"]} if I.get("summary") else {}),
                "fictional": I["fictional"], "morphology": rec["morphology"], "languages": langs, "identities": {"id1": rec}, "default_identity": "id1",
                "tags": {"auto": [], "manual": manual[:30], "content": content or ["none"],
                         "ip": {"original": True, "franchise": None, "based_on": None} if I["ip"]["original"] else {"original": False, "franchise": I["ip"]["franchise"], "based_on": I["ip"]["based_on"]}},
                "elements": elements, "presets": {"default": preset}, "default_preset": "default",
                "priorities": {"visual": ["identity_weights", "images", "avatar", "descriptive"], "voice": ["samples", "described"], "by_target": {"game-3d": {"visual": ["avatar", "images", "identity_weights", "descriptive"]}, "chat-text": {"visual": ["descriptive", "images"]}, "video-realtime": {"visual": ["avatar", "images", "identity_weights", "descriptive"]}}},
                "mapping_vocabularies": {}, "assets": [], "size_class": "lite", "container": {"aligned": 0, "executableContent": "none"},
                "rights": {"permissions": perms, "consent": None},
                "provenance": {"created": now, "modified": now, "generator": generator or "cof-draft/" + VERSION, "source": [f"model:{g.get('provider') or '?'}/{g['model']} ({g.get('mode') or 'draft'})"] if g.get("model") else [], "c2pa": None, "signatures": []},
                "metadata": {"@context": {"dc": "http://purl.org/dc/elements/1.1/"}, "dc:creator": [d["rights"].get("creator", "")]}, "extensions": {}}
    return manifest, files


def build(draft_path, out_dir, *, audience: str = "", now: str | None = None, id: str | None = None) -> tuple[Path, list]:
    from datetime import datetime, timezone
    import os
    raw = json.loads(Path(draft_path).read_text("utf-8"))
    d, notes = normalize(raw, audience)
    if not d["identity"]["name"]:
        raise ValueError("the draft has no identity.name")
    now = now or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not id:
        alpha = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
        t, s = int(datetime.now(timezone.utc).timestamp() * 1000), ""
        for _ in range(10):
            s = alpha[t % 32] + s
            t //= 32
        id = s + "".join(alpha[b % 32] for b in os.urandom(16))
    manifest, files = to_cof(d, now=now, id=id, generator="cof-cli (cof draft build)")
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "manifest.json").write_bytes(_json(manifest))
    for p, b in files.items():
        f = out / p
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b)
    return out, notes
