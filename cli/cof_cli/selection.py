"""Weighted selection of memories and psyche nodes (COF 1.2.3, docs/IMPLEMENTING.md § 7 quater).

What a host gives the model for one moment of a conversation: the preset's memories and psyche nodes, filtered by the
rules that are never weighted away (personal, secret, dangerous, explicit, time, consent), scored from documented
features, then picked under a budget — top-k at temperature 0, softmax sampling without replacement above it, with a
seeded generator (mulberry32) so that a JavaScript port draws exactly the same items.

Pure functions: the only I/O is reading the node files through `memories.load_nodes` / `psyche.load_nodes`; rendering
reuses `convert.memory_section` and `psyche.soul_section` on a copy of the manifest whose preset lists only the picked ids.
Every number below is a default of the spec; change them there first.
"""
from __future__ import annotations

import copy
import math
import re
import unicodedata
from pathlib import Path

from .memories import FIDELITY_WEIGHT, _age, birth_years, node_point, timeline
from .memories import load_nodes as load_memory_nodes
from .model import (ADULT, default_preset_id, effective_permissions, preset_age, preset_life_age, preset_owner,
                    resolve_preset_slots, resolve_variant)
from .psyche import KIND_ORDER, conflicts_of, gist_text
from .psyche import load_nodes as load_psyche_nodes

# ---- defaults of § 7 quater -------------------------------------------------------------------------------------------
WEIGHTS = {"base": 0.40, "focus": 0.25, "lexical": 0.15, "link": 0.10, "recency": 0.05, "fidelity": 0.05}
FEATURE_ORDER = ("base", "focus", "lexical", "link", "recency", "fidelity")     # summation order (same floats in every port)
MEMORY_FEATURES = FEATURE_ORDER
PSYCHE_FEATURES = ("base", "focus", "lexical", "link")
DEFAULT_SALIENCE = 50            # RFC 0002 § 4.2 allows deriving it from felt_then; the spec does not (one rule, every port)
DEFAULT_STRENGTH = 50            # RFC 0004 § 3 bis default
HALF_LIFE = 10.0                 # years: recency halves every ten years before « now »
UNKNOWN_RECENCY = 0.5            # undated memory, or no common axis with « now »
FORCED_NEIGHBOUR = 0.5           # what a forced item (core node, stance toward the user) passes to its neighbours
LINK_TYPES = ("because", "about", "part-of", "supports", "conflicts")
PERIOD_CAP = 2                   # moments per period
TOKEN_OVERHEAD = 8               # per item, for the marker line the renderers add
DEFAULT_BUDGET = 12              # items
MIN_TOKEN_LEN = 3                # code points
STOPWORDS = frozenset("""
the and for with you your yours about what that this these those tell from have has had are was were will would
could should there their them they then than when where which who whom why how into onto over under again still
just very much more most some any all can not but its our ours out off yes
les des une est que qui quoi pour avec dans sur pas mon ton son mes tes ses nos vos leur leurs nous vous elle elles
ils lui moi toi ces cet cette aux par plus mais donc car comme quand tout tous toutes encore aussi bien tres
""".split())

_SCALE = 1_000_000               # scores are quantised to 1e-6 points before any comparison


# ---- the seeded generator --------------------------------------------------------------------------------------------

def mulberry32(seed: int):
    """The PRNG of the spec: 32-bit state, one float in [0, 1) per call. Same bits as the usual JavaScript one-liner
    (`a = a + 0x6D2B79F5 | 0; t = Math.imul(a ^ a >>> 15, 1 | a); …`)."""
    M = 0xFFFFFFFF
    state = [int(seed) & M]

    def nxt() -> float:
        a = (state[0] + 0x6D2B79F5) & M
        state[0] = a
        t = ((a ^ (a >> 15)) * (a | 1)) & M
        t = ((t + (((t ^ (t >> 7)) * (t | 61)) & M)) & M) ^ t
        return ((t ^ (t >> 14)) & M) / 4294967296
    return nxt


# ---- text folding and tokens -----------------------------------------------------------------------------------------

def fold(text: str) -> str:
    """NFKD, combining marks (category Mn) removed, lower case, whitespace collapsed and trimmed."""
    s = unicodedata.normalize("NFKD", str(text or ""))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower()
    return " ".join(s.split())


def tokens(text: str) -> set[str]:
    """Maximal runs of letters and digits (Unicode categories L* and N*) of the folded text, at least three code points
    long, stopwords removed."""
    out, cur = set(), []
    for c in fold(text) + " ":
        if unicodedata.category(c)[0] in "LN":
            cur.append(c)
            continue
        if cur:
            w = "".join(cur)
            if len(w) >= MIN_TOKEN_LEN and w not in STOPWORDS:
                out.add(w)
            cur = []
    return out


def _label_values(lab) -> list[str]:
    return [str(v) for v in lab.values() if isinstance(v, str)] if isinstance(lab, dict) else []


# ---- time ------------------------------------------------------------------------------------------------------------

def _date_parts(d) -> tuple[int, ...] | None:
    if not isinstance(d, str):
        return None
    m = re.match(r"^(-?\d{1,4})(?:-(\d{2})(?:-(\d{2}))?)?$", d)
    if not m:
        return None
    return tuple(int(x) for x in m.groups() if x is not None)


def _date_cmp(a, b) -> int | None:
    """Compare two partial ISO dates at their common precision (RFC 0002 § 4.3): -1, 0, 1; None if one is unreadable."""
    pa, pb = _date_parts(a), _date_parts(b)
    if pa is None or pb is None:
        return None
    n = min(len(pa), len(pb))
    return (pa[:n] > pb[:n]) - (pa[:n] < pb[:n])


def _year(d) -> float | None:
    p = _date_parts(d)
    if p is None:
        return None
    y, mo, da = p[0], (p[1] if len(p) > 1 else 7), (p[2] if len(p) > 2 else 15)
    return y + (mo - 1) / 12 + (da - 1) / 365


class Now:
    """« Now » on two axes: an age (years) and a date (partial ISO), each possibly unknown."""

    def __init__(self, age: float | None, date: str | None, source: str):
        self.age, self.date, self.source = age, date, source

    def as_dict(self) -> dict:
        return {"age": self.age, "date": self.date, "source": self.source}


def parse_now(value) -> tuple[float | None, str | None]:
    """'29', '29.5' → an age; 'YYYY', 'YYYY-MM', 'YYYY-MM-DD' → a date. Anything else: ValueError."""
    if value is None or value == "":
        return None, None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value), None
    s = str(value).strip()
    if re.fullmatch(r"\d{1,3}(\.\d+)?", s):
        return float(s), None
    if _date_parts(s) is not None and len(s) >= 4:
        return None, s
    raise ValueError(f"--now: {value!r} is neither an age (29) nor a date (YYYY, YYYY-MM, YYYY-MM-DD)")


def resolve_now(manifest: dict, mem_nodes: dict, pid: str, value=None) -> Now:
    """The given age or date, the other axis derived through the file's implied birth year (median, as `timeline`);
    nothing given: the preset's life age (RFC 0004 § 3 ter), the canonical present of that preset."""
    by = birth_years(manifest, mem_nodes)
    birth = sorted(by)[len(by) // 2] if by else None
    age, date = parse_now(value)
    source = "given"
    if age is None and date is None:
        age, source = preset_life_age(manifest, pid), "preset-life-age"
        if age is None:
            return Now(None, None, "unknown")
    if age is None and date is not None and birth is not None:
        age = _year(date) - birth
    return Now(age, date, source)


def _point_age(p, birth: float | None) -> float | None:
    """A point {age?, date?} as an age: its age, else its date minus the implied birth year."""
    if not isinstance(p, dict):
        return None
    a = _age(p.get("age"))
    if a is None and birth is not None and _year(p.get("date")) is not None:
        a = _year(p.get("date")) - birth
    return a


def _before(p, now: Now, birth: float | None, strict: bool) -> bool | None:
    """Is point `p` before « now » (strict: <, else ≤)? Ages first, then dates at common precision; None: no common axis."""
    pa = _point_age(p, birth)
    if pa is not None and now.age is not None:
        return pa < now.age if strict else pa <= now.age
    if isinstance(p, dict) and p.get("date") and now.date:
        c = _date_cmp(p["date"], now.date)
        if c is not None:
            return c < 0 if strict else c <= 0
    return None


# ---- the items -------------------------------------------------------------------------------------------------------

def _refs(manifest: dict, cat: str, vid: str, node: dict, rv: dict) -> set[str]:
    """The keys an item is indexed on (§ 7 quater, focus): tags, the item itself, the people, places and objects it is
    tied to (RFC 0005), a stance's subject."""
    K = {f"tag:{t}" for t in node.get("tags") or [] if isinstance(t, str)}
    K.add(f"node:{cat}/{vid}")

    def person(w):
        if not isinstance(w, dict):
            return
        if w.get("identity") and w["identity"] != "self":
            K.add(f"person:{w['identity']}")
        K.update(f"label:{fold(x)}" for x in _label_values(w.get("label")))

    def thing(w, refkey):
        if not isinstance(w, dict):
            return
        if w.get(refkey):
            K.add(f"ref:{w[refkey]}")
        K.update(f"label:{fold(x)}" for x in _label_values(w.get("label")))

    for w in node.get("who") or []:
        person(w)
    wh = node.get("where")
    for w in (wh if isinstance(wh, list) else [wh] if wh else []):
        thing(w, "environment")
    for w in node.get("what") or []:
        thing(w, "item")
    if cat == "memories":                         # a 1.1 link to an accessory reads as an object (RFC 0005 § 2.2)
        for ln in node.get("links") or []:
            c, _, t = str((ln or {}).get("to", "")).partition("/")
            if c and c != "memories" and (resolve_variant(manifest, c, t) or {}).get("kind") == "accessory":
                K.add(f"ref:{c}/{t}")
    ab = node.get("about")
    if cat == "psyche" and isinstance(ab, dict):
        if ab.get("user"):
            K.add("person:user")
        if ab.get("identity"):
            K.add(f"person:{ab['identity']}")
        if ab.get("node"):
            K.add(f"node:{ab['node']}")
        K.update(f"label:{fold(x)}" for x in _label_values(ab.get("label")))
    return K


def _bag(cat: str, node: dict, rv: dict) -> set[str]:
    """The words an item is matched on (§ 7 quater, lexical): every gist language, the variant label, the tags, the
    labels of when / who / where / what and a stance's subject."""
    parts = _label_values(node.get("gist")) + [str(rv.get("label") or "")]
    parts += [str(t) for t in node.get("tags") or [] if isinstance(t, str)]
    parts += _label_values((node.get("when") or {}).get("label")) if isinstance(node.get("when"), dict) else []
    wh = node.get("where")
    for w in (node.get("who") or []) + (wh if isinstance(wh, list) else [wh] if wh else []) + (node.get("what") or []):
        if isinstance(w, dict):
            parts += _label_values(w.get("label"))
    if isinstance(node.get("about"), dict):
        parts += _label_values(node["about"].get("label"))
    out: set[str] = set()
    for p in parts:
        out |= tokens(p)
    return out


def focus_keys(manifest: dict, focus) -> set[str]:
    """Focus strings → keys: `tag:<slug>`, `label:<text>`, `user`, `<category>/<id>` (a memory or node → `node:`, any
    other element → `ref:`), a cast identity id → `person:`; any other bare word → `tag:<word>` and `label:<word>`."""
    ids = set((manifest.get("identities") or {}).keys())
    F: set[str] = set()
    for f in focus or []:
        f = str(f).strip()
        if not f:
            continue
        if f.startswith("tag:"):
            F.add("tag:" + f[4:])
        elif f.startswith("label:"):
            F.add("label:" + fold(f[6:]))
        elif f == "user":
            F.add("person:user")
        elif "/" in f:
            F.add(("node:" if f.split("/", 1)[0] in ("memories", "psyche") else "ref:") + f)
        elif f in ids:
            F.add("person:" + f)
        else:
            F.add("tag:" + f); F.add("label:" + fold(f))
    return F


def _period_members(manifest: dict, mem: dict, vids: list[str]) -> dict[str, set[str]]:
    """moment id → the periods (among `vids`) it belongs to: `part-of`, else by dates inside both bounds on one axis
    (ages, else dates at common precision), unless the moment is linked `after` the period (RFC 0002 § 4.3)."""
    kind = {v: (resolve_variant(manifest, "memories", v) or {}).get("kind") for v in vids}
    periods = [v for v in vids if kind[v] == "period"]
    out: dict[str, set[str]] = {}
    for v in vids:
        if kind[v] != "moment":
            continue
        n = mem.get(v) or {}
        links = [(str(l.get("to", "")), l.get("type")) for l in n.get("links") or [] if isinstance(l, dict)]
        got = {t.partition("/")[2] for t, ty in links if ty == "part-of" and t.startswith("memories/")}
        after = {t.partition("/")[2] for t, ty in links if ty == "after" and t.startswith("memories/")}
        w = n.get("when") or {}
        for p in periods:
            if p in got or p in after:
                continue
            pw = (mem.get(p) or {}).get("when") or {}
            f, t = pw.get("from") or {}, pw.get("to") or {}
            a, fa, ta = _age(w.get("age")), _age(f.get("age")), _age(t.get("age"))
            if a is not None and fa is not None and ta is not None:
                if fa <= a <= ta:
                    got.add(p)
                continue
            if w.get("date") and f.get("date") and t.get("date"):
                c1, c2 = _date_cmp(f["date"], w["date"]), _date_cmp(w["date"], t["date"])
                if c1 is not None and c2 is not None and c1 <= 0 and c2 <= 0:
                    got.add(p)
        out[v] = {p for p in got if p in periods}
    return out


def _consent_scope(manifest: dict, iid: str | None) -> list[str] | None:
    """Scope of a real person's consent record; None when the identity is fictional (or unknown and not declared real)."""
    ids = manifest.get("identities") or {}
    ident = ids.get(iid or "") if ids else {"fictional": manifest.get("fictional"), "consent": (manifest.get("rights") or {}).get("consent")}
    if (ident or {}).get("fictional") is not False:
        return None
    own = (ident or {}).get("consent")
    if own is None and (not ids or len(ids) == 1):
        own = (manifest.get("rights") or {}).get("consent")
    return list((own or {}).get("scope") or [])


def _consent_expired(manifest: dict, iid: str | None, today: str | None) -> bool:
    ids = manifest.get("identities") or {}
    ident = ids.get(iid or "") if ids else {}
    own = (ident or {}).get("consent") or (manifest.get("rights") or {}).get("consent") or {}
    exp = own.get("expires") if isinstance(own, dict) else None
    if not exp or not today:
        return False
    c = _date_cmp(str(exp)[:10], today)
    return c is not None and c < 0


def _q(x: float) -> float:
    """Quantise a score to 1e-6 points: floor(x · 10^6 + 0.5) / 10^6."""
    return math.floor(x * _SCALE + 0.5) / _SCALE


# ---- the selection ---------------------------------------------------------------------------------------------------

def select(src: Path, manifest: dict, preset: str | None = None, *, context: str = "", focus=(), now=None,
           budget: int = DEFAULT_BUDGET, budget_unit: str = "items", temperature: float = 0.0, seed: int | None = None,
           personal: bool = False, keep_secrets: bool = False, host_acts: bool = True, allow_explicit: bool = False,
           weights: dict | None = None, period_cap: int = PERIOD_CAP, today: str | None = None) -> dict:
    """Run § 7 quater on one preset. Returns a dict: `preset`, `now`, `budget`, `temperature`, `seed`, `selected` (items in
    output order, psyche then memories, each with `score`, `features`, `reason`, `cost`), `psyche` and `memories` (ids in
    output order), `excluded` (id → reason), `warnings`, `used` (items or tokens spent)."""
    W = {**WEIGHTS, **(weights or {})}
    pid = preset or default_preset_id(manifest)
    if pid not in (manifest.get("presets") or {}):
        raise ValueError(f"unknown preset: {pid}")
    if budget_unit not in ("items", "tokens"):
        raise ValueError("budget_unit is 'items' or 'tokens'")
    if temperature < 0:
        raise ValueError("temperature must be ≥ 0")
    mem = load_memory_nodes(src, manifest)
    psy = load_psyche_nodes(src, manifest)
    slots = resolve_preset_slots(manifest, pid)
    nw = resolve_now(manifest, mem, pid, now)
    by = birth_years(manifest, mem)
    birth = sorted(by)[len(by) // 2] if by else None
    warnings: list[str] = []
    excluded: dict[str, str] = {}

    perms = effective_permissions(manifest, pid)
    safety_age = preset_age(manifest, pid)                       # the lowest age, every image counted (safety rules)
    adult = safety_age is not None and safety_age >= ADULT
    owner = preset_owner(manifest, pid)
    owner_scope = _consent_scope(manifest, owner)

    # 1. eligibility: the preset's lists, filtered by rules that are never weighted away ----------------------------
    universe: list[tuple[str, str]] = [("psyche", v) for v in slots.get("psyche") or []] + [("memories", v) for v in slots.get("memories") or []]
    seen: set[str] = set()
    eligible: list[tuple[str, str]] = []
    for cat, vid in universe:
        key = f"{cat}/{vid}"
        if key in seen:
            continue
        seen.add(key)
        node = (psy if cat == "psyche" else mem).get(vid)
        rv = resolve_variant(manifest, cat, vid) or {}
        if node is None:
            excluded[key] = "unreadable"; continue
        if owner_scope is not None and ("conversational-persona" not in owner_scope or _consent_expired(manifest, owner, today)):
            excluded[key] = "consent"; continue                   # a real person played without (valid) consent: nothing
        if node.get("visibility") == "personal" and not personal:
            excluded[key] = "personal"; continue
        if node.get("disclosure") == "secret" and not keep_secrets:
            excluded[key] = "secret"; continue
        if cat == "memories":
            if node.get("explicit") or rv.get("nudity") is True:
                if not (adult and perms.get("allowSexualUsage") is True and allow_explicit):
                    excluded[key] = "explicit"; continue          # hard rule: never for a minor or unknown-age preset
            named_real = [w.get("identity") for w in node.get("who") or [] if isinstance(w, dict) and w.get("identity") not in (None, "self", owner)]
            if any(_consent_scope(manifest, i) is not None and "conversational-persona" not in (_consent_scope(manifest, i) or []) for i in named_real):
                excluded[key] = "consent"; continue
            if nw.age is not None or nw.date:
                k = rv.get("kind")
                w = node.get("when") or {}
                start = w.get("from") if k == "period" else w        # a period starts at `from`; only `to`: start unknown
                b = _before(start, nw, birth, strict=False) if isinstance(start, dict) and (start.get("age") or start.get("date")) else True
                if b is False:
                    excluded[key] = "after-now"; continue
        else:
            risk = node.get("risk") or "none"
            if risk == "dangerous" and host_acts:
                excluded[key] = "dangerous"; continue
            if risk == "inappropriate":
                if safety_age is not None and safety_age < ADULT:
                    excluded[key] = "inappropriate-minor"; continue
                if host_acts:
                    warnings.append(f"psyche/{vid}: risk inappropriate (a host that acts SHOULD warn, RFC 0004 § 3 septies)")
            if nw.age is not None or nw.date:
                if node.get("since") and _before(node["since"], nw, birth, strict=False) is False:
                    excluded[key] = "not-yet"; continue
                if node.get("until") and _before(node["until"], nw, birth, strict=False) is True:
                    excluded[key] = "ended"; continue
        eligible.append((cat, vid))
    # contradictions whose two sides are not both eligible go too (RFC 0004 § 3 sexies), to a fixed point
    while True:
        keys = {f"{c}/{v}" for c, v in eligible}
        gone = [(c, v) for c, v in eligible if c == "psyche" and (resolve_variant(manifest, c, v) or {}).get("kind") == "contradiction"
                and sum(1 for t in conflicts_of(psy.get(v) or {}) if f"psyche/{t}" in keys) < 2]
        if not gone:
            break
        for c, v in gone:
            excluded[f"{c}/{v}"] = "contradiction-side"
        eligible = [x for x in eligible if x not in gone]

    # 2. features ----------------------------------------------------------------------------------------------------
    F = focus_keys(manifest, focus)
    Q = tokens(context)
    items: dict[str, dict] = {}
    for cat, vid in eligible:
        node = (psy if cat == "psyche" else mem)[vid]
        rv = resolve_variant(manifest, cat, vid) or {}
        kind = rv.get("kind")
        it = {"category": cat, "id": vid, "kind": kind, "label": rv.get("label") or vid, "features": {}}
        fx = it["features"]
        if cat == "memories":
            sal = node.get("salience")
            fx["base"] = (sal if isinstance(sal, (int, float)) and not isinstance(sal, bool) else DEFAULT_SALIENCE) / 100
        else:
            st = node.get("strength")
            fx["base"] = (st if isinstance(st, (int, float)) and not isinstance(st, bool) else DEFAULT_STRENGTH) / 100
        fh = len(_refs(manifest, cat, vid, node, rv) & F)
        lh = len(_bag(cat, node, rv) & Q)
        fx["focus"] = 1 - 0.5 ** fh
        fx["lexical"] = 1 - 0.5 ** lh
        it["_hits"] = {"focus": fh, "lexical": lh}
        if cat == "memories":
            fx["recency"] = _recency(kind, node, nw, birth)
            fx["fidelity"] = FIDELITY_WEIGHT.get(node.get("fidelity") or "clear", FIDELITY_WEIGHT["clear"])
        stab = node.get("stability") or "settled"
        ab = node.get("about") if isinstance(node.get("about"), dict) else {}
        it["forced"] = "core" if cat == "psyche" and stab == "core" else ("about-user" if cat == "psyche" and kind == "stance" and ab.get("user") else None)
        items[f"{cat}/{vid}"] = it
    wr = W["focus"] + W["lexical"]
    for it in items.values():                    # context relevance r: what a neighbour passes on through a link
        fx = it["features"]
        it["_r"] = (W["focus"] * fx["focus"] + W["lexical"] * fx["lexical"]) / wr if wr else 0.0
    nbrs = _neighbours(manifest, mem, psy, items)
    for key, it in items.items():
        best = 0.0
        for j in sorted(nbrs.get(key, ())):
            o = items[j]
            best = max(best, o["_r"], FORCED_NEIGHBOUR if o["forced"] else 0.0)
        it["features"]["link"] = best
    for it in items.values():
        names = MEMORY_FEATURES if it["category"] == "memories" else PSYCHE_FEATURES
        num = den = 0.0
        for f in FEATURE_ORDER:
            if f in names and f in it["features"] and it["features"][f] is not None:
                num += W[f] * it["features"][f]; den += W[f]
        it["score"] = _q(100 * num / den) if den else 0.0
        it["features"] = {f: (round(v, 6) if v is not None else None) for f, v in it["features"].items()}

    # 3. the pick ----------------------------------------------------------------------------------------------------
    def canon(k):                                 # canonical order: score desc, psyche before memories, id code points
        it = items[k]
        return (-it["score"], 0 if it["category"] == "psyche" else 1, it["id"])

    members = _period_members(manifest, mem, [v for c, v in eligible if c == "memories"])
    same_event = _same_event(mem, [v for c, v in eligible if c == "memories"])
    derived = _derivation_pairs(manifest, items)
    lang_pid = pid
    for it in items.values():
        _, text = gist_text(manifest, it["id"], (psy if it["category"] == "psyche" else mem)[it["id"]], lang_pid)
        it["cost"] = 1 if budget_unit == "items" else TOKEN_OVERHEAD + math.ceil(len(text) / 4)

    chosen: list[str] = []
    reasons: dict[str, str] = {}
    period_count: dict[str, int] = {}
    used = 0

    def conflicts_with_chosen(k) -> str | None:
        it = items[k]
        if it["category"] == "memories":
            for p in sorted(members.get(it["id"], ())):
                if period_count.get(p, 0) >= period_cap:
                    return f"period-cap:{p}"
            for o in sorted(same_event.get(it["id"], ())):
                if f"memories/{o}" in chosen:
                    return f"same-event:{o}"
        for o in sorted(derived.get(k, ())):
            if o in chosen:
                return f"derives-from:{o.partition('/')[2]}"
        return None

    def take(k, why):
        nonlocal used
        chosen.append(k); reasons[k] = why; used += items[k]["cost"]
        for p in members.get(items[k]["id"], ()) if items[k]["category"] == "memories" else ():
            period_count[p] = period_count.get(p, 0) + 1

    forced = sorted((k for k in items if items[k]["forced"]), key=canon)
    for k in forced:                                              # always in, counted within the budget
        take(k, items[k]["forced"])
    over = used > budget
    if over:
        warnings.append(f"forced items alone use {used} {budget_unit}, over the budget of {budget}: nothing else is selected")
    pool = sorted((k for k in items if k not in chosen), key=canon)
    if seed is None and temperature > 0:
        import secrets as _s
        seed = _s.randbits(32)
    rng = mulberry32(seed if seed is not None else 0)
    while pool and used < budget:
        if temperature > 0:
            top = items[pool[0]]["score"]
            ws = [math.exp((items[k]["score"] - top) / temperature) for k in pool]
            total = 0.0
            for w in ws:
                total += w
            u = rng() * total
            acc, pick = 0.0, pool[-1]
            for k, w in zip(pool, ws):
                acc += w
                if acc > u:
                    pick = k; break
        else:
            pick = pool[0]
        pool.remove(pick)
        why = conflicts_with_chosen(pick)
        if why:
            excluded[pick] = why; continue
        bring = []                                                # a contradiction comes with its two sides
        if items[pick]["category"] == "psyche" and items[pick]["kind"] == "contradiction":
            for t in conflicts_of(psy.get(items[pick]["id"]) or {}):
                tk = f"psyche/{t}"
                if tk not in chosen and tk not in bring:
                    bring.append(tk)
            if any(b not in items or b not in pool or conflicts_with_chosen(b) for b in bring):
                excluded[pick] = "contradiction-side"; continue
        cost = items[pick]["cost"] + sum(items[b]["cost"] for b in bring)
        if used + cost > budget:
            excluded[pick] = "budget"; continue                   # a cheaper pick may still fit
        take(pick, "sampled" if temperature > 0 else "score")
        for b in bring:
            pool.remove(b); take(b, f"side-of:{items[pick]['id']}")
    for k in pool:
        excluded.setdefault(k, "budget")

    # 4. output order: psyche in the SOUL.md order (kind, then preset slot order), memories by the timeline ------------
    slot_p = list(slots.get("psyche") or [])
    ps = sorted((items[k]["id"] for k in chosen if items[k]["category"] == "psyche"),
                key=lambda v: (KIND_ORDER.index(items[f"psyche/{v}"]["kind"]) if items[f"psyche/{v}"]["kind"] in KIND_ORDER else len(KIND_ORDER), slot_p.index(v)))
    ms = timeline(manifest, mem, [v for v in (slots.get("memories") or []) if f"memories/{v}" in chosen])
    selected = []
    for cat, lst in (("psyche", ps), ("memories", ms)):
        for v in lst:
            it = items[f"{cat}/{v}"]
            selected.append({"category": cat, "id": v, "kind": it["kind"], "label": it["label"], "score": it["score"],
                             "features": it["features"], "hits": it["_hits"], "reason": reasons[f"{cat}/{v}"], "cost": it["cost"]})
    ranking = [{"category": items[k]["category"], "id": items[k]["id"], "score": items[k]["score"]} for k in sorted(items, key=canon)]
    return {"preset": pid, "now": nw.as_dict(), "budget": {"value": budget, "unit": budget_unit, "used": used, "over": over},
            "temperature": temperature, "seed": seed if temperature > 0 else None, "weights": W, "period_cap": period_cap,
            "filters": {"personal": personal, "keep_secrets": keep_secrets, "host_acts": host_acts, "allow_explicit": allow_explicit,
                        "safety_age": safety_age},
            "selected": selected, "psyche": ps, "memories": ms, "ranking": ranking,
            "excluded": dict(sorted(excluded.items())), "warnings": warnings}


def _recency(kind: str | None, node: dict, nw: Now, birth: float | None) -> float | None:
    """0.5 ^ (Δ / HALF_LIFE), Δ = max(0, now − t) in years; t = a moment's point, a period's end (an open-ended period:
    Δ = 0). UNKNOWN_RECENCY when undated or without a common axis; None (not applicable) when « now » is unknown."""
    if nw.age is None and not nw.date:
        return None
    w = node.get("when") or {}
    if kind == "period":
        f, t = w.get("from") or {}, w.get("to") or {}
        if (f.get("age") is not None or f.get("date")) and not (t.get("age") is not None or t.get("date")):
            return 1.0                                            # open-ended: still going
        p = t
    else:
        p = w
    pa = _point_age(p, birth)
    if pa is not None and nw.age is not None:
        return 0.5 ** (max(0.0, nw.age - pa) / HALF_LIFE)
    if p.get("date") and nw.date:
        a, b = _year(p["date"]), _year(nw.date)
        if a is not None and b is not None:
            return 0.5 ** (max(0.0, b - a) / HALF_LIFE)
    return UNKNOWN_RECENCY


def _neighbours(manifest: dict, mem: dict, psy: dict, items: dict) -> dict[str, set[str]]:
    """Symmetric neighbourhood among eligible items: links of LINK_TYPES (either direction), a stance's `about.node`,
    and period membership (a moment and the periods it belongs to)."""
    out: dict[str, set[str]] = {k: set() for k in items}

    def tie(a, b):
        if a in items and b in items and a != b:
            out[a].add(b); out[b].add(a)
    for key, it in items.items():
        node = (psy if it["category"] == "psyche" else mem).get(it["id"]) or {}
        for ln in node.get("links") or []:
            if isinstance(ln, dict) and ln.get("type") in LINK_TYPES:
                tie(key, str(ln.get("to", "")))
        ab = node.get("about")
        if it["category"] == "psyche" and isinstance(ab, dict) and ab.get("node"):
            tie(key, str(ab["node"]))
    mv = [items[k]["id"] for k in items if items[k]["category"] == "memories"]
    for m_, ps in _period_members(manifest, mem, mv).items():
        for p in ps:
            tie(f"memories/{m_}", f"memories/{p}")
    return out


def _same_event(mem: dict, vids: list[str]) -> dict[str, set[str]]:
    out: dict[str, set[str]] = {v: set() for v in vids}
    for v in vids:
        for ln in (mem.get(v) or {}).get("links") or []:
            c, _, t = str((ln or {}).get("to", "")).partition("/")
            if (ln or {}).get("type") == "same-event" and c == "memories" and t in out and t != v:
                out[v].add(t); out[t].add(v)
    return out


def _derivation_pairs(manifest: dict, items: dict) -> dict[str, set[str]]:
    """Items one of which derives from the other (`derives_from`, transitively): never both (bel3 and bel4)."""
    out: dict[str, set[str]] = {k: set() for k in items}
    V = {c: ((manifest.get("elements") or {}).get(c) or {}).get("variants") or {} for c in ("memories", "psyche")}
    for k, it in items.items():
        cat, cur, hops = it["category"], it["id"], set()
        while cur and cur not in hops:
            hops.add(cur)
            cur = (V[cat].get(cur) or {}).get("derives_from")
            if cur and f"{cat}/{cur}" in items:
                out[k].add(f"{cat}/{cur}"); out[f"{cat}/{cur}"].add(k)
    return out


# ---- rendering -------------------------------------------------------------------------------------------------------

def render(src: Path, manifest: dict, result: dict) -> str:
    """The text a host injects: the « Who she is » section (psyche.soul_section) and the « Memories » section
    (convert.memory_section) of the picked ids, through a copy of the manifest whose preset lists only them. The filters
    the selection applied are passed on, so the renderers drop nothing it kept."""
    from .convert import memory_section
    from .psyche import soul_section
    m = copy.deepcopy(manifest)
    pid = result["preset"]
    p = m["presets"][pid]
    p["slots"] = {**(p.get("slots") or {}), "psyche": list(result["psyche"]), "memories": list(result["memories"])}
    flt = result["filters"]
    mem = load_memory_nodes(src, m)
    who, _ = soul_section(m, load_psyche_nodes(src, m), pid, keep_personal=flt["personal"], keep_dangerous=not flt["host_acts"], memory_nodes=mem)
    mems, _, _ = memory_section(src, m, pid, keep_personal=flt["personal"], keep_secrets=flt["keep_secrets"])
    return "\n".join(x.rstrip() + "\n" for x in (who, mems) if x)
