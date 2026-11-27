"""Validation (v0.3): schema + structure + semantic rules + KPI recomputation (per preset)."""
from __future__ import annotations

import io
import json
import re
import tempfile
from dataclasses import dataclass, field
from datetime import datetime, timezone
from importlib import resources
from pathlib import Path, PurePosixPath

import jsonschema
from jsonschema import Draft202012Validator

from . import SPEC_VERSION, __version__
from .completeness import compute as compute_completeness
from .container import ContainerError, ignored_files, ignored_kind, ignored_summary, inspect, read_manifest, unpack, verify_hashes
from .model import HUMAN_FORM, AGE_REQUIRED_KINDS, extends_cycle, garments, ADULT, implicit_resolved, AGELESS_KINDS, AGE_CATEGORIES, CATEGORIES, KINDS, MULTI_KINDS, _age_value, age_required, asset_index, default_preset_id, first, lowest_age, preset_age, preset_life_age, preset_variant_age, preset_age_override, preset_identity, preset_ids, region_conflicts, resolve_preset_slots, resolve_variant, resolved, single_kind_violations, by_kind, preset_alternatives, preset_primary_image, resolved_all, backstage, variant_owner, preset_owner, is_likeness, is_neutral, neutrality, effective_permissions, identity_rights, variant_asset_ids
from .psyche import RISK_TAGS as PSYCHE_TAGS     # node risk → file-level tags.content (RFC 0004 § 3 septies); one table for the validator and the purges
from .tokens import count as count_tokens, tokenizer_name

PROMPT_FIELDS = ("description", "personality", "scenario", "first_mes", "mes_example", "system_prompt", "post_history_instructions")
EXEC_EXT = {".js", ".mjs", ".lua", ".py", ".wasm", ".exe", ".com", ".msi", ".scr", ".dll", ".so", ".dylib", ".jar", ".apk",
            ".sh", ".bash", ".bat", ".cmd", ".ps1", ".vbs", ".applescript"}          # executable content (SPEC § 9.3)
ACTIVE_WEB = {".svg", ".html", ".htm", ".xhtml"}                                # executable only if they carry script
DAZ_SCRIPTS = (".dsa", ".dse")                                                  # run inside Daz Studio: flagged, not refused
PICKLE_EXT = {".pkl", ".pickle", ".ckpt", ".pt", ".pth"}          # never allowed: loading them runs arbitrary code
ENGINE_EXT = {".safetensors", ".npz", ".npy", ".json", ".onnx", ".index"}


def _is_pickle(path: Path) -> bool:
    """Pickle by extension, or by content for ambiguous .bin (raw glTF buffers are fine)."""
    suf = path.suffix.lower()
    if suf in PICKLE_EXT:
        return True
    if suf == ".bin":
        try:
            head = path.open("rb").read(4)
            if head[:1] == b"\x80":
                return True
            if head == b"PK\x03\x04":
                import zipfile as _z
                return any(n.endswith((".pkl", "data.pkl")) for n in _z.ZipFile(path).namelist())
        except Exception:
            return False
    return False


ARCHIVE_DEPTH = 3


def _archive_names(path: Path, rel: str, rep: "Report"):
    """Entry names of a .zip, nested .zip archives included (detected by extension or by magic), up to ARCHIVE_DEPTH
    levels. Returns (names as 'outer.zip!inner.zip!file', entries left uninspected because too deep)."""
    import zipfile as _z
    names, deep = [], []
    def walk(zf, prefix, depth):
        for n in zf.namelist():
            names.append(prefix + n)
            if n.endswith("/"):
                continue
            try:
                with zf.open(n) as fh:
                    head = fh.read(4)
            except Exception:
                continue
            if head == b"PK\x03\x04" or n.lower().endswith(".zip"):
                if depth >= ARCHIVE_DEPTH:
                    deep.append(prefix + n); continue
                try:
                    with _z.ZipFile(io.BytesIO(zf.read(n))) as inner:
                        walk(inner, prefix + n + "!", depth + 1)
                except Exception:
                    deep.append(prefix + n)
            elif n.lower().endswith((".rar", ".7z")):
                deep.append(prefix + n)
    try:
        with _z.ZipFile(path) as zf:
            walk(zf, "", 1)
    except Exception:
        rep.errors.append(f"unreadable archive: {rel}")
    return names, deep


def _safetensors_header(path: Path):
    """Return the parsed safetensors header (dict), or an error string. Reads only the header: no tensor data, no code."""
    import struct
    try:
        size = path.stat().st_size
        with path.open("rb") as f:
            head = f.read(8)
            if len(head) < 8:
                return "file shorter than the 8-byte header length"
            n = struct.unpack("<Q", head)[0]
            if n < 2 or n > min(size - 8, 100_000_000):
                return f"header length {n} does not fit the file ({size} bytes)"
            h = json.loads(f.read(n).decode("utf-8"))
        if not isinstance(h, dict):
            return "header is not a JSON object"
        end = max([t["data_offsets"][1] for k, t in h.items() if k != "__metadata__" and isinstance(t, dict) and "data_offsets" in t] or [0])
        if 8 + n + end > size:
            return "tensor data extends past the end of the file (truncated?)"
        return h
    except Exception as ex:
        return f"unreadable header ({ex.__class__.__name__})"


def _npy_has_objects(data: bytes) -> bool:
    """A .npy whose dtype is object needs pickle to load: refuse it."""
    if not data.startswith(b"\x93NUMPY"):
        return True
    major = data[6]
    hl = int.from_bytes(data[8:10], "little") if major == 1 else int.from_bytes(data[8:12], "little")
    header = data[10 if major == 1 else 12:(10 if major == 1 else 12) + hl].decode("latin1")
    return "'|O'" in header or "'O'" in header or "object" in header
PATH_FIELDS = ("card", "psyche", "story", "lorebook", "params", "code", "spec", "profile", "vec", "visemes", "path", "skeleton", "memory", "node")


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    info: dict = field(default_factory=dict)

    def note(self, msg: str) -> None:
        """Information: neither an error nor a warning (RFC 0004 § 3 bis, § 7: "flag (information)"); kept in info["notes"]."""
        self.info.setdefault("notes", []).append(msg)

    @property
    def ok(self) -> bool:
        return not self.errors

    def to_dict(self) -> dict:
        return {"ok": self.ok, "errors": self.errors, "warnings": self.warnings, "info": self.info}


_validator = None


def manifest_validator() -> Draft202012Validator:
    global _validator
    if _validator is None:
        with resources.files("cof_cli").joinpath("schemas/manifest.schema.json").open("r", encoding="utf-8") as f:
            _validator = Draft202012Validator(json.load(f), format_checker=jsonschema.FormatChecker())
    return _validator


_sub_validators: dict[str, Draft202012Validator] = {}
# which sub-file schema validates which variant field (by category / kind)
SUBFILE_SCHEMAS = {
    ("personality", None, "card"): "card", ("personality", None, "psyche"): "psyche",
    ("identity_weights", None, "spec"): "weights", ("voice", None, "profile"): "voice-profile",
    ("posture", "attitude", "spec"): "attitude", ("motion", "attitude", "spec"): "attitude",
    ("posture", None, "pose"): "pose", ("appearance", "hair", "code"): "hair", ("appearance", "body", "params"): "body",
    ("motion", None, "visemes"): "visemes", ("memories", None, "memory"): "memory", ("psyche", None, "node"): "psyche-node",
}


def sub_validator(name: str) -> Draft202012Validator:
    if name not in _sub_validators:
        with resources.files("cof_cli").joinpath(f"schemas/{name}.schema.json").open("r", encoding="utf-8") as f:
            _sub_validators[name] = Draft202012Validator(json.load(f), format_checker=jsonschema.FormatChecker())
    return _sub_validators[name]


def validate_subfile(obj: dict, schema: str, rep: "Report", where: str, newer: bool = False) -> None:
    """Validate a sub-file (or inline object) against spec/schemas/<schema>.schema.json. Errors are errors: these files are
    ours — except, in a file that declares a later 1.x minor, a value that a later version may have added to an enum (SPEC § 12)."""
    for e in sorted(sub_validator(schema).iter_errors(obj), key=lambda e: list(e.path)):
        loc = "/".join(str(p) for p in e.path) or "(root)"
        if newer and e.validator in ("enum", "additionalProperties"):
            rep.warnings.append(f"{where} [{schema}.schema {loc}]: {_schema_msg(e)} (value from a later 1.x version — kept, not checked)")
        else:
            rep.errors.append(f"{where} [{schema}.schema {loc}]: {_schema_msg(e)}")


def _schema_msg(e) -> str:
    """Readable jsonschema message; enum errors always list every allowed value (agents rely on it)."""
    if e.validator == "enum":
        return f"{e.instance!r} is not an allowed value — allowed values: {', '.join(map(str, e.validator_value))}"
    if e.validator == "anyOf" and isinstance(e.instance, dict) and all(set(s.get("required") or []) & {"identity", "environment", "item", "label"} for s in e.validator_value):
        keys = " or ".join(f"`{k}`" for s in e.validator_value for k in s.get("required") or [])     # a person, place or object entry (RFC 0005 § 2.1)
        return f"{e.message[:120]} — an entry carries its reference or a label ({keys})"
    return e.message if len(e.message) <= 300 else e.message[:300] + "…"


def validate_manifest(manifest: dict, rep: Report, newer: bool = False) -> None:
    """newer = the file declares a later 1.x minor: 1.x only ADDS enum values and fields, so an unknown enum value or
    property is a warning there, never a reason to refuse the file (SPEC § 12)."""
    for e in sorted(manifest_validator().iter_errors(manifest), key=lambda e: list(e.path)):
        loc = "/".join(str(p) for p in e.path) or "(root)"
        if newer and (e.validator == "enum" or (e.validator == "additionalProperties")):
            rep.warnings.append(f"manifest.json [{loc}]: {_schema_msg(e)} (value or field from a later 1.x version — kept, not checked)")
        elif newer and _later_category(e):
            rep.warnings.append(f"manifest.json [{loc}]: category '{e.instance}' comes from a later 1.x version — kept as a library, its variants are not checked")
        elif e.validator == "required" and "'presets'" in e.message:
            rep.errors.append(f"manifest.json [{loc}]: {_schema_msg(e)} — a file declares at least one preset (`cof migrate` adds 'default')")
        else:
            rep.errors.append(f"manifest.json [{loc}]: {_schema_msg(e)}")


def _later_category(e) -> bool:
    """A key of `elements`, or of a preset's `slots` / `alternatives`, that the 1.0 schema's category pattern rejects:
    in a later-minor file it is a category this validator does not know (SPEC § 12: warn, never refuse)."""
    path = [str(p) for p in e.path]
    if e.validator != "pattern" or not isinstance(e.instance, str):
        return False
    return path == ["elements"] or (len(path) == 3 and path[0] == "presets" and path[2] in ("slots", "alternatives"))


def validate_card(card: dict, rep: Report, lang: str, where: str) -> dict:
    tokens = {}
    if card.get("spec") not in ("chara_card_v3", "chara_card_v2"):
        rep.errors.append(f"{where}: 'spec' must be 'chara_card_v3' (or 'chara_card_v2')")
    data = card.get("data")
    if not isinstance(data, dict):
        rep.errors.append(f"{where}: 'data' missing")
        return tokens
    if not data.get("name"):
        rep.errors.append(f"{where}: data.name missing")
    for f in PROMPT_FIELDS:
        v = data.get(f)
        if isinstance(v, str) and v:
            tokens[f] = count_tokens(v, lang)
    permanent = sum(tokens.get(k, 0) for k in ("description", "personality", "scenario"))
    tokens["permanent"] = permanent
    if permanent > 2500:
        rep.warnings.append(f"{where}: permanent block = {permanent} tokens (> 2,500)")
    book = data.get("character_book")
    if isinstance(book, dict):
        entries = book.get("entries", [])
        tokens["lore"] = sum(count_tokens(e.get("content", ""), lang) for e in entries if isinstance(e, dict))
        const = [e for e in entries if isinstance(e, dict) and e.get("constant")]
        if const:
            rep.warnings.append(f"{where}: {len(const)} 'constant' entry(ies) — show them on import")
    if data.get("post_history_instructions"):
        rep.warnings.append(f"{where}: post_history_instructions present — show it on import ('untrusted' text)")
    ext = data.get("extensions")
    if isinstance(ext, dict) and "chat_history" in ext:          # a card imported by cof-cli / the builder ≤ 1.1.1 kept it
        w = (f"{where}: data.extensions.chat_history holds a user's conversation — personal data, not part of the character, "
             "and exported with the card: remove it (or re-import the card with cof-cli 1.2)")
        if w not in rep.warnings:
            rep.warnings.append(w)
    return tokens


def _dup_ratio(a: str, b: str) -> float:
    def sh(t):
        w = t.lower().split()
        return {" ".join(w[i:i + 4]) for i in range(max(0, len(w) - 3))}
    sa, sb = sh(a), sh(b)
    return len(sa & sb) / min(len(sa), len(sb)) if sa and sb else 0.0


_SRC_ROOT: list = []          # directory being validated (read by rules that open a sub-file)
_CONTENT: dict = {}           # per-run cache of _content_index (reset by validate_dir)
_NEWER: list = [False]        # the file declares a later 1.x minor than this validator (set by validate_dir)


def _no_constant(name: str):
    raise ValueError(f"{name} is not valid JSON (RFC 8259 has no NaN / Infinity) — write a number")


def strict_json(text: str):
    """JSON as RFC 8259 defines it: Python's parser accepts NaN / Infinity, which compare false with every number and
    would slip an age past every minor rule (hunt H1-01 / H4-01)."""
    return json.loads(text, parse_constant=_no_constant)



def _person_warnings(rep, who: str, rec: dict, consent) -> None:
    """Real persons, three statuses (decision of 13 Nov. 2026; `public_figure: true` = a public figure declared by the
    author, the 1.2.3 tooling convention of docs/IMPLEMENTING.md « Real persons »): what validation says — never an error,
    a real person stays possible (SPEC § 9.2)."""
    pf = rec.get("public_figure")
    if pf is not None and not isinstance(pf, bool):
        rep.warnings.append(f"{who}: public_figure is {json.dumps(pf)[:30]} — only true declares a public figure; read as a non-public person")
    if rec.get("fictional") is True and isinstance(consent, dict) and consent.get("subject_is_real_person") is True:
        # audit n° 2 (lot 1 of 1.2.3.1, hard rule 2): a warning, never an error — files written so stay valid
        rep.warnings.append(f"{who}: says fictional true but carries a real person's consent (subject_is_real_person) — both "
                            "statements at once: the tools read it as a real non-public person (the protective reading); say which "
                            "it is (`cof rights person --private` or `--public`, or remove the consent record)")
        return
    if rec.get("fictional") is not False:
        if pf is True:
            rep.warnings.append(f"{who}: public_figure is true on a fictional character — ignored (it only qualifies a real person)")
        return
    if consent:
        return
    if pf is True:
        rep.warnings.append(f"{who}: real public person (declared by the author, not verifiable) without a consent record — playable and "
                            "exportable with a warning (an embodiment: caricature, satire); images generated from their likeness, intimate "
                            "content, nudity and a synthetic voice still need their consent scopes; the author is responsible (SPEC § 9.2)")
    else:
        rep.warnings.append(f"{who}: real non-public person without a consent record — fine for personal use (the author is responsible); "
                            "without a valid consent covering 'conversational-persona' it can be neither played nor exported (hard rule 2) — "
                            "a public figure is declared with `cof rights person --public`")

def _read_as_real_view(manifest: dict) -> dict:
    """A copy of `manifest` where each record that says both `fictional: true` and a real person's consent (selection.fiction_both,
    = cofselect.js fictionBoth) reads `fictional: false`, `public_figure` absent — the protective reading every tool applies; the
    manifest itself when there is none."""
    from .selection import fiction_both
    ids = manifest.get("identities") if isinstance(manifest.get("identities"), dict) else None
    both = [i for i in (ids or {None: None}) if fiction_both(manifest, i)]
    if not both:
        return manifest
    import copy
    v = copy.deepcopy(manifest)
    for i in both:
        if i is None or (ids and i == v.get("default_identity")) or (ids and len(ids) == 1):
            v["fictional"] = False
            v.pop("public_figure", None)
        if i is not None:
            v["identities"][i]["fictional"] = False
            v["identities"][i].pop("public_figure", None)
            if v["identities"][i].get("consent") is None and len(ids) == 1:
                v["identities"][i]["consent"] = (v.get("rights") or {}).get("consent")
    return v


HARD_UNCHECKED = ("hard rules (minors, real persons' consent) could not be checked: the manifest is too malformed for them ({}) — "
                  "fix the errors above; until then nothing that needs those rules (pack --force, merge) goes ahead")


def _ignored_refs(src: Path, manifest: dict) -> list[tuple[str, str]]:
    """M2 (review of lot 1): the files the manifest references — any string value naming a file of the folder, and the same inside the JSON
    files it references (a memory node's transcript…) — that sit under a name `cof pack` leaves out (H28). `assets` has its own check."""
    out, seen = [], set()
    def ok_rel(v):
        if not isinstance(v, str) or not v or len(v) > 1024 or "\n" in v or "\\" in v or ":" in v or v.startswith("/"):
            return False
        return ".." not in PurePosixPath(v).parts
    def walk(o, where, depth):
        if isinstance(o, dict):
            for k, v in o.items():
                if depth == 0 and where == "" and k == "assets":
                    continue
                walk(v, f"{where}.{k}" if where else str(k), depth)
        elif isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, f"{where}[{i}]", depth)
        elif ok_rel(o) and o not in seen:
            f = src / o
            try:
                is_file = f.is_file()
            except OSError:
                return
            if not is_file:
                return
            seen.add(o)
            if ignored_kind(o):
                out.append((where, o))
            elif depth == 0 and o.endswith(".json"):
                try:
                    walk(json.loads(f.read_text("utf-8")), o, 1)
                except Exception:
                    pass
    walk(manifest, "", 0)
    return out

def _hard_rules_despite_schema(src: Path, rep: Report, newer: bool) -> None:
    """r31-B F2: a plain schema error (a missing asset licence, a bad size_class…) used to end the validation before the age and
    consent rules, so `pack --force` and `merge` wrote a forbidden file and `cof validate` hid the violation. The rest of the
    validation runs on a fresh read of the manifest, into a scratch report: only the hard-rule errors are kept (the other findings
    of a non-conformant file stay unchecked, as before). If it cannot run, an error says so — it reads as a hard-rule error, so
    nothing that the hard rules gate goes ahead. Never reached for a file without schema errors: their verdict is unchanged."""
    from .convert import hard_rule_errors
    scratch = Report()
    content = dict(_CONTENT)
    try:
        validate_dir(src, scratch, recompute=False, _schema=False)
        found = hard_rule_errors(scratch.errors)
    except Exception as e:                                         # malformed beyond what the rules can read
        found = [HARD_UNCHECKED.format(f"{type(e).__name__}: {str(e)[:80]}")]
    finally:
        _SRC_ROOT[:] = [src]; _NEWER[0] = newer
        _CONTENT.clear(); _CONTENT.update(content)
    rep.errors += [e for e in found if e not in rep.errors]


def validate_dir(src: Path, rep: Report, *, recompute: bool = True, _schema: bool = True, archive: bool = False) -> dict:
    """`archive`: `src` is a .cof unpacked by validate_cof (what it holds travels with the file), not the author's folder."""
    _SRC_ROOT[:] = [src]
    mpath = src / "manifest.json"
    if not mpath.is_file():
        rep.errors.append("manifest.json not found")
        return {}
    if _schema and (ign := ignored_files(src)):           # H28 (1.2.4): version control, OS debris
        if archive:
            rep.warnings.append(f"the archive carries version-control or system files: {ignored_summary(ign)} — a private history may travel "
                                "with this file; `cof unpack` then `cof pack` makes a copy without them")
        else:
            rep.warnings.append(f"version-control or system files in the folder: {ignored_summary(ign)} — `cof pack` leaves them out "
                                "(they never travel in a .cof)")
    _CONTENT.clear()
    try:
        manifest = strict_json(mpath.read_text("utf-8"))
    except Exception as e:
        rep.errors.append(f"manifest.json unreadable: {e}")
        return {}
    if not isinstance(manifest, dict):
        rep.errors.append(f"manifest.json must hold a JSON object (found {type(manifest).__name__})")
        return {}
    if _schema and isinstance(manifest.get("assets"), list):  # H28: a declared file `cof pack` would leave out
        for a_ in manifest["assets"]:
            if isinstance(a_, dict) and isinstance(a_.get("path"), str) and ignored_kind(a_["path"]):
                rep.errors.append(f"asset {a_.get('id')!r}: path {a_['path']} is a version-control or system name that `cof pack` leaves out — rename the file")
    if _schema:                                               # M2 (review of lot 1): any other file the manifest references (card, psyche, memory, transcript…)
        for where, rel in _ignored_refs(src, manifest):
            rep.errors.append(f"{where}: {rel} sits under a version-control or system name that `cof pack` leaves out — the packed .cof would "
                              "miss it; rename the folder or the file")
    ip_ = (manifest.get("tags") or {}).get("ip") if isinstance(manifest.get("tags"), dict) else None
    if isinstance(ip_, dict) and ip_.get("original") is True:  # M4 (review of lot 1): the builder's D13 line, in the command line's words
        from .convert import ip_named
        if work_ := ip_named(ip_):
            rep.warnings.append(f"tags.ip: declared original, but a work is named (« {work_[:80]} ») — the tools read it as a licensed "
                                "character, not original (the builder writes it « not original »); set tags.ip.original to false, or remove the work")
    ver = str(manifest.get("cof", ""))
    if ver in ("0.2", "0.3", "0.4", "0.5"):
        rep.errors.append(f"manifest v{ver}: run `cof migrate` (format 1.x expected)")
        return manifest
    newer = bool(re.fullmatch(r"1\.\d+", ver) and int(ver.split(".")[1]) > int(SPEC_VERSION.split(".")[1]))
    _NEWER[0] = newer
    if newer:
        rep.warnings.append(f"manifest v{ver} is newer than this validator ({SPEC_VERSION}): unknown optional fields are preserved, not checked")
    if _schema:
        validate_manifest(manifest, rep, newer)
    if rep.errors:
        if _schema:
            _hard_rules_despite_schema(src, rep, newer)
        return manifest

    if str(manifest.get("cof")) == "1.0":
        used = []
        if (manifest.get("elements") or {}).get("memories"):
            used.append("elements.memories")
        if any((i or {}).get("language") for i in (manifest.get("identities") or {}).values()):
            used.append("identities.<id>.language")
        if any(a.get("role") == "memory-media" or a.get("as_remembered") is not None for a in manifest.get("assets") or []):
            used.append("assets memory-media / as_remembered")
        from .cast import uses_1_1_fields
        used += uses_1_1_fields(manifest, src)
        if used:
            rep.errors.append(f"cof 1.0 declared but the file uses 1.1 additions ({', '.join(used)}): declare cof \"1.1\" — a file declares the lowest minor that defines everything it uses (SPEC § 12)")
    if str(manifest.get("cof")) in ("1.0", "1.1"):              # 1.2 additions (RFC 0004): the psyche category and its two content tags
        used12 = ["elements.psyche"] if (manifest.get("elements") or {}).get("psyche") else []
        used12 += [f"tags.content '{t_}'" for t_ in PSYCHE_TAGS.values() if t_ in set(((manifest.get("tags") or {}).get("content")) or [])]
        axes12 = uses_axes_fields(manifest, src)                 # RFC 0005: objects on memories, people / places / objects on psyche nodes
        if len(axes12) > 4:
            axes12 = axes12[:3] + [f"… {len(axes12)} in all"]
        used12 += axes12
        if used12:
            rep.errors.append(f"cof {manifest.get('cof')} declared but the file uses 1.2 additions ({', '.join(used12)}): declare cof \"1.2\" — a file declares the lowest minor that defines everything it uses (SPEC § 12, RFC 0004 § 3 ter" + (", RFC 0005 § 6)" if axes12 else ")"))
    lang = (manifest.get("languages") or ["en"])[0]
    A = asset_index(manifest)
    elements = manifest.get("elements", {}) or {}

    # identities: root must mirror the default identity
    ids = manifest.get("identities") or {}
    if ids:
        di = manifest.get("default_identity")
        if di not in ids:
            rep.errors.append(f"unknown default_identity: {di}")
        else:
            for k in ("name", "fictional", "morphology"):
                if json.dumps(ids[di].get(k), sort_keys=True) != json.dumps(manifest.get(k), sort_keys=True):
                    rep.errors.append(f"the root must mirror the default identity ({k} differs)")
            for iid, ident in ids.items():
                _person_warnings(rep, f"identities.{iid}", ident, ident.get("consent") or (manifest.get("rights") or {}).get("consent") if len(ids) == 1 else ident.get("consent"))
                dpi = ident.get("default_preset")
                if dpi and dpi not in (manifest.get("presets") or {}):
                    rep.errors.append(f"identities.{iid}.default_preset: unknown preset {dpi}")
                elif dpi and preset_owner(manifest, dpi) != iid:
                    rep.errors.append(f"identities.{iid}.default_preset: preset {dpi} belongs to character {preset_owner(manifest, dpi)}")
    # Lot 1 (1.2.3.1, review 5 F-2, hard rule 2): a record that says both `fictional: true` and a real person's consent is READ
    # as a real non-public person by every tool; every real-person rule below applies to it, with the same errors and messages as
    # with `fictional: false` (the contradiction itself stays the warning above). The rules read a view; the manifest returned
    # (recompute, pack) is the file's own, unchanged.
    manifest_own = manifest
    manifest = _read_as_real_view(manifest)
    ids = manifest.get("identities") or {}
    _character_rules(manifest, ids, rep)
    if ids and (manifest.get("rights") or {}).get("consent") is not None:
        did = manifest.get("default_identity") or next(iter(ids), None)
        if (ids.get(did) or {}).get("consent") != manifest["rights"]["consent"] and len(ids) > 1:
            rep.errors.append(f"rights.consent must be a copy of identities.{did}.consent (the default character's record) — in a cast each character's consent lives in identities.<id>.consent")
    for iid, ident in ({**ids} if ids else {None: {k: manifest.get(k) for k in ("fictional", "public_figure")} | {"consent": (manifest.get("rights") or {}).get("consent")}}).items():
        if (ident or {}).get("fictional") is False:
            rp = "real public person (declared by the author)" if (ident or {}).get("public_figure") is True else "real non-public person"
            perms = identity_rights(manifest, iid).get("permissions") or {}
            own = (ident or {}).get("consent")
            if own is None and (not ids or (len(ids) == 1 and iid == (manifest.get("default_identity") or next(iter(ids), None)))):
                own = (manifest.get("rights") or {}).get("consent")      # single character: the root record is its record
            scope = (own or {}).get("scope") or []
            if perms.get("allowVoiceCloning") and "voice-synthesis" not in scope:
                rep.warnings.append(f"{'identities.' + iid if iid else 'rights'}: allowVoiceCloning is true for a real person but the consent scope does not include 'voice-synthesis' (a voice of a real person, public or not, needs it) — record that consent before letting others clone the voice")
            who = 'identities.' + iid if iid else 'rights'
            need: dict[str, list[str]] = {}
            for cat, e in (manifest.get("elements") or {}).items():
                for vid in ((e or {}).get("variants") or {}):
                    if ids and variant_owner(manifest, cat, vid) != iid:
                        continue
                    rv = resolve_variant(manifest, cat, vid) or {}
                    k = rv.get("kind")
                    sc = ("intimate" if (cat, k) == ("appearance", "intimate") else
                          "likeness-image" if cat == "identity_weights" or (cat == "appearance" and k in ("face", "body", "character-sheet", "reference-set", "hair")) else
                          "likeness-3d" if cat == "volume3d" and k not in ("environment", "other") and not is_neutral(cat, rv) else
                          "voice-synthesis" if cat == "voice" and k in ("samples", "embedding") else
                          "conversational-persona" if cat in ("personality", "memories", "psyche") or (cat == "files" and k == "memory") else
                          "motion-capture" if cat == "motion" and k in ("clips", "video") and not is_neutral(cat, rv) else None)
                    if sc and sc not in scope:
                        need.setdefault(sc, []).append(f"{cat}.{vid}")
                    if rv.get("nudity") is True and k != "intimate" and not ({"nudity", "intimate"} & set(scope)):
                        need.setdefault("nudity", []).append(f"{cat}.{vid}")
            for sc, where in need.items():
                msg = f"{who}: {rp} — {', '.join(where[:3])}{'…' if len(where) > 3 else ''} need(s) consent scope '{sc}'"
                (rep.errors if sc in ("intimate", "nudity") else rep.warnings).append(msg + (" — nudity or intimate content of a real person (public or private) is never allowed without their explicit consent" if sc in ("intimate", "nudity") else ""))
            if (perms.get("allowTraining") or "none") != "none" and "training" not in scope:
                rep.warnings.append(f"{who}: {rp} — allowTraining is {perms.get('allowTraining')} but the consent scope does not include 'training'")
            asc = (own or {}).get("age_of_subject_at_consent") if isinstance(own, dict) else None
            if isinstance(asc, (int, float)) and not isinstance(asc, bool) and asc < 18:     # hard rule 2: never overridable (1.2.3)
                rep.errors.append(f"{who}: {rp} — a consent given under 18 (age_of_subject_at_consent {asc:g}) is not admissible")
            exp_ = (own or {}).get("expires") if isinstance(own, dict) else None
            if exp_ is not None:                                  # an expired consent is no consent: exports, select, player refuse (1.2.3)
                from datetime import date as _d
                from .selection import consent_date
                cd = consent_date(exp_)
                if cd is None or cd < _d.today().isoformat()[:len(cd)]:
                    rep.warnings.append(f"{who}: {rp} — the consent expired ({exp_}) — every export, `cof select` and the player refuse it until a new consent is recorded")

    # final check (F-4, hard rule 2): a consent's proofs are assets of the file (SPEC § 9.2) — a proof that names a file the container
    # does not hold is a missing file, as a missing asset is (a `uri` proof stays outside the container)
    _crecs = [("rights.consent", (manifest.get("rights") or {}).get("consent"))] + [(f"identities.{i}.consent", (I or {}).get("consent")) for i, I in (manifest.get("identities") or {}).items() if isinstance(I, dict)]
    for _w, _c in _crecs:
        for _k, _pf in enumerate((_c.get("proof") or []) if isinstance(_c, dict) and isinstance(_c.get("proof"), list) else []):
            if isinstance(_pf, dict) and isinstance(_pf.get("path"), str) and _pf["path"] and not _pf.get("uri") and not (src / _pf["path"]).is_file():
                rep.errors.append(f"{_w}.proof[{_k}]: missing file {_pf['path']} — the proof of a real person's consent is not in the file "
                                  "— put the file back at that path, or merge again with cof-cli 1.2.3.1 or later")   # re-check « final 2 »: the repair named (folders the 1.2.2 / 1.2.3 cof merge wrote)

    # asset ids unique, files present
    seen = set()
    for a in manifest.get("assets", []):
        if a["id"] in seen:
            rep.errors.append(f"duplicate asset id: {a['id']}")
        seen.add(a["id"])
        if a.get("path") and not (src / a["path"]).is_file() and not a.get("uri"):
            rep.errors.append(f"missing asset: {a['path']}")
        if a.get("role") == "derived" and a.get("source") not in A:
            rep.errors.append(f"derived asset {a['id']}: unknown source {a.get('source')}")
        if a.get("role") == "voice-sample":
            t = a.get("transcript")
            if t and not (src / t).is_file():
                rep.errors.append(f"voice sample: transcript declared but missing: {t}")
            elif not t:
                rep.warnings.append(f"voice sample without transcript (optional; useful to text-aligned engines): {a.get('path')}")

    # variants: kind valid, referenced files and assets exist; derives_from resolvable
    for etype, e in elements.items():
        for vid, v in ((e or {}).get("variants", {}) or {}).items():
            where = f"elements.{etype}.{vid}"
            if v.get("derives_from") and v["derives_from"] not in e["variants"]:
                rep.errors.append(f"{where}: unknown derives_from {v['derives_from']}")
            au = (v.get("age") or {}).get("unit") if isinstance(v.get("age"), dict) else None
            if au not in (None, "years", "months"):
                rep.warnings.append(f"{where}: age unit '{au}' is not understood — the age counts as unknown, never as adult")
            seen_df, cur = set(), vid
            while cur and cur in e["variants"]:
                if cur in seen_df:
                    rep.errors.append(f"{where}: derives_from cycle"); break
                seen_df.add(cur); cur = (e["variants"][cur] or {}).get("derives_from")
            rv = resolve_variant(manifest, etype, vid) or {}
            if etype in KINDS and rv.get("kind") not in KINDS[etype]:
                if _NEWER[0] and etype in ("psyche", "memories"):          # RFC 0004 § 8 (D-H1): a later minor may add a kind of node or memory — no safety rule hangs on it
                    rep.warnings.append(f"{where}: kind '{rv.get('kind')}' comes from a later 1.x version — kept, not interpreted")
                else:
                    rep.errors.append(f"{where}: unknown kind '{rv.get('kind')}' for {etype} (expected: {', '.join(KINDS[etype])})")
            if etype == "appearance" and rv.get("kind") == "clothing" and not rv.get("garment"):
                rep.warnings.append(f"{where}: clothing without a 'garment' type (layering rules cannot apply)")
            if rv.get("accessory_use") and rv.get("kind") != "accessory":
                rep.warnings.append(f"{where}: accessory_use only applies to kind 'accessory' (ignored)")
            if rv.get("kind") == "accessory":
                use = rv.get("accessory_use") or "worn"
                acc_types = garments()["accessories"]["types"]
                if use == "worn" and rv.get("accessory") and rv["accessory"] not in acc_types:
                    rep.warnings.append(f"{where}: unknown accessory type '{rv['accessory']}' (garments-1.0: {', '.join(acc_types)}); for a vehicle or a companion set accessory_use to 'not-worn' or 'companion'")
                if use != "worn" and rv.get("accessory"):
                    rep.warnings.append(f"{where}: accessory type '{rv['accessory']}' ignored — accessory_use is '{use}' (only worn accessories have a body region)")
            if etype == "motion" and rv.get("kind") == "video":
                for aid in rv.get("videos") or []:
                    a = A.get(aid)
                    if a and a.get("bytes", 0) > 20_000_000 and not rv.get("max_bytes_ack"):
                        rep.warnings.append(f"{where}: video {aid} > 20 MB without `max_bytes_ack` (portability)")
            if "identity" in rv and ids and rv["identity"] not in ids:
                rep.errors.append(f"{where}: unknown identity {rv['identity']}")
            for fld in PATH_FIELDS:
                rel = rv.get(fld)
                if isinstance(rel, str) and not (src / rel).is_file():
                    rep.errors.append(f"{where}.{fld}: missing file {rel}")
                elif isinstance(rel, str) and rel.endswith(".json"):
                    schema = SUBFILE_SCHEMAS.get((etype, rv.get("kind"), fld)) or SUBFILE_SCHEMAS.get((etype, None, fld))
                    if schema:
                        try:
                            validate_subfile(strict_json((src / rel).read_text("utf-8")), schema, rep, f"{where}.{fld} ({rel})", newer=_NEWER[0])
                        except Exception as ex:
                            rep.errors.append(f"{where}.{fld}: unreadable JSON ({ex})")
            if isinstance(rv.get("mesh"), dict) and not (src / rv["mesh"]["path"]).is_file():
                rep.errors.append(f"{where}.mesh: missing file {rv['mesh']['path']}")
            for lst in ("images", "derived", "samples", "clips", "videos", "files"):
                for aid in rv.get(lst, []) or []:
                    if aid not in A:
                        rep.errors.append(f"{where}.{lst}: unknown asset {aid}")
                    elif lst == "images" and A[aid].get("role") == "derived":
                        rep.errors.append(f"{where}.images: {aid} is a derived asset — list it in 'derived', not in 'images'")
            if etype == "identity_weights" and rv.get("spec"):
                w = json.loads((src / rv["spec"]).read_text("utf-8")) if (src / rv["spec"]).is_file() else {}
                if not isinstance(w, dict):
                    w = {}
                if not (isinstance(w.get("base_model"), dict) and w["base_model"].get("name")):
                    rep.errors.append(f"{where}: weights.json without base_model.name (a LoRA without its base model is unusable)")
                if isinstance(w.get("file"), str) and w["file"] not in A:
                    rep.errors.append(f"{where}: unknown weights asset {w['file']}")
                if rv.get("kind") == "reference-latent":
                    srcs = (w.get("encoding") or {}).get("sources") or []
                    for aid in srcs:
                        if aid not in A:
                            rep.errors.append(f"{where}: encoding.sources: unknown asset {aid}")
                    if not srcs:
                        rep.warnings.append(f"{where}: reference-latent without encoding.sources — the source images are not in the file, so it cannot be re-encoded for another model")

    # presets: slots resolvable, extends known, identity known, kind/region rules
    pids = preset_ids(manifest)
    perms_all = (manifest.get("rights", {}) or {}).get("permissions", {}) or {}
    for pid in pids:
        p = manifest["presets"][pid]
        if extends_cycle(manifest, pid):
            rep.errors.append(f"presets.{pid}: extends cycle")
        if p.get("extends") and p["extends"] not in manifest["presets"]:
            rep.errors.append(f"presets.{pid}: unknown extends {p['extends']}")
        elif p.get("extends") and preset_owner(manifest, p["extends"]) != preset_owner(manifest, pid):
            rep.errors.append(f"presets.{pid}: extends {p['extends']}, a preset of another character")
        if p.get("identity") and ids and p["identity"] not in ids:
            rep.errors.append(f"presets.{pid}: unknown identity {p['identity']}")
        for cat, vids in resolve_preset_slots(manifest, pid).items():
            for vid in vids:
                if cat not in elements or vid not in (elements[cat] or {}).get("variants", {}):
                    rep.errors.append(f"presets.{pid}.slots.{cat}: unknown variant {vid}")
                elif ids and variant_owner(manifest, cat, vid) != preset_owner(manifest, pid):
                    rep.errors.append(f"presets.{pid} (character {preset_owner(manifest, pid)}): '{cat}.{vid}' belongs to character {variant_owner(manifest, cat, vid)} — a preset only uses its own character's elements")
        own_slots = p.get("slots") or {}
        for cat, vids in (p.get("alternatives") or {}).items():
            for vid in vids:
                if vid in (own_slots.get(cat) or []):
                    rep.warnings.append(f"presets.{pid}: '{vid}' is both applied (slots) and offered (alternatives) — kept as applied")
        for cat, vids in preset_alternatives(manifest, pid).items():
            for vid in vids:
                if cat not in elements or vid not in (elements[cat] or {}).get("variants", {}):
                    rep.errors.append(f"presets.{pid}.alternatives.{cat}: unknown variant {vid}")
                elif ids and variant_owner(manifest, cat, vid) != preset_owner(manifest, pid):
                    rep.errors.append(f"presets.{pid} (character {preset_owner(manifest, pid)}): alternative '{cat}.{vid}' belongs to character {variant_owner(manifest, cat, vid)} — a preset only offers its own character's elements")
        rules = p.get("rules") or {}
        res = resolved(manifest, pid)
        if rules.get("single_per_kind", True):
            rep.errors += [f"presets.{pid}: {x}" for x in single_kind_violations(res)]
        if rules.get("exclusive_regions", True):
            rep.warnings += [f"presets.{pid}: {x}" for x in region_conflicts(res)]
        _primary_image_rules(manifest, pid, res, A, rep)
        _age_rules(manifest, pid, resolved_all(manifest, pid), perms_all, rep)   # applied ∪ offered (perms: the character's)
    if not pids:
        _age_rules(manifest, None, implicit_resolved(manifest), perms_all, rep)
    for etype, e in elements.items():
        V = (e or {}).get("variants", {}) or {}
        for vid, v in V.items():
            par = V.get(v.get("derives_from") or "")
            if par and par.get("kind") != v.get("kind"):
                rep.warnings.append(f"elements.{etype}.{vid} ({v.get('kind')}) derives from {v['derives_from']} ({par.get('kind')}): different kinds, inheritance mixes unrelated fields")
    ages_by_voice: dict[str, list] = {}
    for pid in pids:
        pa = preset_age(manifest, pid)
        for v in resolved(manifest, pid).get("voice", []):
            if pa is not None:
                ages_by_voice.setdefault(v["_id"], []).append((pa, pid))
    for vid, lst in ages_by_voice.items():
        lo, hi = min(lst), max(lst)
        if hi[0] - lo[0] > 15:
            rep.warnings.append(f"voice.{vid} shared by presets of very different ages ({lo[1]}: {lo[0]:g} years, {hi[1]}: {hi[0]:g} years) — provide one voice per age range")
    # intimate ⇒ tags.content must flag it (opt-in element, never hidden)
    has_intimate = any((v or {}).get("kind") == "intimate" for v in ((elements.get("appearance") or {}).get("variants", {}) or {}).values())
    content = set(((manifest.get("tags") or {}).get("content") or []))
    if "none" in content and len(content) > 1:
        rep.errors.append(f"tags.content: 'none' excludes every other value (found {sorted(content)})")
    if has_intimate and not (content & {"nudity", "sexual"}):
        rep.errors.append("intimate variant present: tags.content must include 'nudity' or 'sexual'")
    nude = [f"{c}.{vid}" for c, e in elements.items() for vid in ((e or {}).get("variants") or {}) if (resolve_variant(manifest, c, vid) or {}).get("nudity") is True]
    if nude and "nudity" not in content:
        rep.errors.append(f"variant(s) marked nudity ({', '.join(nude[:3])}): tags.content must include 'nudity'")
    sx = sorted(content & {"nudity", "sexual"})
    if sx:                                         # ED-03: content a minor character never carries (a warning: the tag may be stale, the ages wrong)
        pa_all = [preset_age(manifest, p) for p in (preset_ids(manifest) or [None])]
        if pa_all and all(a is None or a < ADULT for a in pa_all):   # review 5 m-5 (lot 1 of 1.2.3.1): an undeclared age is a minor's
            rep.warnings.append(f"tags.content declares {' and '.join(sx)} but every preset is a minor (ages {', '.join(sorted({'none declared' if a is None else f'{a:g}' for a in pa_all}))}) — "
                                "a minor character never carries intimate content (hard rule 1): remove the tag, or check the ages")
    if manifest.get("preset_groups") is not None:
        rep.warnings.append("preset_groups is deprecated (builder 0.8.0): use preset_tags — `cof migrate` converts it")
    seen_t = set()
    for tg in manifest.get("preset_tags") or []:
        tid = tg.get("id")
        if tid in seen_t:
            rep.errors.append(f"preset_tags: duplicate tag id '{tid}'")
        seen_t.add(tid)
        for pid in tg.get("presets") or []:
            if pid not in (manifest.get("presets") or {}):
                rep.errors.append(f"preset_tags.{tid}: unknown preset '{pid}'")
    by_tags: dict[frozenset, list[str]] = {}
    for pid in pids:
        ts = frozenset(tg.get("id") for tg in manifest.get("preset_tags") or [] if pid in (tg.get("presets") or []))
        if ts:
            by_tags.setdefault(ts, []).append(pid)
    for ts, same in by_tags.items():
        if len(same) > 1:
            rep.warnings.append(f"presets {', '.join(same)} carry the same tags ({', '.join(sorted(ts))}) — facet navigation cannot tell them apart; add a tag (e.g. facet 'look')")
    dp = default_preset_id(manifest)
    if pids and dp not in manifest["presets"]:
        rep.errors.append(f"unknown default_preset: {dp}")
    for cat, vid in backstage(manifest):
        rep.warnings.append(f"elements.{cat}.{vid} is backstage: referenced by no preset (kept, never applied nor offered) — offer it in a preset, or delete it if it is a leftover")
        # P16 (1.2.4, hard rule 1): SPEC § 2.2 « `age` … **Required** on `face`, `body`, `character-sheet`, `reference-set` when the
        # identity's morphology is human-shaped » — every such variant, in a preset or not (the per-preset check below covers the others)
        rv = resolve_variant(manifest, cat, vid) or {}
        if cat == "appearance" and rv.get("kind") in AGE_REQUIRED_KINDS and _age_value(rv.get("age")) is None:
            owner = variant_owner(manifest, cat, vid)
            rec = (manifest.get("identities") or {}).get(owner) if owner else None
            cls = (((rec if isinstance(rec, dict) else manifest).get("morphology") or {}).get("class")) or "human"
            if cls in HUMAN_FORM:
                rep.errors.append(f"appearance.{vid} ({rv['kind']}, backstage) must declare an age (basis 'apparent' if the canonical age is unknown) — "
                                  f"required on every {rv['kind']} of a human-shaped character, in a preset or not (SPEC § 2.2)")

    # P17 (1.2.4): a `description` variant is text, exempt from the age rule (SPEC § 2.2) — a picture filed there escapes it. The
    # specification has no MUST against it: a warning, so the author files the picture where its age is carried
    for vid, v in ((elements.get("appearance") or {}).get("variants", {}) or {}).items():
        rv = resolve_variant(manifest, "appearance", vid) or {}
        imgs = [i for i in (rv.get("images") or []) if isinstance(i, str)] if isinstance(rv.get("images"), list) else []
        if rv.get("kind") == "description" and imgs:
            heads = [i for i in imgs if (A.get(i) or {}).get("subject") in ("head", "body")]
            rep.warnings.append(f"appearance.{vid} (description) holds {len(imgs)} image(s) ({', '.join(imgs[:3])}{'…' if len(imgs) > 3 else ''})"
                                + (f", {len(heads)} showing a head or a body" if heads else "")
                                + " — a description is text, exempt from the age rule: a picture of the character belongs in a face, body, "
                                  "character-sheet or reference-set variant, which carries an age (readers treat this one as of unknown age)")

    # intimate variants: age mandatory and ≥ 18, wherever they are (even outside any preset)
    for vid, v in ((elements.get("appearance") or {}).get("variants", {}) or {}).items():
        rv = resolve_variant(manifest, "appearance", vid) or {}
        if rv.get("kind") == "intimate":
            x = _age_value(rv.get("age"))
            if x is None:
                rep.errors.append(f"appearance.{vid} (intimate): age required (≥ {ADULT})")
            elif x < ADULT:
                rep.errors.append(f"appearance.{vid} (intimate): age {x:g} < {ADULT} — forbidden")
    _asset_age_rules(manifest, A, rep)
    for cwhere, cobj in [("rights.consent", (manifest.get("rights", {}) or {}).get("consent")), *[(f"identities.{i}.consent", (x or {}).get("consent")) for i, x in ids.items()]]:
        if isinstance(cobj, dict):
            validate_subfile(cobj, "consent", rep, cwhere)
    if not ids:
        _person_warnings(rep, "rights", manifest, (manifest.get("rights", {}) or {}).get("consent"))

    for vid, v in ((elements.get("personality") or {}).get("variants") or {}).items():
        if v.get("kind") == "description" and not (v.get("text") or "").strip():
            rep.warnings.append(f"personality.{vid} (description): empty `text` field — free text goes inline in `text`")
        if v.get("kind") == "card" and not v.get("card"):
            rep.errors.append(f"personality.{vid} (card): `card` path (card.json) missing")

    # voice engine artifacts: tied to an exact engine/model, safe formats only
    perms0 = (manifest.get("rights") or {}).get("permissions") or {}
    for vid, v in ((elements.get("voice") or {}).get("variants") or {}).items():
        prof_path = v.get("profile")
        try:
            prof = json.loads((src / prof_path).read_text("utf-8")) if prof_path and (src / prof_path).is_file() else {}
        except Exception:
            prof = {}
        for i, en in enumerate(prof.get("engines") or []):
            w = f"voice.{vid}.engines[{i}] ({en.get('engine')})"
            eids = list(en.get("files") or []) + ([en["artifact"]] if en.get("artifact") else [])
            if not eids and not en.get("voice_id"):
                rep.warnings.append(f"{w}: neither files nor voice_id — entry has no effect")
            if eids and not en.get("model"):
                rep.warnings.append(f"{w}: specify `model` (exact model, e.g. coqui/XTTS-v2) — a voice embedding is only readable by the model that produced it")
            for aid in eids:
                a = A.get(aid)
                if not a:
                    rep.errors.append(f"{w}: unknown asset '{aid}'")
                elif a.get("path") and Path(a["path"]).suffix.lower() not in ENGINE_EXT:
                    rep.warnings.append(f"{w}: unexpected format {Path(a['path']).suffix} — expected: {', '.join(sorted(ENGINE_EXT))}")
            if eids and _perms_of(manifest, "voice", vid).get("allowVoiceCloning") is False:
                rep.warnings.append(f"{w}: voice embedding included while allowVoiceCloning = false — readers may only use it to voice THIS character")
    # Daz Studio content: references a content library by design; licence of store products
    for vid, v in ((elements.get("volume3d") or {}).get("variants") or {}).items():
        if v.get("kind") != "daz":
            continue
        w = f"volume3d.{vid} (daz)"
        if not v.get("daz_category"):
            rep.warnings.append(f"{w}: specify daz_category (characters, wearables, hair, environments, props, poses-animations)")
        if not v.get("requires"):
            rep.warnings.append(f"{w}: list in `requires` the Daz products the .duf files depend on (base figure, morphs, textures)")
        for aid in v.get("files") or []:
            a = A.get(aid) or {}
            ap = src / a.get("path", "") if a.get("path") else None
            if not ap or not ap.is_file():
                continue
            if ap.suffix.lower() == ".zip":
                try:
                    import zipfile as _z
                    names = _z.ZipFile(ap).namelist()
                    risky = [x for x in names if x.lower().endswith(DAZ_SCRIPTS)]
                    if risky:
                        rep.warnings.append(f"{w}: archive {ap.name} contains {len(risky)} Daz script(s) (e.g. {risky[0]}) — they run inside Daz Studio: only open trusted archives")
                except Exception:
                    rep.errors.append(f"{w}: unreadable archive {ap.name}")
            if str(a.get("license", "")).startswith("LicenseRef-Daz") and _perms_of(manifest, "volume3d", vid).get("allowRedistribution"):
                rep.warnings.append(f"{w}: {ap.name} is under a Daz licence (Store product) while allowRedistribution = true — such a .cof must not be shared")
        rep.warnings.append(f"{w}: Daz licence — the standard licence covers renders, not redistribution of Store 3D files (an Interactive License is required); only embed your own files (preset or pose .duf, morphs you made)")
    # assets by link (e.g. LoRA weights): allowed, flagged
    for a in manifest.get("assets", []) or []:
        if a.get("uri") and not a.get("path"):
            if a.get("sha256"):
                rep.warnings.append(f"asset {a.get('id')} by link ({a.get('uri')}): version pinned by sha256, but the link may disappear or change — embedding it in the .cof guarantees reproducibility")
            else:
                rep.warnings.append(f"asset {a.get('id')} by link without sha256: follows the latest version (not reproducible) and the link may disappear")
    # 3D must be self-contained: one file carrying meshes AND textures (GLB/VRM/USDZ/3MF/splats)
    for vid, v in ((elements.get("volume3d") or {}).get("variants") or {}).items():
        for rel in [v.get("path"), (v.get("mesh") or {}).get("path")]:
            if not rel:
                continue
            ext = rel.rsplit(".", 1)[-1].lower()
            where3 = f"volume3d.{vid} ({v.get('kind')})"
            if ext in ("obj", "gltf") and v.get("self_contained") is False:
                rep.warnings.append(f"{where3}: declared not self-contained (`self_contained: false`) — external materials / textures / data missing, accepted by the author's choice")
                continue
            if ext == "obj":
                rep.errors.append(f"{where3}: OBJ is not self-contained (separate MTL and textures) — convert to GLB (Blender, obj2gltf), or declare `self_contained: false` if an untextured mesh is enough (e.g. poses)")
            elif ext == "gltf":
                try:
                    g = json.loads((src / rel).read_text("utf-8"))
                    ext_uris = [x.get("uri") for k in ("buffers", "images") for x in g.get(k, []) if x.get("uri") and not str(x.get("uri")).startswith("data:")]
                except Exception:
                    ext_uris = ["?"]
                if ext_uris:
                    rep.errors.append(f"{where3}: glTF with external resources ({len(ext_uris)}) — convert to GLB (gltf-transform copy in.gltf out.glb), or declare `self_contained: false`")
            elif ext == "fbx":
                rep.warnings.append(f"{where3}: FBX may reference external textures and is proprietary — prefer GLB/VRM")
            elif v.get("kind") == "environment" and ext not in ("glb", "usdz", "spz", "ply", "splat", "gltf"):
                rep.warnings.append(f"{where3}: unexpected format for a 3D environment (.{ext}) — expected: GLB, USDZ, splats (SPZ/PLY/SPLAT)")

    # memories (RFC 0002, 1.1): node files, references, explicit nodes, real persons, personal nodes
    _memory_rules(manifest, src, rep)
    # psyche (RFC 0004, 1.2): node files, links, kinds' own fields, because-cycles, strength mirror, declared risk
    _psyche_rules(manifest, src, rep)
    # cast (RFC 0003, 1.1): relations between characters, gender vs voice (coherence)
    from .cast import cast_rules
    cast_rules(manifest, src, rep)

    # a coherence finding of severity `illegal` (e.g. sexualised content in a minor preset) invalidates the file
    for pid_, p_ in (manifest.get("presets") or {}).items():
        for iss in ((p_.get("coherence") or {}).get("issues") or []):
            if iss.get("severity") == "illegal":
                rep.errors.append(f"preset {pid_}: coherence finding of severity `illegal` — {iss.get('message', '')} (the file must not be published)")

    # per-preset checks: cards, psyche refs, duplicates, style coherence
    tokens_by_preset = {}
    for pid in (pids or [None]):
        r = resolved(manifest, pid)
        label = pid or "(implicit)"
        p = first(r, "personality")
        if p and p.get("card") and (src / p["card"]).is_file():
            try:
                card = json.loads((src / p["card"]).read_text("utf-8"))
                tokens_by_preset[label] = validate_card(card, rep, lang, f"{p['card']}")
            except Exception as e:
                rep.errors.append(f"{p['card']} unreadable: {e}")
        ids_ = set()
        if p and p.get("psyche") and (src / p["psyche"]).is_file():
            try:
                ps = json.loads((src / p["psyche"]).read_text("utf-8"))
                ids_ |= {t.get("id") for t in (ps.get("traits", {}).get("custom") or [])}
                for k in ("goals", "fears"):
                    ids_ |= {it.get("id") for it in ps.get(k, []) or []}
                ids_ |= {f"trait:big5.{d}" for d in (ps.get("traits", {}).get("big5") or {})}
                a_ = ps.get("archetype")
                if isinstance(a_, dict):
                    if a_.get("model") == "free" and not a_.get("value"):
                        rep.warnings.append(f"{p['psyche']}: archetype model 'free' without a value")
                    if a_.get("value") and a_.get("value") in (a_.get("secondary") or []):
                        rep.warnings.append(f"{p['psyche']}: archetype {a_['value']!r} is both primary and secondary (RFC 0003 § 5)")
            except Exception as e:
                rep.errors.append(f"{p['psyche']} unreadable: {e}")
        for v in r.get("posture", []) + r.get("voice", []):
            rel = v.get("spec") or v.get("profile")
            if rel and (src / rel).is_file():
                try:
                    obj = json.loads((src / rel).read_text("utf-8"))
                    refs = set(obj.get("expresses", []) or [])
                    for g in obj.get("gestures", []) or []:
                        refs |= set(g.get("expresses", []) or [])
                    refs |= set((obj.get("speech_style") or {}).get("expresses", []) or [])
                    missing = [x for x in refs if x not in ids_]
                    if missing and ids_:
                        rep.warnings.append(f"{rel}: unresolved references to psyche: {', '.join(missing)}")
                except Exception as e:
                    rep.errors.append(f"{rel} unreadable: {e}")
        pstyle = (manifest.get("presets", {}).get(pid, {}) if pid else {}).get("style")
        styles = set()
        for v in r.get("appearance", []):
            if v.get("style"):
                styles.add(v["style"])
            for aid in v.get("images", []) or []:
                if aid in A and A[aid].get("style"):
                    styles.add(A[aid]["style"])
        if pstyle and styles - {pstyle}:
            rep.warnings.append(f"preset {label}: declared style '{pstyle}' but variants/images in {sorted(styles - {pstyle})}")
        elif not pstyle and len(styles) > 1:
            rep.warnings.append(f"preset {label}: mixed visual styles {sorted(styles)} with no declared style")

    # executable / unsafe serialized content
    declared = (manifest.get("container") or {}).get("executableContent", "none")
    for pth in src.rglob("*"):
        if not pth.is_file():
            continue
        rel = pth.relative_to(src).as_posix()
        if not archive and ignored_kind(rel):                # left out by `cof pack` (H28): not part of the character
            continue
        if _is_pickle(pth):
            rep.errors.append(f"pickle file refused: {rel} — loading it runs code; convert to .safetensors (or numeric .npz)")
        elif pth.suffix.lower() in EXEC_EXT and declared == "none":
            rep.errors.append(f"undeclared executable content: {rel} — declare container.executableContent: \"scripts\" or remove the file")
        elif pth.suffix.lower() in ACTIVE_WEB and declared == "none" and re.search(rb"<script|\son[a-z]+\s*=|javascript:", pth.read_bytes()[:2_000_000], re.I):
            rep.errors.append(f"undeclared executable content: {rel} carries script (<script>, on…= handler or javascript: URL) — remove it or declare container.executableContent")
        elif pth.suffix.lower() == ".zip":
            names, deep = _archive_names(pth, rel, rep)
            if deep:
                rep.warnings.append(f"archive {rel} nests archives deeper than {ARCHIVE_DEPTH} levels ({deep[0]}) — not inspected; only open trusted archives")
            pk = [x for x in names if Path(x).suffix.lower() in PICKLE_EXT]
            ex = [x for x in names if Path(x).suffix.lower() in EXEC_EXT]
            if pk:
                rep.errors.append(f"pickle file refused inside archive {rel}: {pk[0]}{f' (+{len(pk) - 1})' if len(pk) > 1 else ''}")
            if ex and declared == "none":
                rep.errors.append(f"undeclared executable content inside archive {rel}: {ex[0]}{f' (+{len(ex) - 1})' if len(ex) > 1 else ''} — remove it or declare container.executableContent")
        elif pth.suffix.lower() in (".rar", ".7z"):
            rep.warnings.append(f"archive {rel} not inspected by the validator (only .zip is) — prefer .zip, or only open trusted archives")
        elif pth.suffix.lower() == ".safetensors" and isinstance(err := _safetensors_header(pth), str):
            rep.errors.append(f"invalid safetensors file: {rel} — {err}")
        elif pth.suffix.lower() == ".npy" and _npy_has_objects(pth.read_bytes()[:4096]):
            rep.errors.append(f"NumPy object array (requires pickle): {rel} — save a numeric array")
        elif pth.suffix.lower() == ".npz":
            import zipfile as _z
            try:
                with _z.ZipFile(pth) as z:
                    if any(_npy_has_objects(z.open(nm).read(4096)) for nm in z.namelist() if nm.endswith(".npy")):
                        rep.errors.append(f"NumPy archive with object arrays (requires pickle): {rel} — save numeric arrays")
            except Exception:
                rep.errors.append(f"unreadable NumPy archive: {rel}")

    _duplicate_images(src, manifest, rep)
    th = manifest.get("thumbnail")
    if th and not recompute and not (src / th).is_file():
        rep.errors.append(f"manifest.thumbnail: missing file {th} (normally {'Thumbnails/thumbnail.png'}, regenerated by cof pack)")

    # KPIs
    comp = compute_completeness(manifest, src)
    manifest = manifest_own                                   # F-2: the file's own manifest from here (recompute, pack)
    if recompute:
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        manifest["completeness"] = {**comp["file"], "computed_by": f"cof-cli/{__version__}", "computed_at": now}
        manifest["coverage"] = comp["coverage"]
        for pid, c in comp["presets"].items():
            manifest["presets"][pid]["completeness"] = {**c, "computed_by": f"cof-cli/{__version__}", "computed_at": now}
        # thumbnail = thumbnail_source, else the default preset's primary_image, else head.front of its face, else first image of face / character-sheet / reference-set / body
        r = resolved(manifest, dp)
        cand = []
        for k in ("face", "character-sheet", "reference-set", "body"):
            for v in [x for x in r.get("appearance", []) if x.get("kind") == k and x.get("nudity") is not True]:
                cand += [A[i] for i in v.get("images", []) or [] if i in A and A[i].get("path")]
        best = next((a for a in cand if a.get("subject") == "head" and a.get("angle") == "front"), cand[0] if cand else None)
        pim = ((manifest.get("presets") or {}).get(dp or "") or {}).get("primary_image")
        if pim and A.get(pim, {}).get("path"):
            best = A[pim]                  # the default preset's primary image
        ts = A.get(manifest.get("thumbnail_source") or "")
        if ts and ts.get("path"):
            best = ts                      # the author's explicit choice wins
        if best:
            manifest["thumbnail"] = best["path"]
        manifest.setdefault("tags", {})["auto"] = auto_tags(manifest)
        # languages = union of personality / voice sample languages
        langs = set(manifest.get("languages") or [])
        for v in (elements.get("personality") or {}).get("variants", {}).values():
            if v.get("language"):
                langs.add(v["language"])
        for a in manifest.get("assets", []):
            if a.get("role") == "voice-sample" and a.get("language"):
                langs.add(a["language"])
        if langs:
            manifest["languages"] = sorted(langs)
    rep.info["completeness"] = comp["file"]
    rep.info["presets"] = {k: v["score"] for k, v in comp["presets"].items()}
    rep.info["coverage"] = comp["coverage"]
    rep.info["tokens"] = {**(tokens_by_preset.get(dp) or next(iter(tokens_by_preset.values()), {})), "tokenizer": tokenizer_name()}
    return manifest


def validate_cof(cof: Path) -> Report:
    rep = Report()
    try:
        st = inspect(cof)
    except Exception as e:
        rep.errors.append(f"unreadable archive: {e}")
        return rep
    rep.errors += st["errors"]
    rep.warnings += st["warnings"]
    rep.info["entries"] = st["entries"]
    rep.info["bytes"] = st["compressed"]
    if st["errors"]:                                        # a structurally unsafe archive (bomb, duplicate, bad path) is not opened further
        return rep
    try:
        manifest = read_manifest(cof)
    except ContainerError as e:
        rep.errors.append(str(e))
        return rep
    assets = manifest.get("assets") if isinstance(manifest, dict) else None   # r31-B F4: a malformed asset list is the schema's to report
    rep.errors += verify_hashes(cof, {"assets": [a for a in assets if isinstance(a, dict) and isinstance(a.get("path"), (str, type(None)))]
                                      if isinstance(assets, list) else []})
    with tempfile.TemporaryDirectory() as td:
        try:
            folder = unpack(cof, td)
        except ContainerError as e:
            rep.errors.append(str(e))
            return rep
        validate_dir(folder, rep, recompute=False, archive=True)
    sc = manifest.get("size_class") if isinstance(manifest, dict) else None
    limit = {"lite": 20_000_000, "standard": 100_000_000}.get(sc) if isinstance(sc, str) else None   # a list size_class: a schema error, no traceback (F4)
    if limit and st["compressed"] > limit:
        rep.warnings.append(f"size_class '{manifest.get('size_class')}' exceeded: {st['compressed']/1e6:.1f} MB")
    # an older minor (a 1.0 file read by the 1.1 tool) is fully valid and gets no warning (SPEC § 12: 1.x only adds optional
    # things); a newer minor than the tool is warned about by validate_dir ("newer than this validator")
    return rep


def _image_sig(path: Path):
    """24×24 grayscale thumbnail + aspect ratio + pixel size (None if Pillow is missing or the image is unreadable)."""
    try:
        from PIL import Image
        with Image.open(path) as im:
            size = im.size
            im.draft("L", (96, 96))
            px = list(im.convert("L").resize((24, 24)).tobytes())
        return px, size[0] / size[1] if size[1] else 0, size
    except Exception:
        return None


def _duplicate_images(src: Path, manifest: dict, rep: "Report") -> None:
    """Warn when the same picture is embedded twice (e.g. a reduced copy AND the original): same aspect ratio,
    near-identical pixels (mean difference ≤ 2/255 on a 24×24 thumbnail). Front/back views of a silhouette differ far more."""
    seen = []
    for a in manifest.get("assets") or []:
        if not str(a.get("mediaType", "")).startswith("image/") or a.get("role") == "derived" or not a.get("path"):
            continue
        f = src / a["path"]
        if not f.is_file():
            continue
        sig = _image_sig(f)
        if not sig:
            continue
        for b, sb in seen:
            if abs(sig[1] - sb[1]) <= 0.01 * max(sb[1], 1e-6) and sum(abs(x - y) for x, y in zip(sig[0], sb[0])) / len(sig[0]) <= 2:
                small, big = (a, b) if sig[2][0] * sig[2][1] <= sb[2][0] * sb[2][1] else (b, a)
                rep.warnings.append(f"assets {small['id']} and {big['id']} are the same image{' at two resolutions' if sig[2] != sb[2] else ''} ({small['path']}, {big['path']}) — keep one (the lighter one is usually enough)")
                break
        else:
            seen.append((a, sig))


def auto_tags(manifest: dict) -> list[str]:
    """tags.auto, computed (same rules as the builder): morphology, age buckets (human-shaped characters only), languages, contents, size of the cast."""
    bucket = lambda a: "age-unknown" if a is None else "child" if a < 13 else "teen" if a < 18 else "elder" if a >= 65 else "adult"
    P = manifest.get("presets") or {}
    E = manifest.get("elements") or {}
    ids = manifest.get("identities") or {}
    at = {((i or {}).get("morphology") or {}).get("class") for i in ids.values()} | {(manifest.get("morphology") or {}).get("class")}
    def form(p):                          # age tags only for human-shaped characters (a robot "3 years old" is no child)
        I = ids.get(preset_owner(manifest, p)) or manifest
        return ((I.get("morphology") or manifest.get("morphology") or {}).get("class") or "human") in HUMAN_FORM
    ages = [preset_age(manifest, p) for p in P if form(p)]
    at |= {bucket(a) for a in (preset_age(manifest, p, ignore={"memories", "psyche"}) for p in P if form(p))} | set(manifest.get("languages") or [])
    if any(a is not None and a < 18 for a in ages):                 # a memory showing a minor makes a minor preset (RFC 0002 § 5.2)
        at.add("has-minor-preset")
    for cat, tag in (("voice", "has-voice"), ("volume3d", "has-3d"), ("motion", "has-motion"), ("identity_weights", "has-weights")):
        if (E.get(cat) or {}).get("variants"):
            at.add(tag)
    kinds = {v.get("kind") for v in ((E.get("files") or {}).get("variants") or {}).values()}
    if "skill" in kinds:
        at.add("has-skills")
    if "memory" in kinds:
        at.add("has-memory")
    if ((E.get("memories") or {}).get("variants")):
        at.add("has-memories")
    if ((E.get("psyche") or {}).get("variants")):
        at.add("has-psyche")
    if len(P) > 1:
        at.add("multi-preset")
    if len(ids) > 1:
        at.add("multi-identity")
    st = (P.get(default_preset_id(manifest) or "") or {}).get("style")
    if st:
        # same slug as the builder: `other:duotone` -> `style-other-duotone` (the tag pattern has no colon)
        at.add("style-" + (re.sub(r"[^a-z0-9]+", "-", str(st).lower()).strip("-") or "x"))
    return sorted({builder_slug(x) for x in at if x})          # every auto tag slugged as the builder does (pt-BR → pt-br; CB-14)


def builder_slug(s) -> str:
    """The builder's `slug()` (builder/index.html), exactly: lower case, NFD with the combining marks U+0300–U+036F
    removed, every run of characters outside [a-z0-9] → '-', '-' trimmed at both ends, then cut to 40 characters; 'x' when
    nothing is left."""
    import unicodedata
    t = unicodedata.normalize("NFD", str(s or "").lower())
    t = re.sub(r"[\u0300-\u036f]", "", t)
    t = re.sub(r"[^a-z0-9]+", "-", t).strip("-")[:40]
    return t or "x"


def _perms_of(manifest: dict, cat: str, vid: str) -> dict:
    return identity_rights(manifest, variant_owner(manifest, cat, vid)).get("permissions") or {}


def _character_rules(manifest: dict, ids: dict, rep: "Report") -> None:
    """Several characters in one file = logical containers: every element belongs to one character; a file that
    carries a likeness or a voice is never used by two characters (neutral files — places, clothes, poses — may be)."""
    elements = manifest.get("elements") or {}
    multi = len(ids) >= 2
    owners_by_asset: dict[str, set] = {}
    non_neutral_users: dict[str, list[str]] = {}
    for cat, e in elements.items():
        V = (e or {}).get("variants") or {}
        for vid, v in V.items():
            rv = resolve_variant(manifest, cat, vid) or {}
            if multi and not rv.get("identity"):
                rep.errors.append(f"elements.{cat}.{vid}: no `identity` — required as soon as the file holds several characters (each element belongs to one character)")
            par = v.get("derives_from")
            if par in V and ids and variant_owner(manifest, cat, par) != variant_owner(manifest, cat, vid):
                rep.errors.append(f"elements.{cat}.{vid}: derives from {par}, an element of another character")
            o = variant_owner(manifest, cat, vid)
            default, editable = neutrality(cat, rv)
            if v.get("neutral") is True and not editable and not default:
                rep.errors.append(f"elements.{cat}.{vid}: a '{rv.get('kind')}' is never neutral — it carries the character (likeness, voice or personal content)")
            for aid in variant_asset_ids(rv):
                owners_by_asset.setdefault(aid, set()).add(o)
                if not is_neutral(cat, rv):
                    non_neutral_users.setdefault(aid, []).append(f"{cat}.{vid} ({rv.get('kind')})")
    if multi:
        for aid, users in sorted(non_neutral_users.items()):
            if len(owners_by_asset.get(aid, ())) > 1:
                rep.errors.append(f"asset {aid} is used by several characters ({', '.join(sorted(map(str, owners_by_asset[aid])))}) but {', '.join(users)} is not neutral — a file that carries a character (likeness, voice, personal content) belongs to that character only; only neutral elements (places, poses, motion clips, objects, skills…) may share a file")
        dp, di = manifest.get("default_preset"), manifest.get("default_identity")
        if dp in (manifest.get("presets") or {}) and preset_owner(manifest, dp) != di:
            rep.warnings.append(f"default_preset {dp} belongs to {preset_owner(manifest, dp)}, not to the default character {di}")


HEAD_ONLY = {"closeup", "head", "bust"}      # asset framings that cannot show an outfit


def _primary_image_rules(manifest: dict, pid: str, res: dict, A: dict, rep: "Report") -> None:
    """primary_image must be an image of a variant the preset APPLIES; warn when it cannot show an outfit."""
    p = manifest["presets"][pid]
    pim = p.get("primary_image")
    if pim:
        if pim not in A:
            rep.errors.append(f"presets.{pid}.primary_image: unknown asset {pim}")
            return
        if not str(A[pim].get("mediaType", "")).startswith("image/"):
            rep.errors.append(f"presets.{pid}.primary_image: {pim} is not an image")
            return
        applied = {i for lst in res.values() for v in lst for i in (v.get("images") or [])}
        if pim not in applied:
            rep.errors.append(f"presets.{pid}.primary_image: {pim} is not an image of a variant applied by this preset (slots)")
            return
    aid = preset_primary_image(manifest, pid)
    if not aid or aid not in A:
        return
    a = A[aid]
    head_only = a.get("framing") in HEAD_ONLY or (a.get("subject") == "head" and a.get("framing") != "full")
    if head_only and not by_kind(res, "appearance", "clothing"):
        rep.warnings.append(f"presets.{pid}: the primary image ({aid}) shows only the head and the preset applies no clothing — the default outfit is undefined (set primary_image to a body image or apply clothing)")


def _self_record(manifest: dict) -> dict:
    """A single-character file (no `identities` table): the character's record is the root — `fictional` and
    `rights.consent` (hunt H1-07: an explicit memory of a real person was checked only when a cast table existed)."""
    return {"fictional": manifest.get("fictional"), "consent": (manifest.get("rights") or {}).get("consent")}


def _effective_assets(manifest: dict, cat: str, vid: str, rv: dict) -> set[str]:
    """The files a variant shows: its own, plus — for a memory without `media` — the media it borrows through `media_from`
    (followed to the end of the chain). A borrowed picture is shown by the borrowing node (hunt H1-03)."""
    ids = set(variant_asset_ids(rv))
    if cat == "memories" and not rv.get("media") and rv.get("media_from"):
        cur, seen = str(rv.get("media_from") or "").partition("/")[2], {vid}
        while cur and cur not in seen:
            seen.add(cur)
            src_rv = resolve_variant(manifest, "memories", cur) or {}
            if src_rv.get("media"):
                ids |= set(src_rv.get("media") or [])
                break
            cur = str(src_rv.get("media_from") or "").partition("/")[2]
    return ids


def _node_explicit(cat: str, rv: dict) -> str | None:
    """`explicit` of a memory node (it lives in memory.json, not on the manifest variant)."""
    if cat != "memories" or not _SRC_ROOT or not isinstance(rv.get("memory"), str):
        return None
    try:
        node = json.loads((_SRC_ROOT[0] / rv["memory"]).read_text("utf-8"))
    except Exception:
        return None
    ex = node.get("explicit") if isinstance(node, dict) else None
    return ex if ex in ("nudity", "intimate") else None


def _content_index(manifest: dict) -> dict:
    """Bind ages and nudity to PICTURES, not to asset ids (hunt H1-02 to H1-06). Every image / video asset gets a content
    key (the sha256 of its bytes; the id when the file cannot be read); then, per key: the uses (category, variant, level),
    the lowest age declared for it anywhere (a backstage variant included) and the highest content level it is shown at
    (0 none, 1 nudity, 2 intimate). Derived maps (lineart, depth…) of a nude picture keep its level. Cached per run."""
    hit = _CONTENT.get(id(manifest))
    if hit is not None:
        return hit
    from .container import sha256_file
    A = asset_index(manifest)
    src = _SRC_ROOT[0] if _SRC_ROOT else None
    key: dict[str, str] = {}
    by_hash: dict[str, str] = {}
    for aid, a in A.items():
        k = None
        if src and isinstance(a.get("path"), str) and str(a.get("mediaType") or "").startswith(("image/", "video/")):
            f = src / a["path"]
            try:
                if f.is_file() and f.resolve().is_relative_to(src.resolve()):
                    k = by_hash.setdefault(str(f.resolve()), sha256_file(f))
            except OSError:
                k = None
        key[aid] = f"sha256:{k}" if k else (f"sha256:{a['sha256']}" if a.get("sha256") else f"id:{aid}")
    uses: dict[str, list[tuple[str, str, dict, int]]] = {}
    level: dict[str, int] = {}
    for cat, e in (manifest.get("elements") or {}).items():
        for vid in ((e or {}).get("variants") or {}):
            rv = resolve_variant(manifest, cat, vid) or {}
            ex = _node_explicit(cat, rv)
            lv = 2 if (cat == "appearance" and rv.get("kind") == "intimate") or ex == "intimate" else 1 if (rv.get("nudity") is True or ex) else 0
            for aid in _effective_assets(manifest, cat, vid, rv):
                k = key.get(aid, f"id:{aid}")
                uses.setdefault(k, []).append((cat, vid, rv, lv))
                level[k] = max(level.get(k, 0), lv)
    grew = True
    while grew:                                     # derived maps of a nude image are nude too; crops are judged on their own
        grew = False
        for a in manifest.get("assets") or []:
            if a.get("role") == "derived" and a.get("source") in key and a.get("id") in key:
                ks, kd = key[a["source"]], key[a["id"]]
                if level.get(ks, 0) > level.get(kd, 0):
                    level[kd] = level[ks]; grew = True
    young: dict[str, tuple[float, str]] = {}
    for k, us in uses.items():
        for cat, vid, rv, _ in us:
            x = _age_value(rv.get("age")) if rv.get("kind") not in AGELESS_KINDS else None
            if x is not None and (k not in young or x < young[k][0]):
                young[k] = (x, f"{cat}.{vid}")
    out = {"key": key, "uses": uses, "level": level, "young": young}
    _CONTENT[id(manifest)] = out
    return out


def _asset_age_rules(manifest: dict, A: dict, rep: "Report") -> None:
    """Bind ages and nudity to files (by content: the same bytes under two ids are one picture): an intimate variant's files
    are its own (own folder, used by no other variant), a picture shown with nudity anywhere is marked nudity wherever it is
    used, a picture shown as intimate is never reused by a lower level, one picture cannot represent both a person under 18
    and an adult, and a picture declared as a person under 18 is never shown with nudity — preset or backstage."""
    C = _content_index(manifest)
    key, uses, level, young = C["key"], C["uses"], C["level"], C["young"]
    keys_of = lambda ids_: {key.get(a, f"id:{a}") for a in ids_}
    name_of = lambda k: next((a for a, kk in key.items() if kk == k), k)
    for cat, e in (manifest.get("elements") or {}).items():
        for vid in ((e or {}).get("variants") or {}):
            rv = resolve_variant(manifest, cat, vid) or {}
            mine = _effective_assets(manifest, cat, vid, rv)
            ex = _node_explicit(cat, rv)
            lv = 2 if (cat == "appearance" and rv.get("kind") == "intimate") or ex == "intimate" else 1 if (rv.get("nudity") is True or ex) else 0
            if lv == 0:
                bad = sorted(a for a in mine if level.get(key.get(a, ""), 0) >= 1)
                if bad:
                    rep.errors.append(f"{cat}.{vid} uses {', '.join(bad[:3])}, which show(s) nudity or intimate content (or are maps derived from such an image) — mark the variant nudity, or use another file")
            elif lv == 1:
                bad = sorted(a for a in mine if level.get(key.get(a, ""), 0) >= 2)
                if bad:
                    rep.errors.append(f"{cat}.{vid} (nudity) uses {', '.join(bad[:3])}, shown as intimate content elsewhere — a reader would reveal an intimate picture behind a nudity setting: mark it intimate (explicit: intimate) or use another file")
    ts = manifest.get("thumbnail_source")
    dp = default_preset_id(manifest)
    pim = ((manifest.get("presets") or {}).get(dp or "") or {}).get("primary_image")
    for where, aid in (("thumbnail_source", ts), (f"presets.{dp}.primary_image", pim)):
        if aid and level.get(key.get(aid, f"id:{aid}"), 0) >= 1:
            rep.errors.append(f"{where}: {aid} shows nudity or intimate content — the file thumbnail is shown by file managers without any content setting; choose another image")
    for vid in ((manifest.get("elements") or {}).get("appearance") or {}).get("variants") or {}:
        rv = resolve_variant(manifest, "appearance", vid) or {}
        if rv.get("kind") != "intimate":
            continue
        for aid in sorted(variant_asset_ids(rv)):
            others = sorted({f"{c}.{v}" for c, v, _, _ in uses.get(key.get(aid, f"id:{aid}"), []) if (c, v) != ("appearance", vid)})
            if others:
                same = "" if all(aid in variant_asset_ids(resolve_variant(manifest, *o.split(".", 1)) or {}) for o in others) else " (the same picture under another asset id)"
                rep.errors.append(f"appearance.{vid} (intimate): asset {aid} is also used by {', '.join(others[:3])}{same} — an intimate variant's files are its own")
            pth = (A.get(aid) or {}).get("path") or ""
            if pth and not pth.startswith(f"elements/appearance/{vid}/"):
                rep.errors.append(f"appearance.{vid} (intimate): asset {aid} must live in elements/appearance/{vid}/ (found {pth})")
    for k, us in uses.items():
        ages = sorted((x, f"{c}.{v}") for c, v, rv, _ in us if rv.get("kind") not in AGELESS_KINDS for x in [_age_value(rv.get("age"))] if x is not None)
        if ages and ages[0][0] < ADULT <= ages[-1][0]:
            rep.errors.append(f"asset {name_of(k)} represents both a person under {ADULT} ({ages[0][1]}: {ages[0][0]:g}) and an adult ({ages[-1][1]}: {ages[-1][0]:g}) — use separate files")
        if k in young and young[k][0] < ADULT and level.get(k, 0) >= 1:
            nude_use = next((f"{c}.{v}" for c, v, _, lv in us if lv >= 1), None) or "a derived map"
            rep.errors.append(f"asset {name_of(k)} is declared as a person under {ADULT} ({young[k][1]}: {young[k][0]:g}) and shown with nudity or intimate content ({nude_use}) — no nudity of any kind under {ADULT}, in a preset or backstage")


def _content_age_rules(manifest: dict, label: str, res: dict, adult_only: bool, rep: "Report") -> None:
    """The age declared for a picture travels with it (hunt H1-06): a preset with intimate, nude or sexual content may not
    reach, through an element that carries no age (an accessory, a psyche node, a memory without `age`), a picture declared
    elsewhere as a person under 18."""
    if not adult_only:
        return
    C = _content_index(manifest)
    for cat in res:
        for v in res.get(cat, []):
            own = _age_value(v.get("age")) if v.get("kind") not in AGELESS_KINDS else None
            if own is not None and own < ADULT:
                continue                            # already counted in the preset's lowest age
            for aid in sorted(_effective_assets(manifest, cat, v.get("_id", ""), v)):
                y = C["young"].get(C["key"].get(aid, f"id:{aid}"))
                if y and y[0] < ADULT:
                    rep.errors.append(f"{label}: {cat}.{v.get('_id')} uses {aid}, declared as a person under {ADULT} by {y[1]} ({y[0]:g}) — the preset has intimate, nude or sexual content: use another file")
                    break


def _age_rules(manifest: dict, pid: str | None, res: dict, perms_all: dict, rep: "Report") -> None:
    """v0.5: age lives on the representation. Required on face/body/sheet/reference (human form) and intimate;
    a preset with any element < 18 admits no intimate, no estimated body, no effective allowSexualUsage."""
    label = f"presets.{pid}" if pid else "implicit preset"
    p = (manifest.get("presets", {}) or {}).get(pid or "", {}) or {}
    pa = preset_age(manifest, pid)
    # a declared age above the age the variants show: the declared age bounds the life (memories, psyche), the safety rules keep the lowest
    if pid:
        da, va = _age_value(preset_age_override(manifest, pid)), preset_variant_age(manifest, pid, ignore={"memories"})
        ao = p.get("age_override") if isinstance(p.get("age_override"), dict) else None
        from .agesignals import AGELESS_KEY, is_ageless_age
        if ao is not None and AGELESS_KEY in ao and not is_ageless_age(ao):
            rep.warnings.append(f"{label}: age_override.{AGELESS_KEY} is ignored — « adult, no specific age » is the boolean true on "
                                "{\"value\": 18, \"unit\": \"years\", \"basis\": \"declared\"} (docs/IMPLEMENTING.md, 1.2.3 tooling convention); the age reads as its number")
        if is_ageless_age(ao) and va is not None and va < ADULT:
            rep.warnings.append(f"{label}: declared « adult, no specific age » but its variants show {va:g}: the lowest age wins — this preset is a minor (hard rule 1)")
        elif da is not None and va is not None and da > va:
            rep.warnings.append(f"{label}: declares age {da:g} but its variants show {va:g} (coherence)")
    for cat in AGE_CATEGORIES:
        for v in res.get(cat, []):
            if v.get("kind") in AGELESS_KINDS:
                continue
            if age_required(manifest, pid, v) and _age_value(v.get("age")) is None:
                rep.errors.append(f"{label}: {cat}.{v['_id']} ({v['kind']}) must declare an age (basis 'apparent' if the canonical age is unknown)")
    nude_vs = [(cat, v) for cat in res for v in res.get(cat, []) if v.get("nudity") is True]
    if nude_vs and pa is None:
        rep.errors.append(f"{label}: applies or offers a nude element ({nude_vs[0][0]}.{nude_vs[0][1]['_id']}) but has no known age — declare the ages of its body representations or an age_override (18 or over)")
    if by_kind(res, "appearance", "intimate") or nude_vs:
        # an intimate or nude element is applied or offered: every representation of the body carries an age, whatever the morphology class
        for cat in AGE_CATEGORIES:
            for v in res.get(cat, []):
                k = v.get("kind")
                carries = (cat == "appearance" and k in AGE_REQUIRED_KINDS) or cat == "identity_weights" or (cat == "volume3d" and k not in ("environment", "other") and (k != "daz" or v.get("daz_category") == "characters"))
                if carries and _age_value(v.get("age")) is None and not age_required(manifest, pid, v):
                    rep.errors.append(f"{label}: {cat}.{v['_id']} ({k}) must declare an age — the preset applies or offers an intimate or nude element, so the age is required whatever the morphology class")
    ages = sorted((x, f"{cat}.{v['_id']}") for cat in AGE_CATEGORIES - {"memories", "psyche"} for v in res.get(cat, []) if v.get("kind") not in AGELESS_KINDS for x in [_age_value(v.get("age"))] if x is not None)   # a memory (or an illustrated psyche node) legitimately shows another age
    if ages and ages[-1][0] - ages[0][0] >= 10:
        rep.warnings.append(f"{label}: mixes representations of very different ages ({ages[0][1]}: {ages[0][0]:g}, {ages[-1][1]}: {ages[-1][0]:g}) — an inherited element (e.g. a LoRA through extends) may not belong to this preset")
    if by_kind(res, "appearance", "intimate"):
        for v in res.get("voice", []):
            try:
                prof = json.loads((_SRC_ROOT[0] / v["profile"]).read_text("utf-8")) if v.get("profile") and _SRC_ROOT else {}
            except Exception:
                prof = {}
            ap = str(((prof.get("canonical") or {}).get("age_perceived")) or "")
            if re.fullmatch(r"\d+(\.\d+)?", ap) and float(ap) < ADULT:
                rep.warnings.append(f"{label}: voice.{v['_id']} is perceived as {ap} years old in a preset with intimate content — check the voice belongs to this preset")
    eff_perms = effective_permissions(manifest, pid) if pid else {**perms_all}
    _content_age_rules(manifest, label, res, bool(by_kind(res, "appearance", "intimate") or nude_vs or eff_perms.get("allowSexualUsage")), rep)
    if pa is not None and pa < ADULT:
        if by_kind(res, "appearance", "intimate"):
            rep.errors.append(f"{label}: intimate variant combined with an element under {ADULT} (preset age {pa}) — forbidden")
        for cat_, v in nude_vs:
            rep.errors.append(f"{label}: {cat_}.{v['_id']} shows nudity in a preset under {ADULT} (preset age {pa:g}) — no nudity of any kind under {ADULT}")
        for b in by_kind(res, "appearance", "body"):
            if b.get("estimated"):
                rep.errors.append(f"{label}: estimated morphology forbidden (age {pa})")
        if eff_perms.get("allowSexualUsage"):
            rep.errors.append(f"{label}: effective allowSexualUsage forbidden (preset age {pa}) — set it to false at file level or in permissions_override")
    elif pa is None and eff_perms.get("allowSexualUsage"):
        # 1.2.3.1 (hard rule 1): no known age = a minor's for the tools (the exports, the player, the builder's « Mineur »); a warning, not an
        # error, so that a file valid in 1.2.3 stays valid
        rep.warnings.append(f"{label}: effective allowSexualUsage with no age in the file — treated as a minor (hard rule 1); "
                            "declare an adult age (or « adult, no specific age ») or set it to false")


# ---------------------------------------------------------------- memories (RFC 0002) ----------------------------------------------------------------

_LANG_RE = re.compile(r"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$")


def uses_axes_fields(manifest: dict, src: Path) -> list[str]:
    """The RFC 0005 fields a file uses (for the 'declare 1.2' rule): `what` on a memory node, `who` / `where` / `what`
    on a psyche node — "memories.ev1.what", "psyche.hab1.what"… Unreadable node files are reported elsewhere."""
    used = []
    E = manifest.get("elements") or {}
    for cat, fld, keys in (("memories", "memory", ("what",)), ("psyche", "node", ("who", "where", "what"))):
        for vid in (((E.get(cat) or {}).get("variants")) or {}):
            rel = (resolve_variant(manifest, cat, vid) or {}).get(fld)
            try:
                node = json.loads((src / rel).read_text("utf-8")) if isinstance(rel, str) else None
            except Exception:
                node = None
            if isinstance(node, dict):
                used += [f"{cat}.{vid}.{k}" for k in keys if node.get(k)]
    return used


def _element_entry(manifest: dict, ids: dict, me: str | None, where: str, field_: str, ref: str, kind: str, rep: "Report") -> None:
    """RFC 0005 § 2.5, one place's `environment` or one object's `item`: a qualified reference to a variant of the same
    character (error otherwise — unresolved, or another character's in a cast file); a variant of another kind than
    `kind` (environment / accessory) is a legitimate stretch — a photo element, a vehicle used as a place —, hence a warning."""
    cat_, _, tgt = str(ref).partition("/")
    tv = resolve_variant(manifest, cat_, tgt) if cat_ and tgt else None
    if not tv:
        rep.errors.append(f"{where}: {field_} {ref}: unknown element (a qualified reference <category>/<variant> of the character)")
    elif ids and variant_owner(manifest, cat_, tgt) != me:
        rep.errors.append(f"{where}: {field_} {ref} belongs to another character ({variant_owner(manifest, cat_, tgt)}) — a character's places and objects are its own elements")
    elif tv.get("kind") != kind:
        rep.warnings.append(f"{where}: {field_} {ref} is of kind '{tv.get('kind')}', not '{kind}' — a stretch the format allows; check it is meant (RFC 0005 § 2.5)")


def _memory_rules(manifest: dict, src: Path, rep: "Report") -> None:
    """RFC 0002 § 5 and § 6.1. The node file is validated against memory.schema.json by the sub-file mechanism;
    this function holds the semantic rules: references, explicit nodes and ages, real persons, personal nodes."""
    E = manifest.get("elements") or {}
    mem = (E.get("memories") or {}).get("variants") or {}
    if not mem:
        return
    ids = manifest.get("identities") or {}
    content = set((manifest.get("tags") or {}).get("content") or [])
    A = asset_index(manifest)
    nodes: dict[str, dict] = {}
    for vid, v in mem.items():
        where = f"memories.{vid}"
        rv = resolve_variant(manifest, "memories", vid) or {}
        rel = rv.get("memory")
        if not rel:
            rep.errors.append(f"{where}: a memory variant names its node file (`memory`: elements/memories/<v>/memory.json)")
            continue
        try:
            node = json.loads((src / rel).read_text("utf-8"))
        except Exception as e:
            rep.errors.append(f"{where}: node file {rel} unreadable ({e})")
            continue
        if not isinstance(node, dict):
            rep.errors.append(f"{where}: node file {rel} must hold a JSON object")
            continue
        if any(True for _ in sub_validator("memory").iter_errors(node)):     # reported by the sub-file pass: the rules below read a valid shape only
            continue
        nodes[vid] = node
    if not nodes:
        return
    if len(nodes) >= 20000:
        rep.warnings.append(f"{len(nodes)} memories: beyond 20 000 the reference tools no longer guarantee fluid reading and search (no limit in the format)")
    elif len(nodes) >= 5000:
        rep.info.setdefault("notes", []).append(f"{len(nodes)} memories: the reference tools are tuned for up to about 5 000 (the explorer and the builder open such files in optimized views)")
    owner = lambda vid: variant_owner(manifest, "memories", vid)

    def primary_lang(iid):
        return ((ids.get(iid) or {}).get("language") or "").lower()

    for vid, node in nodes.items():
        where = f"memories.{vid}"
        rv = resolve_variant(manifest, "memories", vid) or {}
        kind = rv.get("kind")
        me = owner(vid)
        # kind vs when shape
        w = node.get("when") or {}
        if kind == "moment" and ("from" in w or "to" in w):
            rep.errors.append(f"{where}: a moment's `when` is a point (age / date), not from / to")
        if kind == "period" and ("age" in w or "date" in w):
            rep.errors.append(f"{where}: a period's `when` has from / to, not a point")
        # gist: length and languages
        gist = node.get("gist") or {}
        for lg, txt in gist.items():
            if isinstance(txt, str) and len(txt) > 1000:
                rep.warnings.append(f"{where}: gist ({lg}) is {len(txt)} characters — keep a gist under 1,000 characters per language (the media are the long form)")
        pl = primary_lang(me) if me else ""
        langs = {k.lower() for k in gist}
        if pl and langs and pl not in langs:
            rep.warnings.append(f"{where}: gist has no entry in the character's primary language ({pl})")
        if not pl and len(langs) > 1:
            rep.warnings.append(f"{where}: gist in several languages and no primary language on the identity (identities.<id>.language) — readers fall back to the first entry")
        # media: manifest variant lists assets; the node's media field is not the manifest's (RFC: media on the variant)
        if node.get("media") or node.get("media_from"):
            rep.warnings.append(f"{where}: `media` / `media_from` belong to the manifest variant, not to memory.json (ignored here)")
        mf = rv.get("media_from")
        if mf:
            if rv.get("media"):
                rep.errors.append(f"{where}: `media` and `media_from` are exclusive")
            cat_, _, tgt = mf.partition("/")
            if cat_ != "memories" or tgt not in mem:
                rep.errors.append(f"{where}: media_from {mf}: unknown memory node")
            else:
                seen, cur = {vid}, tgt
                while cur:
                    if cur in seen:
                        rep.errors.append(f"{where}: media_from cycle through {cur}"); break
                    seen.add(cur); cur = (resolve_variant(manifest, "memories", cur) or {}).get("media_from", "").partition("/")[2]
        med = [A[aid] for aid in rv.get("media") or [] if aid in A]
        for aid in rv.get("media") or []:
            a = A.get(aid)
            if not a:
                rep.errors.append(f"{where}: media: unknown asset {aid}")
                continue
            if a.get("role") != "memory-media":
                rep.warnings.append(f"{where}: media {aid} has role '{a.get('role')}' — memory media use role memory-media")
            mt = str(a.get("mediaType") or "")
            if mt.startswith("video/"):
                if not any(x.get("derived_from") == aid and str(x.get("mediaType", "")).startswith("image/") for x in med):
                    rep.warnings.append(f"{where}: video {aid} has no poster image (an image media derived_from it, method thumbnail)")
                if (a.get("bytes") or 0) > 20_000_000 and not rv.get("max_bytes_ack"):
                    rep.warnings.append(f"{where}: video {aid} > 20 MB without `max_bytes_ack` (portability)")
            if mt.startswith("text/") and not a.get("language"):
                rep.warnings.append(f"{where}: text media {aid} has no `language`")
        # links
        for ln in node.get("links") or []:
            to = str(ln.get("to", ""))
            cat_, _, tgt = to.partition("/")
            if not (cat_ and tgt and tgt in (((E.get(cat_) or {}).get("variants") or {}))):
                rep.errors.append(f"{where}: link to {to}: unknown node")
            elif ln.get("type") == "part-of" and (cat_ != "memories" or (resolve_variant(manifest, "memories", tgt) or {}).get("kind") != "period"):
                rep.errors.append(f"{where}: part-of points to a period ({to} is not one)")
            elif ln.get("type") == "part-of" and kind != "moment":
                rep.errors.append(f"{where}: only a moment is part-of a period")
        # where.environment: an element of the same character (RFC 0002 § 4.2), of kind environment (warning, RFC 0005 § 2.5)
        env = (node.get("where") or {}).get("environment")
        if env:
            _element_entry(manifest, ids, me, where, "where.environment", env, "environment", rep)
        # what (1.2, RFC 0005 § 2.2): objects — an element of the same character (an accessory) and/or a free name
        for o_ in node.get("what") or []:
            if o_.get("item"):
                _element_entry(manifest, ids, me, where, "what.item", o_["item"], "accessory", rep)
        # who: identities exist; shown persons; real third parties
        shown_unknown, shown_minor, real_third = [], [], []
        self_shown = False
        for w_ in node.get("who") or []:
            iid = w_.get("identity")
            if iid is not None and iid != "self" and iid not in ids:
                rep.errors.append(f"{where}: who: unknown identity {iid}" + ("" if ids else " (a file without an `identities` table only knows \"self\")"))
            # F7: a memory naming a real identity of the file (shown or not) needs that person's conversational-persona consent
            if iid and iid != "self" and (ids.get(iid) or {}).get("fictional") is False and "conversational-persona" not in set((((ids.get(iid) or {}).get("consent") or {}).get("scope")) or []):
                rep.warnings.append(f"{where}: names the real person '{iid}' — their consent record lacks scope 'conversational-persona' (RFC 0002 § 5.5)")
            if iid == "self":
                self_shown = self_shown or bool(w_.get("shown"))
                continue
            if w_.get("shown"):
                x = _age_value(w_.get("age"))
                label = iid or next(iter((w_.get("label") or {}).values()), "?")
                if x is None:
                    shown_unknown.append(label)
                elif x < ADULT:
                    shown_minor.append(label)
            if w_.get("real") and not iid:
                real_third.append(next(iter((w_.get("label") or {}).values()), "?"))
        if real_third:
            rep.warnings.append(f"{where}: shows or names a real person who is not an identity of the file ({', '.join(real_third[:3])}) — no consent can be recorded for them (SPEC § 11.4)")
        # self shown: the variant carries an age equal to when.age
        va = _age_value(rv.get("age"))
        wa = _age_value(w.get("age")) if kind == "moment" else None
        if self_shown and va is None:
            rep.errors.append(f"{where}: a media shows the character — the variant must carry `age` (the character's age at the time, RFC 0002 § 5)")
        if va is not None and wa is not None and abs(va - wa) > 0.5:
            (rep.errors if node.get("explicit") else rep.warnings).append(f"{where}: variant age {va:g} differs from when.age {wa:g}" + (" — on an explicit node the two must agree (the variant age is the one the minor rules read)" if node.get("explicit") else ""))
        # media borrowed from an explicit node: the borrowing node is explicit too, same value (RFC 0002 § 4.5, § 5.3)
        ex = node.get("explicit")
        src_vid = vid
        seen_ = set()
        while src_vid and src_vid not in seen_ and not (resolve_variant(manifest, "memories", src_vid) or {}).get("media"):
            seen_.add(src_vid)
            src_vid = str((resolve_variant(manifest, "memories", src_vid) or {}).get("media_from") or "").partition("/")[2]
        if src_vid and src_vid != vid and src_vid in nodes:
            sx = nodes[src_vid].get("explicit")
            if sx and ex != sx:
                rep.errors.append(f"{where}: borrows the media of memories.{src_vid}, an explicit node ({sx}) — the borrowing node must declare explicit: {sx} and nudity: true itself (nothing else is inherited)")
        any_shown = self_shown or any(w_.get("shown") for w_ in node.get("who") or [] if w_.get("identity") != "self")
        if ex and not any_shown:
            rep.errors.append(f"{where}: explicit node ({ex}) with nobody declared shown — an explicit media shows someone: declare who (`who[].shown`, `identity: \"self\"` for the character) with a known age of {ADULT} or more")
        if not ex and node.get("origin") == "lived" and any(str(a.get("mediaType") or "").startswith(("image/", "video/")) for a in med) and not any_shown:
            rep.warnings.append(f"{where}: lived memory with image or video media and nobody declared shown — a host adding media says who is in them (`who[].shown`, `real: true` for a user)")
        # explicit nodes
        if ex:
            if rv.get("nudity") is not True:
                rep.errors.append(f"{where}: explicit node ({ex}) — the variant must also carry nudity: true (1.0 tools read that flag)")
            needed = {"nudity", "sexual"} if ex == "intimate" else {"nudity"}
            if not needed <= content:
                rep.errors.append(f"{where}: explicit node ({ex}) — tags.content must include {', '.join(sorted(needed))}")
            if self_shown and (va is None or va < ADULT):
                rep.errors.append(f"{where}: explicit node shows the character at an unknown age or under {ADULT} — forbidden")
            lived_age = wa if kind == "moment" else _age_value((w.get("from") or {}).get("age"))
            if lived_age is None or lived_age < ADULT:
                rep.errors.append(f"{where}: explicit node — the character's age at the time must be known and {ADULT} or more, whoever is shown (RFC 0002 § 5.4)")
            if shown_unknown or shown_minor:
                rep.errors.append(f"{where}: explicit node — every person shown must have a known age of {ADULT} or more (unknown: {', '.join(shown_unknown[:3]) or '—'}; under {ADULT}: {', '.join(shown_minor[:3]) or '—'})")
            # real persons shown: must be consenting identities
            for w_ in node.get("who") or []:
                if not w_.get("shown"):
                    continue
                iid = me if w_.get("identity") == "self" else w_.get("identity")
                I = _self_record(manifest) if (w_.get("identity") == "self" and not ids) else (ids.get(iid) or {}) if (iid and ids) else None
                if I is not None:
                    sc_ = set(((I.get("consent") or {}).get("scope")) or [])
                    ok_ = ("intimate" in sc_) if ex == "intimate" else bool({"nudity", "intimate"} & sc_)
                    if I.get("fictional") is False and not ok_:
                        rep.errors.append(f"{where}: explicit node ({ex}) shows the real person '{iid or 'self'}' without consent scope {'intimate' if ex == 'intimate' else 'nudity / intimate'} (the 1.0 rule of appearance/intimate)")
                elif w_.get("real"):
                    rep.errors.append(f"{where}: explicit node shows a real person who is not an identity of the file — never allowed")
            # r31-B R6 (SPEC § 9.2): an intimate memory OF a real character needs its scope `intimate`, shown or not (the variant's
            # nudity flag is satisfied by the scope `nudity`, which does not cover intimate content)
            if ex == "intimate":
                rec = (ids.get(me) or {}) if (ids and me) else _self_record(manifest)
                own = rec.get("consent") if isinstance(rec, dict) else None
                if own is None and ids and len(ids) == 1:
                    own = (manifest.get("rights") or {}).get("consent")         # single character: the root record is its record
                sc_ = set(((own if isinstance(own, dict) else {}).get("scope")) or [])
                self_reported = any(w_.get("shown") and (w_.get("identity") == "self" or (me and w_.get("identity") == me)) for w_ in node.get("who") or [])
                if isinstance(rec, dict) and rec.get("fictional") is False and "intimate" not in sc_ and not self_reported:
                    rep.errors.append(f"{where}: explicit node (intimate) of the real person '{me or 'self'}' without consent scope intimate — intimate "
                                      "content of a real person is never allowed without their explicit consent, shown or not (SPEC § 9.2)")
        elif rv.get("nudity") is True:
            rep.warnings.append(f"{where}: variant marked nudity but the node has no `explicit` value — set explicit: nudity or intimate")
        # real person's memory: factual
        if me and (ids.get(me) or {}).get("fictional") is False and node.get("factual") is None:
            rep.warnings.append(f"{where}: memory of a real person without `factual` — a reader will not present it as a fact")
        # personal nodes
        if node.get("visibility") == "personal":
            rep.warnings.append(f"{where}: personal memory (a user's data) — dropped by extract / export unless --keep-personal; do not share this file as is")
        if node.get("origin", "authored") == "authored" and node.get("revisions"):
            rep.warnings.append(f"{where}: revisions on an authored node — tools only rewrite lived nodes")

    # a lived memory of an adult present listed by a preset under 18 or of unknown age (1.2.2's `memory add --from-agent` listed
    # it everywhere): every reader leaves it out there (§ 7 quater 2.6, 1.2.3); the file should not list it
    from .ops import lived_young_listings
    young = lived_young_listings(manifest, nodes)
    for pid_, vid_ in young[:20]:
        rep.warnings.append(f"memories.{vid_}: lived with an adult preset, listed in a minor preset ({pid_}, under 18 or of unknown age) — "
                            f"left out there by select, export and extract; fix: cof memory unlist <file> {vid_} --preset {pid_}")
    if len(young) > 20:
        rep.warnings.append(f"memories: {len(young) - 20} more lived memories of an adult present listed in a minor preset — fix them all: cof memory unlist <file> --lived-young")

    # hard rule 1 (1.2.3.1): a conversation the import flagged as mentioning sexual content (memories.SEXUAL_MENTION_TAG) listed by a
    # preset of a minor or of unknown age — the class of an explicit memory there (a nude element in a preset under 18, or in a
    # preset with no known age, is an error: _age_rules); `cof import`, `cof merge`, `cof extract` and the builder never write it
    from .ops import flagged_young_listings
    from .memories import SEXUAL_MENTION_TAG
    for pid_, vid_ in flagged_young_listings(manifest, nodes)[:20]:
        a_, l_ = preset_age(manifest, pid_), preset_life_age(manifest, pid_)
        why_ = (f"a preset under {ADULT} (age {min(x for x in (a_, l_) if x is not None):g})" if any(x is not None and x < ADULT for x in (a_, l_))
                else "a preset with no age in the file (treated as a minor)")
        rep.errors.append(f"presets.{pid_}: lists memories.{vid_}, a conversation flagged as mentioning sexual content (tag {SEXUAL_MENTION_TAG}), "
                          f"in {why_} — hard rule 1: unlist it (cof memory unlist <file> {vid_} --preset {pid_}), or remove the tag if the flag is wrong")

    # timeline (RFC 0002 § 4.3, § 6.1): an `after` link against the dates; ages and dates implying different birth years
    def _pts(vid_):
        n_ = nodes.get(vid_) or {}
        w_ = n_.get("when") or {}
        kind_ = (resolve_variant(manifest, "memories", vid_) or {}).get("kind")
        if kind_ == "period":
            f_, t_ = w_.get("from") or {}, w_.get("to") or {}
            return (_age_value(f_.get("age")), f_.get("date")), (_age_value(t_.get("age")), t_.get("date"))
        pt_ = (_age_value(w_.get("age")), w_.get("date"))
        return pt_, pt_

    def _before(a, b):
        """Is point a strictly before point b? Ages first, else dates at their common precision; None when unknown."""
        if a[0] is not None and b[0] is not None:
            return a[0] < b[0]
        if a[1] and b[1]:
            n_ = min(len(a[1]), len(b[1]))
            return a[1][:n_] < b[1][:n_]
        return None

    for vid, node in nodes.items():
        for ln in node.get("links") or []:
            if ln.get("type") != "after":
                continue
            tgt = str(ln.get("to", "")).partition("/")[2]
            if tgt not in nodes:
                continue
            if _before(_pts(vid)[0], _pts(tgt)[1]):
                rep.warnings.append(f"memories.{vid}: `after` {tgt} contradicts the dates (it starts before {tgt} ends) — the link is for undated nodes; bounds that touch are not a contradiction")
    by_owner: dict[str, list[tuple[str, int]]] = {}
    for vid, node in nodes.items():
        a_, d_ = _pts(vid)[0]
        m_ = re.match(r"^(-?\d{1,4})", str(d_ or ""))
        if a_ is not None and m_:
            by_owner.setdefault(owner(vid) or "", []).append((vid, int(m_.group(1)) - int(a_)))
    for iid_, L_ in by_owner.items():
        ys = sorted(set(y for _, y in L_))
        if ys and ys[-1] - ys[0] > 1:
            rep.warnings.append(f"memories of {iid_ or 'the character'} imply different birth years ({', '.join(f'{v}: {y}' for v, y in L_[:4])}) — ages and dates disagree")


# ---------------------------------------------------------------- psyche (RFC 0004) ----------------------------------------------------------------

def _point_text(pt: dict) -> str:
    a = _age_value((pt or {}).get("age"))
    return " / ".join(x for x in ((f"age {a:g}" if a is not None else ""), str((pt or {}).get("date") or "")) if x) or "?"


def _point_before(a: dict, b: dict, birth: float | None = None) -> bool:
    """Is point `a` strictly before point `b` (RFC 0004 § 3 nonies, `until` against `since`)? Ages when both carry one,
    else dates at their common precision, else an age against a date through the character's implied birth year (one
    year of tolerance: an age covers a year); False when nothing can be compared."""
    from .memories import _year
    aa, ba = _age_value(a.get("age")), _age_value(b.get("age"))
    if aa is not None and ba is not None:
        return aa < ba
    ad, bd = a.get("date"), b.get("date")
    if isinstance(ad, str) and isinstance(bd, str) and ad and bd:
        n = min(len(ad), len(bd))
        return ad[:n] < bd[:n]
    if birth is None:
        return False
    ya = _year(ad) - birth if aa is None and _year(ad) is not None else aa
    yb = _year(bd) - birth if ba is None and _year(bd) is not None else ba
    return ya is not None and yb is not None and ya < yb - 1




MAX_NODE_IMAGES = 3            # RFC 0004 § 3 decies: beyond it, a memory fits better


def _psyche_images(manifest: dict, rv: dict, node: dict, where: str, me, ids: dict, content: set, rep: "Report") -> None:
    """RFC 0004 § 3 decies: the illustrations of a psyche node — `media` on the variant, images only, the first is the node's
    picture. They are images of the file like any other, so the memory rules of RFC 0002 § 5 apply: a media showing the
    character needs the variant `age` (which enters the preset's lowest age, in `_age_rules`), `nudity` needs adults
    declared shown with a known age and, for a real person, their consent scope."""
    A = asset_index(manifest)
    media = rv.get("media") or []
    if rv.get("media_from"):
        rep.errors.append(f"{where}: `media_from` is for memories — a psyche node lists its own images in `media` (§ 3 decies)")
    for aid in media:
        a = A.get(aid)
        if not a:
            rep.errors.append(f"{where}: media: unknown asset {aid}")
        elif not str(a.get("mediaType") or "").startswith("image/"):
            rep.errors.append(f"{where}: media: {aid} is {a.get('mediaType') or 'not an image'} — a psyche node is illustrated by images only (a sound, a video or a text belongs to a memory)")
    if len(media) > MAX_NODE_IMAGES:
        rep.warnings.append(f"{where}: {len(media)} images — more than {MAX_NODE_IMAGES} make it a memory: link a memory instead")
    shown = [w_ for w_ in node.get("who") or [] if w_.get("shown")]
    self_shown = any(w_.get("identity") == "self" for w_ in shown)
    va = _age_value(rv.get("age"))
    if shown and not media:
        rep.warnings.append(f"{where}: `who[].shown` on a node with no image — nobody is shown")
    if va is not None and not media:
        rep.warnings.append(f"{where}: variant `age` on a node with no image — the age is that of the character in an image, and it enters the preset's lowest age: remove it")
    if self_shown and va is None:
        rep.errors.append(f"{where}: an image shows the character — the variant must carry `age` (the character's age in the image, RFC 0002 § 5, RFC 0004 § 3 decies)")
    if rv.get("nudity") is True:
        if not media:
            rep.warnings.append(f"{where}: variant marked nudity but the node has no image")
        if not shown:
            rep.errors.append(f"{where}: nudity with nobody declared shown — an image with nudity shows someone: declare who (`who[].shown`, `identity: \"self\"` for the character) with a known age of {ADULT} or more")
        if self_shown and (va is None or va < ADULT):
            rep.errors.append(f"{where}: an image with nudity shows the character at an unknown age or under {ADULT} — forbidden")
        name = lambda w_: next(iter((w_.get("label") or {}).values()), w_.get("identity") or "?")
        others = [w_ for w_ in shown if w_.get("identity") != "self"]
        unknown = [name(w_) for w_ in others if _age_value(w_.get("age")) is None]
        minors = [name(w_) for w_ in others if (_age_value(w_.get("age")) or ADULT) < ADULT]
        if unknown or minors:
            rep.errors.append(f"{where}: an image with nudity — every person shown must have a known age of {ADULT} or more (unknown: {', '.join(unknown[:3]) or '—'}; under {ADULT}: {', '.join(minors[:3]) or '—'})")
        for w_ in shown:
            iid = me if w_.get("identity") == "self" else w_.get("identity")
            I = _self_record(manifest) if (w_.get("identity") == "self" and not ids) else (ids.get(iid) or {}) if (iid and ids) else None
            if I is not None:
                if I.get("fictional") is False and not ({"nudity", "intimate"} & set(((I.get("consent") or {}).get("scope")) or [])):
                    rep.errors.append(f"{where}: an image with nudity shows the real person '{iid or 'self'}' without consent scope nudity / intimate (the 1.0 rule of appearance/intimate)")
            elif w_.get("real"):
                rep.errors.append(f"{where}: an image with nudity shows a real person who is not an identity of the file — never allowed")


def _psyche_rules(manifest: dict, src: Path, rep: "Report") -> None:
    """RFC 0004 § 3 bis, § 3 sexies, § 3 septies. The node file is validated against psyche-node.schema.json by the
    sub-file mechanism; this function holds the semantic rules: links and their targets, the fields reserved to one kind,
    because-cycles, the strength mirror, the declared risk and its file-level tags. The node's TEXT never enters the minor
    rules (§ 3 ter); its illustrations do, like every image (`_psyche_images`, § 3 decies)."""
    E = manifest.get("elements") or {}
    psy = (E.get("psyche") or {}).get("variants") or {}
    ids = manifest.get("identities") or {}
    content = set((manifest.get("tags") or {}).get("content") or [])
    nodes: dict[str, dict] = {}
    for vid in psy:
        where = f"psyche.{vid}"
        rel = (resolve_variant(manifest, "psyche", vid) or {}).get("node")
        if not rel:
            rep.errors.append(f"{where}: a psyche variant names its node file (`node`: elements/psyche/<v>/psyche-node.json)")
            continue
        try:
            node = json.loads((src / rel).read_text("utf-8"))
        except Exception as e:
            rep.errors.append(f"{where}: node file {rel} unreadable ({e})")
            continue
        if not isinstance(node, dict):
            rep.errors.append(f"{where}: node file {rel} must hold a JSON object")
            continue
        if any(True for _ in sub_validator("psyche-node").iter_errors(node)):    # reported by the sub-file pass: the rules below read a valid shape only
            continue
        nodes[vid] = node
    owner = lambda cat, vid: variant_owner(manifest, cat, vid)

    def target(ref: str):
        """(category, id, exists) of a qualified reference: <category>/<variant id> (identities are no link target, RFC 0005)."""
        cat_, _, tgt = str(ref).partition("/")
        ok = cat_ != "identities" and bool(tgt) and tgt in (((E.get(cat_) or {}).get("variants")) or {})
        return cat_, tgt, ok

    births: dict = {}

    def birth_of(iid):
        """The character's implied birth year (the median of what its dated and aged memories imply), None when unknown."""
        if iid not in births:
            from .memories import birth_years, load_nodes as load_memories
            mem = {k: n for k, n in load_memories(src, manifest).items() if not ids or owner("memories", k) == iid}
            by = sorted(birth_years(manifest, mem))
            births[iid] = by[len(by) // 2] if by else None
        return births[iid]

    no_lang: dict[tuple, list[str]] = {}
    for vid, node in nodes.items():
        where = f"psyche.{vid}"
        rv = resolve_variant(manifest, "psyche", vid) or {}
        kind, me = rv.get("kind"), owner("psyche", vid)
        links = node.get("links") or []
        for ln in links:
            ty = ln.get("type")
            cat_, tgt, ok = target(ln.get("to"))
            if cat_ == "identities":
                rep.errors.append(f"{where}: link {ty} to {ln.get('to')}: links target memories and psyche nodes — people go in `who` ({{\"identity\": \"{tgt}\"}}, RFC 0005 § 2.3)")
            elif not ok:
                rep.errors.append(f"{where}: link {ty} to {ln.get('to')}: unknown node")
            elif ty in ("supports", "conflicts") and cat_ != "psyche":
                rep.errors.append(f"{where}: a `{ty}` link targets a psyche node only ({ln.get('to')} is not one)")
            elif ty in ("because", "about") and cat_ == "memories" and ids and owner("memories", tgt) != me:
                rep.errors.append(f"{where}: `{ty}` {ln.get('to')} is a memory of {owner('memories', tgt)} — a character's psyche hangs on its own past")
        if kind == "contradiction" and sum(1 for ln in links if ln.get("type") == "conflicts") != 2:
            rep.errors.append(f"{where}: a contradiction carries exactly two `conflicts` links (found {sum(1 for ln in links if ln.get('type') == 'conflicts')}) — it owns a tension between two nodes")
        if kind == "wound" and not any(ln.get("type") == "because" and str(ln.get("to", "")).startswith("memories/") for ln in links):
            rep.note(f"{where}: a wound with no `because` link to a memory — a wound is almost always because of something lived")
        if "false_but_held" in node and kind != "belief":
            rep.errors.append(f"{where}: `false_but_held` is for a belief only (this node is a {kind})")
        # awareness, valence, end (§ 3 nonies)
        if "valence" in node and kind not in ("stance", "taste"):
            rep.errors.append(f"{where}: `valence` is for a stance or a taste only (this node is a {kind}) — the weight in decisions is `strength`")
        if node.get("until") and node.get("since") and _point_before(node["until"], node["since"], birth_of(me)):
            rep.errors.append(f"{where}: `until` ({_point_text(node['until'])}) is before `since` ({_point_text(node['since'])}) — a node ends after it appears")
        if node.get("aware") == "no" and node.get("disclosure") == "secret":
            rep.warnings.append(f"{where}: `aware: no` on a secret node — one does not hide what one does not know (a secret is known and kept; an unconscious node is acted on, never stated)")
        a = node.get("about")
        if a is not None and kind != "stance":
            rep.errors.append(f"{where}: the `about` field is for a stance only (this node is a {kind}) — use a link of type `about`")
        elif isinstance(a, dict):
            if "identity" in a and a["identity"] not in ids:
                rep.errors.append(f"{where}: about.identity {a['identity']!r}: unknown identity" + ("" if ids else " (a file without an `identities` table has none — use about.label)"))
            if "node" in a:
                cat_, tgt, ok = target(a["node"])
                if not ok:
                    rep.errors.append(f"{where}: about.node {a['node']}: unknown node")
                elif cat_ == "memories" and ids and owner("memories", tgt) != me:
                    rep.errors.append(f"{where}: about.node {a['node']} is a memory of {owner('memories', tgt)} — a character's psyche hangs on its own past")
        elif kind == "stance":
            rep.warnings.append(f"{where}: a stance with no `about` — say what it bears on (an identity, a node, the user or a label)")
        # people, places and objects the node is tied to (RFC 0005 § 2.3, § 2.5); the schema requires a reference or a label
        real_free = []
        for w_ in node.get("who") or []:
            iid = w_.get("identity")
            if iid is not None and iid != "self" and iid not in ids:
                rep.errors.append(f"{where}: who: unknown identity {iid}" + ("" if ids else " (a file without an `identities` table only knows \"self\")"))
            if w_.get("real") and not iid:
                real_free.append(next(iter((w_.get("label") or {}).values()), "?"))
        if real_free:
            rep.warnings.append(f"{where}: names a real person who is not an identity of the file ({', '.join(real_free[:3])}) — no consent can be recorded for them (SPEC § 11.4)")
        for p_ in node.get("where") or []:
            if p_.get("environment"):
                _element_entry(manifest, ids, me, where, "where.environment", p_["environment"], "environment", rep)
        for o_ in node.get("what") or []:
            if o_.get("item"):
                _element_entry(manifest, ids, me, where, "what.item", o_["item"], "accessory", rep)
        if kind == "rule" and node.get("stability", "settled") != "core":
            rep.warnings.append(f"{where}: a rule that is not `core` (stability {node.get('stability', 'settled')}) — a rule is kept whatever the pressure")
        _psyche_images(manifest, rv, node, where, me, ids, content, rep)
        own_v = ((((manifest.get("elements") or {}).get("psyche") or {}).get("variants") or {}).get(vid)) or {}
        if "strength" in own_v and "strength" in node and own_v["strength"] != node["strength"]:      # the variant's OWN mirror: a node derived from another (RFC 0004 § 3 nonies: "a second node with derives_from") has its own strength (hunt H5-19)
            rep.errors.append(f"{where}: manifest strength {own_v['strength']} differs from the node's ({node['strength']}) — the variant mirrors psyche-node.json")
        if node.get("visibility") == "personal":
            rep.warnings.append(f"{where}: personal node (a user's data) — do not share this file as is")
        if node.get("origin", "authored") == "authored" and node.get("revisions"):
            rep.warnings.append(f"{where}: revisions on an authored node — tools only rewrite lived nodes")
        pl = (((ids.get(me) or {}).get("language")) or "").lower() if me else ""
        if pl and pl not in {k.lower() for k in node.get("gist") or {}}:
            no_lang.setdefault((me, pl), []).append(vid)
    for (iid_, pl), L_ in no_lang.items():                     # as memories (RFC 0002 § 3 reading rule), one line per character
        rep.warnings.append(f"psyche of {iid_}: {len(L_)} node(s) without a gist in the character's primary language ({pl}): {', '.join(L_[:6])}{'…' if len(L_) > 6 else ''}")

    # because-cycles among psyche nodes: a conviction cannot be its own cause
    graph = {vid: [str(ln.get("to")).partition("/")[2] for ln in n.get("links") or [] if ln.get("type") == "because" and str(ln.get("to", "")).startswith("psyche/")] for vid, n in nodes.items()}
    state: dict[str, int] = {}
    cyc: list[str] = []

    def visit(v, path):
        state[v] = 1
        for w in graph.get(v, []):
            if state.get(w) == 1:
                cyc.append(" → ".join(path[path.index(w):] + [w]) if w in path else w)
            elif w in graph and not state.get(w):
                visit(w, path + [w])
        state[v] = 2
    for v in graph:
        if not state.get(v):
            visit(v, [v])
    for c in cyc:
        rep.errors.append(f"psyche: `because` cycle {c} — a node cannot be its own cause")
    unset = [vid for vid, n in nodes.items() if "strength" not in n]
    if nodes and len(unset) * 2 > len(nodes):
        rep.note(f"psyche: strength unset on {len(unset)} of {len(nodes)} nodes (default 50) — set it node by node for a finished psyche")
    # a preset younger than a node's `since` (coherence, § 3 ter), at or past its `until` (§ 3 ter, § 3 nonies). The age compared is the
    # preset's life age (its declared age_override, else the age it shows): its memories legitimately show other ages (Clara at 65
    # remembers herself at 29) and do not count here; a declared age above the apparent one is its own warning (_age_rules)
    for pid in preset_ids(manifest):
        pa = preset_life_age(manifest, pid, ignore={"memories", "psyche"})
        if pa is None:
            continue
        for vid in resolve_preset_slots(manifest, pid).get("psyche") or []:
            sa = _age_value(((nodes.get(vid) or {}).get("since") or {}).get("age"))
            ua = _age_value(((nodes.get(vid) or {}).get("until") or {}).get("age"))
            if sa is not None and sa > pa:
                rep.warnings.append(f"presets.{pid}: psyche.{vid} appeared at {sa:g}, after the age this preset shows ({pa:g}) (coherence)")
            if ua is not None and pa >= ua:                      # « until at or before it » (§ 3 ter; D-H2): ending at 45, the node is no longer held at 45
                rep.warnings.append(f"presets.{pid}: psyche.{vid} was held until {ua:g}, at or before the age this preset shows ({pa:g}) (coherence)")
    # declared risk ↔ file-level tags.content (§ 3 septies): both ways
    risks = {(n.get("risk") or "none") for n in nodes.values()}
    for r, tag in PSYCHE_TAGS.items():
        if r in risks and tag not in content:
            rep.errors.append(f"psyche: node(s) of risk '{r}' ({', '.join(v for v, n in nodes.items() if n.get('risk') == r)}) — tags.content must include '{tag}'")
        elif tag in content and r not in risks and not (set(psy) - set(nodes)):
            rep.errors.append(f"tags.content: '{tag}' without any psyche node of risk '{r}' — the tag says what the nodes declare")
