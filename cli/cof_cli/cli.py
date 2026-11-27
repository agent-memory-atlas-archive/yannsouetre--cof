"""`cof` command line."""
from __future__ import annotations

import argparse
import json
import zipfile
import shutil
import math
import re
import sys
import tempfile
from pathlib import Path

from . import __version__
from .completeness import compute as compute_completeness
from .container import make_thumbnail, refresh_asset_index, ContainerError, pack, read_manifest, unpack
from .convert import card_to_cof_dir, export_soul, read_card_from_png, write_card_to_png
from .migrate import migrate_any
from .ops import extract_preset, merge_dirs, extract_tag
from .model import asset_index, default_preset_id, first, preset_age, preset_ageless, resolved
from .validate import Report, validate_cof, validate_dir


def _print_report(rep: Report, as_json: bool) -> int:
    if as_json:
        print(json.dumps(rep.to_dict(), ensure_ascii=False, indent=2))
    else:
        for e in rep.errors:
            print(f"ERROR  {e}")
        for w in rep.warnings:
            print(f"WARN   {w}")
        for n in rep.info.get("notes") or []:
            print(f"INFO   {n}")
        c = rep.info.get("completeness")
        if c:
            print(f"completeness: {c['score']}/100 (level {c['level']}) — " + ", ".join(f"{k} {v}" for k, v in c["layers"].items()))
            print("ready for:    " + (", ".join(c["targets_ready"]) or "—"))
        cov = rep.info.get("coverage")
        if cov:
            print(f"coverage:     {', '.join(cov['elements']) or '—'} ({cov['variants']} variant(s), {cov['presets']} preset(s))")
        if rep.info.get("presets") and len(rep.info["presets"]) > 1:
            print("presets:      " + ", ".join(f"{k} {v}" for k, v in rep.info["presets"].items()))
        t = rep.info.get("tokens")
        if t and "permanent" in t:
            print(f"tokens:       permanent {t['permanent']}" + (f", lore {t['lore']}" if "lore" in t else "") + f" ({t['tokenizer']})")
        print("OK" if rep.ok else f"NOT CONFORMANT ({len(rep.errors)} error(s))")
    return 0 if rep.ok else 1


def cmd_validate(a):
    p = Path(a.path)
    if p.is_dir():
        rep = Report()
        validate_dir(p, rep, recompute=False)
    else:
        rep = validate_cof(p)
    return _print_report(rep, a.json)


def cmd_pack(a):
    src = Path(a.dir)
    # hashes first: missing sha256/bytes are schema errors that would otherwise skip the recompute of
    # completeness / coverage / languages and leave stale figures in the packed manifest
    mpath = src / "manifest.json"
    try:
        m0 = json.loads(mpath.read_text("utf-8"))
        refresh_asset_index(src, m0, strict=False)
        mpath.write_text(json.dumps(m0, ensure_ascii=False, indent=2) + "\n", "utf-8")
    except Exception:
        pass
    rep = Report()
    manifest = validate_dir(src, rep, recompute=True)
    from .convert import hard_rule_errors
    hard = hard_rule_errors(rep.errors)
    if hard and a.force:                                          # the three hard rules are never overridable (1.2.3, matrix)
        _print_report(rep, a.json)
        print("Folder breaks a hard rule (minors, real persons' consent): --force never overrides it — nothing packed.", file=sys.stderr)
        return 1
    if rep.errors and not a.force:
        _print_report(rep, a.json)
        print("Folder not conformant: fix it or use --force.", file=sys.stderr)
        return 1
    if manifest:
        make_thumbnail(src, manifest)
        from datetime import datetime, timezone
        manifest.setdefault("provenance", {})["modified"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        (src / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
    if manifest and not getattr(a, "no_readme", False):
        from .selfdesc import write_self_description
        write_self_description(src, manifest)                     # COF.md: the container describes itself (never normative)
    out = Path(a.out) if a.out else src.with_suffix(".cof")
    skipped: list[str] = []
    try:
        pack(src, out, skipped=skipped)
    except ContainerError as e:
        print(f"ERROR  {e}", file=sys.stderr)
        return 1
    _print_skipped(skipped)
    for w in rep.warnings:                                        # what touches a hard rule is said even when it does not stop the pack (1.2.3)
        if _HARD_WARN.search(w):
            print(f"WARN   {w}")
    print(f"written: {out} ({out.stat().st_size/1e6:.2f} MB)")
    return 0


def _print_skipped(skipped: list[str]) -> None:
    """H28 (1.2.4): what `cof pack` left out of the .cof, in one line with the counts (nothing is done without a word)."""
    if skipped:
        from .container import ignored_summary
        print(f"NOTE   left out of the .cof: {ignored_summary(skipped)} — version-control and system files are never packed")


# warnings of the validator that touch a hard rule without breaking it (real person without a valid consent, a lived memory of an
# adult present listed by a minor preset, a licensed character): `cof pack` prints them — « permissive, but it warns »
_HARD_WARN = re.compile(r"real person|consent|listed in a minor preset|licensed|franchise", re.I)


def cmd_draft(a):
    """`cof draft build draft.json -o out/`: a character draft (docs/draft-contract.md) → a COF folder that passes `cof validate`."""
    from .draft import build
    from .selfdesc import write_self_description
    try:
        out, notes = build(a.draft, a.out, audience=a.audience or "", adult_confirmed=bool(getattr(a, "confirm_adult", False)))
    except (OSError, ValueError) as e:
        print(f"ERROR  {e}", file=sys.stderr)
        return 1
    rep = Report()
    manifest = validate_dir(out, rep, recompute=True)            # completeness, coverage, auto tags, as `cof pack` does
    if manifest:
        (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
        write_self_description(out, manifest)
    for n in notes:
        print(("RULE   " if n["hard"] else "NOTE   ") + n["msg"])
    rep = Report(); validate_dir(out, rep, recompute=False)
    if a.json:
        print(json.dumps({"folder": str(out), "notes": notes, "report": rep.to_dict()}, ensure_ascii=False, indent=2))
    else:
        for e in rep.errors:
            print(f"ERROR  {e}")
        for w in rep.warnings:
            print(f"WARN   {w}")
        print(f"written: {out}/ — no image yet (add them with the builder, or the placeholder kit); `cof pack {out}` makes the .cof")
    return 1 if rep.errors else 0


def cmd_unpack(a):
    out = Path(a.out) if a.out else Path(a.cof).with_suffix("")
    unpack(a.cof, out)
    print(f"extracted to: {out}")
    return 0


def cmd_diff(a):
    """What differs between two .cof files (or unpacked folders): members present on one side only, members whose bytes
    differ, and for every JSON member the flattened keys added, removed or changed. Exit 0 when identical, 1 otherwise.
    Made for the builder's round-trip promise of 1.2.2 (« open, edit, build: nothing else moves »)."""
    import io, zipfile
    from .container import ignored_kind, ignored_summary
    left_out: list[str] = []
    def members(p):
        p = Path(p)
        if p.is_dir():                                            # a folder is compared as `cof pack` would pack it (H28)
            out = {}
            for f in sorted(p.rglob("*")):
                if f.is_file():
                    rel = str(f.relative_to(p)).replace("\\", "/")
                    if ignored_kind(rel):
                        left_out.append(rel)
                    else:
                        out[rel] = f.read_bytes()
            return out
        with zipfile.ZipFile(p) as z:
            return {n: z.read(n) for n in z.namelist() if not n.endswith("/")}
    def flat(o, pre=""):
        if isinstance(o, dict):
            out = {}
            for k, v in o.items(): out.update(flat(v, f"{pre}.{k}" if pre else str(k)))
            return out or {pre: {}}
        if isinstance(o, list):
            out = {}
            ids = [v.get("id") for v in o if isinstance(v, dict)]
            by_id = len(ids) == len(o) and all(isinstance(i, str) and i for i in ids) and len(set(ids)) == len(ids)   # a list of records (assets…): matched by id, not by position
            for i, v in enumerate(o): out.update(flat(v, f"{pre}[{v['id']}]" if by_id else f"{pre}[{i}]"))
            return out or {pre: []}
        return {pre: o}
    A, B = members(a.a), members(a.b); same = True
    if left_out:
        print(f"NOTE   left out of the comparison: {ignored_summary(left_out)} — version-control and system files (`cof pack` never packs them)")
    for n in sorted(set(A) - set(B)): print(f"- only in A: {n}"); same = False
    for n in sorted(set(B) - set(A)): print(f"+ only in B: {n}"); same = False
    for n in sorted(set(A) & set(B)):
        if A[n] == B[n]: continue
        same = False
        if n.endswith(".json"):
            try:
                fa, fb = flat(json.loads(A[n].decode("utf-8"))), flat(json.loads(B[n].decode("utf-8")))
            except Exception:
                print(f"~ {n}: bytes differ"); continue
            keys = sorted(set(fa) | set(fb)); shown = 0
            for k in keys:
                if k in fa and k not in fb: line = f"  - {k} = {json.dumps(fa[k], ensure_ascii=False)[:120]}"
                elif k in fb and k not in fa: line = f"  + {k} = {json.dumps(fb[k], ensure_ascii=False)[:120]}"
                elif fa[k] != fb[k]: line = f"  ~ {k}: {json.dumps(fa[k], ensure_ascii=False)[:60]} → {json.dumps(fb[k], ensure_ascii=False)[:60]}"
                else: continue
                if shown == 0: print(f"~ {n}:")
                if shown < a.limit: print(line)
                shown += 1
            if shown > a.limit: print(f"  … {shown - a.limit} more")
        else:
            print(f"~ {n}: bytes differ ({len(A[n])} → {len(B[n])} bytes)")
    print("identical" if same else "different")
    return 0 if same else 1


def _fiction_both_ids(m: dict) -> list:
    """The characters whose record says both `fictional: true` and a real person's consent — every tool reads them as real
    persons (audit n° 2, lot 1 of 1.2.3.1; selection.fiction_both); `cof info` says so next to `fictional`."""
    from .selection import fiction_both
    ids = m.get("identities") if isinstance(m.get("identities"), dict) and m.get("identities") else {None: None}
    return [i or "(root)" for i in ids if fiction_both(m, i)]


def cmd_info(a):
    m = read_manifest(a.cof)
    c = m.get("completeness") or compute_completeness(m)
    print(json.dumps({"name": m.get("name"), "id": m.get("id"), "cof": m.get("cof"), "age": {p: preset_age(m, p) for p in (m.get("presets") or {})},
                      **({"age_label": lab} if (lab := {p: "adult (age not stated)" for p in (m.get("presets") or {}) if preset_age(m, p) == 18 and preset_ageless(m, p)}) else {}),
                      "fictional": m.get("fictional"),
                      **({"read_as_real_person": both} if (both := _fiction_both_ids(m)) else {}),   # audit n° 2: « fictional » and a real person's consent
                      "size_class": m.get("size_class"), "thumbnail": m.get("thumbnail"),
                      "completeness": c["file"] if isinstance(c, dict) and "file" in c else c, "coverage": m.get("coverage"),
                      "presets": {k: {kk: vv for kk, vv in {"label": v.get("label"), "identity": v.get("identity"), "extends": v.get("extends"), "slots": v.get("slots"),
                                          "alternatives": v.get("alternatives"), "primary_image": v.get("primary_image"),
                                          "tags": [t.get("id") for t in m.get("preset_tags") or [] if k in (t.get("presets") or [])],
                                          "score": (v.get("completeness") or {}).get("score")}.items() if vv} for k, v in (m.get("presets") or {}).items()},
                      "default_preset": m.get("default_preset"),
                      "variants": {cat: {vid: " · ".join(str(x) for x in (v.get("kind"), v.get("label"), v.get("language"), v.get("identity")) if x)
                                         for vid, v in (e.get("variants") or {}).items()} for cat, e in (m.get("elements") or {}).items()},
                      "preset_tags": [{"id": t.get("id"), "facet": t.get("facet"), "presets": t.get("presets")} for t in m.get("preset_tags") or []],
                      "characters": list((m.get("identities") or {}).keys()) or None,
                      "tags": m.get("tags"), "assets": len(m.get("assets", []))},
                     ensure_ascii=False, indent=2))
    return 0


def cmd_tokens(a):
    p = Path(a.path)
    rep = Report()
    if p.is_dir():
        validate_dir(p, rep, recompute=False)
    else:
        with tempfile.TemporaryDirectory() as td:
            validate_dir(unpack(p, td), rep, recompute=False)
    print(json.dumps(rep.info.get("tokens", {}), ensure_ascii=False, indent=2))
    return 0


def cmd_embed_text(a):
    from .convert import write_text_to_png
    png = Path(a.png).read_bytes(); text = Path(a.text).read_text("utf-8")
    out = Path(a.out) if a.out else Path(a.png).with_name(Path(a.png).stem + ".cof.png")
    out.write_bytes(write_text_to_png(png, text)); print(f"{out} — {len(text)} characters in iTXt Description")


def cmd_read_text(a):
    from .convert import read_text_from_image
    r = read_text_from_image(Path(a.image).read_bytes())
    if not r:
        print("no embedded descriptive text"); return 1
    print(f"[{r['source']}] {len(r['text'])} characters\n"); print(r["text"])


def cmd_import(a):
    """A character card (PNG/JSON, V1/V2/V3) as before; a platform export (Character.AI through CAI Tools or PersonaText,
    SillyTavern, Oobabooga, the official zip) through platform_import (RFC 0006): the character, and each conversation
    as one personal memory."""
    from . import platform_import as PI
    srcs = [Path(x) for x in a.src]
    for s_ in srcs:
        if not s_.exists():
            print(f"ERROR  {s_}: no such file or folder", file=sys.stderr); return 2
    try:
        ages = PI.parse_age(a.age)
    except ValueError as e:
        print(f"ERROR  {e}", file=sys.stderr); return 2
    if getattr(a, "adult", False):
        if a.age or a.apparent:
            print("ERROR  --adult replaces --age (and --apparent): give one or the other", file=sys.stderr); return 2
        ages = {"": 18}
    if getattr(a, "public_figure", False) and not a.real:
        print("ERROR  --public-figure qualifies a real person: give --real too", file=sys.stderr); return 2
    if a.inspect:
        for s_ in srcs:
            sys.stdout.write(PI.inspect(s_))
        return 0
    kinds = [PI.sniff(s_) for s_ in srcs]
    if len(srcs) == 1 and kinds[0] == "charx":
        return _import_charx(a, srcs[0], ages)              # Character Card V3 container (1.2.3): card, assets, the way back of our own export
    if len(srcs) == 1 and kinds[0] in ("card-png", "card-json") and not (a.persona or a.no_chats or a.keep_source or a.content or a.apparent or a.original or a.no_avatar or a.card_lang):
        return _import_card(a, srcs[0], ages)                 # a plain card: the 1.0 path, unchanged
    rep = PI.Report()
    bundle = PI.Bundle(report=rep)
    try:
        for s_ in srcs:
            b = PI.read_file(s_, rep)
            bundle.characters += b.characters; bundle.chats += b.chats
        groups = PI.group(bundle)
        if not groups:
            for x in rep.alerts:
                print(f"ERROR  {x}", file=sys.stderr)
            for what, n in rep.ignored:
                print(f"NOTE   {what}: {n}", file=sys.stderr)
            print("nothing imported: no character and no conversation recognised", file=sys.stderr)
            return 1
        if len(groups) > 1 and "" in ages and getattr(a, "adult", False):   # L5 (15 Nov.): every character without an age of its own, listed
            ages, named = {}, []
            for c, _ in groups:
                d_ = c.card.get("data") if isinstance(c.card, dict) and isinstance(c.card.get("data"), dict) else (c.card if isinstance(c.card, dict) else {})
                ext = d_.get("extensions") if isinstance(d_.get("extensions"), dict) else {}
                st = ext.get("cof", {}).get("age") if isinstance(ext.get("cof"), dict) else None
                if isinstance(st, (int, float)) and not isinstance(st, bool):
                    continue                                          # the card states its own age: kept (an age under 18 is never made adult)
                ages[(c.name or "").strip().lower()] = 18; named.append(c.name or "?")
            if not named:
                print("ERROR  --adult: every character found states its own age — nothing to declare", file=sys.stderr); return 2
            print("NOTE   --adult (« adult, no specific age ») applies to: " + ", ".join(named))
        if len(groups) > 1 and "" in ages:
            print("ERROR  several characters found (" + ", ".join(c.name or "?" for c, _ in groups) + "): give each age as --age \"NAME=N\"", file=sys.stderr)
            return 2
        content = [c.strip() for c in a.content.split(",") if c.strip()] if a.content else None
        CONTENT = ("none", "nudity", "sexual", "violence", "gore", "drugs", "profanity", "horror", "political", "religious")
        bad = [c for c in (content or []) if c not in CONTENT] + (["none with another value"] if content and "none" in content and len(content) > 1 else [])
        bad += [f"--{k.replace('_', '-')} {v}" for k, v in (("lang", a.lang), ("card_lang", a.card_lang)) if v and not re.fullmatch(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*", v)]
        if bad:                                     # checked before anything is written (hunt CLI-1)
            print(f"ERROR  not valid: {', '.join(bad)} (--content: {', '.join(CONTENT)}; --lang / --card-lang: a language tag such as fr or pt-BR) — nothing written", file=sys.stderr)
            return 2
        opts = PI.Options(lang=a.lang, card_lang=a.card_lang, age=ages, real=a.real, original=a.original, persona=a.persona, no_avatar=a.no_avatar,
                          no_chats=a.no_chats, keep_source=a.keep_source, content=content, apparent=a.apparent)
        plans = [PI.plan_character(char, chats, opts) for char, chats in groups]     # every stop happens here, before any write
        PI.assign_destinations(plans, Path(a.out) if a.out else None)
    except PI.ImportStop as e:
        print(f"STOP   {e}", file=sys.stderr)
        return e.code
    except (ValueError, TypeError) as e:
        print(f"ERROR  {e} — nothing written", file=sys.stderr)
        return 1
    dests = []
    there = {pl.dest for pl in plans if pl.dest.exists()}   # empty folders the user gave (assign_destinations refused any other): kept (F1)
    try:
        for pl in plans:
            dests.append(PI.write_character(pl, opts, rep))
    except Exception as e:                          # all or nothing: the characters already written go (RFC 0006 § 3.7.4, hunt CLI-5)
        for d in dests:
            _remove_written(d, d in there)
        print(f"ERROR  {e} — nothing written", file=sys.stderr)
        return 1
    for pl in plans:                                     # m-2 (re-check « final 2 »): what was not written, said once per character
        if pl.withheld:
            rep.alerts.append(f"{pl.name}: {len(pl.withheld)} conversation(s) flagged as mentioning sexual content not written: no preset is adult "
                              f"(hard rule 1).{_flagged_hint(a)}")
    worst, out_json = 0, []
    if getattr(a, "adult", False):   # L5: a character without an avatar got no age at write time (« no face, no age »): declared here —
        from .model import default_preset_id as _dp, preset_age as _pa     # one character too (re-check « final 2 », F-2: as the import page's
        for d in dests:                                                   # « Adulte, sans âge précis », with or without a portrait)
            mp_ = d / "manifest.json"; m_ = json.loads(mp_.read_text("utf-8")); pid_ = _dp(m_)
            pr_ = (m_.get("presets") or {}).get(pid_) if pid_ else None
            mine = str(m_.get("name") or "").strip().lower() in ages if len(dests) > 1 else ("" in ages and _pa(m_, pid_) is None)
            if isinstance(pr_, dict) and "age_override" not in pr_ and mine:
                pr_["age_override"] = {"value": 18, "unit": "years", "basis": "declared"}
                pt_ = m_.setdefault("preset_tags", [])                    # the explorer's age facet, as the page writes it (made « adult » below)
                if not any(isinstance(t_, dict) and t_.get("facet") == "age" for t_ in pt_):
                    pt_.insert(0, {"id": "age-18", "label": "18", "facet": "age", "presets": [pid_]})
                mp_.write_text(json.dumps(m_, ensure_ascii=False, indent=2) + "\n", "utf-8")
    if not getattr(a, "adult", False) and ages:          # review of the r35 merge (C1): --age N is the user's declaration — written as the
        from .model import default_preset_id as _dp, preset_age as _pa     # preset's age even with no avatar to carry it (it wrote no age, and said nothing)
        for d in dests:
            mp_ = d / "manifest.json"; m_ = json.loads(mp_.read_text("utf-8")); pid_ = _dp(m_)
            pr_ = (m_.get("presets") or {}).get(pid_) if pid_ else None
            v_ = ages.get(str(m_.get("name") or "").strip().lower(), ages.get("") if len(dests) == 1 else None)
            if isinstance(pr_, dict) and "age_override" not in pr_ and isinstance(v_, (int, float)) and _pa(m_, pid_) is None:
                pr_["age_override"] = {"value": v_, "unit": "years", "basis": "declared"}
                mp_.write_text(json.dumps(m_, ensure_ascii=False, indent=2) + "\n", "utf-8")
                print(f"NOTE   --age {v_:g}: written as the declared age of preset {pid_} (no avatar carries it)")
    for d in dests:
        if (why := _declare_ageless(a, d, d in there)):
            for d2 in dests:
                _remove_written(d2, d2 in there)
            print(f"STOP   {d.name}: {why}" if len(dests) > 1 else f"STOP   {why}", file=sys.stderr); return 2
    from .agesignals import describing_texts
    age_warn = {pl.dest: _age_signal_warning(a, pl.age, describing_texts(pl.card)) for pl in plans}   # D15: the one list (agesignals.DESCRIBING)
    for d in dests:
        _declare_public(a, d)
        flagged = _keep_flagged_from_young(d, drop_unlisted=True, hint=_flagged_hint(a))   # hard rule 1 (1.2.3.1): after every age declaration (--adult comes after the write)
        rep.alerts += flagged
        r = Report()
        manifest = validate_dir(d, r, recompute=True)
        if age_warn.get(d):
            r.warnings.insert(0, age_warn[d])
        if manifest:
            (d / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
            from .selfdesc import write_self_description
            write_self_description(d, manifest)
        personal = [w for w in r.warnings if "personal memory (a user's data)" in w]
        head_only = [w for w in r.warnings if "shows only the head" in w]
        r.warnings = [w for w in r.warnings if w not in personal and w not in head_only]
        if personal:
            r.warnings.append(f"{len(personal)} personal memories (a user's data): extract / export / the builder's build drop them unless asked (--keep-personal); do not share this folder as is")
        if head_only:
            r.warnings.append("the avatar is a head only: the default outfit is undefined (expected for an imported avatar)")
        if a.json:                                  # one JSON document on stdout (hunt CLI-15)
            out_json.append({"folder": str(d), **r.to_dict()})
            worst = max(worst, 1 if r.errors else 0)
            continue
        print(f"COF folder created: {d}")
        worst = max(worst, _print_report(r, a.json))
    if a.json:
        print(json.dumps({"characters": out_json, "import": {"lines": rep.lines, "ignored": [list(x) for x in rep.ignored], "alerts": rep.alerts}},
                         ensure_ascii=False, indent=2))
        return worst
    _print_import_report(rep, a)
    for d in dests:
        try:
            emb = _embodiment_check(json.loads((d / "manifest.json").read_text("utf-8")))
        except (OSError, ValueError):
            emb = None
        if emb:
            print(f"  CHECK  {d.name}: {emb}")
    return worst


def _flagged_hint(a) -> str:
    """How to keep a flagged conversation that is not written — never naming an option the user just used (re-check « final 2 », F-2):
    nothing given → --adult or --age; --age N (under 18) → --adult or an adult age; --adult (a character whose card states its own age
    under 18) → no option to suggest."""
    if getattr(a, "adult", False):
        return ""
    if getattr(a, "age", None):
        return " Use --adult, or an age of 18 or more, to keep them."
    return " Use --adult, or --age with an adult age, to keep them."


def _keep_flagged_from_young(d: Path, drop_unlisted: bool = False, hint: str = " Use --adult, or --age with an adult age, to keep them.") -> list[str]:
    """Hard rule 1 (1.2.3.1): the conversations the import flagged as mentioning sexual content (memories.SEXUAL_MENTION_TAG) are
    taken out of the memory lists of the presets of a minor or of unknown age of folder `d` (edited in place); one line per
    character says how many and how to correct a wrong flag. Used by `cof import` and `cof merge`.
    `drop_unlisted` (`cof import`, review of the r35 merge, C2): a flagged conversation that no preset lists any more — its character
    has no adult preset — is not written at all (node, transcript, the assets only it used), as the builder and the import page do
    (lot 1, review 6 R-A); one line says so and how to keep it."""
    from .memories import load_nodes, preset_memories
    from .ops import flagged_young_line, unlist_flagged_from_young, _drop_memory_variants
    mp = d / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    pairs = unlist_flagged_from_young(m, load_nodes(d, m))
    if not pairs:
        return []
    out = []
    if drop_unlisted:
        listed = {v for p in (m.get("presets") or {}) for v in preset_memories(m, p)}
        gone = sorted({v for _, v in pairs} - listed)
        if gone:
            _drop_memory_variants(d, m, gone)
            out.append(f"{len(gone)} conversation(s) flagged as mentioning sexual content not written: no preset is adult (hard rule 1).{hint}")
            pairs = [(p, v) for p, v in pairs if v not in gone]
    mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return out + (flagged_young_line(m, pairs) if pairs else [])

def _embodiment_check(manifest: dict | None) -> str | None:
    """ED-07: an imported character of unknown origin (tags.ip.original false) whose avatarPermission is not `everyone` is
    refused by the player (hard rule 3, rights of licensed characters: it cannot tell your character from someone else's) —
    said plainly at import."""
    if not manifest:
        return None
    from .model import default_preset_id, effective_permissions
    ip = (manifest.get("tags") or {}).get("ip") or {}
    perm = effective_permissions(manifest, default_preset_id(manifest)).get("avatarPermission") or "onlyAuthor"
    if ip.get("original") is False and perm != "everyone":
        return (f"the COF player will REFUSE to play this character (hard rule 3): it is of unknown origin (tags.ip.original false) and avatarPermission is {perm} — "
                "if it is yours, import it again with --original; otherwise only its rights holder can allow it (avatarPermission everyone)")
    return None


def _origin_check(a) -> str:
    """The first line of the « to check » part of every import report (decision of 13 Nov.: « C'est ma création » must be
    clearly visible)."""
    if getattr(a, "original", False):
        return "origin: your own original creation (--original: tags.ip.original true) — you declared it; you are responsible for it"
    return ("origin: UNKNOWN (tags.ip.original false) — if this character is your own original creation, import it again with --original; "
            "otherwise the rights holder's terms apply and the player will not embody it")


def _person_check(a) -> str | None:
    if not getattr(a, "real", False):
        return None
    if getattr(a, "public_figure", False):
        return ("a real PUBLIC person, declared by you (--public-figure; not verifiable, you are responsible): played and exported "
                "without consent with a warning; generated images, intimate content, nudity and voice still need consent")
    return ("a real NON-PUBLIC person (--real): it can be neither played nor exported without their recorded consent "
            "(scope conversational-persona); a public figure: `cof rights person --public`")


def _remove_written(d: Path, existed: bool) -> None:
    """r31-B F1: what this run wrote goes; a folder that was already there (always EMPTY: the import paths refuse a non-empty one
    up front) stays, empty again — never removed."""
    shutil.rmtree(d, ignore_errors=True)
    if existed:
        d.mkdir(parents=True, exist_ok=True)


def _declare_ageless(a, d: Path, existed: bool = False) -> str | None:
    """`cof import --adult`: the folder was written with age 18 declared; mark it « adult, no specific age » (the 1.2.3 tooling
    convention) — or, on a minor signal (an age under 18 the folder shows, the best-effort text detector), remove what was written
    and return why (the caller stops). `existed`: `d` was an empty folder before the run — emptied, kept (r31-B F1)."""
    if not getattr(a, "adult", False):
        return None
    from .agesignals import AGELESS_KEY
    from .ops import ageless_refusal
    mp = d / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    decl = lambda x: isinstance(x, dict) and x.get("value") == 18 and x.get("unit", "years") == "years" and x.get("basis", "declared") == "declared"
    why = None
    for pid, p in (m.get("presets") or {}).items():
        if isinstance(p, dict) and decl(p.get("age_override")):
            why = why or ageless_refusal(d, m, pid, confirmed=bool(getattr(a, "confirm_adult", False)))
    if why is None:
        why = ageless_refusal(d, m, default_preset_id(m), confirmed=bool(getattr(a, "confirm_adult", False))) if default_preset_id(m) else None
    if why:
        _remove_written(d, existed)
        return f"« adult, no specific age » refused: {why}. Nothing kept."
    if getattr(a, "confirm_adult", False):
        from .ops import ageless_text_signal
        if (q := ageless_text_signal(d, m)):
            print(f"WARN   {(m.get('name') or d.name)}: declared adult by the author despite a minor signal ({q}) — your declaration, your responsibility")
    for p in (m.get("presets") or {}).values():
        if isinstance(p, dict) and decl(p.get("age_override")):
            p["age_override"][AGELESS_KEY] = True
    for e in (m.get("elements") or {}).values():
        for v in ((e or {}).get("variants") or {}).values():
            if isinstance(v, dict) and decl(v.get("age")):
                v["age"][AGELESS_KEY] = True
    for t_ in m.get("preset_tags") or []:                  # the explorer's age facet: « adult (age not stated) », never « 18 »
        if isinstance(t_, dict) and t_.get("facet") == "age" and t_.get("id") == "age-18":
            t_.update(id="adult", label="adult (age not stated)")
    mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return None


def _age_signal_warning(a, age, texts) -> str | None:
    """r31-B R11 (review « règles dures » #13): `cof import --age N` (18 or more) on a card whose text suggests a minor wrote an adult
    without a word. The best-effort detector runs whatever the age; on a signal, a warning — never a block (« permissive, but it
    warns »: the declared age is the author's)."""
    if getattr(a, "adult", False) or not getattr(a, "age", None) or not isinstance(age, (int, float)) or isinstance(age, bool) or age < 18:
        return None
    from .agesignals import signal_line, texts_signals
    sig = texts_signals(texts)
    if not sig:
        return None
    return (f"declared age {age:g} despite a minor signal ({signal_line(sig)}; best-effort detection: an adult who tells of their childhood "
            "or speaks of their child triggers it too) — your declaration, your responsibility")


def _declare_public(a, d: Path) -> None:
    if not getattr(a, "public_figure", False):
        return
    from .ops import set_person_status
    mp = d / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    ids = m.get("identities") if isinstance(m.get("identities"), dict) else {}
    set_person_status(m, "public", None if len(ids) <= 1 else m.get("default_identity"))
    mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")


def _print_import_report(rep, a=None) -> None:
    print("\nimport report")
    for x in rep.lines:
        print(f"  {x}")
    for what, n in rep.ignored:
        print(f"  left out / noted: {what}: {n}")
    print(f"  CHECK  {_origin_check(a)}")
    if (pc := _person_check(a)):
        print(f"  CHECK  {pc}")
    for x in rep.alerts:
        print(f"  CHECK  {x}")
    print("  CHECK  `fictional` and the intellectual property (tags.ip) were not verified; rights left at the conservative defaults "
          "(personal use, no redistribution, no training). The conversations are your personal data: memories `visibility: personal`.")


def _import_charx(a, src: Path, ages: dict):
    from . import platform_import as PI
    from .charx import CharxError, import_charx
    if len(ages) > 1:
        print("ERROR  one character: give --age N", file=sys.stderr); return 2
    age = next(iter(ages.values()), None)
    dest = Path(a.out) if a.out else Path(PI.folder_name(src.stem))
    existed = dest.exists()
    try:
        res = import_charx(src, dest, age=age, basis="apparent" if a.apparent else "declared", no_avatar=a.no_avatar, real=a.real, lang=a.lang,
                           original=a.original)
    except PI.ImportStop as e:
        print(f"STOP   {e}", file=sys.stderr); return e.code
    except CharxError as e:
        print(f"ERROR  {e} — nothing written", file=sys.stderr); return 1
    if (why := _declare_ageless(a, dest, existed)):
        print(f"STOP   {why}", file=sys.stderr); return 2
    _declare_public(a, dest)
    r = Report()
    manifest = validate_dir(dest, r, recompute=True)
    if manifest:
        from .agesignals import manifest_texts
        if (aw := _age_signal_warning(a, age, manifest_texts(dest, manifest))):
            r.warnings.insert(0, aw)
    if manifest:
        (dest / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
        from .selfdesc import write_self_description
        write_self_description(dest, manifest)
    for x in reversed(res["alerts"]):
        r.warnings.insert(0, x)
    if a.json:
        print(json.dumps({"folder": str(dest), **r.to_dict(), "import": res}, ensure_ascii=False, indent=2))
        return 1 if r.errors else 0
    print(f"COF folder created: {dest}")
    rc = _print_report(r, False)
    print("\nimport report")
    for x in res["lines"]:
        print(f"  {x}")
    for x in res["restored"]:
        print(f"  restored: {x}")
    for x in res["not_restored"]:
        print(f"  NOT RESTORED  {x}")
    for x in res["notes"]:
        print(f"  NOTE   {x}")
    print(f"  CHECK  {_origin_check(a)}")
    if (pc := _person_check(a)):
        print(f"  CHECK  {pc}")
    for x in res.get("checks") or []:
        print(f"  CHECK  {x}")
    print("  CHECK  rights: left at the conservative defaults (personal use, no redistribution, no training) — x_cof.json can only restrict them; "
          "`fictional` and tags.ip: " + ("your original work (--original)" if a.original else "unknown origin (original false; --original if the character is yours)") + " — verify them.")
    emb = _embodiment_check(manifest)
    if emb:
        print(f"  CHECK  {emb}")
    return rc


def _import_card(a, src: Path, ages: dict):
    if len(ages) > 1:
        print("ERROR  one character: give --age N", file=sys.stderr); return 2
    age = next(iter(ages.values()), None)
    if src.suffix.lower() == ".png" or src.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n":
        png = src.read_bytes()
        card = read_card_from_png(png)
    else:
        from .safejson import JSONRefused, loads as safe_loads
        try:
            card = safe_loads(src.read_bytes(), src.name)          # BOM, NaN, nesting: a clear error, never a RecursionError (CB-18)
        except JSONRefused as e:
            print(f"ERROR  {e} — nothing written", file=sys.stderr); return 1
        if not isinstance(card, dict):
            print(f"ERROR  {src.name}: not a character card — nothing written", file=sys.stderr); return 1
        png = None
        if "spec" not in card:
            card = {"spec": "chara_card_v2", "spec_version": "2.0", "data": card}
    from .platform_import import ImportStop, _purge_msg_arrays, minor_sexual_stop
    try:                                                          # hard rule 1 before anything is written (1.2.3, matrix)
        nm = str(((card.get("data") if isinstance(card.get("data"), dict) else card) or {}).get("name") or src.stem) if isinstance(card, dict) else src.stem
        minor_sexual_stop(nm, card if isinstance(card, dict) else {}, age, bool(png is not None and a.keep_png))
    except ImportStop as e:
        print(f"STOP   {e}", file=sys.stderr); return e.code
    if getattr(a, "adult", False) and isinstance(card, dict):     # « adult, no specific age »: refused on a minor signal, before anything is written
        from .agesignals import card_texts, signal_line, texts_signals
        d_ = card.get("data") if isinstance(card.get("data"), dict) else card
        st = ((d_.get("extensions") or {}).get("cof") or {}).get("age") if isinstance(d_.get("extensions"), dict) and isinstance((d_.get("extensions") or {}).get("cof"), dict) else None
        sig = texts_signals(card_texts(card))
        if isinstance(st, (int, float)) and not isinstance(st, bool) and st < 18:
            print(f"STOP   « adult, no specific age » refused: the card states an age of {st:g} (data.extensions.cof.age) — an explicit age is required. Nothing written.", file=sys.stderr); return 2
        if sig and not getattr(a, "confirm_adult", False):   # a TEXT signal asks for an explicit confirmation (1.2.3, owner 14 Nov.)
            print(f"STOP   « adult, no specific age » refused without confirmation: the card's text suggests a minor ({signal_line(sig)}; best-effort detection: an adult who tells of their childhood or speaks of their child triggers it too) — "
                  "give an explicit age (--age N), or add --confirm-adult to declare the character adult anyway (your declaration, your responsibility). Nothing written.", file=sys.stderr); return 2
        if sig:
            print(f"WARN   declared adult by the author despite a minor signal ({signal_line(sig)}) — your declaration, your responsibility")
    if png is not None and a.keep_png and age is None:            # P18 (1.2.4): as the platform path — stop, write nothing, say how
        print(f"STOP   {nm}: the avatar needs an age (COF requires one for every face). Give it with --age N (declared), add --apparent "
              "for an apparent age, or import without the avatar: --no-avatar. Nothing written.", file=sys.stderr)
        return 3
    removed = _purge_msg_arrays(card) if isinstance(card, dict) else []   # a conversation never stays in a card, whatever its key (RFC 0006 § 3.1.2)
    dest = Path(a.out) if a.out else Path(src.stem)
    if (why := _output_refusal(dest, [src])):
        print(f"ERROR  {why}", file=sys.stderr); return 1
    with tempfile.TemporaryDirectory(prefix="cof-import-") as td:  # built and checked in a temporary folder: a refusal leaves -o as it was (F1)
        work = Path(td) / "x"
        card_to_cof_dir(card, work, png=png if a.keep_png else None, age=age, fictional=not a.real, language=a.lang or "en", removed=removed,
                        original=a.original)
        if (why := _declare_ageless(a, work)):
            print(f"STOP   {why}", file=sys.stderr); return 2
        _place(work, dest)
    _declare_public(a, dest)
    _refresh_auto_tags(dest)                                      # P19: the folder's tags.auto as `cof pack` will write them
    rep = Report()
    mf = validate_dir(dest, rep, recompute=True)
    if isinstance(card, dict):
        from .agesignals import describing_texts
        if (aw := _age_signal_warning(a, age, describing_texts(card))):   # D15: the one list (agesignals.DESCRIBING)
            rep.warnings.insert(0, aw)
    emb = _embodiment_check(mf)
    if emb:
        rep.warnings.append(emb)
    if removed:
        rep.warnings.insert(0, "embedded chat / avatar not imported: a user's personal data, not part of the character (data.extensions." + ", data.extensions.".join(removed) + ")")
    print(f"COF folder created: {dest}")
    if not a.json:
        print(f"  CHECK  {_origin_check(a)}")
        if (pc := _person_check(a)):
            print(f"  CHECK  {pc}")
    return _print_report(rep, a.json)


def _fname(manifest: dict) -> str:
    """A default output name from the character's name: a plain file name, never a path."""
    return re.sub(r"[^A-Za-z0-9._-]+", "-", str(manifest.get("name") or "character")).strip("-.") or "character"


def cmd_export(a):
    src = Path(a.src)
    if a.out and (why := _output_refusal(Path(a.out), [src])):     # `export x.cof --format card -o x.cof` replaced the .cof (F7)
        print(f"ERROR  not exported: {why}", file=sys.stderr); return 1
    with tempfile.TemporaryDirectory() as td:
        d = src if src.is_dir() else unpack(src, td)
        manifest = json.loads((d / "manifest.json").read_text("utf-8"))
        fmt = a.format
        out = Path(a.out) if a.out else None
        pid = a.preset or default_preset_id(manifest)
        r = resolved(manifest, pid)
        A = asset_index(manifest)
        kp, kd = getattr(a, "keep_personal", False), getattr(a, "keep_dangerous", False)
        ks, ki = getattr(a, "keep_secrets", False), getattr(a, "keep_intimate", False)
        if ki and fmt not in ("png", "card", "charx", "agent", "hermes"):
            print("ERROR  --keep-intimate applies to png, card, charx, agent and hermes", file=sys.stderr); return 2
        if pid not in (manifest.get("presets") or {}):
            print(f"ERROR  no preset {pid!r} in this file", file=sys.stderr); return 1
        # one gate before EVERY format (review 13 Nov., CB-01): the three hard rules — minors, real persons' consent,
        # licensed characters' rights — stop any export, whatever the flags; other validator errors are warnings unless --strict
        from .container import inside_file
        from .convert import charx_image_plan, explicit_block, export_hard_rules, export_warnings, hard_rule_errors, intimate_asset_ids, is_intimate_image
        from .model import preset_owner
        hot = intimate_asset_ids(manifest, d)
        head_id = next((i for i in (first(r, "appearance", "face") or {}).get("images", []) if i in A and A[i].get("subject") == "head" and A[i].get("angle") == "front"), None)
        if not head_id:                                    # as the CHARX icon: the preset's primary image when there is no front head view (CB-25)
            from .model import preset_primary_image
            pi_ = preset_primary_image(manifest, pid)
            head_id = pi_ if pi_ in A and str(A[pi_].get("mediaType", "")).startswith("image/") else None
        owner = {aid: v for v in r.get("appearance", []) for aid in v.get("images") or []}
        head_intimate = bool(head_id) and is_intimate_image(A.get(head_id), owner.get(head_id), hot)
        head_file = inside_file(d, A[head_id].get("path")) if head_id else None
        rep = Report()
        validate_dir(d, rep, recompute=False)
        if rep.errors and getattr(a, "strict", False):        # the 1.2.3 H5-09 behaviour, on request
            for e in rep.errors:
                print(f"ERROR  {e}", file=sys.stderr)
            print(f"not exported (--strict): the file is NOT CONFORMANT ({len(rep.errors)} error(s)) — `cof validate` says why", file=sys.stderr)
            return 1
        # r31 R12 (PNG half): --keep-intimate keeps an intimate image only as explicit memories and the CHARX images
        # (convert.charx_image_plan): with the author's allowSexualUsage and, for a real person, the consent scope `intimate`
        img_why = explicit_block(manifest, pid, True) if ki else ""
        ki_img = ki and not img_why
        if fmt == "png":
            images = bool(head_file) and (ki_img or not head_intimate)
        elif fmt == "charx":
            images = bool(charx_image_plan(d, manifest, pid, ki)["files"])      # likeness-image only when an image is written (CB-26)
        else:
            images = False                                 # card, soul: text; agent, hermes: images only with likeness consent (below)
        hard = hard_rule_errors(rep.errors) + export_hard_rules(manifest, pid, keep_intimate=ki, images=images)
        if hard:                                       # minors, consent, rights: never overridable (« permissive, but it warns » stops here)
            for e in hard:
                print(f"ERROR  {e}", file=sys.stderr)
            print(f"not exported: {len(hard)} hard-rule violation(s) — COF never exports these, whatever the flags", file=sys.stderr)
            return 1
        other = [e for e in rep.errors if e not in hard]
        if other:
            print(f"WARN   the file does not validate ({len(other)} error(s), none a hard rule) — exported anyway; `cof validate` says why, --strict refuses:")
            for e in other[:5]:
                print(f"WARN     {e}")
            if len(other) > 5:
                print(f"WARN     … {len(other) - 5} more")
        from .selection import REFUSED, person_use
        from .model import preset_age
        likeness = person_use(manifest, preset_owner(manifest, pid), "images", age=preset_age(manifest, pid))[0] != REFUSED
        for w in export_warnings(manifest, pid, images=images or (fmt in ("agent", "hermes") and likeness)):
            print(f"WARN   {w}")
        if fmt in ("agent", "hermes") and not likeness:
            print("WARN   a real person whose consent lacks 'likeness-image': no avatar and no memory media in this export (hard rule 2)")
        if fmt in ("png", "card"):
            from .convert import preset_card
            try:
                card, info = preset_card(d, manifest, pid, keep_personal=kp, keep_dangerous=kd, keep_secrets=ks)
            except ValueError as e:
                print(f"ERROR  {e}", file=sys.stderr); return 1
            gone = info["payloads_removed"]                # an old card may still carry a user's chat: it never leaves with an export (hunt H1-12)
            if gone:
                print("WARN   not exported: a user's personal data in the card (data.extensions." + ", data.extensions.".join(gone) + ")")
            _print_card_info(info)
        if fmt == "png":
            head = A[head_id]["path"] if head_id else None
            if head and head_file is None:
                print("WARN   the front head image is not a regular file inside the folder (a symbolic link, or missing): the PNG card carries a grey placeholder")
                head = None
            if head and head_intimate and not ki:
                print("WARN   left out: the front head image (an intimate or nude image) — the PNG card carries a grey placeholder; --keep-intimate uses it")
                head = None
            elif head and head_intimate and not ki_img:
                print(f"WARN   left out: the front head image (an intimate or nude image) — the PNG card carries a grey placeholder; {_INTIMATE_WHY.get(img_why, img_why)}")
                head = None
            elif head and head_intimate:
                print("WARN   included on request: the front head image is an intimate or nude image (--keep-intimate) — share this card knowingly")
            if head and head.lower().endswith(".png"):
                png = head_file.read_bytes()
            else:
                try:
                    png = _placeholder_png(d / head if head else None)
                except ValueError as e:                    # an SVG, a damaged file, no Pillow: the card is still written (ED-06)
                    print(f"WARN   {e} — the PNG card carries a grey placeholder instead of the front head image")
                    png = _placeholder_png(None)
                if not head_id:
                    print("WARN   this preset has no front head image nor primary image: the PNG card carries a grey placeholder")
            out = out or Path(f"{_fname(manifest)}.png")
            out.write_bytes(write_card_to_png(png, card))
        elif fmt == "soul":
            sst: dict = {}
            soul, identity = export_soul(d, pid, keep_personal=kp, keep_dangerous=kd, keep_secrets=ks, stats=sst)      # the --keep-* flags are honoured (CB-29)
            _print_secrets({"psyche_secret_dropped": sst.get("secret", 0), "psyche_secret_kept": sst.get("secret_kept", 0)})
            if sst.get("inappropriate_dropped"):
                print(f"WARN   left out: {sst['inappropriate_dropped']} inappropriate psyche node(s) (a minor or unknown-age preset: never)")
            out = out or Path(".")
            out.mkdir(parents=True, exist_ok=True)
            (out / "SOUL.md").write_text(soul, "utf-8")
            (out / "IDENTITY.md").write_text(identity, "utf-8")
        elif fmt == "agent":
            from .convert import export_agent
            out = out or Path(f"{_fname(manifest)}-agent")
            done = export_agent(d, out, pid, keep_personal=kp, keep_dangerous=kd, keep_secrets=ks, likeness=likeness, keep_intimate=ki)
            _print_agent_withheld(done)
            print(f"skills: {', '.join(done['skills']) or '—'} · memory files: {len(done['memories'])} · memories (nodes): {done.get('memory_nodes', 0)} · psyche (nodes): {done.get('psyche_nodes', 0)} · documents: {len(done['documents'])}")
            if done.get("personal_dropped") or done.get("psyche_personal_dropped"):
                print(f"personal memories not exported: {done.get('personal_dropped', 0)}, personal psyche nodes: {done.get('psyche_personal_dropped', 0)} (--keep-personal exports them)")
            if done.get("dangerous_dropped"):
                print(f"dangerous psyche nodes not exported: {done['dangerous_dropped']} (an agent acts — --keep-dangerous exports them)")
            if done.get("inappropriate_dropped"):
                print(f"WARN   left out: {done['inappropriate_dropped']} inappropriate psyche node(s) (a minor or unknown-age preset: never)")
            _print_secrets(done)
        elif fmt == "hermes":
            from .agents import export_hermes
            out = out or Path(f"{_fname(manifest)}-hermes")
            done = export_hermes(d, out, pid, keep_personal=kp, keep_dangerous=kd, keep_secrets=ks, likeness=likeness, keep_intimate=ki)
            _print_agent_withheld(done)
            print(f"Hermes profile: SOUL.md · memories/MEMORY.md {done['hermes_memory_entries']} entries, {done['hermes_memory_chars']} chars"
                  + (f" ({done['hermes_memory_dropped']} memories left in the .cof: the host caps MEMORY.md)" if done['hermes_memory_dropped'] else "")
                  + f" · skills: {', '.join(done['skills']) or '—'} · psyche (nodes): {done.get('psyche_nodes', 0)}")
            if done.get("personal_dropped") or done.get("psyche_personal_dropped"):
                print(f"personal memories not exported: {done.get('personal_dropped', 0)}, personal psyche nodes: {done.get('psyche_personal_dropped', 0)} (--keep-personal exports them)")
            if done.get("dangerous_dropped"):
                print(f"dangerous psyche nodes not exported: {done['dangerous_dropped']} (an agent acts — --keep-dangerous exports them)")
            if done.get("inappropriate_dropped"):
                print(f"WARN   left out: {done['inappropriate_dropped']} inappropriate psyche node(s) (a minor or unknown-age preset: never)")
            _print_secrets(done)
        elif fmt == "card":
            out = out or Path(f"{_fname(manifest)}.card.json")
            out.write_text(json.dumps(card, ensure_ascii=False, indent=2), "utf-8")
        elif fmt == "charx":
            from .convert import HardRule, export_charx
            out = out or Path(f"{_fname(manifest)}.charx")
            try:
                done = export_charx(d, out, pid, keep_personal=kp, keep_dangerous=kd, source_name=src.name, keep_secrets=ks, keep_intimate=ki)
            except HardRule as e:
                print(f"ERROR  {e}", file=sys.stderr); return 1
            except ValueError as e:
                print(f"ERROR  {e}", file=sys.stderr); return 1
            if done["payloads_removed"]:
                print("WARN   not exported: a user's personal data in the card (data.extensions." + ", data.extensions.".join(done["payloads_removed"]) + ")")
            done["explicit_why"] = img_why          # the flag was given but the rights or a real person's consent keep them out (r31-C)
            _print_card_info(done)
            for n_ in done.get("metadata_notes") or []:
                print(f"WARN   {n_}")
            if done.get("images_linked"):
                print(f"WARN   {_plural(done['images_linked'], 'image')} of the preset not written: a symbolic link (or not a regular file inside the folder) — never read")
            print(f"CHARX: card.json · {done['images']} image(s) · lorebook: {done['memory_entries']} memory entries"
                  + " · not carried: " + ", ".join(done["not_carried"]) + " (x_cof.json)")
        else:
            print(f"unsupported format: {fmt}", file=sys.stderr)
            return 1
    print(f"exported: {out}")
    return 0


_INTIMATE_WHY = {"minor": "a minor preset or one of unknown age: never (hard rule 1)",
                 "rights": "the author's rights: allowSexualUsage is not true — no flag includes it",
                 "consent": "the real person's consent does not cover the scope `intimate` — no flag includes it (hard rule 2)"}


def _print_agent_withheld(done: dict) -> None:
    """What an agent / Hermes export kept back for safety (review 13 Nov.)."""
    if done.get("avatar_withheld") == "intimate":
        print("WARN   avatar not exported: an intimate or nude image (an intimate variant of the file refers to it)")
    _print_lived_young(done)
    n = done.get("explicit_dropped")
    if n:
        why = {"minor": "a minor preset or one of unknown age: never (hard rule 1)",
               "rights": "the author's rights: allowSexualUsage is not true — no flag includes them",
               "consent": "the real person's consent does not cover the scope `intimate` — no flag includes them (hard rule 2)"}.get(done.get("explicit_why"), "--keep-intimate")
        print(f"WARN   left out: {_plural(n, 'explicit memory')} ({why})")
    if done.get("explicit_kept"):
        print(f"WARN   included on request: {_plural(done['explicit_kept'], 'explicit memory')} (their media never) — this export carries them: share it knowingly")


def _print_lived_young(done: dict) -> None:
    """A lived memory of an adult present, listed by a minor or unknown-age preset (files of 1.2.2 list it everywhere): never exported (1.2.3)."""
    n = done.get("lived_young_dropped")
    if n:
        print(f"WARN   left out: {_plural(n, 'lived memory')} lived with an adult preset — this preset is under 18 or of unknown age: never (no flag includes them)")


def _print_secrets(done: dict) -> None:
    """The two warnings about `disclosure: secret` for agent / hermes / soul, worded as the card / png / charx ones (H5-11):
    left out by default (the flag that includes them), or included on request (marked, never revealed)."""
    def part(m: int, p: int) -> str:
        return " and ".join(([_plural(m, "memory")] if m else []) + ([_plural(p, "psyche node")] if p else []))
    m_out, p_out = done.get("secret_dropped", 0), done.get("psyche_secret_dropped", 0)
    if m_out or p_out:
        print(f"WARN   left out: secret {part(m_out, p_out)} (--keep-secrets)")
    m_in, p_in = done.get("secret_kept", 0), done.get("psyche_secret_kept", 0)
    if m_in or p_in:
        print(f"WARN   included on request: secret {part(m_in, p_in)} (marked: the character never reveals them) — this export carries them: share it knowingly")


def _plural(n: int, what: str) -> str:
    return f"{n} {what}" if n == 1 else f"{n} {what[:-1] + 'ies' if what.endswith('y') else what + 's'}"


def _print_card_info(info: dict) -> None:
    """What a card / png / charx export did with the psyche and the memories (H5-09), and the two warnings of « permissive,
    but it warns »: one line for what was left out (and the flag that includes it), one for what was included on request."""
    _print_lived_young(info)
    if info.get("skeleton") == "identity":
        print("NOTE   the preset has no personality and no psyche: a card was built from the character alone — name, summary as description, greeting")
    elif info.get("skeleton"):
        print("NOTE   the preset's personality is free text (or none): a card was built from it — name, description, greeting")
    if info.get("psyche_nodes"):
        print(f"psyche: {len(info['psyche_nodes'])} node(s) rendered into data.personality (« Who she is »), ids in data.extensions.cof.psyche_nodes")
    lo = info.get("psyche_left_out") or {}
    left, forced = [], []
    def part(n_mem: int, n_psy: int, what: str) -> str:
        bits = ([_plural(n_mem, "memory")] if n_mem else []) + ([_plural(n_psy, "psyche node")] if n_psy else [])
        return f"{what} " + " and ".join(bits)
    if info.get("personal_dropped") or lo.get("personal"):
        left.append(part(info.get("personal_dropped", 0), lo.get("personal", 0), "personal") + " (--keep-personal)")
    if lo.get("dangerous"):
        left.append(part(0, lo["dangerous"], "dangerous") + " (--keep-dangerous)")
    if info.get("secret_dropped") or lo.get("secret"):
        left.append(part(info.get("secret_dropped", 0), lo.get("secret", 0), "secret") + " (--keep-secrets)")
    ex_flag = info.get("explicit_dropped", 0) - info.get("explicit_rights", 0)
    if ex_flag or info.get("images_withheld"):
        bits = ([_plural(info["images_withheld"], "intimate or nude image")] if info.get("images_withheld") else []) + \
               ([_plural(ex_flag, "explicit memory")] if ex_flag else [])
        why = info.get("explicit_why")
        left.append(" and ".join(bits) + (" (a minor preset: never)" if info.get("minor") else
                                          f" ({_INTIMATE_WHY[why].replace('includes it', 'includes them')})" if why in ("rights", "consent") else " (--keep-intimate)"))
    if info.get("explicit_rights"):
        left.append(_plural(info["explicit_rights"], "explicit memory") + " (the author's rights: allowSexualUsage is not true — no flag includes them)")
    if lo.get("inappropriate"):
        left.append(_plural(lo["inappropriate"], "inappropriate psyche node") + " (a minor or unknown-age preset: never)")
    if lo.get("contradictions"):
        left.append(_plural(lo["contradictions"], "contradiction") + " that lost a side")
    if left:
        print("WARN   left out: " + "; ".join(left))
    pk = info.get("psyche_kept_on_request") or {}
    ko = info.get("kept_on_request") or {}
    if pk.get("personal") or ko.get("personal_memories"):
        forced.append(part(ko.get("personal_memories", 0), pk.get("personal", 0), "personal") + " (a user's data)")
    if pk.get("dangerous"):
        forced.append(part(0, pk["dangerous"], "dangerous"))
    if pk.get("secret") or ko.get("secret_memories"):
        forced.append(part(ko.get("secret_memories", 0), pk.get("secret", 0), "secret") + " (marked: the character never reveals them)")
    if ko.get("intimate_images") or ko.get("explicit_memories"):
        bits = ([_plural(ko["intimate_images"], "intimate or nude image")] if ko.get("intimate_images") else []) + \
               ([_plural(ko["explicit_memories"], "explicit memory")] if ko.get("explicit_memories") else [])
        forced.append(" and ".join(bits))
    if forced:
        print("WARN   included on request: " + "; ".join(forced) + " — this export carries them: share it knowingly")


def _refuse_hard(rep: Report, out: Path, what: str, as_json: bool) -> bool:
    """A result of `extract` or `merge` that breaks a hard rule (a minor with intimate content or nudity, a real person without a
    valid consent) is refused: those rules are never overridable (1.2.3, tests/test_hard_rule_matrix.py). The result was built in a
    temporary folder (the caller's): nothing is removed here, and the user's `-o` folder was never touched (r31-B F1)."""
    from .convert import hard_rule_errors
    hard = hard_rule_errors(rep.errors)
    if not hard:
        return False
    _print_report(rep, as_json)
    rules = sorted({"hard rule 2 (real persons)" if re.search(r"real (?:non-)?(?:public )?person|consent", e, re.I) else "hard rule 1 (minors)" for e in hard})
    print(f"ERROR  {what} refused — {', '.join(rules)}: the result would break it ({hard[0]}); nothing written"
          + (" (--all-audiences removes intimate content and nudity)" if what == "extract" and any("hard rule 1" in r for r in rules) else ""), file=sys.stderr)
    return True


def _output_refusal(out: Path, inputs) -> str | None:
    """r31-B F1 / F7 / F13: an output that IS one of the inputs (or an existing file where a folder is written) is refused before
    anything is written — a command never writes over, nor removes, what the user gave it."""
    for s_ in inputs:
        try:
            same = Path(s_).exists() and out.exists() and out.resolve() == Path(s_).resolve()
        except OSError:
            same = False
        if same:
            return f"{out}: this is the input ({s_}) — give another output (-o); the input is never written over. Nothing written."
    return None


def _place(work: Path, out: Path) -> None:
    """r31-B F1: the checked result, built in `work` (a temporary folder), goes into place only now: a new `-o` folder is created;
    an existing one receives the files, as before."""
    shutil.copytree(work, out, dirs_exist_ok=True)


def cmd_merge(a):
    out = Path(a.out)
    if (why := _output_refusal(out, a.sources)):
        print(f"ERROR  merge refused: {why}", file=sys.stderr); return 1
    if out.exists() and not out.is_dir():
        print(f"ERROR  merge refused: {out} exists and is not a folder — give another -o. Nothing written.", file=sys.stderr); return 1
    dirs = []
    with tempfile.TemporaryDirectory(prefix="cof-merge-") as td:
        for i, src in enumerate(a.sources):
            p = Path(src)
            if p.is_file():
                d = Path(td) / str(i); unpack(p, d); dirs.append(d)
            else:
                dirs.append(p)
        work = Path(td) / "out"                                   # built and checked here; the user's -o is written only after the checks (F1)
        notes: list[str] = []
        merge_dirs(dirs, work, notes)
        notes += _keep_flagged_from_young(work)                  # hard rule 1 (1.2.3.1): a merged young preset never lists a flagged conversation
        rep = Report(); validate_dir(work, rep, recompute=True)
        if _refuse_hard(rep, work, "merge", a.json):
            return 1
        (work / "manifest.json").write_text(json.dumps(json.loads((work / "manifest.json").read_text("utf-8")) | {}, ensure_ascii=False, indent=2) + "\n", "utf-8")
        _place(work, out)
    print(f"merged into: {a.out}")
    if a.json:
        rep.info["merge_notes"] = notes
    else:
        for line in notes:
            print(f"note: {line}")
    return _print_report(rep, a.json)


def _gists(a) -> dict | None:
    gists = {}
    for g in a.gist:
        if "=" not in g:
            print("ERROR  --gist expects LANG=TEXT (e.g. fr=\"…\")", file=sys.stderr); return None
        k, v = g.split("=", 1); gists[k.strip()] = v.strip()
    return gists


def _add_node(a, what: str, add, verb: str = "added ", mirror: bool = False):
    """The shared write path of `memory add` and `psyche add`: a copy is edited, validated, and only then written back
    (a .cof is repacked, a folder is overwritten); `add(work)` returns the new node id."""
    from .selfdesc import write_self_description
    src = Path(a.src)
    if not src.exists():
        print(f"ERROR  {src}: no such file or folder", file=sys.stderr); return 2
    is_file = src.is_file()
    tmp = tempfile.TemporaryDirectory(prefix="cof-add-")              # a folder is edited through a copy: nothing lands in it unless the result validates
    work = Path(tmp.name) / "x"
    try:
        if is_file:
            unpack(src, work)
        else:
            shutil.copytree(src, work)
        vid = add(work)
        rep = Report()
        manifest = validate_dir(work, rep, recompute=True)
        if rep.errors:
            _print_report(rep, False); print(f"{what} not added: the file would not validate.", file=sys.stderr); return 1
        if manifest:
            (work / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
            write_self_description(work, manifest)
        if is_file:
            out = Path(a.out) if a.out else src
            skipped: list[str] = []
            pack(work, out, skipped=skipped)
            print(f"{verb}{vid} → {out}")
            _print_skipped(skipped)
        else:
            shutil.copytree(work, src, dirs_exist_ok=True)
            if mirror:                                                # what the edit removed leaves the folder too (memory unlist)
                for f in sorted(src.rglob("*"), key=lambda x: -len(x.parts)):
                    if not (work / f.relative_to(src)).exists() and not f.is_symlink():
                        f.rmdir() if f.is_dir() else f.unlink()
            print(f"{verb}{vid} in {src}")
        for w in rep.warnings:
            print(f"WARN   {w}")
        return 0
    except (ValueError, ContainerError) as e:
        print(f"ERROR  {e}", file=sys.stderr); return 2
    finally:
        tmp.cleanup()


def cmd_memory_add(a):
    from .selfdesc import memory_add
    if getattr(a, "from_agent", None):
        if a.gist:
            print("ERROR  --from-agent takes its gists from the agent's notes: no --gist", file=sys.stderr); return 2
        from .agents import import_agent_memories
        folder = Path(a.from_agent)
        if not folder.is_dir():
            print(f"ERROR  {folder}: not a folder", file=sys.stderr); return 2
        added: list[str] = []
        def add_all(work):
            nonlocal added
            where = _lived_where(work, a)
            added = import_agent_memories(work, folder, identity=a.identity, presets=a.preset, source=a.agent_source, lang=a.lang)
            return (", ".join(added) + where) if added else "(nothing new)"
        rc = _add_node(a, "Lived memories", add_all)
        if rc == 0:
            print(f"lived memories added: {len(added)} (personal, origin lived, tagged lived:<host>)")
        return rc
    if not a.gist:
        print("ERROR  --gist LANG=TEXT is required (or --from-agent <folder>)", file=sys.stderr); return 2
    gists = _gists(a)
    if gists is None:
        return 2
    if a.age is not None and not (math.isfinite(a.age) and a.age >= 0):     # the format's age has no upper bound (H32, 1.2.4)
        print("ERROR  --age must be a number of years, 0 or more", file=sys.stderr); return 2
    return _add_node(a, "Memory", lambda work: (lambda where: memory_add(
        work, identity=a.identity, kind=a.kind, gists=gists, label=a.label, age=a.age, date=a.date, approx=a.approx, where=a.where,
        who=a.who, tags=a.tag, personal=a.personal, origin=a.origin, disclosure=a.disclosure, fidelity=a.fidelity, salience=a.salience,
        media=[Path(x) for x in (a.media or [])], presets=a.preset, self_shown=a.self_shown, what=a.what) + where)(
        _lived_where(work, a) if a.origin == "lived" else ""))


def _lived_where(work: Path, a) -> str:
    """Where a lived memory goes (1.2.3: only the preset it was lived in), said in the output; raises on a refused target."""
    from .selfdesc import lived_memory_targets
    m = json.loads((work / "manifest.json").read_text("utf-8"))
    ids = m.get("identities") or {}
    iid = a.identity or m.get("default_identity") or (next(iter(ids)) if ids else None)
    targets, by_default = lived_memory_targets(m, iid, a.preset)
    if not targets:
        return ""
    if by_default:
        return f" (listed in preset {targets[0]}, the character's default preset: a lived memory is listed only where it was lived — --preset <id> to name another)"
    return f" (listed in preset{'s' if len(targets) > 1 else ''} {', '.join(targets)})"


def cmd_rights_person(a):
    """`cof rights person`: declare a character fictional, a real non-public person (consent required) or a real public
    person (declared by the author, consent recommended) — decision of 13 Nov. 2026; written as `public_figure` beside
    `fictional` (docs/IMPLEMENTING.md « Real persons », a 1.2.3 tooling convention)."""
    from .ops import set_person_status
    status = "public" if a.public else "private" if a.private else "fictional"
    def run(work):
        mp = work / "manifest.json"
        m = json.loads(mp.read_text("utf-8"))
        changed = set_person_status(m, status, a.identity)
        mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
        return {"fictional": "fictional", "private": "a real non-public person (consent required)",
                "public": "a real public person, declared by you (consent recommended)"}[status] + f" ({', '.join(changed)})"
    rc = _add_node(a, "Declaration", run, verb="declared ")
    if rc == 0 and status == "public":
        print("NOTE   « public » is your declaration: no tool can verify it and you are responsible for it (SPEC § 9.2). Without consent the "
              "character is played and exported with a warning, as an embodiment (caricature, satire), never as the person's own words; images "
              "generated from their likeness, intimate content, nudity and a synthetic voice still need their consent scopes; a person under 18 "
              "is always treated as non-public.")
    return rc


def cmd_age(a):
    """`cof age --adult | --remove`: declare « adult, no specific age » on presets (decision A of 13 Nov. 2026) — the 1.2.3 tooling
    convention of docs/IMPLEMENTING.md « Ageless adult »: age_override 18, basis declared, with the marker `ageless_adult: true`.
    It lifts only the « unknown age » brake; refused on any minor signal (an age under 18, the best-effort text detector)."""
    from .model import default_preset_id
    from .ops import set_ageless
    said: list[str] = []

    def run(work):
        mp = work / "manifest.json"
        m = json.loads(mp.read_text("utf-8"))
        pids = a.preset or [default_preset_id(m)]
        said.extend(set_ageless(work, m, [p for p in pids if p], a.adult, force_replace=a.replace, confirm_adult=bool(getattr(a, "confirm_adult", False))))
        mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
        return "; ".join(said)
    rc = _add_node(a, "Declaration", run, verb="")
    if rc == 0 and a.adult:
        print("NOTE   « adult, no specific age » is your declaration: 1.2 readers see age 18; the 1.2.3 tools show « adult (age not stated) ». "
              "It never overrides a lower age (a variant, an image's apparent age): the lowest wins. The minor-signal check is best-effort; you remain responsible.")
    return rc


def cmd_memory_unlist(a):
    """`cof memory unlist`: the fix `cof validate` names for a lived memory listed by a young preset (1.2.3)."""
    from .ops import _drop_memory_variants, unlist_lived_from_young, unlist_memory
    if a.lived_young == bool(a.ids):
        print("ERROR  give memory ids with --preset, or --lived-young", file=sys.stderr); return 2
    if a.ids and not a.preset:
        print("ERROR  --preset <id> names the preset to take them out of", file=sys.stderr); return 2
    said: list[str] = []

    def run(work):
        if a.lived_young:
            pairs = unlist_lived_from_young(work)
        else:
            from .memories import preset_memories
            mp = work / "manifest.json"
            m = json.loads(mp.read_text("utf-8"))
            V = ((m.get("elements") or {}).get("memories") or {}).get("variants") or {}
            pairs = []
            for vid in a.ids:
                if vid not in V:
                    raise ValueError(f"unknown memory {vid!r}")
                for pid in a.preset:
                    if unlist_memory(m, vid, pid):
                        pairs.append((pid, vid))
            listed = {v for p in (m.get("presets") or {}) for v in preset_memories(m, p)}
            gone = sorted({v for _, v in pairs} - listed)
            if gone:
                _drop_memory_variants(work, m, gone)
            mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
        said.extend(f"{v} from {p}" for p, v in pairs)
        return "unlisted " + (", ".join(said) or "nothing")
    return _add_node(a, "Unlisting", run, verb="", mirror=True)


def cmd_psyche_add(a):
    from .selfdesc import psyche_add
    gists = _gists(a)
    if gists is None:
        return 2
    for opt, val in (("--since-age", a.since_age), ("--until-age", a.until_age)):
        if val is not None and not (math.isfinite(val) and val >= 0):        # no upper bound, as the format's age (H32, 1.2.4)
            print(f"ERROR  {opt} must be a number of years, 0 or more", file=sys.stderr); return 2
    return _add_node(a, "Psyche node", lambda work: psyche_add(
        work, identity=a.identity, kind=a.kind, gists=gists, label=a.label, strength=a.strength, stability=a.stability, since_age=a.since_age,
        since_date=a.since_date, approx=a.approx, links=a.link, about=a.about, lie=a.lie, tags=a.tag, risk=a.risk, origin=a.origin,
        personal=not a.canon, disclosure=a.disclosure, presets=a.preset, who=a.who, where=a.where, what=a.what,
        aware=a.aware, valence=a.valence, until_age=a.until_age, until_date=a.until_date,
        images=[Path(x) for x in (a.image or [])], self_shown=a.self_shown, image_age=a.age))


def cmd_psyche_propose(a):
    """personality → psyche as a proposal (docs/psyche-propose.md): the bundle, a proposal from the gateway / a file /
    the rules / the zodiac table, validated against the contract, printed as a table; written only with --apply --accept."""
    from . import propose as P
    src = Path(a.src)
    if not src.exists():
        print(f"ERROR  {src}: no such file or folder", file=sys.stderr); return 2
    if a.apply and not a.accept:
        print("ERROR  --apply writes nothing without --accept <id,id> or --accept all", file=sys.stderr); return 2
    langs = [x.strip() for x in (a.lang or "").split(",") if x.strip()] or None
    with tempfile.TemporaryDirectory(prefix="cof-propose-") as td:
        d = src if src.is_dir() else unpack(src, td)
        manifest = json.loads((d / "manifest.json").read_text("utf-8"))
        bundle = P.build_bundle(d, manifest, a.preset, a.identity, langs, keep_personal=getattr(a, "keep_personal", False))
        n_personal = bundle.pop("personal_left_out", 0)
        if n_personal:
            print(f"personal memories / psyche nodes left out of the bundle: {n_personal} (--keep-personal sends them)")
        iid = bundle["character"]["id"]
        if a.bundle_out:
            Path(a.bundle_out).write_text(json.dumps({"system": P.SYSTEM_PROMPT, "prompt": P.PROMPT, "bundle": bundle}, ensure_ascii=False, indent=2) + "\n", "utf-8")
            print(f"bundle and prompt written: {a.bundle_out} (give them to any model; save its answer and come back with --from-file)")
        parts = []
        if a.from_file:
            parts.append(P.parse_answer(json.loads(Path(a.from_file).read_text("utf-8"))))
        if a.rules:
            parts.append(P.rules_proposal(d, manifest, iid, bundle["languages"]))
        if a.zodiac:
            parts.append(P.zodiac_proposal(a.zodiac, bundle["languages"]))
        if a.mbti:
            parts.append(P.mbti_proposal(a.mbti, bundle["languages"]))
        if a.enneagram:
            parts.append(P.enneagram_proposal(a.enneagram, bundle["languages"]))
        if a.big_five:
            from . import profiles as PR
            if a.big_five == "annex":                           # a bare --big-five reads the preset's psyche.json › traits annex
                sc = PR.annex_scores(d, manifest, bundle.get("preset"))
                if not sc:
                    print("ERROR  --big-five without scores reads the personality's psyche.json › traits › big5 annex, and this file has none", file=sys.stderr); return 2
                parts.append(P.big_five_proposal(sc, bundle["languages"], where="from the file's psyche.json annex, 0–1 mapped to 0–100"))
            else:
                parts.append(P.big_five_proposal(PR.parse_big_five(a.big_five), bundle["languages"]))
        if a.provider:
            if a.provider != "openai-compatible":
                print(f"ERROR  unknown provider {a.provider!r} (openai-compatible)", file=sys.stderr); return 2
            if not a.base_url or not a.model:
                print("ERROR  --provider needs --base-url and --model (the key comes from the environment: COF_AI_KEY)", file=sys.stderr); return 2
            print(f"asking {a.model} at {a.base_url}…", file=sys.stderr)
            try:
                parts.append(P.call_gateway(a.base_url, a.model, bundle, P.key_from_env()))
            except Exception as e:                              # a network or a parse failure: nothing to review
                print(f"ERROR  the gateway did not answer with a proposal: {e}", file=sys.stderr); return 1
        if not parts:
            if a.bundle_out:
                return 0
            print("ERROR  no proposal: give --from-file <proposal.json>, --rules, --zodiac <sign>, --mbti <type>, --enneagram <n>, --big-five [O=80,…], or --provider openai-compatible --base-url … --model … (or --bundle-out to take the bundle to a model yourself)", file=sys.stderr); return 2
        proposal = P.normalize(P.merge(*[P.normalize(p) for p in parts]))
        errors, notes = P.validate(proposal, bundle)
        if errors:
            for e in errors:
                print(f"ERROR  {e}")
            print(f"proposal refused: {len(errors)} contract error(s) (docs/psyche-propose.md).", file=sys.stderr)
            return 1
        print(P.table(proposal, bundle, notes, a.accept if a.apply else None))
        if a.out and (why := _output_refusal(Path(a.out), [a.src])):  # F7: the proposal never replaces the file it was made for
            print(f"ERROR  {why}", file=sys.stderr); return 1
        if a.out:
            Path(a.out).write_text(json.dumps(proposal, ensure_ascii=False, indent=2) + "\n", "utf-8")
            print(f"proposal written: {a.out}")
        if not a.apply:
            return 0
    class _A:                                                   # the shared atomic write path: a copy edited, validated, then written back
        pass
    aa = _A(); aa.src = a.src; aa.out = a.out_cof
    def add(work):
        written, wnotes = P.apply(work, proposal, a.accept, iid, bundle)
        for n in wnotes:
            print(f"NOTE   {n}")
        return ", ".join(written)
    return _add_node(aa, "Psyche nodes", add)


def cmd_psyche_text(a):
    """The inverse: nodes → the « Who she is » text (SOUL.md's section, RFC 0004 § 3 quinquies), printed or appended to
    the card's personality field (never replacing it)."""
    from .psyche import load_nodes, soul_section
    src = Path(a.src)
    if not src.exists():
        print(f"ERROR  {src}: no such file or folder", file=sys.stderr); return 2
    with tempfile.TemporaryDirectory(prefix="cof-text-") as td:
        d = src if src.is_dir() else unpack(src, td)
        manifest = json.loads((d / "manifest.json").read_text("utf-8"))
        pid = a.preset or default_preset_id(manifest)
        from .convert import export_hard_rules
        hard = [h for h in export_hard_rules(manifest, pid, images=False) if not h.startswith("hard rule 1")]
        if hard:                                                  # the text plays the person / rewrites the character (1.2.3, matrix)
            for h in hard:
                print(f"ERROR  {h}", file=sys.stderr)
            return 3
        from .convert import export_warnings
        for w in export_warnings(manifest, pid):
            print(f"WARN   {w}", file=sys.stderr)
        from .memories import load_nodes as load_memories
        text, stats = soul_section(manifest, load_nodes(d, manifest), pid, keep_personal=a.keep_personal, keep_dangerous=a.keep_dangerous, memory_nodes=load_memories(d, manifest), keep_secrets=getattr(a, "keep_secrets", False))
    if stats.get("secret"):
        print(f"WARN   left out: {_plural(stats['secret'], 'secret psyche node')} (--keep-secrets)", file=sys.stderr)
    if stats.get("secret_kept"):
        print(f"WARN   included on request: {_plural(stats['secret_kept'], 'secret psyche node')} (in « What she never tells »: the character never reveals them) — this text carries them: share it knowingly", file=sys.stderr)
    if not text:
        print("no psyche node to render for this preset", file=sys.stderr); return 1
    if a.out and (why := _output_refusal(Path(a.out), [src])):     # F7: the text never replaces the file it was read from
        print(f"ERROR  {why}", file=sys.stderr); return 1
    if a.out:
        Path(a.out).write_text(text, "utf-8"); print(f"written: {a.out} ({stats['rendered']} node(s))")
    elif not a.into_card:
        print(text, end="")
    if not a.into_card:
        return 0
    class _A:
        pass
    aa = _A(); aa.src = a.src; aa.out = a.out_cof
    def add(work):
        from .model import first, resolved
        m = json.loads((work / "manifest.json").read_text("utf-8"))
        p = first(resolved(m, pid), "personality") or {}
        if not p.get("card"):
            raise ValueError("--into-card needs a preset whose personality is a card (card.json)")
        cp = work / p["card"]; card = json.loads(cp.read_text("utf-8"))
        data = card.setdefault("data", {})
        data["personality"] = (str(data.get("personality") or "").rstrip() + "\n\n" + text.strip()).strip() + "\n"
        cp.write_text(json.dumps(card, ensure_ascii=False, indent=2) + "\n", "utf-8")
        return f"the « Who she is » text to {p['card']} › personality"
    return _add_node(aa, "Psyche text", add)


def cmd_select(a):
    """What a host would inject for one moment (docs/IMPLEMENTING.md § 7 quater): the preset's memories and psyche nodes,
    filtered, scored and picked under a budget; the rendered text, or every score with --json."""
    from datetime import date
    from .selection import render, select
    if not a.src and a.focus and Path(a.focus[-1]).exists():     # `--focus a b clara.cof`: the file was read as a focus id (CB-30)
        a.src = a.focus.pop()
    if not a.src:
        print("ERROR  give the .cof file or folder (put --focus after it: cof select clara.cof --focus tag:x user)", file=sys.stderr); return 2
    src = Path(a.src)
    if not src.exists():
        print(f"ERROR  {src}: no such file or folder", file=sys.stderr); return 2
    b = str(a.budget).strip().lower()
    m_ = re.fullmatch(r"(\d+)\s*(t|tok|tokens)?", b)
    if not m_:
        print("ERROR  --budget: a number of items (12) or of tokens (600t)", file=sys.stderr); return 2
    budget, unit = int(m_.group(1)), ("tokens" if m_.group(2) else "items")
    with tempfile.TemporaryDirectory(prefix="cof-select-") as td:
        d = src if src.is_dir() else unpack(src, td)
        manifest = json.loads((d / "manifest.json").read_text("utf-8"))
        try:
            res = select(d, manifest, a.preset, context=a.context or "", focus=a.focus or [], now=a.now, budget=budget, budget_unit=unit,
                         temperature=a.temperature, seed=a.seed, personal=a.personal, keep_secrets=a.keep_secrets,
                         host_acts=not a.keep_dangerous, allow_explicit=a.allow_explicit, period_cap=a.period_cap, unknown_age_minor=a.unknown_age_minor,
                         today=date.today().isoformat())
        except ValueError as e:                                   # --now, --temperature, an unknown preset (CB-20, CB-24)
            print(f"ERROR  {e}", file=sys.stderr); return 1
        text = render(d, manifest, res)
    for w in res["warnings"]:
        print(f"WARN   {w}", file=sys.stderr)
    if a.json:
        print(json.dumps({**res, "text": text}, ensure_ascii=False, indent=2))
        return 0
    if not text:
        print("nothing to inject for this preset and context", file=sys.stderr); return 1
    print(text, end="")
    return 0


def _refresh_auto_tags(dst: Path) -> None:
    """tags.auto recomputed on the written folder: an extraction and its purges may have removed what a tag said
    (`has-memories` after the personal memories left, `has-psyche`, an age bucket of a preset not kept…)."""
    from .validate import auto_tags
    mp = dst / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    auto = auto_tags(m)
    if (m.get("tags") or {}).get("auto") != auto:
        m.setdefault("tags", {})["auto"] = auto
        mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")


def _psyche_left_out(src: Path, out: Path) -> tuple[list[str], list[str]] | None:
    """H24: the psyche nodes of `src` that the extraction into `out` did not carry — those no kept preset holds (applied, offered
    or the parent of one), and the contradictions a kept preset held that lost a side (RFC 0004 § 3 sexies). None when none."""
    from .model import resolve_preset_alternatives, resolve_preset_slots, variants_of
    try:
        m = json.loads((src / "manifest.json").read_text("utf-8"))
        o = json.loads((out / "manifest.json").read_text("utf-8"))
    except (OSError, ValueError):
        return None
    V = variants_of(m, "psyche")
    kept = set(variants_of(o, "psyche"))
    held: set[str] = set()
    for pid in (o.get("presets") or {}):
        if pid not in (m.get("presets") or {}):
            continue
        for vid in resolve_preset_slots(m, pid).get("psyche", []) + resolve_preset_alternatives(m, pid).get("psyche", []):
            cur = vid
            while cur and cur not in held:
                held.add(cur); cur = (V.get(cur) or {}).get("derives_from")
    gone = [v for v in V if v not in kept]
    if not gone:
        return None
    return [v for v in gone if v not in held], [v for v in gone if v in held]


def cmd_extract(a):
    src = Path(a.src)
    final = Path(a.out)
    if (why := _output_refusal(final, [src])):
        print(f"ERROR  extract refused: {why}", file=sys.stderr); return 1
    if final.exists() and not final.is_dir():
        print(f"ERROR  extract refused: {final} exists and is not a folder — give another -o. Nothing written.", file=sys.stderr); return 1
    with tempfile.TemporaryDirectory() as td:
        d = src if src.is_dir() else unpack(src, Path(td) / "in")
        out = Path(td) / "out"                                   # built and checked here; the user's -o is written only after the checks (F1)
        notes: list[str] = []
        if a.tag:
            extract_tag(d, out, a.tag)
        elif getattr(a, "identity", None):
            from .ops import extract_identity
            extract_identity(d, out, a.identity, notes)
        else:
            extract_preset(d, out, a.preset)
        psy_gone = _psyche_left_out(d, out)                      # H24 (1.2.4): said, never silent; what is removed is unchanged
        if psy_gone:
            held, lost = psy_gone
            n = len(held) + len(lost)
            print(f"NOTE   psyche nodes not carried: {n} — " + "; ".join(([f"{len(held)} held by no kept preset"] if held else [])
                  + ([_plural(len(lost), "contradiction") + " that lost a side"] if lost else []))
                  + ("" if getattr(a, "verbose", False) else " (--verbose lists them)"))
            if getattr(a, "verbose", False):
                print("NOTE     " + ", ".join(held + lost))
        for n in notes:
            print(f"WARN   {n}")
        from .ops import strip_card_payloads_dir, unlist_lived_from_young
        for n in strip_card_payloads_dir(out):
            print(f"WARN   {n}")
        from .ops import unlist_explicit_from_minors
        gone = unlist_explicit_from_minors(out)           # hard rule 1, whatever the flags (1.2.3, matrix)
        if gone:
            print("WARN   hard rule 1: explicit memories unlisted from a preset under 18 or of unknown age: "
                  + ", ".join(f"{v} from {p}" for p, v in gone) + " (never: no flag keeps them)")
        from .ops import unlist_flagged_from_young_dir
        fl = unlist_flagged_from_young_dir(out)           # hard rule 1, whatever the flags (1.2.3.1)
        for line in fl:
            print(f"WARN   hard rule 1: {line}")
        young = unlist_lived_from_young(out)              # hard rule 1, whatever the flags (1.2.3)
        if young:
            print("WARN   lived memories lived with an adult preset, unlisted from a preset under 18 or of unknown age: "
                  + ", ".join(f"{v} from {p}" for p, v in young) + " (never: no flag keeps them)")
        if not getattr(a, "keep_personal", False):           # RFC 0002 § 5.7: personal memories never travel unasked; RFC 0004 § 3 ter: personal psyche nodes likewise
            from .ops import drop_personal_memories
            from .psyche import drop_personal_nodes
            dropped = drop_personal_memories(out)
            if dropped:
                print(f"personal memories dropped: {', '.join(dropped)} (--keep-personal keeps them)")
            dropped = drop_personal_nodes(out)
            if dropped:
                print(f"personal psyche nodes dropped: {', '.join(dropped)} (--keep-personal keeps them)")
        if getattr(a, "no_intimate", False):
            from .ops import strip_intimate
            gone = strip_intimate(out)
            print(f"--all-audiences: removed {', '.join(gone) or 'nothing'} (an explicit memory without media goes whole, one with media keeps its text); allowSexualUsage set to false; nudity and sexual dropped from tags.content")
        if getattr(a, "no_risk", False):                      # RFC 0004 § 3 septies: the risk purge, separate from the all-audiences one
            from .psyche import strip_risk
            gone = strip_risk(out)
            print(f"--no-risk: psyche nodes removed: {', '.join(gone) or 'none'} (inappropriate and dangerous, with the contradictions that lost a side); tags.content updated")
        _refresh_auto_tags(out)
        rep = Report(); validate_dir(out, rep, recompute=True)
        if psy_gone:
            rep.info["psyche_left_out"] = {"held_by_no_kept_preset": psy_gone[0], "contradictions_that_lost_a_side": psy_gone[1]}
        if _refuse_hard(rep, out, "extract", a.json):
            return 1
        _place(out, final)
    what = 'tags ' + '+'.join(a.tag) if a.tag else ('character ' + a.identity if getattr(a, "identity", None) else 'preset ' + a.preset)
    print(f"{what} extracted to: {a.out}")
    return _print_report(rep, a.json)


def cmd_migrate(a):
    m = migrate_any(Path(a.dir))
    if getattr(a, "psyche", False):                           # RFC 0004 § 3 quater: the 1.0 lists become nodes, the lists stay
        from .migrate import migrate_psyche
        r = migrate_psyche(Path(a.dir)); m = r["manifest"]
        print(f"psyche: {len(r['written'])} node(s) written" + (f" ({', '.join(r['written'])})" if r["written"] else "") + (f", {r['skipped']} already present" if r["skipped"] else ""))
        for who, n in r["untouched"].items():
            print(f"psyche of {who or 'the character'} already has nodes: {n} list entr{'y' if n == 1 else 'ies'} with no node of the same text left as they are (add them with `cof psyche add` if they belong)")
    rep = Report()
    validate_dir(Path(a.dir), rep, recompute=True)
    Path(a.dir, "manifest.json").write_text(json.dumps(m | {k: v for k, v in json.loads(Path(a.dir, "manifest.json").read_text("utf-8")).items()}, ensure_ascii=False, indent=2) + "\n", "utf-8")
    print(f"migrated to v{m.get('cof')}: {a.dir}")
    return _print_report(rep, a.json)


def _placeholder_png(image_path: Path | None) -> bytes:
    """1024² PNG of the preset's front head image, else its primary image (Pillow converts JPEG / WebP); without an image,
    a flat grey placeholder. The image is fitted in the square, centred on white, never stretched — as the builder's
    PNG card does (a full-body primary image keeps its proportions). An image that cannot be converted is an error,
    never a silent grey square: Pillow is the `png` extra (`pip install "cof-cli[png]"`)."""
    import io
    try:
        from PIL import Image
    except ImportError:
        Image = None
    if image_path and image_path.is_file():
        if Image is None:
            raise ValueError(f"converting {image_path.name} to PNG needs Pillow — pip install \"cof-cli[png]\" (or give the preset a PNG front head image)")
        try:
            src = Image.open(image_path).convert("RGB")
            k = min(1024 / src.width, 1024 / src.height)
            w, h = max(1, min(1024, round(src.width * k))), max(1, min(1024, round(src.height * k)))
            im = Image.new("RGB", (1024, 1024), (255, 255, 255))
            im.paste(src.resize((w, h)), ((1024 - w) // 2, (1024 - h) // 2))
        except Exception as e:
            raise ValueError(f"{image_path.name} cannot be read as an image ({e})") from e
        buf = io.BytesIO(); im.save(buf, "PNG")
        return buf.getvalue()
    if Image is not None:
        buf = io.BytesIO(); Image.new("RGB", (1024, 1024), (64, 64, 72)).save(buf, "PNG")
        return buf.getvalue()
    import zlib, struct
    from .convert import png_build
    w = h = 64
    raw = b"".join(b"\x00" + bytes([64, 64, 72]) * w for _ in range(h))
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    return png_build([(b"IHDR", ihdr), (b"IDAT", zlib.compress(raw)), (b"IEND", b"")])


def main(argv=None) -> int:
    for stream in (sys.stdout, sys.stderr):      # Windows consoles default to cp1252: never crash on « — ✔ é »
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    ap = build_parser()
    a = ap.parse_args(argv)
    try:
        return a.fn(a)
    except (ContainerError, ValueError) as e:                    # ValueError covers JSONDecodeError
        print(f"ERROR  {e}", file=sys.stderr)
        return 1
    except zipfile.BadZipFile as e:
        print(f"ERROR  not a .cof archive: {e}", file=sys.stderr)
        return 1
    except OSError as e:
        print(f"ERROR  {e.strerror or e}: {e.filename or ''}".rstrip(": "), file=sys.stderr)
        return 1
    except (TypeError, AttributeError, KeyError) as e:           # two regressions vs 1.2.2 (review 18 Nov., F11): a mistyped field read by the model
        if a.fn not in (cmd_export, cmd_psyche_text):
            raise
        print(f"ERROR  {'export' if a.fn is cmd_export else 'psyche text'}: the file is not conformant (a field of an unexpected type: {type(e).__name__}) — `cof validate` says why", file=sys.stderr)
        return 1


def build_parser() -> argparse.ArgumentParser:
    """The `cof` argument parser (tests enumerate its subcommands and export formats: tests/test_hard_rule_matrix.py)."""
    ap = argparse.ArgumentParser(prog="cof", description="COF — Character Open File tooling")
    ap.add_argument("--version", action="version", version=f"cof-cli {__version__}")
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("validate", help="validate a .cof or a character folder"); s.add_argument("path"); s.add_argument("--json", action="store_true"); s.set_defaults(fn=cmd_validate)
    s = sub.add_parser("pack", help="folder → .cof (recomputes hashes and completeness)"); s.add_argument("dir"); s.add_argument("-o", "--out"); s.add_argument("--force", action="store_true"); s.add_argument("--json", action="store_true"); s.set_defaults(fn=cmd_pack)
    s = sub.add_parser("memory", help="memories: `memory add` appends a lived memory to a .cof or a folder (RFC 0002, the write path of COF.md)")
    ms = s.add_subparsers(dest="mcmd", required=True)
    ma = ms.add_parser("add", help="append one memory node"); ma.add_argument("src", help=".cof file or character folder")
    ma.add_argument("--identity", help="character id (default: the file's default character)"); ma.add_argument("--kind", choices=["moment", "period"], default="moment")
    ma.add_argument("--gist", action="append", metavar="LANG=TEXT", help="the memory in one paragraph; repeat per language")
    ma.add_argument("--from-agent", metavar="FOLDER", help="instead of --gist: what an agent lived, read from an OpenClaw workspace (memory/YYYY-MM-DD.md, lines written as AGENTS.md asks) or a Hermes profile (memories/MEMORY.md, § entries); each note becomes a lived, personal memory dated by its file, tagged lived:<host>; already-imported notes are skipped")
    ma.add_argument("--agent-source", choices=["openclaw", "hermes"], help="with --from-agent: read only that host's notes")
    ma.add_argument("--lang", help="with --from-agent: the language the agent wrote in (default: the personality's language)")
    ma.add_argument("--label"); ma.add_argument("--age", type=float); ma.add_argument("--date", help="YYYY, YYYY-MM or YYYY-MM-DD"); ma.add_argument("--approx", action="store_true")
    ma.add_argument("--where"); ma.add_argument("--who", action="append", metavar="LABEL[|shown][|AGE][|real]", help="a person: label, then optional words 'shown' (appears in a media), their age, 'real' (a real person who is not a character of the file); repeat");
    ma.add_argument("--what", action="append", metavar="LABEL[|item=REF][|shown]", help="an object (1.2, RFC 0005): its name and/or item=<category>/<id> (an accessory of the character, e.g. item=appearance/x1), 'shown' if it appears in a media; repeat")
    ma.add_argument("--self-shown", action="store_true", help="the character appears in the media (requires --age: the minor rules read it)"); ma.add_argument("--tag", action="append")
    ma.add_argument("--personal", action="store_true", help="visibility: personal (one user's data) instead of canon"); ma.add_argument("--origin", choices=["lived", "authored"], default="lived")
    ma.add_argument("--disclosure", choices=["open", "guarded", "secret"], default="open"); ma.add_argument("--fidelity", choices=["vivid", "clear", "faded", "fragment"], default="clear"); ma.add_argument("--salience", type=int)
    ma.add_argument("--media", action="append", help="image / audio / video / short text file; repeat"); ma.add_argument("--preset", action="append", help="preset(s) that may recall it (default: the character's presets)")
    ma.add_argument("-o", "--out", help="output .cof (default: in place)"); ma.set_defaults(fn=cmd_memory_add)
    mu = ms.add_parser("unlist", help="take memories out of a preset's list (the node stays for the other presets; removed whole when no preset lists it any more); --lived-young: every lived memory of an adult present that a preset under 18 or of unknown age lists (what `cof validate` warns about)")
    mu.add_argument("src", help=".cof file or character folder"); mu.add_argument("ids", nargs="*", metavar="ID", help="memory ids (with --preset)")
    mu.add_argument("--preset", action="append", help="the preset(s) to take them out of; repeat"); mu.add_argument("--lived-young", action="store_true", help="instead of ids: every lived memory a young preset must never see")
    mu.add_argument("-o", "--out", help="output .cof (default: in place)"); mu.set_defaults(fn=cmd_memory_unlist)
    s = sub.add_parser("rights", help="rights: `rights person` declares a character fictional, a real non-public person or a real public person (1.2.3)")
    rs = s.add_subparsers(dest="rcmd", required=True)
    rp = rs.add_parser("person", help="the « Fictif ? » answer: --fictional, --private (a real non-public person: consent required to play or export it) or --public (a real public person you declare: played and exported without consent with a warning; generated images, intimate content, nudity and voice still need consent)")
    rp.add_argument("src", help=".cof file or character folder"); g = rp.add_mutually_exclusive_group(required=True)
    g.add_argument("--fictional", action="store_true"); g.add_argument("--private", action="store_true"); g.add_argument("--public", action="store_true")
    rp.add_argument("--identity", help="the character, in a file with several"); rp.add_argument("-o", "--out", help="output .cof (default: in place)")
    rp.set_defaults(fn=cmd_rights_person)
    s = sub.add_parser("age", help="« adult, no specific age » (1.2.3): --adult declares it on the default preset (or --preset ID, repeatable), --remove takes it away; refused when a minor signal exists (an age under 18, the card's text)")
    s.add_argument("src", help=".cof file or character folder"); g = s.add_mutually_exclusive_group(required=True)
    g.add_argument("--adult", action="store_true", help="declare « adult, no specific age » (written as age_override 18, basis declared, ageless_adult: true)")
    g.add_argument("--remove", action="store_true", help="remove the declaration (the age becomes unknown again)")
    s.add_argument("--preset", action="append", help="the preset (repeatable; default: the default preset)")
    s.add_argument("--replace", action="store_true", help="with --adult: replace a stated age of 18 or more")
    s.add_argument("--confirm-adult", action="store_true", help="with --adult: proceed despite a TEXT minor signal (best-effort detector) — your declaration, a warning is printed; a structured age under 18 still refuses")
    s.add_argument("-o", "--out", help="output .cof (default: in place)"); s.set_defaults(fn=cmd_age)
    s = sub.add_parser("psyche", help="psyche (RFC 0004): `psyche add` appends a lived node (the write path of COF.md); `psyche propose` turns a personality into candidate nodes to review; `psyche text` renders the nodes as text")
    ps_ = s.add_subparsers(dest="pcmd", required=True)
    pa = ps_.add_parser("add", help="append one psyche node"); pa.add_argument("src", help=".cof file or character folder")
    pa.add_argument("--identity", help="character id (default: the file's default character)")
    pa.add_argument("--kind", choices=["value", "belief", "want", "need", "fear", "wound", "stance", "taste", "habit", "contradiction", "rule"], required=True)
    pa.add_argument("--gist", action="append", required=True, metavar="LANG=TEXT", help="the node in one or two sentences; repeat per language")
    pa.add_argument("--label"); pa.add_argument("--strength", type=int, help="0–100 (default 50)"); pa.add_argument("--stability", choices=["core", "settled", "shifting", "fragile"], help="default settled")
    pa.add_argument("--since-age", type=float, help="age (years) when it appeared"); pa.add_argument("--since-date", help="YYYY, YYYY-MM or YYYY-MM-DD")
    pa.add_argument("--until-age", "--until", dest="until_age", type=float, metavar="AGE", help="age (years) when the character stopped holding it (RFC 0004 § 3 nonies)"); pa.add_argument("--until-date", help="YYYY, YYYY-MM or YYYY-MM-DD")
    pa.add_argument("--approx", action="store_true", help="the ages and dates given (since, until) are approximate")
    pa.add_argument("--aware", choices=["yes", "partly", "no"], help="whether the character knows this about itself (default yes; no = acted on, never stated)")
    pa.add_argument("--valence", type=int, metavar="N", help="stance or taste only: -100 (hostile / hates) … +100 (warm / loves) — not the strength")
    pa.add_argument("--link", action="append", metavar="TYPE=REF", help="because=memories/ev3, about=psyche/bel1, supports=psyche/val1, conflicts=psyche/bel3 (memories and psyche nodes; a person goes in --who); repeat")
    pa.add_argument("--who", action="append", metavar="LABEL[|identity=ID][|real][|shown][|AGE]", help="a person the node is tied to (RFC 0005): a name and/or identity=<cast id>, 'real' for a real person who is not a character of the file, 'shown' (and their age) when an --image shows them; repeat")
    pa.add_argument("--where", action="append", metavar="LABEL[|environment=REF]", help="a place the node is tied to: a name and/or environment=<category>/<id> (an environment of the character); repeat")
    pa.add_argument("--what", action="append", metavar="LABEL[|item=REF]", help="an object the node is tied to: a name and/or item=<category>/<id> (an accessory of the character); repeat")
    pa.add_argument("--image", action="append", metavar="FILE", help="an illustration of the node (RFC 0004 § 3 decies): an image file, repeat; the first replaces the kind's icon, more than 3 make it a memory")
    pa.add_argument("--self-shown", action="store_true", help="an image shows the character (requires --age: the minor rules read it)"); pa.add_argument("--age", type=float, help="the character's age in the image (with --self-shown); it enters the preset's lowest age")
    pa.add_argument("--about", metavar="SUBJECT", help="stance only: user | identity=<id> | node=<category>/<id> | a free label")
    pa.add_argument("--lie", action="store_true", help="belief only: false_but_held (the character holds it, the author says it is false)")
    pa.add_argument("--tag", action="append"); pa.add_argument("--risk", choices=["none", "inappropriate", "dangerous"], default="none", help="declared risk (tags.content follows)")
    pa.add_argument("--origin", choices=["lived", "authored"], default="lived"); pa.add_argument("--canon", action="store_true", help="visibility: canon (default personal: one user's data, as a lived memory)")
    pa.add_argument("--personal", action="store_true", help="visibility: personal (the default; kept for symmetry with memory add)")
    pa.add_argument("--disclosure", choices=["open", "guarded", "secret"], default="open"); pa.add_argument("--preset", action="append", help="preset(s) that hold it (default: the character's presets)")
    pa.add_argument("-o", "--out", help="output .cof (default: in place)"); pa.set_defaults(fn=cmd_psyche_add)
    pp = ps_.add_parser("propose", help="personality → psyche: candidate nodes from a model, the 1.0 lists, a zodiac sign, a Myers-Briggs type, an Enneagram type or Big Five scores, reviewed in a table, written only for the ids you accept (docs/psyche-propose.md)")
    pp.add_argument("--keep-personal", action="store_true", help="also put `visibility: personal` memories and psyche nodes (a user's data) in the bundle sent to a model (left out by default)")
    pp.add_argument("src", help=".cof file or character folder"); pp.add_argument("--preset", help="the preset whose personality and language are read (default: the character's)"); pp.add_argument("--identity", help="character id in a cast (default: the file's default character)")
    pp.add_argument("--lang", help="languages a gist must come in, comma-separated (default: the preset's, then the file's)")
    pp.add_argument("--provider", choices=["openai-compatible"], help="ask a model through an OpenAI-compatible gateway (key from the environment: COF_AI_KEY, never an argument)")
    pp.add_argument("--base-url", help="the gateway's base URL (https://api.openai.com/v1, http://localhost:11434/v1…)"); pp.add_argument("--model", help="the model name")
    pp.add_argument("--from-file", help="a proposal JSON produced elsewhere (a model's answer, the builder's export, a file saved with --out)")
    pp.add_argument("--rules", action="store_true", help="the rule-based conversion of the 1.0 lists (goals, fears, values, behaviours), as a proposal")
    pp.add_argument("--zodiac", metavar="SIGN", help="a handful of value / taste / habit candidates typical of a sun sign (aries … pisces, or the French names), to review")
    pp.add_argument("--mbti", metavar="TYPE", help="a Myers-Briggs four-letter type (INFJ, ESTP…): value / taste / habit / need candidates, to review (used descriptively, no affiliation)")
    pp.add_argument("--enneagram", metavar="N", help="an Enneagram type 1–9, optionally with a wing (4w5; only the main type is used): its basic fear and desire, a value and a habit, to review")
    pp.add_argument("--big-five", nargs="?", const="annex", metavar="O=80,C=35,E=20,A=70,N=60", help="Big Five scores 0–100 (70 or more proposes the high pole, 30 or less the low pole, in between nothing); without a value, the personality's psyche.json › traits annex (0–1) is read")
    pp.add_argument("--bundle-out", help="write the bundle and the prompt to this JSON file, to take to any model by hand")
    pp.add_argument("--out", help="save the validated proposal to this JSON file (reviewable later with --from-file)")
    pp.add_argument("--apply", action="store_true", help="write the accepted candidates (requires --accept)"); pp.add_argument("--accept", metavar="ID,ID|all", help="the candidate ids to write (nothing is written otherwise)")
    pp.add_argument("--out-cof", help="output .cof when applying (default: in place)"); pp.set_defaults(fn=cmd_psyche_propose)
    pt = ps_.add_parser("text", help="psyche → text: the « Who she is » section rendered from the preset's nodes (the inverse of propose); --into-card appends it to the card's personality field")
    pt.add_argument("src"); pt.add_argument("--preset"); pt.add_argument("--keep-personal", action="store_true"); pt.add_argument("--keep-secrets", action="store_true", help="also render `disclosure: secret` nodes, in a « What she never tells » sub-section (left out by default)"); pt.add_argument("--keep-dangerous", action="store_true")
    pt.add_argument("--out", help="write the markdown here instead of printing it"); pt.add_argument("--into-card", action="store_true", help="append the text to the personality field of the preset's card (never replaces it)")
    pt.add_argument("--out-cof", help="output .cof with --into-card (default: in place)"); pt.set_defaults(fn=cmd_psyche_text)
    s = sub.add_parser("select", help="what a host would inject for one moment (1.2.3, IMPLEMENTING § 7 quater): the preset's memories and psyche nodes, filtered (personal, secret, dangerous, explicit, time, consent), scored and picked under a budget — rendered text, or scores with --json")
    s.add_argument("src", nargs="?", help=".cof file or character folder (before --focus)"); s.add_argument("--preset"); s.add_argument("--context", help="free text of the current turn")
    s.add_argument("--focus", nargs="*", metavar="ID", help="in focus: tag:<slug>, label:<name>, user, a cast identity id, memories/<id>, psyche/<id>, appearance/<id>… (a bare word is a tag and a name)")
    s.add_argument("--now", help="the moment: an age (29) or a date (YYYY, YYYY-MM, YYYY-MM-DD); default: the preset's life age")
    s.add_argument("--budget", default="12", help="items (12, the default) or tokens (600t); core nodes count within it")
    s.add_argument("--temperature", type=float, default=0.0, help="0: top-k by score (default); above: softmax sampling in score points (5–10 is lively)")
    s.add_argument("--seed", type=int, help="seed of the sampler (printed with --json when drawn at random)")
    s.add_argument("--period-cap", type=int, default=2, help="at most this many moments per period (default 2)")
    s.add_argument("--personal", action="store_true", help="the current user is the person `visibility: personal` items belong to")
    s.add_argument("--keep-secrets", action="store_true", help="give `disclosure: secret` items as context (rendered marked secret; psyche secrets as one line)")
    s.add_argument("--keep-dangerous", action="store_true", help="the host does not act (fiction, no tools): psyche nodes of risk `dangerous` may be selected")
    s.add_argument("--allow-explicit", action="store_true", help="the host explicitly asks for explicit memories (still only on an adult preset with allowSexualUsage)"); s.add_argument("--unknown-age-minor", action=argparse.BooleanOptionalAction, default=True, help="a preset of unknown age counts as a minor for `risk: inappropriate` psyche nodes (on by default, like the player; --no-unknown-age-minor reads unknown as not known to be a minor)")
    s.add_argument("--json", action="store_true"); s.set_defaults(fn=cmd_select)
    s = sub.add_parser("draft", help="character drafts (1.2.3, docs/draft-contract.md): `draft build draft.json -o out/` turns the JSON a language model writes into a COF folder (hard rules applied: minors, real persons, licensed characters)")
    ds = s.add_subparsers(dest="draft_cmd", required=True)
    db = ds.add_parser("build", help="draft.json → a COF folder that passes `cof validate`"); db.add_argument("draft"); db.add_argument("-o", "--out", required=True)
    db.add_argument("--audience", choices=["adult", "minor", "non-human"], help="what the author says the character is: `minor` applies hard rule 1 even without an age"); db.add_argument("--json", action="store_true")
    db.add_argument("--confirm-adult", action="store_true", help="identity.age « adult » despite a TEXT minor signal in the draft: kept, with a warning (your declaration); a lower apparent_age or --audience minor still refuses"); db.set_defaults(fn=cmd_draft)
    s = sub.add_parser("unpack", help=".cof → folder"); s.add_argument("cof"); s.add_argument("-o", "--out"); s.set_defaults(fn=cmd_unpack)
    s = sub.add_parser("info", help="summary of a .cof"); s.add_argument("cof"); s.set_defaults(fn=cmd_info)
    s = sub.add_parser("diff", help="what differs between two .cof files or folders (members, bytes, JSON keys); exit 1 when different"); s.add_argument("a"); s.add_argument("b")
    s.add_argument("--limit", type=int, default=40, help="lines shown per JSON member"); s.set_defaults(fn=cmd_diff)
    s = sub.add_parser("tokens", help="token estimate per block"); s.add_argument("path"); s.set_defaults(fn=cmd_tokens)
    s = sub.add_parser("embed-text", help="write a text (.md/.txt) into a PNG as iTXt 'Description' — readable by the builder (personality + appearance)"); s.add_argument("png"); s.add_argument("text"); s.add_argument("-o", "--out"); s.set_defaults(fn=cmd_embed_text)
    s = sub.add_parser("read-text", help="show the descriptive text embedded in an image (PNG/JPEG: iTXt, XMP, EXIF)"); s.add_argument("image"); s.set_defaults(fn=cmd_read_text)
    s = sub.add_parser("import", help="a character card (PNG/JSON, V1/V2/V3), a CHARX (Character Card V3 container: card, icon, expressions, backgrounds, lorebook; the way back of `cof export --format charx`), or a platform export — Character.AI through CAI Tools or PersonaText, SillyTavern, Oobabooga, the official zip (RFC 0006): the character, and each conversation as one personal memory")
    s.add_argument("src", nargs="+", help="files, zips or folders; several files of one character make one COF")
    s.add_argument("-o", "--out", help="output folder (a parent folder when several characters are found)")
    s.add_argument("--age", action="append", metavar="N|NAME=N", help="the character's age (years) — required to keep an avatar; NAME=N for one of several characters")
    s.add_argument("--apparent", action="store_true", help="the --age given is an apparent age (basis apparent), not a declared one")
    s.add_argument("--adult", action="store_true", help="« adult, no specific age » (1.2.3) instead of --age: lifts the unknown-age brake (the avatar is kept) — refused when the card states an age under 18 or its text suggests a minor (best-effort)")
    s.add_argument("--confirm-adult", action="store_true", help="with --adult: proceed despite a TEXT minor signal in the card (best-effort detector) — your declaration, a warning is printed; a structured age under 18 still refuses")
    s.add_argument("--no-avatar", action="store_true", help="import without the avatar (when no age can be given)")
    s.add_argument("--real", action="store_true", help="character based on a real person — non-public by default: consent required to play or export it")
    s.add_argument("--public-figure", action="store_true", help="with --real: a real PUBLIC person, declared by you (not verifiable; you are responsible): played and exported without consent, with a warning")
    s.add_argument("--original", action="store_true", help="the character is your own original creation (tags.ip.original true); without it an imported card or CHARX is of unknown origin (original false)")
    s.add_argument("--lang", help="the language of the conversations and of the memory texts (en, fr, de, es, zh, ja…); default: detected, else en (a plain card: en)")
    s.add_argument("--card-lang", help="platform import: the language of the character's card; default: detected, else --lang")
    s.add_argument("--persona", help="your name in the conversations (default: the name the export gives, else 'You')")
    s.add_argument("--content", metavar="LIST", help="tags.content after reading, comma separated (none, violence, sexual…): removes the content-unreviewed tag")
    s.add_argument("--no-chats", action="store_true", help="import the character only")
    s.add_argument("--keep-source", action="store_true", help="also keep each source chat file, byte for byte, beside its transcript (personal)")
    s.add_argument("--inspect", action="store_true", help="print the structure of the files with every value redacted (to share an unknown export's shape), write nothing")
    s.add_argument("--keep-png", action="store_true", help="plain card import: keep the PNG as the head.front view")
    s.add_argument("--json", action="store_true"); s.set_defaults(fn=cmd_import)
    s = sub.add_parser("export", help="folder/.cof → png | soul | card | charx (Character Card V3 container: card.json, icon, expressions, background, lorebook with the canon memories, x_cof.json) | agent (OpenClaw-style workspace: AGENTS.md, SOUL.md, IDENTITY.md, MEMORY.md, skills/, memories) | hermes (a Hermes Agent profile: SOUL.md, memories/MEMORY.md in § entries, skills/) — from the default preset or --preset; png, card and charx carry the psyche as « Who she is » in data.personality"); s.add_argument("src"); s.add_argument("--format", choices=["png", "soul", "card", "charx", "agent", "hermes"], required=True); s.add_argument("-o", "--out"); s.add_argument("--preset"); s.add_argument("--keep-personal", action="store_true", help="agent, hermes, png, card, charx: also export `visibility: personal` memories and psyche nodes (dropped by default)"); s.add_argument("--keep-dangerous", action="store_true", help="agent, hermes, png, card, charx: also render psyche nodes of risk `dangerous` (dropped by default: an agent acts — RFC 0004 § 3 septies)"); s.add_argument("--keep-secrets", action="store_true", help="agent / hermes: also write memories of `disclosure: secret` (left out by default: an agent talks); AGENTS.md (Hermes: SOUL.md) then says they are never revealed; png / card / charx: also render secret psyche nodes (and, charx, secret memories in the lorebook), marked `secret` with one line saying the character never reveals them"); s.add_argument("--keep-intimate", action="store_true", help="png, card, charx: also write images of an intimate variant or flagged nude, and (charx) explicit memories in the lorebook; agent, hermes: explicit memories (their gist, never their media) — left out by default, explicit memories also need allowSexualUsage in the author's rights; refused for a minor preset or one of unknown age (hard rule 1), whatever the flags"); s.add_argument("--strict", action="store_true", help="png, card, charx: refuse a file `cof validate` refuses (by default only hard-rule violations — minors, real persons' consent, licensed characters' rights — stop the export; other errors are warnings)"); s.set_defaults(fn=cmd_export)
    s = sub.add_parser("migrate", help="folder v0.2 … v0.5 → v1.0; --psyche converts the 1.0 lists (goals, fears, values, behaviours) into psyche nodes (1.2)"); s.add_argument("dir"); s.add_argument("--psyche", action="store_true", help="write psyche nodes from psyche.json goals / fears / values and the card's cof.goals / cof.fears / cof.behavior (the lists stay); idempotent"); s.add_argument("--json", action="store_true"); s.set_defaults(fn=cmd_migrate)
    s = sub.add_parser("merge", help="merge several .cof files/folders (same name, nickname, fictional status and morphology class ⇒ same identity, otherwise multiple identities)"); s.add_argument("sources", nargs="+"); s.add_argument("-o", "--out", required=True); s.add_argument("--json", action="store_true"); s.set_defaults(fn=cmd_merge)
    s = sub.add_parser("extract", help="extract a preset, a character (--identity), or the presets carrying one or more tags (intersection), into a lighter COF folder"); s.add_argument("src"); g = s.add_mutually_exclusive_group(required=True); g.add_argument("--preset"); g.add_argument("--identity", help="one character: all its presets, elements, files and rights"); g.add_argument("--tag", action="append", help="repeatable: --tag english --tag age-12"); s.add_argument("-o", "--out", required=True); s.add_argument("--json", action="store_true"); s.add_argument("--all-audiences", "--no-intimate", dest="no_intimate", action="store_true", help="all-audiences slice: drop intimate / nude variants and the media of explicit memories (gist kept), explicit memories without media whole; allowSexualUsage = false, nudity and sexual dropped from tags.content"); s.add_argument("--keep-personal", action="store_true", help="keep `visibility: personal` memories and psyche nodes (a user's data; dropped by default)"); s.add_argument("--no-risk", action="store_true", help="risk purge (RFC 0004 § 3 septies): drop psyche nodes of risk `inappropriate` and `dangerous` (and the contradictions that lose a side); separate from --all-audiences"); s.add_argument("-v", "--verbose", action="store_true", help="list the ids of the psyche nodes left out (no kept preset holds them), not only their count"); s.set_defaults(fn=cmd_extract)
    return ap


if __name__ == "__main__":
    sys.exit(main())
