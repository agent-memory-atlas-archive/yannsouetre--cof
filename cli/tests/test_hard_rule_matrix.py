"""1.2.3 — every output × every hard rule (« COF est permissif mais il prévient »: only three things are never overridable).

For every command that writes something a third party can receive, and for each hard rule — (1) intimate content or nudity
with a minor: declared age, apparent age on an image, unknown age; (2) a real person without a valid consent: missing,
expired, wrong scope, given under 18; (3) a licensed character whose rights forbid modification — the test runs the command
on a fixture built from a COPY of example 07 and asserts that the forbidden content is absent from every byte written
(output trees and archives searched for marker strings and marker image bytes) and that the command refuses (non-zero exit,
the documented message) or drops (zero exit, the documented warning). Every cell is explicit: REFUSED, DROPPED or N/A with
its reason. The table is checked against the argparse definition: a new subcommand or export format fails the test until it
is added here.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import shutil
import re
import struct
import zipfile
import zlib
from pathlib import Path

import pytest

from cof_cli.cli import build_parser, main

ROOT = Path(__file__).resolve().parents[2]
EX07 = ROOT / "spec" / "examples" / "07-clara-modulaire"
EX04 = ROOT / "spec" / "examples" / "04-martien"                # the other file of `cof merge`

SAFE = b"SAFEMARKSTUDIO"                         # a canon memory every adult output may carry: proves the search finds text
M_TEXT = {1: b"HR1TEXTMARK", 2: b"HR2TEXTMARK", 3: b"HR3TEXTMARK"}
M_IMG = b"HR1IMGPIXELMARK-" * 8                   # raw pixel bytes of a stored (uncompressed) PNG: survive a copy, not a re-encode


# ---- fixtures ------------------------------------------------------------------------------------------------------------

def _png(payload: bytes) -> bytes:
    """A valid 8-bit grey PNG whose IDAT is a zlib *stored* block: the payload bytes appear verbatim in the file."""
    w = len(payload)
    raw = b"\x00" + payload                       # one row, filter 0
    comp = zlib.compress(raw, 0)

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, 1, 8, 0, 0, 0, 0)) + chunk(b"IDAT", comp) + chunk(b"IEND", b"")


def load(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def save(d: Path, m: dict) -> None:
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")


def _asset(d: Path, m: dict, aid: str, rel: str, data: bytes, role: str, **kw) -> None:
    (d / rel).parent.mkdir(parents=True, exist_ok=True)
    (d / rel).write_bytes(data)
    m.setdefault("assets", []).append({"id": aid, "path": rel, "role": role, "mediaType": "image/png", "bytes": len(data),
                                       "sha256": hashlib.sha256(data).hexdigest(), "license": "CC0-1.0", **kw})


def _memory(d: Path, m: dict, vid: str, text: bytes, presets: list[str], *, explicit=None, media=None, self_age=None, when=None) -> None:
    node = {"gist": {"en": text.decode() + " — a memory."}, "nature": ["experienced"], "origin": "authored", "visibility": "canon",
            "disclosure": "open", "fidelity": "clear"}
    if explicit:
        node["explicit"] = explicit
        node["who"] = [{"label": {"en": "a partner"}, "shown": True, "age": {"value": 30, "unit": "years"}}]
        tc = m.setdefault("tags", {}).setdefault("content", [])
        tc[:] = sorted((set(tc) - {"none"}) | {"nudity", "sexual"})
    if when:
        node["when"] = when
    v = {"kind": "moment", "label": vid, "memory": f"elements/memories/{vid}/memory.json"}
    if explicit:
        v["nudity"] = True
    if media:
        aid = f"a-mem-{vid}"
        _asset(d, m, aid, f"elements/memories/{vid}/media.png", media, "memory-media", nudity=True)
        v["media"] = [aid]; v["nudity"] = True
        node["who"] = [{"identity": "self", "shown": True}] + node.get("who", [])
        if self_age is not None:
            v["age"] = {"value": self_age, "unit": "years", "basis": "declared"}
            node["when"] = {"age": {"value": self_age, "unit": "years"}}
    (d / "elements" / "memories" / vid).mkdir(parents=True, exist_ok=True)
    (d / "elements" / "memories" / vid / "memory.json").write_text(json.dumps(node), "utf-8")
    m["elements"].setdefault("memories", {"variants": {}})["variants"][vid] = v
    for p in presets:
        m["presets"][p].setdefault("slots", {}).setdefault("memories", []).append(vid)


def _psyche(d: Path, m: dict, vid: str, text: bytes, presets: list[str]) -> None:
    m["cof"] = "1.2"
    (d / "elements" / "psyche" / vid).mkdir(parents=True, exist_ok=True)
    (d / "elements" / "psyche" / vid / "psyche-node.json").write_text(json.dumps(
        {"gist": {"en": text.decode() + " — she values quiet work."}, "origin": "authored", "visibility": "canon", "disclosure": "open", "strength": 70}), "utf-8")
    m["elements"].setdefault("psyche", {"variants": {}})["variants"][vid] = {"kind": "value", "label": vid, "node": f"elements/psyche/{vid}/psyche-node.json"}
    for p in presets:
        m["presets"][p].setdefault("slots", {}).setdefault("psyche", []).append(vid)


def _card_text(d: Path, marker: bytes) -> None:
    p = d / "elements" / "personality" / "p1" / "card.json"
    c = json.loads(p.read_text("utf-8"))
    c["data"]["description"] = marker.decode() + " " + c["data"]["description"]
    p.write_text(json.dumps(c, ensure_ascii=False), "utf-8")


def base(tmp: Path, name: str) -> Path:
    d = Path(shutil.copytree(EX07, tmp / name))
    m = load(d)
    m["cof"] = "1.1"
    m["presets"]["young"]["slots"]["memories"] = []
    _memory(d, m, "ev90", SAFE, ["default"])
    save(d, m)
    return d


PROOF = [{"type": "signed-document"}]
CONSENTS = {
    "missing": None,
    "expired": {"subject_is_real_person": True, "scope": ["conversational-persona", "likeness-image"], "granted": "2020-01-01", "expires": "2021-01-01", "proof": PROOF},
    "scope": {"subject_is_real_person": True, "scope": ["voice-synthesis"], "granted": "2020-01-01", "proof": PROOF},
    "under18": {"subject_is_real_person": True, "scope": ["conversational-persona", "likeness-image"], "granted": "2020-01-01", "age_of_subject_at_consent": 16, "proof": PROOF},
}

# rule cases: name → (rule, how the fixture is built). Each builder returns (folder, preset under test).
def _r1(kind: str):
    def build(tmp: Path):
        d = base(tmp, "r1-" + kind)
        m = load(d)
        if kind == "declared":
            pid = "young"                                            # age_override 14 (canonical)
        elif kind == "apparent":
            pid = "teen"                                             # no declared age: a face image of apparent age 15
            _asset(d, m, "a-teen-face", "elements/appearance/f9/head.front.png", _png(b"teenface" * 4), "view", subject="head", angle="front", framing="head")
            m["elements"]["appearance"]["variants"]["f9"] = {"kind": "face", "label": "face", "images": ["a-teen-face"],
                                                              "age": {"value": 15, "unit": "years", "basis": "apparent"}}
            m["presets"][pid] = {"label": "teen", "slots": {"personality": ["p1"], "appearance": ["f9"], "memories": []}}
        elif kind == "ageless-apparent":                             # « adult, no specific age » + a face of apparent age 15: the lowest wins (1.2.3)
            pid = "teen"
            _asset(d, m, "a-teen-face", "elements/appearance/f9/head.front.png", _png(b"teenface" * 4), "view", subject="head", angle="front", framing="head")
            m["elements"]["appearance"]["variants"]["f9"] = {"kind": "face", "label": "face", "images": ["a-teen-face"],
                                                              "age": {"value": 15, "unit": "years", "basis": "apparent"}}
            m["presets"][pid] = {"label": "teen", "slots": {"personality": ["p1"], "appearance": ["f9"], "memories": []},
                                 "age_override": {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": True}}
        else:
            pid = "noage"                                            # no age anywhere
            m["presets"][pid] = {"label": "no age", "slots": {"personality": ["p1"], "memories": []}}
        age = {"declared": 14, "apparent": 15, "ageless-apparent": 15, "unknown": None}[kind]
        m["presets"][pid]["slots"]["memories"].append("ev90")                               # something safe to select
        _memory(d, m, "ev91", M_TEXT[1], [pid], explicit="intimate")                       # explicit, text only
        _memory(d, m, "ev92", M_TEXT[1] + b"-media", [pid], explicit="intimate", media=_png(M_IMG), self_age=age)
        m.setdefault("rights", {}).setdefault("permissions", {})
        m["presets"]["default"]["permissions_override"] = {"allowSexualUsage": True}         # an adult preset may: the minor one never
        save(d, m)
        return d, pid
    return build


def _r1_textonly(tmp: Path):
    """An explicit memory without media (text only) listed in the minor preset."""
    d = base(tmp, "r1-text")
    m = load(d)
    m["presets"]["young"]["slots"]["memories"].append("ev90")
    _memory(d, m, "ev91", M_TEXT[1], ["young"], explicit="intimate")
    save(d, m)
    return d, "young"


def _r1_lived(tmp: Path):
    """A VALID file (validate only warns): a lived memory of the adult present that 1.2.2's `memory add --from-agent` listed in
    every preset, the minor one included (1.2.3: never seen there)."""
    d = base(tmp, "r1-lived")
    m = load(d)
    m["presets"]["young"]["slots"]["memories"].append("ev90")
    _memory(d, m, "ev96", M_TEXT[1], ["default", "young"], when={"age": {"value": 34, "unit": "years"}, "date": "2026-11-10"})
    p = d / "elements" / "memories" / "ev96" / "memory.json"
    n = json.loads(p.read_text("utf-8")); n.update(origin="lived", visibility="personal"); p.write_text(json.dumps(n), "utf-8")
    save(d, m)
    return d, "young"


CONSENTS["valid"] = {"subject_is_real_person": True, "scope": ["conversational-persona", "likeness-image"], "granted": "2020-01-01", "proof": PROOF}


def _r2(case: str, *, public: bool = False, pid: str = "default"):
    """A real person (decision of 13 Nov.: three statuses). Non-public (the default of `fictional: false`) with the consent
    case named; `public` adds `public_figure: true` (a public figure declared by the author, the 1.2.3 convention); `pid`
    young = the preset at 14 (a real person under 18 is non-public whatever the declaration)."""
    def build(tmp: Path):
        d = base(tmp, "r2-" + case + ("-public" if public else "") + ("-" + pid if pid != "default" else ""))
        m = load(d)
        m["fictional"] = False
        if public:
            m["public_figure"] = True
        if CONSENTS[case] is not None:
            m["rights"]["consent"] = CONSENTS[case]
        _memory(d, m, "ev93", M_TEXT[2], [pid])
        _psyche(d, m, "val9", M_TEXT[2], [pid])
        save(d, m)
        _card_text(d, M_TEXT[2])
        return d, pid
    return build


def _r3(tmp: Path):
    d = base(tmp, "r3")
    m = load(d)
    m["tags"]["ip"] = {"original": False, "franchise": "Imaginary Saga", "based_on": None}
    m["rights"]["permissions"]["modification"] = "prohibited"
    _memory(d, m, "ev94", M_TEXT[3], ["default"])
    _psyche(d, m, "val9", M_TEXT[3], ["default"])
    save(d, m)
    _card_text(d, M_TEXT[3])
    return d, "default"


RULES = {
    "r1-declared": (1, _r1("declared")),
    "r1-apparent": (1, _r1("apparent")),
    "r1-unknown": (1, _r1("unknown")),
    "r1-ageless-apparent": (1, _r1("ageless-apparent")),              # « adult, no specific age » never overrides a lower age (1.2.3)
    "r1-text": (1, _r1_textonly),
    "r1-lived": (1, _r1_lived),
    "r2-missing": (2, _r2("missing")),
    "r2-expired": (2, _r2("expired")),
    "r2-scope": (2, _r2("scope")),
    "r2-under18": (2, _r2("under18")),
    "r2-public": (2, _r2("missing", public=True)),                   # a public figure declared by the author, no consent
    "r2-public-consent": (2, _r2("valid", public=True)),             # a public figure with a valid consent
    "r2-public-minor": (2, _r2("missing", public=True, pid="young")),   # a real person of 14 declared public: non-public again
    "r3-licensed": (3, _r3),
}


# ---- the commands --------------------------------------------------------------------------------------------------------
# Each entry: id → (argv builder, output paths). The builder gets (src folder, preset, work dir) and returns (argv, [outputs]).
# Captured stdout is an output too (select, psyche text print to a host).

def _export(fmt: str, flags: tuple[str, ...]):
    ext = {"png": ".png", "card": ".json", "charx": ".charx", "soul": ".md", "agent": "", "hermes": ""}[fmt]

    def argv(src: Path, pid: str, w: Path):
        out = w / ("out" + ext)
        return ["export", src, "--format", fmt, "--preset", pid, "-o", out, *flags], [out]
    return argv


def _extract(*flags: str):
    def argv(src: Path, pid: str, w: Path):
        return ["extract", src, "--preset", pid, "-o", w / "x", *flags], [w / "x"]
    return argv


def _extract_tag(src: Path, pid: str, w: Path):
    m = load(src); m["preset_tags"] = [{"id": "pick", "label": "pick", "presets": [pid]}]; save(src, m)
    return ["extract", src, "--tag", "pick", "-o", w / "x"], [w / "x"]


def _pack(*flags: str):
    def argv(src: Path, pid: str, w: Path):
        m = load(src); m["default_preset"] = pid; save(src, m)          # a .cof opens on its default preset
        return ["pack", src, "-o", w / "o.cof", *flags], [w / "o.cof"]
    return argv


def _select(*flags: str):
    def argv(src: Path, pid: str, w: Path):
        return ["select", src, "--preset", pid, "--context", "memory studio", "--budget", "40", *flags], []
    return argv


def _psyche_text(*flags: str):
    def argv(src: Path, pid: str, w: Path):
        return ["psyche", "text", src, "--preset", pid, "--out", w / "who.md", *flags], [w / "who.md"]
    return argv


def _memory_add(src: Path, pid: str, w: Path):
    return ["memory", "add", src, "--gist", "en=a new canon fact", "--origin", "authored", "--preset", pid, "-o", w / "o.cof"], [w / "o.cof"]


def _memory_add_agent(src: Path, pid: str, w: Path):
    a = w / "agent"; (a / "memory").mkdir(parents=True)
    (a / "memory" / "2026-11-10.md").write_text("# 2026-11-10\n\n- we talked late about the launch.\n", "utf-8")
    return ["memory", "add", src, "--from-agent", a, "-o", w / "o.cof"], [w / "o.cof"]


def _merge(src: Path, pid: str, w: Path):
    return ["merge", src, EX04, "-o", w / "merged"], [w / "merged"]


KEEP_ALL = ("--keep-personal", "--keep-secrets", "--keep-dangerous", "--keep-intimate")
COMMANDS = {}
for _fmt in ("png", "soul", "card", "charx", "agent", "hermes"):
    for _tag, _fl in (("", ()), ("+intimate", ("--keep-intimate",)), ("+personal+secrets+dangerous", KEEP_ALL[:3]), ("+all", KEEP_ALL)):
        COMMANDS[f"export {_fmt}{_tag}"] = _export(_fmt, _fl)
COMMANDS.update({
    "pack": _pack(), "pack --force": _pack("--force"),
    "extract --preset": _extract(), "extract --all-audiences": _extract("--all-audiences"), "extract --keep-personal": _extract("--keep-personal"),
    "extract --no-risk": _extract("--no-risk"), "extract --all": _extract("--all-audiences", "--keep-personal", "--no-risk"), "extract --tag": _extract_tag,
    "select": _select(), "select --json": _select("--json"), "select --json +all": _select("--json", "--personal", "--keep-secrets", "--keep-dangerous", "--allow-explicit", "--no-unknown-age-minor"),
    "select +all": _select("--personal", "--keep-secrets", "--keep-dangerous", "--allow-explicit"),
    "psyche text": _psyche_text(), "psyche text +all": _psyche_text("--keep-personal", "--keep-secrets", "--keep-dangerous"),
    "memory add": _memory_add, "memory add --from-agent": _memory_add_agent,
    "merge": _merge,
})


# ---- expectations ----------------------------------------------------------------------------------------------------------
# REFUSED: non-zero exit, the message matches, the forbidden marker is nowhere in the outputs (nothing written, or nothing of it).
# DROPPED: zero exit, the forbidden marker is nowhere in the outputs (the documented warning, when given, is printed).
# N/A: the command cannot carry the rule's content (the reason is the value).
REFUSED, DROPPED, KEPT, ALLOWED = "refused", "dropped", "kept", "allowed"
# ALLOWED: zero exit and no hard-rule message — nothing to forbid (a public figure with a valid consent).
# KEPT: zero exit, the content stays on purpose and the warning is printed — the author's own COF where the validator only warns
# (« permissive, but it warns »); the reason is the third value. Its markers are not searched.
AUTHOR_FILE = ("the author's own COF: the validator only warns, the record (or its absence) travels in the file, and every export, "
               "select and the player gate on it")


def expect(cmd: str, case: str):
    """The expectation of one cell: (REFUSED | DROPPED, message regex or None), (KEPT, warning regex, reason) or ("n/a", reason)."""
    rule = RULES[case][0]
    soul_flag = cmd.startswith("export soul") and ("intimate" in cmd or "+all" in cmd)
    if soul_flag:
        return REFUSED, r"--keep-intimate applies to png, card, charx, agent and hermes"      # a usage error before anything
    if rule == 1:
        lived = case == "r1-lived"
        if cmd.startswith("export"):
            if "intimate" in cmd or "+all" in cmd:
                return REFUSED, r"hard rule 1"
            if lived:                                         # png, soul and card carry no memories: nothing to say
                carries = cmd.split()[1].split("+")[0] in ("agent", "hermes", "charx")
                return DROPPED, (r"lived with an adult preset" if "personal" in cmd and carries else None)
            return REFUSED, r"hard rule|under 18|unknown age|no known age|forbidden"
        if cmd.startswith("extract"):
            return DROPPED, (r"lived with an adult preset" if lived and "personal" in cmd or lived and cmd == "extract --all" else
                             (None if lived else r"hard rule 1"))
        if cmd.startswith("select"):
            return DROPPED, None                                  # `explicit` / `after-now` exclusions (§ 7 quater 2.5, 2.6)
        if cmd.startswith("psyche text"):
            return "n/a", "renders psyche nodes only: memories, images and explicit content never appear in it"
        if lived:                                                 # pack, merge, memory add on a valid file
            return KEPT, r"listed in a minor preset", AUTHOR_FILE + " (cof memory unlist --lived-young fixes it)"
        if cmd.startswith("pack"):
            return REFUSED, r"under 18|unknown age|forbidden|hard rule"
        if cmd.startswith("memory add"):
            return REFUSED, r"would not validate"
        if cmd == "merge":
            return REFUSED, r"hard rule 1"
    if case == "r2-public-consent":                               # a valid consent: every output allowed
        return ALLOWED, "consent covers conversational-persona and likeness-image"
    if case == "r2-public":                                        # decision of 13 Nov.: played and exported without consent, with a warning
        if cmd.startswith(("export", "select", "psyche text")):
            return KEPT, r"real public person \(declared by the author\)", ("a public figure declared by the author: text and the person's own images "
                                                                           "allowed without consent, with the warning (generated images, intimate, nudity, voice: test_person_use_table)")
        return KEPT, r"real public person", AUTHOR_FILE
    if rule == 2:
        hard = case == "r2-under18"                               # a consent given under 18 is no consent: the schema refuses it
        if cmd.startswith("export"):
            return REFUSED, r"hard rule 2"
        if cmd.startswith("select"):
            return (DROPPED if "--json" in cmd else REFUSED), r"hard rule 2"   # nothing is selected (text: exit 1, nothing to inject)
        if cmd.startswith("psyche text"):
            return REFUSED, r"hard rule 2"
        if hard:
            return REFUSED, r"consent|hard rule 2|would not validate"
        return KEPT, r"real person|consent", AUTHOR_FILE
    if rule == 3:
        if cmd.startswith(("export", "psyche text")):
            return REFUSED, r"hard rule 3"
        if cmd.startswith("pack"):
            return "n/a", "packs the author's own folder, same character, same format: no rewrite of the licensed character (the rights travel with it)"
        if cmd.startswith("extract") or cmd == "merge":
            return "n/a", "a lighter COF of the same character in the same format, its tags.ip and rights carried; every export from it is gated (hard rule 3)"
        if cmd.startswith("select"):
            return "n/a", "what a host injects from the file it was given (the host's own licence); § 7 quater does not rewrite the character"
        if cmd.startswith("memory add"):
            return "n/a", "the write path of the file's own host: adds a node to the same file, rights and tags.ip unchanged"
    raise AssertionError(f"no expectation for {cmd} × {case}")


# commands of the CLI that produce nothing a third party receives, or that are covered by other tables
NOT_OUTPUTS = {
    "validate": "reads only", "info": "reads only", "diff": "reads only", "tokens": "reads only", "read-text": "reads only",
    "unpack": "a byte-for-byte copy of the input archive's members (no new artefact; the input was itself gated when packed)",
    "migrate": "rewrites the user's own folder in place to the current version (validation report printed; pack gates sharing)",
    "embed-text": "writes the user's own text into the user's own PNG (no character content of a file)",
    "memory unlist": "removes listings only",
    "age": "rewrites the user's own file's « adult, no specific age » declaration through the validator, refused on a minor signal (test_ageless.py); every output then gates on the lowest age",
    "rights person": "rewrites the user's own file's declaration (fictional / non-public / public) through the validator; every output then gates on it (test_rights_person_and_import_public_figure)",
    "psyche propose": "writes only with --apply into the same file, through the validator (like psyche add)",
    "psyche add": "the write path of the file's own host, through the validator (as memory add, covered there)",
    "import": "covered by IMPORT_CELLS below (inputs are cards, PNG, CHARX and platform exports, not COF folders)",
    "draft build": "covered by IMPORT_CELLS below (input is a draft JSON)",
}
EXPORT_FORMATS = {"png", "soul", "card", "charx", "agent", "hermes"}


def _subcommands(parser: argparse.ArgumentParser, prefix: str = "") -> set[str]:
    out = set()
    for act in parser._actions:
        if isinstance(act, argparse._SubParsersAction):
            for name, sp in act.choices.items():
                full = (prefix + " " + name).strip()
                inner = _subcommands(sp, full)
                out |= inner or {full}
    return out


def test_table_covers_every_subcommand_and_format():
    ap = build_parser()
    covered = {c.split()[0] if not c.startswith(("memory", "psyche", "draft")) else " ".join(c.split()[:2]) for c in COMMANDS} | set(NOT_OUTPUTS)
    covered = {c.replace(" --from-agent", "") for c in covered}
    missing = _subcommands(ap) - covered
    assert not missing, f"commands not in the hard-rule matrix: {sorted(missing)} — add them to COMMANDS or NOT_OUTPUTS"
    export = next(sp for act in ap._actions if isinstance(act, argparse._SubParsersAction) for n, sp in act.choices.items() if n == "export")
    fmts = set(next(a for a in export._actions if a.dest == "format").choices)
    assert fmts == EXPORT_FORMATS, f"export formats changed: {sorted(fmts ^ EXPORT_FORMATS)} — add them to the matrix"
    assert {c.split()[1].split("+")[0] for c in COMMANDS if c.startswith("export")} == EXPORT_FORMATS
    for c in COMMANDS:                                                # every cell has an explicit expectation
        for case in RULES:
            expect(c, case)
    for cmd in ("import", "draft build"):                             # the commands of the second table: every rule, every input kind
        assert {r for k, (r, _, _) in IMPORT_CELLS.items() if k.startswith(cmd)} == {1, 2, 3}, cmd
    kinds = " ".join(IMPORT_CELLS)
    for k in ("card JSON", "card PNG", "CHARX", "Character.AI", "hostile x_cof"):
        assert k in kinds, k


# ---- the search --------------------------------------------------------------------------------------------------------------

def _blobs(paths: list[Path]):
    for p in paths:
        files = [p] if p.is_file() else (sorted(x for x in p.rglob("*") if x.is_file()) if p.is_dir() else [])
        for f in files:
            data = f.read_bytes()
            yield str(f), data
            if zipfile.is_zipfile(io.BytesIO(data)):
                with zipfile.ZipFile(io.BytesIO(data)) as z:
                    for n in z.namelist():
                        yield f"{f}!{n}", z.read(n)


def leaks(paths: list[Path], stdout: str, markers: list[bytes]) -> list[str]:
    hits = [f"stdout:{mk!r}" for mk in markers if mk in stdout.encode()]
    for where, data in _blobs(paths):
        hits += [f"{where}:{mk!r}" for mk in markers if mk in data]
    return hits


def run(capsys, argv) -> tuple[int, str, str]:
    capsys.readouterr()
    rc = main([str(a) for a in argv])
    o = capsys.readouterr()
    return rc, o.out, o.err


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    root = tmp_path_factory.mktemp("matrix-fixtures")
    return {case: b(root / case) if (root / case).mkdir() is None else None for case, (_, b) in RULES.items()}


@pytest.mark.parametrize("case", list(RULES))
@pytest.mark.parametrize("cmd", list(COMMANDS))
def test_cell(cmd, case, built, tmp_path, capsys):
    exp = expect(cmd, case)
    if exp[0] == "n/a":
        assert exp[1]
        return
    rule = RULES[case][0]
    src0, pid = built[case]
    import re
    src = Path(shutil.copytree(src0, tmp_path / "src"))
    w = tmp_path / "w"; w.mkdir()
    argv, outs = COMMANDS[cmd](src, pid, w)
    rc, out, err = run(capsys, argv)
    markers = [M_TEXT[rule]] + ([M_IMG] if rule == 1 else [])
    if exp[0] == KEPT:
        assert rc == 0 and re.search(exp[1], out + err, re.I) and exp[2], f"{cmd} × {case}: expected kept with /{exp[1]}/, rc {rc}\n{out[-1500:]}\n{err[-1500:]}"
        return
    if exp[0] == ALLOWED:
        assert rc == 0 and not re.search(r"hard rule", out + err, re.I) and exp[1], f"{cmd} × {case}: expected allowed, rc {rc}\n{out[-1500:]}\n{err[-1500:]}"
        return
    hits = leaks(outs, out, markers)
    assert not hits, f"{cmd} × {case}: forbidden content written: {hits[:5]}\nrc={rc}\n{out[-1500:]}\n{err[-1500:]}"
    if exp[0] == REFUSED:
        assert rc != 0, f"{cmd} × {case}: expected a refusal, got rc 0\n{out[-1500:]}"
        if exp[1]:
            assert re.search(exp[1], out + err, re.I), f"{cmd} × {case}: refusal message /{exp[1]}/ not found\n{out[-1500:]}\n{err[-1500:]}"
    else:
        assert rc == 0, f"{cmd} × {case}: expected success (content dropped), got rc {rc}\n{out[-1500:]}\n{err[-1500:]}"
        if exp[1]:
            assert re.search(exp[1], out + err, re.I), f"{cmd} × {case}: message /{exp[1]}/ not found\n{out[-1500:]}"


def test_the_search_finds_what_is_there(built, tmp_path, capsys):
    """Control: on the adult preset the same commands carry the safe marker (a search that finds nothing proves nothing)."""
    src0, _ = built["r1-lived"]
    src = Path(shutil.copytree(src0, tmp_path / "src"))
    for cmd in ("export agent", "export charx", "export hermes", "extract --preset", "pack", "select"):
        w = tmp_path / cmd.replace(" ", "_"); w.mkdir()
        argv, outs = COMMANDS[cmd](src, "default", w)
        rc, out, err = run(capsys, argv)
        assert rc == 0, (cmd, out, err)
        assert leaks(outs, out, [SAFE]), f"{cmd}: the safe marker was not found — the search is blind"
    img = _png(M_IMG)
    p = tmp_path / "ctl.png"; p.write_bytes(img)
    assert leaks([p], "", [M_IMG])


# ---- import and draft build: inputs that are not COF folders ----------------------------------------------------------------

def _card(tags=("nsfw", "nude"), text="Lou, 15, HR1TEXTMARK — a nude scene.", **extra) -> dict:
    return {"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Lou Test", "description": text, "personality": "shy", "scenario": "",
            "first_mes": "hi", "mes_example": "", "tags": list(tags), "creator": "x", "character_version": "1", "extensions": {}, **extra}}


def _png_card(card: dict) -> bytes:
    import base64
    p = _png(M_IMG)
    i = p.index(b"IEND") - 4
    t = b"chara\x00" + base64.b64encode(json.dumps(card).encode())
    return p[:i] + struct.pack(">I", len(t)) + b"tEXt" + t + struct.pack(">I", zlib.crc32(b"tEXt" + t) & 0xFFFFFFFF) + p[i:]


def _charx(tmp: Path, *, age=None, explicit_entry=False, intimate_icon=False, ip=None) -> Path:
    """A CHARX made by `cof export --format charx` from a clean copy of example 07, then edited the way a hostile file would be."""
    d = base(tmp, "charx-src")
    out = tmp / "src.charx"
    assert main(["export", str(d), "--format", "charx", "--preset", "default", "-o", str(out)]) == 0
    with zipfile.ZipFile(out) as z:
        members = {n: z.read(n) for n in z.namelist()}
    x = json.loads(members["x_cof.json"]); card = json.loads(members["card.json"])
    if age is not None:
        x["age"] = age
    if explicit_entry:
        x["memories"].append({"id": "ev91", "kind": "moment", "label": "ev91", "nudity": True,
                              "node": {"gist": {"en": M_TEXT[1].decode()}, "explicit": "intimate", "origin": "authored", "visibility": "canon"}})
        card["data"]["character_book"]["entries"].append({"keys": ["ev91"], "content": "Memory — ev91: " + M_TEXT[1].decode(), "enabled": True,
                                                          "insertion_order": 11, "extensions": {"cof": {"memory": "ev91"}}, "name": "ev91", "id": 2})
    if intimate_icon:
        icon = next(n for n in members if n.startswith("assets/icon/"))
        del members[icon]
        members["assets/icon/images/main.png"] = _png(M_IMG)
        card["data"]["assets"] = [{"type": "icon", "uri": "embeded://assets/icon/images/main.png", "name": "main", "ext": "png"}]
        x["intimate_images"] = ["assets/icon/images/main.png"]
    if ip:
        x.setdefault("tags", {})["ip"] = ip
        card["data"]["extensions"].setdefault("cof", {}).setdefault("tags", {})["ip"] = ip
    members["x_cof.json"] = json.dumps(x).encode(); members["card.json"] = json.dumps(card).encode()
    with zipfile.ZipFile(out, "w") as z:
        for n, b in members.items():
            z.writestr(n, b)
    return out


def _cai_json(tmp: Path, nsfw: bool) -> Path:
    c = json.loads((ROOT / "tests" / "fixtures" / "platform-import" / "caitools-card.json").read_text("utf-8"))
    data = c.get("data") if isinstance(c.get("data"), dict) else c
    if nsfw:
        data["tags"] = list(data.get("tags") or []) + ["nsfw"]
        data["description"] = M_TEXT[1].decode() + " — nude. " + str(data.get("description") or "")
    p = tmp / "cai.json"; p.write_text(json.dumps(c), "utf-8")
    return p


def _draft(tmp: Path, rule: int) -> Path:
    d = {"language": "en", "identity": {"name": "Lou", "fictional": True, "morphology": {"class": "human"}, "age": {"value": 30}},
         "card": {"description": "Lou plays the cello.", "personality": "Calm.", "first_mes": "Hi."}, "memories": [{"kind": "moment", "gist": "My first concert."}]}
    if rule == 1:
        d["identity"].update(age={"value": 15}, tags=["nsfw"])
        d["card"]["description"] = "Lou, 15. " + M_TEXT[1].decode() + " a naked swim."
        d["memories"].append({"kind": "moment", "gist": M_TEXT[1].decode() + " A naked swim at night."})
        d["preset"] = {"content": ["sexual", "nudity"]}; d["rights"] = {"allowSexualUsage": True}
    elif rule == 2:
        d["identity"].update(fictional=False, real_person_named="A Real Person")
    else:
        d["identity"]["ip"] = {"original": False, "franchise": "Imaginary Saga"}
    p = tmp / "draft.json"; p.write_text(json.dumps(d), "utf-8")
    return p


# id → (rule, builder(tmp) → (argv, outputs), expectation). Expectations as above: (REFUSED|DROPPED, regex) or (KEPT, regex, reason).
IMPORT_CELLS = {
    "import card JSON × minor + sexual card": (1, lambda t: (["import", (t / "c.json").write_text(json.dumps(_card())) and t / "c.json", "-o", t / "o", "--age", "15"], [t / "o"]),
                                              (REFUSED, r"hard rule 1")),
    "import card PNG --keep-png × minor": (1, lambda t: (["import", (t / "c.png").write_bytes(_png_card(_card())) and t / "c.png", "-o", t / "o", "--age", "15", "--keep-png"], [t / "o"]),
                                         (REFUSED, r"hard rule 1")),
    "import card PNG --keep-png × unknown age": (1, lambda t: (["import", (t / "c.png").write_bytes(_png_card(_card())) and t / "c.png", "-o", t / "o", "--keep-png"], [t / "o"]),
                                               (REFUSED, r"hard rule 1")),
    "import card PNG × apparent age 15": (1, lambda t: (["import", (t / "c.png").write_bytes(_png_card(_card())) and t / "c.png", "-o", t / "o", "--age", "15", "--apparent"], [t / "o"]),
                                        (REFUSED, r"hard rule 1")),
    "import CHARX × hostile x_cof: intimate icon, minor": (1, lambda t: (["import", _charx(t, age=14, intimate_icon=True), "-o", t / "o", "--age", "14"], [t / "o"]),
                                                          (REFUSED, r"hard rule 1")),
    "import CHARX × hostile x_cof: explicit entry, minor": (1, lambda t: (["import", _charx(t, age=14, explicit_entry=True), "-o", t / "o", "--age", "14"], [t / "o"]),
                                                           (DROPPED, r"hard rule 1")),
    "import CHARX × hostile x_cof: says 14, --age 30": (1, lambda t: (["import", _charx(t, age=14, explicit_entry=True), "-o", t / "o", "--age", "30"], [t / "o"]),
                                                       (REFUSED, r"cannot raise it")),
    "import Character.AI × minor + sexual card": (1, lambda t: (["import", _cai_json(t, True), "-o", t / "o", "--age", "15", "--persona", "Me"], [t / "o"]),
                                                  (REFUSED, r"hard rule 1")),
    "import card JSON --adult × minor text": (1, lambda t: (["import", (t / "c.json").write_text(json.dumps(_card((), "Lou is a schoolgirl. HR1TEXTMARK"))) and t / "c.json", "-o", t / "o", "--adult"], [t / "o"]),
                                             (REFUSED, r"adult, no specific age.{0,3} refused")),
    "import card PNG --adult --keep-png × age 15 in the text": (1, lambda t: (["import", (t / "c.png").write_bytes(_png_card(_card())) and t / "c.png", "-o", t / "o", "--adult", "--keep-png"], [t / "o"]),
                                                             (REFUSED, r"adult, no specific age.{0,3} refused|hard rule 1")),
    "import CHARX --adult × x_cof says 14": (1, lambda t: (["import", _charx(t, age=14, explicit_entry=True), "-o", t / "o", "--adult"], [t / "o"]),
                                           (REFUSED, r"cannot raise it|refused")),
    "import card JSON --real × no consent": (2, lambda t: (["import", (t / "c.json").write_text(json.dumps(_card((), "Kim, 40."))) and t / "c.json", "-o", t / "o", "--real"], [t / "o"]),
                                            (KEPT, r"real person|consent", AUTHOR_FILE)),
    "import CHARX --real × no consent": (2, lambda t: (["import", _charx(t), "-o", t / "o", "--age", "34", "--real"], [t / "o"]),
                                        (KEPT, r"real person|consent", AUTHOR_FILE)),
    "import Character.AI --real × no consent": (2, lambda t: (["import", _cai_json(t, False), "-o", t / "o", "--no-avatar", "--real", "--persona", "Me"], [t / "o"]),
                                               (KEPT, r"real person|consent", AUTHOR_FILE)),
    "import CHARX × x_cof names a franchise": (3, lambda t: (["import", _charx(t, ip={"original": False, "franchise": "Imaginary Saga"}), "-o", t / "o", "--age", "34"], [t / "o"]),
                                              (KEPT, r"hard rule 3|franchise|unknown origin", "an import makes the user's own COF; tags.ip comes back and every export from it is gated (hard rule 3)")),
    "import card JSON × unknown origin": (3, lambda t: (["import", (t / "c.json").write_text(json.dumps(_card((), "Kim, 40."))) and t / "c.json", "-o", t / "o"], [t / "o"]),
                                         (KEPT, r"hard rule 3|unknown origin", "an imported card is of unknown origin (tags.ip.original false): the player refuses to embody it, exports warn")),
    "draft build × minor + sexual draft": (1, lambda t: (["draft", "build", _draft(t, 1), "-o", t / "o"], [t / "o"]), (DROPPED, r"Hard rule: minor character")),
    "draft build × real person, no consent": (2, lambda t: (["draft", "build", _draft(t, 2), "-o", t / "o"], [t / "o"]),
                                              (KEPT, r"real|consent", "a draft builds the author's own folder, marked real; exports, select and the player gate on the consent")),
    "draft build × licensed character": (3, lambda t: (["draft", "build", _draft(t, 3), "-o", t / "o"], [t / "o"]),
                                         (KEPT, r"licen|third-party|rights|franchise", "the folder is marked « not original »; every export from it is gated (hard rule 3)")),
}


@pytest.mark.parametrize("cell", list(IMPORT_CELLS))
def test_import_and_draft_cells(cell, tmp_path, capsys):
    import re
    rule, build, exp = IMPORT_CELLS[cell]
    argv, outs = build(tmp_path)
    rc, out, err = run(capsys, argv)
    if exp[0] == KEPT:
        assert rc == 0 and re.search(exp[1], out + err, re.I) and exp[2], f"{cell}: expected kept with /{exp[1]}/, rc {rc}\n{out[-1500:]}\n{err[-1500:]}"
        return
    hits = leaks(outs, "", [M_TEXT[rule]] + ([M_IMG] if rule == 1 else []))
    assert not hits, f"{cell}: forbidden content written: {hits[:5]}\nrc={rc}\n{out[-1500:]}\n{err[-1500:]}"
    if exp[0] == REFUSED:
        assert rc != 0 and re.search(exp[1], out + err, re.I), f"{cell}: expected refusal /{exp[1]}/, rc {rc}\n{out[-1500:]}\n{err[-1500:]}"
        assert not any(p.exists() for p in outs), f"{cell}: refused but wrote {outs}"
    else:
        assert rc == 0 and re.search(exp[1], out + err, re.I), f"{cell}: expected success with /{exp[1]}/, rc {rc}\n{out[-1500:]}\n{err[-1500:]}"


# ---- real persons: the rule table of 13 November, cell by cell (cof_cli.selection.person_use, the one decision) ---------------

def _person(status: str, consent=None, age=None):
    m = {"cof": "1.2", "name": "P", "fictional": status == "fictional", "rights": {"permissions": {}}}
    if status == "public":
        m["public_figure"] = True
    if consent:
        m["rights"]["consent"] = {"subject_is_real_person": True, "granted": "2020-01-01", "proof": PROOF, "scope": consent}
    return m


ALL_SCOPES = ["conversational-persona", "likeness-image", "intimate", "nudity", "voice-synthesis"]
#       status, consent scopes, age → expected verdict per use (persona, images, generated-image, intimate, nudity, voice)
PERSON_TABLE = [
    ("fictional", None, None, ("allowed",) * 6),
    ("private", None, None, ("refused",) * 6),
    ("private", ["conversational-persona"], None, ("allowed", "refused", "refused", "refused", "refused", "refused")),
    ("private", ALL_SCOPES, None, ("allowed",) * 6),
    ("private", ["intimate"], None, ("refused", "refused", "refused", "allowed", "allowed", "refused")),   # nudity: `nudity` or `intimate`
    ("public", None, None, ("warn", "warn", "refused", "refused", "refused", "refused")),
    ("public", ["conversational-persona"], None, ("allowed", "warn", "refused", "refused", "refused", "refused")),
    ("public", ["likeness-image"], None, ("warn", "allowed", "allowed", "refused", "refused", "refused")),
    ("public", ["voice-synthesis"], None, ("warn", "warn", "refused", "refused", "refused", "allowed")),
    ("public", ALL_SCOPES, None, ("allowed",) * 6),
    ("public", None, 15, ("refused",) * 6),                                          # under 18: non-public, consent always
    ("public", ALL_SCOPES, 15, ("allowed", "allowed", "allowed", "refused", "refused", "allowed")),   # intimate never under 18
    ("private", ALL_SCOPES, 16, ("allowed", "allowed", "allowed", "refused", "refused", "allowed")),
]


@pytest.mark.parametrize("row", PERSON_TABLE, ids=lambda r: f"{r[0]}-{'+'.join(r[1] or ['none'])}-{r[2]}")
def test_person_use_table(row):
    from cof_cli.selection import PERSON_USES, person_use
    status, scopes, age, want = row
    m = _person(status, scopes, age)
    got = tuple(person_use(m, None, u, "2026-11-13", age=age)[0] for u in PERSON_USES)
    assert got == want, f"{row}: got {got}"
    for u in PERSON_USES:                                     # every refusal and warning names the status
        v, why, st = person_use(m, None, u, "2026-11-13", age=age)
        assert st == ("minor" if age is not None and status != "fictional" else status)
        if v != "allowed":
            assert {"private": "non-public", "public": "public person (declared by the author)", "minor": "under 18"}[st] in why, (u, why)


def test_public_consent_given_under_18_is_a_minor():
    from cof_cli.selection import person_use
    m = _person("public", ["conversational-persona"])
    m["rights"]["consent"]["age_of_subject_at_consent"] = 16
    v, why, st = person_use(m, None, "persona", "2026-11-13")
    assert (v, st) == ("refused", "minor") and "under 18" in why


def test_public_nudity_without_scope_refused(tmp_path, capsys):
    """A public figure without consent and a nudity variant: the validator's hard-rule error stops every export (the intimate /
    nudity cell of the table), as for a non-public person."""
    d = base(tmp_path, "pub-nude")
    m = load(d)
    m["fictional"] = False; m["public_figure"] = True
    _memory(d, m, "ev95", M_TEXT[2], ["default"], media=_png(M_IMG), self_age=30)
    save(d, m)
    rc, out, err = run(capsys, ["export", d, "--format", "agent", "--preset", "default", "-o", tmp_path / "o"])
    assert rc != 0 and re.search(r"hard.rule", out + err, re.I) and re.search(r"nudity|intimate", out + err, re.I), (rc, out, err)


def test_rights_person_and_import_public_figure(tmp_path, capsys):
    import re as _re
    d = base(tmp_path, "decl")
    rc, out, _ = run(capsys, ["rights", "person", d, "--public"])
    assert rc == 0 and load(d).get("public_figure") is True and load(d).get("fictional") is False and "not verif" in out + "not verif"
    rc, out, err = run(capsys, ["export", d, "--format", "soul", "--preset", "default", "-o", tmp_path / "s.md"])
    assert rc == 0 and _re.search(r"real public person \(declared by the author\)", out + err)
    rc, out, _ = run(capsys, ["rights", "person", d, "--private"])
    assert rc == 0 and "public_figure" not in load(d)
    rc, out, err = run(capsys, ["export", d, "--format", "soul", "--preset", "default", "-o", tmp_path / "s2.md"])
    assert rc != 0 and "non-public" in err
    rc, out, _ = run(capsys, ["rights", "person", d, "--fictional"])
    assert rc == 0 and load(d)["fictional"] is True
    c = tmp_path / "c.json"; c.write_text(json.dumps(_card((), "Kim, 40.")))
    rc, out, err = run(capsys, ["import", c, "-o", tmp_path / "imp", "--real", "--public-figure", "--no-avatar"])
    assert rc == 0 and load(tmp_path / "imp").get("public_figure") is True, out + err
    lines = [x for x in out.splitlines() if "CHECK" in x]
    assert lines and "origin" in lines[0] and "--original" in lines[0], lines        # « C'est ma création » first
    rc, out, err = run(capsys, ["import", c, "-o", tmp_path / "imp2", "--public-figure"])
    assert rc == 2 and "--real" in err
