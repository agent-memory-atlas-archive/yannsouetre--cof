"""Merge several character directories into one (multi-identity), extract a preset into a lighter directory."""
from __future__ import annotations

import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

from .container import copy_rel, ignored_kind, safe_rel
from .convert import ulid_like
from .model import preset_alternatives, preset_owner, resolve_preset_slots

NOW = lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _ident_key(m: dict, ident: dict | None = None) -> tuple:
    """Same character = same name, nickname, fictional status and morphology class (a real and a fictional
    homonym, or two unrelated 'Marc' of different natures, stay distinct)."""
    from .selection import reads_as_real
    i = ident or m
    ids = m.get("identities") or {}
    root_consent = (m.get("rights") or {}).get("consent") if (not ids or len(ids) == 1) else None   # a single character: the root record is its record
    real = reads_as_real(i, root_consent) if ("fictional" in i or i.get("consent") or root_consent) else False   # review 6 F-5: « fictif » + a real person's consent is a real person
    return ((i.get("name") or "").strip().lower(), (i.get("nickname") or "").strip().lower(),
            not real, ((i.get("morphology") or {}).get("class") or "human"))


def _slug(s: str) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", s or "x").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9-]+", "-", s.lower()).strip("-")[:40] or "x"


def _free_id(base: str, prefix: str, taken) -> str:
    """An id not in `taken`: `base` itself, else `prefix-base` (the merge's usual rename), else `prefix-base-2`, `-3`…
    (a source that is itself a merge may already hold `m1-default`: the renamed id must never overwrite it)."""
    if base not in taken:
        return base
    cand, k = f"{prefix}-{base}", 2
    while cand in taken:
        cand, k = f"{prefix}-{base}-{k}", k + 1
    return cand


def _free_path(dst: Path, rel: str, prefix: str) -> str:
    """A relative path not yet written in `dst`: `rel`, else its file name prefixed (`prefix-name`), else `prefix-2-name`…"""
    if not (dst / rel).exists():
        return rel
    parts = rel.split("/"); name = parts[-1]
    parts[-1], k = f"{prefix}-{name}", 2
    while (dst / "/".join(parts)).exists():
        parts[-1], k = f"{prefix}-{k}-{name}", k + 1
    return "/".join(parts)


def _copy_tree_assets(src: Path, dst: Path, m: dict, prefix: str, taken_assets: dict[str, dict]) -> dict:
    """Copy files of `m` from src to dst, renaming paths under a prefix to avoid collisions; returns id remap."""
    aid_map = {}
    for a in m.get("assets", []):
        old_id = a["id"]
        dup = taken_assets.get(a.get("sha256"))
        if dup and a.get("sha256", "0" * 64) != "0" * 64:
            aid_map[old_id] = dup["id"]            # same bytes already present → reuse
            continue
        new_id = _free_id(old_id, prefix, {x["id"] for x in taken_assets.values()})
        a = dict(a); a["id"] = new_id
        if a.get("path"):
            newp = _free_path(dst, a["path"], prefix)
            if (src / a["path"]).is_file():
                copy_rel(src, a["path"], dst, newp)
            if a.get("transcript") and (src / a["transcript"]).is_file():
                t = _free_path(dst, a["transcript"], prefix)
                copy_rel(src, a["transcript"], dst, t); a["transcript"] = t
            a["path"] = newp
        taken_assets[a.get("sha256") or new_id] = a
        aid_map[old_id] = new_id
    return aid_map


def _copy_variant_files(src: Path, dst: Path, v: dict, prefix: str):
    for fld in ("card", "psyche", "story", "lorebook", "params", "code", "spec", "profile", "vec", "visemes", "path", "skeleton", "memory", "node"):
        rel = v.get(fld)
        if isinstance(rel, str) and (src / rel).is_file():
            newrel = _free_path(dst, rel, prefix)
            copy_rel(src, rel, dst, newrel); v[fld] = newrel
    if isinstance(v.get("mesh"), dict) and (src / v["mesh"]["path"]).is_file():
        copy_rel(src, v["mesh"]["path"], dst)


def _cof_minor(v) -> tuple[int, int] | None:
    """A declared `cof` version as (major, minor) for a numeric comparison ("1.10" > "1.2"); None when it is not N.N."""
    mt = re.fullmatch(r"(\d+)\.(\d+)", str(v if v is not None else ""))
    return (int(mt[1]), int(mt[2])) if mt else None


_IP_NAMED = ("franchise", "based_on")


def _ip_names(v) -> list[str]:
    """The names a tags.ip franchise / based_on string holds (a merged one joins several with "; ")."""
    return [x.strip() for x in v.split(";") if x.strip()] if isinstance(v, str) else []


def _ip_mark(ip) -> str:
    """A licence mark in words: the works tags.ip names, else "not original" when `original` is false, else ""."""
    if not isinstance(ip, dict):
        return ""
    names = list(dict.fromkeys(n for k in _IP_NAMED for n in _ip_names(ip.get(k))))
    return ", ".join(names) if names else ("not original" if ip.get("original") is False else "")


def merge_ip(ips: list) -> dict | None:
    """Hard rule 2 (r32-F M1): tags.ip is a file-level mark, so the merged file carries the most protective reading of its
    sources' — `original` false if ANY says false; `franchise` / `based_on` the union of their names (deduplicated, stable
    order, joined with "; "); any other key of tags.ip kept from the first source that has it. A source without tags.ip
    contributes nothing; None when no source has one."""
    srcs = [ip for ip in ips if isinstance(ip, dict)]
    if not srcs:
        return None
    out = json.loads(json.dumps(srcs[0]))
    for ip in srcs[1:]:
        if ip.get("original") is False:
            out["original"] = False
        for k, v in ip.items():
            if k not in _IP_NAMED and k != "original" and k not in out:
                out[k] = json.loads(json.dumps(v))
    for k in _IP_NAMED:
        names = list(dict.fromkeys(n for ip in srcs for n in _ip_names(ip.get(k))))
        if names:
            out[k] = "; ".join(names)
    return out


def _copy_proofs(src: Path, dst: Path, consent, prefix: str) -> None:
    """Final check (F-4, hard rule 2): copy into `dst` every proof file a consent record names (`proof[].path`, under `rights/` by
    convention). A path another source already wrote with other bytes gets the source's prefix, and the record follows the rename —
    a consent is never written without the proof it names, and two people's proofs never overwrite each other."""
    if not isinstance(consent, dict):
        return
    for pf in consent.get("proof") or []:
        rel = pf.get("path") if isinstance(pf, dict) else None
        if not isinstance(rel, str) or not rel or Path(rel).is_absolute() or ".." in Path(rel).parts or "\\" in rel:
            continue
        f = src / rel
        if not f.is_file():
            continue
        data, tgt = f.read_bytes(), dst / rel
        if tgt.is_file() and tgt.read_bytes() != data:
            q = Path(rel)
            rel = str(q.with_name(f"{prefix}-{q.name}")).replace("\\", "/")
            pf["path"], tgt = rel, dst / rel
        tgt.parent.mkdir(parents=True, exist_ok=True)
        tgt.write_bytes(data)


def merge_dirs(sources: list[Path], dst: Path, notes: list[str] | None = None) -> dict:
    """Merge character directories. Same (name, nickname) ⇒ same identity; else additional identities.
    `notes` receives one line per thing the merge decided that the user should know (r32-F)."""
    notes = notes if notes is not None else []
    dst.mkdir(parents=True, exist_ok=True)
    base = json.loads((sources[0] / "manifest.json").read_text("utf-8"))
    out = json.loads(json.dumps(base))
    out["elements"], out["presets"], out["assets"] = {}, {}, []
    out["identities"] = {}
    taken_assets: dict[str, dict] = {}
    ids_by_key: dict[tuple[str, str], str] = {}
    cof_versions: list = []
    ip_srcs: list[tuple[str, dict | None]] = []          # (the source's default character's name, its tags.ip) — M1
    content_srcs: list = []                               # each source's tags.content — M6
    in_sources: dict[str, int] = {}                       # output identity → number of sources that held it, when more than one — M9
    cited_out: list[str] = []                             # output identities made from a minimal cited record (re-check « final 2 », F-1)
    join_said: dict[str, str] = {}                        # output identity → what its join with a cited record brought (re-check « final 3 », F-1)
    origins: list[set] = []                               # per source: its id and the files it was extracted from (`cof:<id>` in provenance)
    mem_src: dict[str, int] = {}                          # output memory → the source it came from
    for n, src in enumerate(sources):
        m = json.loads((src / "manifest.json").read_text("utf-8"))
        cof_versions.append(m.get("cof"))
        prefix = f"m{n}"
        origins.append(({str(m.get("id"))} | {x[4:].split("#")[0] for x in ((m.get("provenance") or {}).get("source") or []) if isinstance(x, str) and x.startswith("cof:")},
                        {str(i.get("name") or "").strip().lower() for i in (m.get("identities") or {}).values() if isinstance(i, dict)}))
        # identities of this file
        src_ids = m.get("identities") or {m.get("default_identity") or _slug(m.get("name")): {k: m.get(k) for k in ("name", "nickname", "summary", "fictional", "public_figure", "morphology") if m.get(k) is not None}}
        id_map, fresh = {}, []
        src_default = m.get("default_identity") or next(iter(src_ids))
        for iid, ident in src_ids.items():
            key = _ident_key(m, ident)
            cited = _is_cited_record(m, iid, src_ids)
            if cited:                                    # F-1: a minimal record (`cof extract --preset`, the builder's one-preset export) is
                key = ("\0cited",) + key                # never taken for a full character here; it is joined to its full character below
            if key in ids_by_key:
                id_map[iid] = ids_by_key[key]
                in_sources[ids_by_key[key]] = in_sources.get(ids_by_key[key], 1) + 1    # M9: unified by name — said
            else:
                new_iid = _free_id(iid, prefix, out["identities"])
                ident = json.loads(json.dumps(ident))
                # each character keeps ITS rights: the source file's rights travel with its characters
                if not ident.get("rights") and m.get("rights") and json.dumps(m["rights"].get("permissions"), sort_keys=True) != json.dumps((base.get("rights") or {}).get("permissions"), sort_keys=True):
                    ident["rights"] = {"permissions": m["rights"]["permissions"]}
                if iid == src_default and not ident.get("consent") and (m.get("rights") or {}).get("consent"):
                    ident["consent"] = m["rights"]["consent"]
                _copy_proofs(src, dst, ident.get("consent"), prefix)   # final check (F-4, hard rule 2): the proof files its consent names travel with it
                out["identities"][new_iid] = ident; ids_by_key[key] = new_iid; id_map[iid] = new_iid
                fresh.append(new_iid)
                if cited:
                    cited_out.append(new_iid)
        if n == 0 and isinstance(out.get("rights"), dict):   # the root copy of the first file's default character: the same files
            _copy_proofs(src, dst, out["rights"].get("consent"), prefix)
            rc, dc = out["rights"].get("consent"), (out["identities"].get(id_map.get(src_default)) or {}).get("consent")
            if isinstance(rc, dict) and isinstance(dc, dict) and rc != dc and json.dumps({k: v for k, v in rc.items() if k != "proof"}, sort_keys=True) == json.dumps({k: v for k, v in dc.items() if k != "proof"}, sort_keys=True):
                out["rights"]["consent"] = json.loads(json.dumps(dc))   # one record, renamed the same way
        for new_iid in fresh:                            # RFC 0003 § 3: a relation names another character of ITS file — it follows that file's identity map (r32-F M3)
            for r in out["identities"][new_iid].get("relations") or []:
                if isinstance(r, dict) and isinstance(r.get("to"), str) and r["to"] in id_map:
                    r["to"] = id_map[r["to"]]
        content_srcs.append((m.get("tags") or {}).get("content"))
        ip_srcs.append(((src_ids.get(src_default) or {}).get("name") or m.get("name") or src.name, (m.get("tags") or {}).get("ip")))
        if n == 0:
            out["default_identity"] = id_map.get(m.get("default_identity") or next(iter(src_ids)))
        before = {id(a) for a in taken_assets.values()}
        aid_map = _copy_tree_assets(src, dst, m, prefix, taken_assets)
        for a in [a for a in taken_assets.values() if id(a) not in before]:   # remap cross-asset references of THIS file's assets only (r32-F M2)
            for fld in ("source", "derived_from"):
                if a.get(fld) in aid_map:
                    a[fld] = aid_map[a[fld]]
        vid_map = {}
        for cat, e in (m.get("elements") or {}).items():
            for vid, v in (e.get("variants") or {}).items():
                nv = json.loads(json.dumps(v))
                new_vid = _free_id(vid, prefix, out["elements"].get(cat, {"variants": {}})["variants"])
                vid_map[(cat, vid)] = new_vid
                for lst in ("images", "derived", "samples", "clips", "videos", "media", "files"):
                    if nv.get(lst):
                        nv[lst] = [aid_map.get(x, x) for x in nv[lst]]
                if not v.get("derives_from"):          # every element names its character (inherited by derived ones)
                    nv["identity"] = id_map.get(v.get("identity") or src_default, v.get("identity") or src_default)
                elif nv.get("identity"):
                    nv["identity"] = id_map.get(nv["identity"], nv["identity"])
                _copy_variant_files(src, dst, nv, prefix)
                out["elements"].setdefault(cat, {"variants": {}})["variants"][new_vid] = nv
                if cat == "memories":
                    mem_src[new_vid] = n
        ref_map = {f"{c}/{v0}": f"{c}/{v1}" for (c, v0), v1 in vid_map.items() if v0 != v1}   # qualified refs of this file's renamed variants
        for (cat, vid0), vid1 in vid_map.items():   # fix derives_from after renames: THIS file's elements only (r32-F M2 — another
            v = out["elements"][cat]["variants"][vid1]   # character's `p2` must never follow this file's rename of its own `p1`)
            if v.get("derives_from") and (cat, v["derives_from"]) in vid_map:
                v["derives_from"] = vid_map[(cat, v["derives_from"])]
        id_refs = {f"identities/{i0}": f"identities/{i1}" for i0, i1 in id_map.items() if i0 != i1}
        link_map = {**ref_map, **id_refs}             # a node's links may name a character (`identities/<id>`): it follows that character (r32-F M2)

        def rename_axes(node: dict) -> None:
            """People, places and objects of a node follow the renames (RFC 0005 § 2.6): `who[].identity` with its
            character, `where[].environment` and `what[].item` with their element (a memory's `where` is one object)."""
            places = node.get("where") if isinstance(node.get("where"), list) else [node.get("where")]
            for p_ in places:
                if isinstance(p_, dict) and p_.get("environment") in ref_map:
                    p_["environment"] = ref_map[p_["environment"]]
            for o_ in node.get("what") or []:
                if isinstance(o_, dict) and o_.get("item") in ref_map:
                    o_["item"] = ref_map[o_["item"]]
            for who in node.get("who") or []:
                if isinstance(who, dict) and who.get("identity") not in (None, "self") and who["identity"] in id_map:
                    who["identity"] = id_map[who["identity"]]

        for (cat, vid0), vid1 in vid_map.items():        # memory nodes of this file: media_from, links, where, who, what follow the renames (RFC 0002 § 3)
            if cat != "memories":
                continue
            v = out["elements"]["memories"]["variants"][vid1]
            if v.get("media_from") in ref_map:
                v["media_from"] = ref_map[v["media_from"]]
            rel = v.get("memory")
            if (ref_map or id_refs) and isinstance(rel, str) and (dst / rel).is_file():
                node = json.loads((dst / rel).read_text("utf-8"))
                for ln in node.get("links") or []:
                    if isinstance(ln, dict) and ln.get("to") in link_map:
                        ln["to"] = link_map[ln["to"]]
                rename_axes(node)
                (dst / rel).write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
        for (cat, vid0), vid1 in vid_map.items():        # psyche nodes (RFC 0004): links, a stance's `about`, who / where / what follow the renames
            rel = out["elements"]["psyche"]["variants"][vid1].get("node") if cat == "psyche" else None
            if (ref_map or id_refs) and isinstance(rel, str) and (dst / rel).is_file():
                node = json.loads((dst / rel).read_text("utf-8"))
                for ln in node.get("links") or []:
                    if isinstance(ln, dict) and ln.get("to") in link_map:
                        ln["to"] = link_map[ln["to"]]
                a = node.get("about")
                if isinstance(a, dict) and a.get("node") in ref_map:
                    a["node"] = ref_map[a["node"]]
                if isinstance(a, dict) and a.get("identity") in id_map:
                    a["identity"] = id_map[a["identity"]]
                rename_axes(node)
                (dst / rel).write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
        pid_map, taken_pids = {}, set(out["presets"])
        for pid in (m.get("presets") or {}):             # this file's whole old → new preset map first: a parent may come after its child
            pid_map[pid] = _free_id(pid, prefix, taken_pids)
            taken_pids.add(pid_map[pid])
        for pid, p in (m.get("presets") or {}).items():
            np_ = json.loads(json.dumps(p))
            new_pid = pid_map[pid]
            np_["slots"] = {cat: [vid_map.get((cat, x), x) for x in vids] for cat, vids in (p.get("slots") or {}).items()}
            if p.get("alternatives"):
                np_["alternatives"] = {cat: [vid_map.get((cat, x), x) for x in vids] for cat, vids in p["alternatives"].items()}
            if p.get("primary_image"):
                np_["primary_image"] = aid_map.get(p["primary_image"], p["primary_image"])
            if isinstance(p.get("defaults"), dict):          # a library's default variant follows ITS file's renames, as slots do (r32-F M2 sweep)
                np_["defaults"] = {cat: vid_map.get((cat, x), x) if isinstance(x, str) else x for cat, x in p["defaults"].items()}
            np_["identity"] = id_map.get(preset_owner(m, pid) or next(iter(src_ids)))   # its identity, else its parent's (extends), else the default character
            if pid == m.get("default_preset"):
                for oi in {id_map.get(src_default)}:
                    out["identities"][oi].setdefault("default_preset", new_pid)
            for iid0, ident0 in (m.get("identities") or {}).items():
                if ident0.get("default_preset") == pid:
                    out["identities"][id_map[iid0]]["default_preset"] = new_pid
            if np_.get("extends") and np_["extends"] in pid_map and np_["extends"] != pid:
                np_["extends"] = pid_map[np_["extends"]]  # follows the rename of ITS OWN file's parent, never another character's preset of that id
            out["presets"][new_pid] = np_
            if n == 0 and pid == m.get("default_preset"):
                out["default_preset"] = new_pid
        for tg in m.get("preset_tags") or []:            # tags follow their presets; same id + same label ⇒ same tag
            tl = out.setdefault("preset_tags", [])
            pres = [pid_map.get(x, x) for x in tg.get("presets") or []]
            same = next((x for x in tl if x["id"] == tg["id"] and x.get("label") == tg.get("label")), None)
            if same:
                same["presets"] = list(dict.fromkeys(same["presets"] + pres))
            else:
                tid = _free_id(tg["id"], prefix, {x["id"] for x in tl})
                tl.append({**tg, "id": tid, "presets": pres})
    out["assets"] = list({a["id"]: a for a in taken_assets.values()}.values())
    _join_cited_records(dst, out, cited_out, notes, in_sources, join_said)
    _share_media_once(out, notes, mem_src, origins)
    declared = [(k, v) for v in cof_versions if (k := _cof_minor(v))]
    if _cof_minor(out.get("cof")) and declared:           # the highest version a source declares (numeric major.minor): what it uses stays defined
        out["cof"] = max(declared)[1]
    contents = list(dict.fromkeys(c for cs in content_srcs for c in (cs if isinstance(cs, list) else []) if isinstance(c, str)))
    if contents:                                          # tags.content: the union of the sources' (r32-F M6) — what one character carries, the file says
        out.setdefault("tags", {})["content"] = [c for c in contents if c != "none"] or ["none"]
    mip = merge_ip([ip for _, ip in ip_srcs])
    if mip is not None:
        out.setdefault("tags", {})["ip"] = mip
        mark = _ip_mark(mip)
        if mark and any(_ip_mark(ip) != mark for _, ip in ip_srcs):   # the mark now reaches characters whose own file did not carry it (all of it)
            who = list(dict.fromkeys(nm for nm, ip in ip_srcs if _ip_mark(ip)))
            notes.append(f"licence mark ({mark}) comes from {', '.join(repr(x) for x in who)}: tags.ip is file-level, so it applies to "
                         "every character of the merged file, the others too (check tags.ip)")
    if in_sources:
        from .model import variant_owner
        mems = ((out.get("elements") or {}).get("memories") or {}).get("variants") or {}
        for iid, k in in_sources.items():
            np_ = sum(1 for pid in out["presets"] if preset_owner(out, pid) == iid)
            nm_ = sum(1 for vid in mems if variant_owner(out, "memories", vid) == iid)
            notes.append(f"{(out['identities'][iid].get('name') or iid)!r} is in {k} sources: merged as one character ({np_} preset{'s' if np_ != 1 else ''}, "
                         f"{nm_} memor{'ies' if nm_ != 1 else 'y'})" + join_said.get(iid, ""))
    out["id"] = ulid_like()
    di = out["identities"][out["default_identity"]]
    for k in ("name", "nickname", "summary", "fictional", "public_figure", "morphology"):
        if di.get(k) is not None:
            out[k] = di[k]
        elif k == "public_figure":
            out.pop(k, None)                              # the root mirrors the default character (1.2.3 convention, « Real persons »)
    out.setdefault("provenance", {})["modified"] = NOW()
    out["provenance"]["source"] = sorted({s for src in sources for s in (json.loads((src / "manifest.json").read_text("utf-8")).get("provenance", {}).get("source") or [])} | {f"cof:{json.loads((src / 'manifest.json').read_text('utf-8')).get('id')}" for src in sources})
    out["provenance"]["generator"] = "cof-cli merge"
    out.pop("completeness", None); out.pop("coverage", None); out.pop("thumbnail", None)
    _relocate_files(dst, out)
    (dst / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return out


def _is_cited_record(m: dict, iid: str, src_ids: dict) -> bool:
    """A minimal record of a character a kept memory names (ops._cited_record, the builder's « Exporter le .cof » of one preset): in a
    file of several characters, it owns no preset and no element, and holds nothing but its name and rights."""
    from .model import variant_owner
    if len(src_ids) < 2 or not (m.get("identities") or {}).get(iid):
        return False
    if any(preset_owner(m, p) == iid for p in (m.get("presets") or {})):
        return False
    if any(variant_owner(m, c, v) == iid for c, e in (m.get("elements") or {}).items() for v in ((e or {}).get("variants") or {})):
        return False
    return set(src_ids[iid]) <= {"name", "fictional", "public_figure", "morphology", "consent", "rights"}


def _join_cited_records(dst: Path, out: dict, cited: list[str], notes: list[str], in_sources: dict | None = None, said: dict | None = None) -> None:
    """Re-check « final 2 », F-1: when merging, a minimal cited record and the full character it stands for (same name, same morphology
    class, same real or fictional status) are one person — the full record is kept, the minimal one goes, every reference follows (`who`,
    `about`, links, relations). Two minimal records of one person with no full one are one too. One consent per person: identical records
    are one; a record only the minimal one carries is kept on the full character (never dropped); when both differ, the full character's
    is kept and a line says so (a proof file nothing names any more goes with the record).
    Re-check « final 3 »: every join is announced (`in_sources`: « … is in N sources: merged as one character », with what the kept
    character received in `said`); among several full characters of that name, the one whose consent is the cited record's is chosen;
    a consent not kept on the joined character is said to be written elsewhere when it is."""
    in_sources = in_sources if in_sources is not None else {}
    said = said if said is not None else {}
    if not cited:
        return
    I = out.get("identities") or {}
    k3 = lambda i: (lambda k: (k[0], k[2], k[3]))(_ident_key(out, I[i]))
    full = [i for i in I if i not in cited]
    strip = lambda c: json.dumps({k: ([{kk: vv for kk, vv in p.items() if kk != "path"} if isinstance(p, dict) else p for p in v] if k == "proof" else v)
                                  for k, v in (c or {}).items()}, sort_keys=True)
    join: dict[str, str] = {}
    for c in cited:
        same = [f for f in full if k3(f) == k3(c)]
        cc = I[c].get("consent")
        tgt = (next((f for f in same if cc is not None and strip(I[f].get("consent")) == strip(cc)), None) or next(iter(same), None)
               or next((x for x in cited if x not in join and x != c and cited.index(x) < cited.index(c) and k3(x) == k3(c)), None))
        if tgt:
            join[c] = tgt
    if not join:
        return
    dropped_proofs, differ, brought = set(), [], {}
    for c, tgt in join.items():
        rec, T = I.pop(c), I[tgt]
        in_sources[tgt] = in_sources.pop(tgt, 1) + in_sources.pop(c, 1)
        cm, ct = rec.get("consent"), T.get("consent")
        if cm is not None and ct is None:
            T["consent"] = cm
            pf = ", ".join(p["path"] for p in cm.get("proof") or [] if isinstance(p, dict) and p.get("path"))
            brought[tgt] = (f"; its consent (granted {cm.get('granted') or '?'}{', with its proof ' + pf if pf else ''}) comes from the record "
                            "of it that another source cites")
        elif cm is not None and strip(cm) != strip(ct):
            differ.append((tgt, cm, ct))
            dropped_proofs |= {p.get("path") for p in cm.get("proof") or [] if isinstance(p, dict) and p.get("path")}
        elif cm is not None:
            dropped_proofs |= {p.get("path") for p in cm.get("proof") or [] if isinstance(p, dict) and p.get("path")}
        if rec.get("rights") is not None and T.get("rights") is None:
            T["rights"] = rec["rights"]                  # a restriction recorded on the person is never lost
    for c in list(join):                                 # a chain (minimal → minimal → full) ends on the full record
        while join[c] in join:
            join[c] = join[join[c]]
    for c, tgt in list(join.items()):                    # the full record takes back the id the minimal one held (« martien », not « m1-martien »)
        if c not in I and tgt in I and re.sub(r"^m\d+-", "", tgt) == c and c not in join.values():
            I[c] = I.pop(tgt)
            join = {k: (c if v == tgt else v) for k, v in join.items()}
            join[tgt] = c
            del join[c]
    fin = lambda i: join.get(i, i)
    for i in list(in_sources):
        if fin(i) != i:
            in_sources[fin(i)] = in_sources.pop(i)
    for i, txt in brought.items():
        said[fin(i)] = txt
    for tgt, cm, ct in differ:
        t_ = fin(tgt)
        elsewhere = next((k for k, x in I.items() if k != t_ and strip(x.get("consent")) == strip(cm)), None)
        notes.append(f"{(I[t_].get('name') or t_)!r}: two different consent records in the sources — the one of the full character is kept "
                     f"(granted {ct.get('granted') if isinstance(ct, dict) else '?'}); the other (granted {cm.get('granted') if isinstance(cm, dict) else '?'}) "
                     + (f"stays written on {(I[elsewhere].get('name') or elsewhere)!r} ({elsewhere})" if elsewhere else "is not written"))
    if out.get("default_identity") in join:
        out["default_identity"] = join[out["default_identity"]]
    refs = {f"identities/{c}": f"identities/{t}" for c, t in join.items()}
    for ident in I.values():
        for r in ident.get("relations") or []:
            if isinstance(r, dict) and r.get("to") in join:
                r["to"] = join[r["to"]]
    for p in (out.get("presets") or {}).values():
        if isinstance(p, dict) and p.get("identity") in join:
            p["identity"] = join[p["identity"]]
    for cat, e in (out.get("elements") or {}).items():
        for v in ((e or {}).get("variants") or {}).values():
            if v.get("identity") in join:
                v["identity"] = join[v["identity"]]
            fld = {"memories": "memory", "psyche": "node"}.get(cat)
            rel = v.get(fld) if fld else None
            if not isinstance(rel, str) or not (dst / rel).is_file():
                continue
            node = json.loads((dst / rel).read_text("utf-8")); before = json.dumps(node, sort_keys=True)
            for w in node.get("who") or []:
                if isinstance(w, dict) and w.get("identity") in join:
                    w["identity"] = join[w["identity"]]
            if isinstance(node.get("about"), dict) and node["about"].get("identity") in join:
                node["about"]["identity"] = join[node["about"]["identity"]]
            for ln in node.get("links") or []:
                if isinstance(ln, dict) and ln.get("to") in refs:
                    ln["to"] = refs[ln["to"]]
            if json.dumps(node, sort_keys=True) != before:
                (dst / rel).write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
    named = {p.get("path") for c in [(out.get("rights") or {}).get("consent")] + [i.get("consent") for i in I.values()]
             if isinstance(c, dict) for p in c.get("proof") or [] if isinstance(p, dict)}
    for rel in dropped_proofs - named:
        try:
            safe_rel(rel)
        except Exception:
            continue
        if (dst / rel).is_file():
            (dst / rel).unlink()


def _share_media_once(out: dict, notes: list[str], mem_src: dict | None = None, origins: list | None = None) -> None:
    """Re-check « final 2 », F-1: a memory one source borrowed from another character's memory (`media_from`, example 11's « Ma première
    soirée sur Terre ») comes out of `cof extract` with its own copy of the media; merged back beside the memory it borrowed from, the same
    files would belong to two characters (refused). It borrows them again (`media_from`), as in the file it came from."""
    from .model import variant_owner
    V = ((out.get("elements") or {}).get("memories") or {}).get("variants") or {}
    for b, vb in V.items():
        if not vb.get("media") or vb.get("media_from"):
            continue
        a = next((a for a, va in V.items() if a != b and not va.get("media_from") and va.get("media") and set(va["media"]) == set(vb["media"])
                  and variant_owner(out, "memories", a) != variant_owner(out, "memories", b) and list(V).index(a) < list(V).index(b)), None)
        if a:
            vb.pop("media"); vb["media_from"] = f"memories/{a}"
            sa, sb = (mem_src or {}).get(a), (mem_src or {}).get(b)
            # re-check « final 3 », m-1: « as in its source file » only for two extracts of one original file (a shared origin) that each
            # still know the other character (the record a kept memory cites); otherwise the plain fact
            nm0 = lambda v: str(((out.get("identities") or {}).get(variant_owner(out, "memories", v)) or {}).get("name") or "").strip().lower()
            one_file = (sa is not None and sb is not None and sa != sb and bool(origins[sa][0] & origins[sb][0])
                        and nm0(b) in origins[sa][1] and nm0(a) in origins[sb][1])
            if one_file:
                notes.append(f"memories.{b} uses the same files as memories.{a}, of another character: it borrows them (media_from), as in its source file")
            else:
                nm = lambda v: ((out.get("identities") or {}).get(variant_owner(out, "memories", v)) or {}).get("name") or variant_owner(out, "memories", v)
                notes.append(f"memories.{a} ({nm(a)!r}) and memories.{b} ({nm(b)!r}), memories of two characters from two different sources, hold identical "
                             f"files: memories.{b} now borrows them from memories.{a} (media_from)")


def _relocate_files(dst: Path, out: dict) -> None:
    """After a merge, move each file used by a single element into that element's own folder
    (elements/<category>/<variant>/), dropping the collision prefix — a renamed variant keeps its files together."""
    import re
    from .model import variant_asset_ids
    users: dict[str, list[tuple[str, str]]] = {}
    for cat, e in (out.get("elements") or {}).items():
        for vid, v in (e.get("variants") or {}).items():
            for aid in variant_asset_ids(v):
                users.setdefault(aid, []).append((cat, vid))
    for a in out.get("assets") or []:
        u = users.get(a["id"]) or []
        if len(u) != 1 or not a.get("path", "").startswith("elements/"):
            continue
        cat, vid = u[0]
        parts = a["path"].split("/")
        if len(parts) < 4 or parts[1] != cat or parts[2] == vid:
            continue
        for fld in ("path", "transcript"):
            old = a.get(fld)
            if not old or not (dst / old).is_file():
                continue
            base = re.sub(r"^m\d+-", "", old.split("/")[-1])
            new = "/".join(["elements", cat, vid, *old.split("/")[3:-1], base])
            k = 2
            while (dst / new).exists():
                stem, dot, ext = base.rpartition(".")
                new = "/".join(["elements", cat, vid, *old.split("/")[3:-1], f"{stem}.{k}.{ext}" if dot else f"{base}.{k}"]); k += 1
            (dst / new).parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(dst / old), str(dst / new))
            a[fld] = new


def extract_preset(src: Path, dst: Path, pid: str) -> dict:
    """Keep only what preset `pid` references (variants, their parents, assets, identity)."""
    return extract_presets(src, dst, [pid])


def extract_identity(src: Path, dst: Path, iid: str, notes: list[str] | None = None) -> dict:
    """Export one character: all its presets, its elements, their files, its rights. Memory media that show
    another real person stay behind (their consent does not travel — RFC 0002 § 4.5); `notes` receives one line each."""
    from .model import preset_owner
    m = json.loads((src / "manifest.json").read_text("utf-8"))
    if iid not in (m.get("identities") or {}) and iid != m.get("default_identity"):
        raise ValueError(f"unknown character: {iid}")
    pids = [p for p in (m.get("presets") or {}) if preset_owner(m, p) == iid]
    if not pids:
        raise ValueError(f"character {iid} has no preset")
    dp = ((m.get("identities") or {}).get(iid) or {}).get("default_preset")
    if dp in pids:
        pids.remove(dp); pids.insert(0, dp)
    out = extract_presets(src, dst, pids, cast_cleanup=False)
    out["default_preset"] = pids[0]
    from .cast import drop_foreign_relations
    for line in drop_foreign_relations(out):                      # RFC 0003 § 6: a relation to a character that leaves the file
        (notes if notes is not None else []).append(f"{line}: relation dropped (the other character is not in this file)")
    (dst / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", "utf-8")
    for vid in strip_foreign_real_media(dst, {iid}, m.get("identities") or {}):
        (notes if notes is not None else []).append(f"memories.{vid}: media showing another real person left behind (gist kept)")
    from .psyche import strip_foreign_real_images
    for vid in strip_foreign_real_images(dst, {iid}, m.get("identities") or {}):
        (notes if notes is not None else []).append(f"psyche.{vid}: images showing another real person left behind (node kept)")
    for line in relabel_departed_identities(dst, json.loads((dst / "manifest.json").read_text("utf-8")), m.get("identities") or {}):
        (notes if notes is not None else []).append(line)
    return json.loads((dst / "manifest.json").read_text("utf-8"))


def relabel_departed_identities(dst: Path, m: dict, identities: dict) -> list[str]:
    """After an extract of one character: a `who` entry (of a memory or a psyche node, RFC 0005) that named another
    character of the source file becomes a plain person — its name as label, its age kept, `real: true` when that
    character was a real person (the consent record did not travel; the file stays honest about who is shown); a stance
    `about` that character keeps its name as a free subject. Returns one line per rewrite."""
    kept = set(m.get("identities") or {})
    out = []
    psy = (((m.get("elements") or {}).get("psyche") or {}).get("variants")) or {}
    for cat, vid, rel in [("memories", k, x.get("memory")) for k, x in _memory_variants(m).items()] + [("psyche", k, x.get("node")) for k, x in psy.items()]:
        if not rel or not (dst / rel).is_file():
            continue
        try:
            node = json.loads((dst / rel).read_text("utf-8"))
        except Exception:
            continue
        changed = False
        for w in node.get("who") or []:                 # memories (RFC 0002) and psyche nodes (RFC 0005 § 2.6) alike
            i = w.get("identity")
            if i and i != "self" and i not in kept:
                src = identities.get(i) or {}
                w.pop("identity")
                w.setdefault("label", {(src.get("language") or "en"): src.get("name") or i})
                from .selection import reads_as_real
                if "fictional" in src and reads_as_real(src):   # review 6 F-5: one reading of `fictional`
                    w["real"] = True
                changed = True
                out.append(f"{cat}.{vid}: who: {i} is not in this file any more — kept as a person named {src.get('name') or i}")
        a = node.get("about") if cat == "psyche" else None
        if isinstance(a, dict) and a.get("identity") and a["identity"] not in kept:   # a stance toward a character who left: its name as a free subject
            i = a["identity"]; src = identities.get(i) or {}
            node["about"] = {"label": {(src.get("language") or "en"): src.get("name") or i}}
            changed = True
            out.append(f"psyche.{vid}: about: {i} is not in this file any more — kept as the subject {src.get('name') or i}")
        if changed:
            (dst / rel).write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return out


# ---- memories (RFC 0002 § 5.7, § 5.8, § 4.5) ---------------------------------------------------------------------

def _memory_variants(m: dict) -> dict:
    return ((m.get("elements") or {}).get("memories") or {}).get("variants") or {}


def _prune_assets(dst: Path, m: dict, freed: set[str]) -> None:
    """Remove the assets in `freed` that no variant uses any more (file and manifest entry); fix primary images."""
    from .model import variant_asset_ids
    still = {aid for e in (m.get("elements") or {}).values() for v in (e.get("variants") or {}).values() for aid in variant_asset_ids(v)}
    gone = freed - still
    for a in list(m.get("assets") or []):
        if a["id"] in gone or a.get("source") in gone:
            if a.get("path") and (dst / a["path"]).is_file():
                (dst / a["path"]).unlink()
            m["assets"].remove(a)
    for p in (m.get("presets") or {}).values():
        if p.get("primary_image") in gone:
            p.pop("primary_image")


def _unlist_variant(m: dict, cat: str, vid: str) -> None:
    for p in (m.get("presets") or {}).values():
        for key in ("slots", "alternatives"):
            if (p.get(key) or {}).get(cat):
                p[key][cat] = [x for x in p[key][cat] if x != vid]
                if not p[key][cat]:
                    del p[key][cat]


def drop_dangling_memory_links(dst: Path, m: dict) -> list[str]:
    """Links whose target node is no longer in the file are removed from the node files (an extract of one character
    loses the `same-event` links to the others'); psyche nodes (RFC 0004) likewise, `identities/<id>` targets included.
    Returns "vid → target" for each dropped link."""
    E = m.get("elements") or {}
    ids = m.get("identities") or {}
    dropped = []
    for vid, v, fld in [(k, x, "memory") for k, x in _memory_variants(m).items()] + [(k, x, "node") for k, x in (((E.get("psyche") or {}).get("variants")) or {}).items()]:
        rel = v.get(fld)
        if not rel or not (dst / rel).is_file():
            continue
        try:
            node = json.loads((dst / rel).read_text("utf-8"))
        except Exception:
            continue
        keep = []
        for ln in node.get("links") or []:
            cat, _, tgt = str(ln.get("to", "")).partition("/")
            if tgt in (ids if cat == "identities" else ((E.get(cat) or {}).get("variants") or {})):
                keep.append(ln)
            else:
                dropped.append(f"{vid} → {ln.get('to')}")
        changed = len(keep) != len(node.get("links") or [])
        if changed:
            if keep:
                node["links"] = keep
            else:
                node.pop("links", None)
        ab = node.get("about") if isinstance(node.get("about"), dict) else {}
        if ab.get("node") or ab.get("identity"):          # a stance about a node (or a character) that left: the subject goes too, never its label (hunt H4-02 / H4-05)
            cat, _, tgt = str(ab.get("node") or "").partition("/")
            gone_node = bool(ab.get("node")) and tgt not in ((E.get(cat) or {}).get("variants") or {})
            gone_id = bool(ab.get("identity")) and ab["identity"] not in ids and bool(ids)
            if gone_node or gone_id:
                dropped.append(f"{vid} → about {ab.get('node') or ab.get('identity')}")
                node.pop("about"); changed = True
        if changed:
            (dst / rel).write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return dropped


def _memory_media_off(dst: Path, m: dict, vid: str) -> set[str]:
    """Take the media off one memory node (the gist stays): variant `media` / `media_from` / `nudity`, node `explicit`.
    Nodes that borrowed these media through `media_from` lose them too. Returns the freed asset ids."""
    V = _memory_variants(m)
    v = V.get(vid) or {}
    freed = set(v.pop("media", None) or [])
    v.pop("media_from", None); v.pop("nudity", None)
    rel = v.get("memory")
    if rel and (dst / rel).is_file():
        try:
            node = json.loads((dst / rel).read_text("utf-8"))
            if node.pop("explicit", None) is not None:
                (dst / rel).write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", "utf-8")
        except Exception:
            pass
    for ovid, ov in V.items():
        if str(ov.get("media_from") or "").partition("/")[2] == vid:
            freed |= _memory_media_off(dst, m, ovid)
    return freed


def explicit_memory_split(m: dict, nodes: dict | None = None) -> tuple[list[str], list[str]]:
    """The explicit memories of a manifest (variant `nudity: true` or node `explicit`), as (with media, without media).
    The all-audiences purge takes the media off the first (RFC 0002 § 5.8: the gist stays) and removes the second whole:
    without a media, what is explicit is the text itself (review of 13 Nov., ED-02)."""
    V = _memory_variants(m)
    nodes = nodes or {}
    hit = [vid for vid, v in V.items() if v.get("nudity") is True or (nodes.get(vid) or {}).get("explicit")]
    with_media = [vid for vid in hit if V[vid].get("media") or V[vid].get("media_from")]
    return with_media, [vid for vid in hit if vid not in with_media]


def strip_explicit_memory_media(dst: Path) -> list[str]:
    """All-audiences purge of the memories: an explicit memory with media keeps its gist and loses its media (RFC 0002
    § 5.8); one without media is removed whole (ED-02). Returns "vid (media only)" / "vid" per memory touched."""
    from .memories import load_nodes
    m = json.loads((dst / "manifest.json").read_text("utf-8"))
    with_media, whole = explicit_memory_split(m, load_nodes(dst, m))
    if not with_media and not whole:
        return []
    freed = set()
    for vid in with_media:
        freed |= _memory_media_off(dst, m, vid)
    _prune_assets(dst, m, freed)
    if whole:
        _drop_memory_variants(dst, m, _with_heirs(m, "memories", "memory", whole))
    (dst / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return [f"{vid} (media only)" for vid in with_media] + whole


def strip_foreign_real_media(dst: Path, kept_identities: set[str], identities: dict | None = None) -> list[str]:
    """Extraction guard (RFC 0002 § 4.5): media showing a real person who is not among `kept_identities` are dropped.
    `identities` is the source file's table (the extract no longer holds the other characters)."""
    from .memories import load_nodes, shows_other_real_person
    m = json.loads((dst / "manifest.json").read_text("utf-8"))
    nodes = load_nodes(dst, m)
    hit = [vid for vid, node in nodes.items()
           if (_memory_variants(m).get(vid) or {}).get("media") or (_memory_variants(m).get(vid) or {}).get("media_from")
           if shows_other_real_person(m, vid, node, kept_identities, identities)]
    if not hit:
        return []
    freed = set()
    for vid in hit:
        freed |= _memory_media_off(dst, m, vid)
    _prune_assets(dst, m, freed)
    (dst / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return hit


def _with_heirs(m: dict, cat: str, fld: str, hit: list[str]) -> list[str]:
    """`hit` plus the variants that inherit (derives_from) the node FILE of one of them: such a variant has no words of its
    own — it is the personal node under another id, and leaves with it."""
    from .model import resolve_variant
    V = ((m.get("elements") or {}).get(cat) or {}).get("variants") or {}
    out = list(hit)
    files = {str((resolve_variant(m, cat, h) or {}).get(fld) or "") for h in hit} - {""}
    for vid in V:
        if vid not in out and V[vid].get("derives_from") and not V[vid].get(fld) and str((resolve_variant(m, cat, vid) or {}).get(fld) or "") in files:
            out.append(vid)
    return out


def drop_personal_memories(dst: Path) -> list[str]:
    """RFC 0002 § 5.7: `visibility: personal` nodes are a user's data — removed with their files, unlisted from presets."""
    from .memories import load_nodes
    m = json.loads((dst / "manifest.json").read_text("utf-8"))
    nodes = load_nodes(dst, m)
    hit = [vid for vid, node in nodes.items() if node.get("visibility") == "personal"]
    if not hit:
        return []
    hit = _with_heirs(m, "memories", "memory", hit)
    _drop_memory_variants(dst, m, hit)
    (dst / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return hit


def _drop_memory_variants(dst: Path, m: dict, hit: list[str]) -> None:
    """Remove the memories `hit` whole (variant, folder, preset lists, links to them, the assets only they used); the
    manifest `m` is edited in place, not written."""
    from .model import resolve_variant, variant_asset_ids
    V = _memory_variants(m)
    for vid in list(V):                     # a kept memory derived from a personal one keeps its words, not the user's files (hunt H1-18)
        if vid not in hit and V[vid].get("derives_from") in hit:
            own = V[vid]
            V[vid] = {k: x for k, x in (resolve_variant(m, "memories", vid) or {}).items() if k not in ("_id", "derives_from")}
            for k in ("media", "media_from", "nudity", "age"):
                if k not in own:
                    V[vid].pop(k, None)
    freed = set()
    for vid in hit:
        for ovid, ov in V.items():          # a node that borrowed the media of a personal node loses them: the files leave with the personal node (RFC 0002 § 5.7)
            if ovid not in hit and str(ov.get("media_from") or "").partition("/")[2] == vid:
                ov.pop("media_from")
        v = V.pop(vid)
        freed |= variant_asset_ids(v)
        _unlist_variant(m, "memories", vid)
        folder = dst / "elements" / "memories" / vid
        if folder.is_dir():
            shutil.rmtree(folder)
    # a psyche node illustrated by a personal memory's image (RFC 0004 § 3 decies) loses that image: the file leaves with the
    # memory, a user's data does not stay behind as an illustration; the node itself stays
    for pv in ((m.get("elements") or {}).get("psyche") or {}).get("variants", {}).values():
        if isinstance(pv.get("media"), list) and freed & set(pv["media"]):
            pv["media"] = [x for x in pv["media"] if x not in freed]
            if not pv["media"]:
                pv.pop("media")
    if not V:
        m["elements"].pop("memories", None)
        md = dst / "elements/memories"
        if md.is_dir() and not any(md.iterdir()):
            md.rmdir()
    drop_dangling_memory_links(dst, m)
    _prune_assets(dst, m, freed)


def unlist_memory(m: dict, vid: str, pid: str) -> bool:
    """Take memory `vid` out of preset `pid`'s list (an inherited list is copied first, so the parent keeps it); the manifest is
    edited in place. Returns whether the preset listed it."""
    from .model import resolve_preset_slots
    P = m.get("presets") or {}
    if pid not in P:
        raise ValueError(f"unknown preset {pid!r}")
    eff = list(resolve_preset_slots(m, pid).get("memories") or [])
    if vid not in eff:
        return False
    for q in P:                                            # a preset that inherits pid's list keeps what it had
        if q != pid and "memories" not in (P[q].get("slots") or {}):
            r, seen = P[q].get("extends"), {q}
            while r in P and r not in seen and r != pid and "memories" not in (P[r].get("slots") or {}):
                seen.add(r); r = P[r].get("extends")
            if r == pid:
                P[q].setdefault("slots", {})["memories"] = list(resolve_preset_slots(m, q).get("memories") or [])
    sl = P[pid].setdefault("slots", {})
    sl["memories"] = [x for x in eff if x != vid]
    return True


def lived_young_listings(m: dict, nodes: dict) -> list[tuple[str, str]]:
    """(preset, memory) pairs where a young preset (under 18 or of unknown age) lists a `lived` memory lived after its present
    — a file written by 1.2.2 lists a lived memory in every preset (selection.lived_out_of_reach)."""
    from .memories import preset_memories
    from .selection import lived_out_of_reach
    out = []
    for pid in m.get("presets") or {}:
        oor = lived_out_of_reach(m, nodes, pid)
        out += [(pid, v) for v in preset_memories(m, pid) if v in nodes and oor(v)]
    return out


def unlist_explicit_from_minors(dst: Path) -> list[tuple[str, str]]:
    """Unlist every explicit (or nude) memory from the presets under 18 or of unknown age (convert.minor_reason); a memory no
    preset lists any more is removed whole with its media. `cof extract` runs it whatever the flags (hard rule 1, 1.2.3)."""
    from .convert import minor_reason
    from .memories import load_nodes, preset_memories
    from .model import resolve_variant
    mp = dst / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    nodes = load_nodes(dst, m)
    pairs = []
    for pid in m.get("presets") or {}:
        if not minor_reason(m, pid):
            continue
        pairs += [(pid, v) for v in preset_memories(m, pid)
                  if (nodes.get(v) or {}).get("explicit") or (resolve_variant(m, "memories", v) or {}).get("nudity") is True]
    if not pairs:
        return []
    for pid, vid in pairs:
        unlist_memory(m, vid, pid)
    listed = {v for p in (m.get("presets") or {}) for v in preset_memories(m, p)}
    gone = sorted({v for _, v in pairs} - listed)
    if gone:
        _drop_memory_variants(dst, m, gone)
    mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return pairs


def flagged_young_listings(m: dict, nodes: dict) -> list[tuple[str, str]]:
    """(preset, memory) pairs where a preset of a minor or of unknown age (convert.minor_reason, as the explicit memories) lists a
    conversation the import flagged as mentioning sexual content (memories.SEXUAL_MENTION_TAG) — hard rule 1, 1.2.3.1."""
    from .convert import minor_reason
    from .memories import mentions_sexual, preset_memories
    out = []
    for pid in m.get("presets") or {}:
        if minor_reason(m, pid):
            out += [(pid, v) for v in preset_memories(m, pid) if mentions_sexual(nodes.get(v))]
    return out


def unlist_flagged_from_young(m: dict, nodes: dict) -> list[tuple[str, str]]:
    """Take every flagged conversation (flagged_young_listings) out of the memory lists of the presets of a minor or of unknown
    age; the manifest is edited in place, the memory stays in the file for the adult presets (and for the author, who can remove
    a wrong flag). Used by `cof import`, `cof merge` and `cof extract`. Returns the (preset, memory) pairs."""
    pairs = flagged_young_listings(m, nodes)
    for pid, vid in pairs:
        unlist_memory(m, vid, pid)
    return pairs


def flagged_young_line(m: dict, pairs: list[tuple[str, str]]) -> list[str]:
    """One line per character: how many flagged conversations its young presets do not list, and how to correct a wrong flag."""
    from .memories import SEXUAL_MENTION_TAG
    by: dict[str, set] = {}
    for pid, vid in pairs:
        by.setdefault(preset_owner(m, pid) or "", set()).add(vid)
    out = []
    for iid, vids in by.items():
        name = (((m.get("identities") or {}).get(iid) or {}).get("name") or m.get("name") or iid or "?")
        out.append(f"{len(vids)} conversation(s) mentioning sexual content are not listed in the presets of “{name}” that are a minor's or have no age in the file (treated as a minor). "
                   f"If the flag is wrong, remove it on the conversation concerned: the tag {SEXUAL_MENTION_TAG} in its memory.json "
                   f"({', '.join(sorted(vids)[:5])}{'…' if len(vids) > 5 else ''}), then list it again in the preset's slots.memories.")
    return out


def unlist_flagged_from_young_dir(dst: Path) -> list[str]:
    """`cof extract`: unlist_flagged_from_young on the folder `dst`; a flagged conversation no preset lists any more is removed
    whole with its transcript (as the explicit memories, unlist_explicit_from_minors). Returns the lines to print."""
    from .memories import load_nodes, preset_memories
    mp = dst / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    pairs = unlist_flagged_from_young(m, load_nodes(dst, m))
    if not pairs:
        return []
    listed = {v for p in (m.get("presets") or {}) for v in preset_memories(m, p)}
    gone = sorted({v for _, v in pairs} - listed)
    if gone:
        _drop_memory_variants(dst, m, gone)
    mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return flagged_young_line(m, pairs)


def unlist_lived_from_young(dst: Path) -> list[tuple[str, str]]:
    """Unlist every lived memory a young preset must never see (1.2.3); a memory no preset lists any more is removed whole.
    Used by `cof extract` (always: hard rule 1) and `cof memory unlist --lived-young`. Returns the (preset, memory) pairs."""
    from .memories import load_nodes
    mp = dst / "manifest.json"
    m = json.loads(mp.read_text("utf-8"))
    nodes = load_nodes(dst, m)
    pairs = lived_young_listings(m, nodes)
    if not pairs:
        return []
    for pid, vid in pairs:
        unlist_memory(m, vid, pid)
    from .memories import preset_memories
    listed = {v for p in (m.get("presets") or {}) for v in preset_memories(m, p)}
    gone = sorted({v for _, v in pairs} - listed)
    if gone:
        _drop_memory_variants(dst, m, gone)
    mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return pairs


def extract_tag(src: Path, dst: Path, tids: list[str]) -> dict:
    """Keep the presets carrying ALL the given tags (intersection), and what they reference."""
    m = json.loads((src / "manifest.json").read_text("utf-8"))
    T = {t.get("id"): t for t in m.get("preset_tags") or []}
    for tid in tids:
        if tid not in T:
            raise ValueError(f"unknown tag: {tid}")
    pids = [p for p in (m.get("presets") or {}) if all(p in (T[t].get("presets") or []) for t in tids)]
    if not pids:
        raise ValueError("no preset carries " + " + ".join(tids))
    return extract_presets(src, dst, pids, tags=tids)


def extract_presets(src: Path, dst: Path, pids: list[str], tags: list[str] | None = None, cast_cleanup: bool = True) -> dict:
    """Keep what the presets reference. On a cast file, the characters no preset keeps leave the file: their relations are
    dropped and the `who` entries that named them become plain persons (as `extract --identity` does; `cast_cleanup=False`
    lets that caller do it itself and report it)."""
    m = json.loads((src / "manifest.json").read_text("utf-8"))
    for pid in pids:
        if pid not in (m.get("presets") or {}):
            raise ValueError(f"unknown preset: {pid}")
    dst.mkdir(parents=True, exist_ok=True)
    sel = set(pids)
    keep_v: set[tuple[str, str]] = set()
    out_presets = {}
    for pid in pids:
        p = json.loads(json.dumps(m["presets"][pid]))
        slots = resolve_preset_slots(m, pid)
        alts = preset_alternatives(m, pid)
        if p.get("extends") in sel:          # parent kept: keep inheritance as is
            own = p.get("slots") or {}
        else:                                 # parent dropped: flatten (slots, alternatives, primary image)
            own = slots; p.pop("extends", None)
            if alts:
                p["alternatives"] = alts
            q, seen = pid, set()               # an explicit primary image inherited from a dropped parent is copied
            while q in (m.get("presets") or {}) and q not in seen and not p.get("primary_image"):
                seen.add(q)
                p["primary_image"] = m["presets"][q].get("primary_image")
                q = m["presets"][q].get("extends")
            if not p.get("primary_image"):
                p.pop("primary_image", None)
        p["slots"] = own
        out_presets[pid] = p
        for cat, vids in [*slots.items(), *alts.items()]:
            for vid in vids:
                cur = vid
                while cur and (cat, cur) not in keep_v:
                    keep_v.add((cat, cur))
                    cur = (m["elements"].get(cat, {}).get("variants", {}).get(cur) or {}).get("derives_from")
    # what the kept memories point at outside their category (RFC 0002 § 3): the place of a memory (`where.environment`),
    # its objects (`what[].item`, RFC 0005 § 2.6) and the elements its links name (a garment, an accessory, a place) travel
    # with the memory, whether or not the preset lists them; likewise the places and objects of the kept psyche nodes
    for cat, vid in sorted(keep_v):
        if cat not in ("memories", "psyche"):
            continue
        rel = (m["elements"][cat]["variants"].get(vid) or {}).get("memory" if cat == "memories" else "node")
        try:
            node = json.loads((src / rel).read_text("utf-8")) if rel else {}
        except (OSError, ValueError):
            node = {}
        if not isinstance(node, dict):
            node = {}
        places = node.get("where") if isinstance(node.get("where"), list) else [node.get("where")]
        refs = [str((p_ or {}).get("environment") or "") for p_ in places if isinstance(p_, dict) or p_ is None]
        refs += [str(o_.get("item") or "") for o_ in node.get("what") or [] if isinstance(o_, dict)]
        if cat == "memories":
            refs += [str(l.get("to") or "") for l in node.get("links") or []]
        for ref in refs:
            rcat, _, rvid = ref.partition("/")
            if not rvid or rcat in ("memories", "psyche") or rvid not in (m["elements"].get(rcat, {}).get("variants") or {}):
                continue
            cur = rvid
            while cur and (rcat, cur) not in keep_v:
                keep_v.add((rcat, cur))
                cur = (m["elements"][rcat]["variants"].get(cur) or {}).get("derives_from")
    out = json.loads(json.dumps(m))
    out["elements"] = {}
    keep_assets: set[str] = set()
    for cat, vid in sorted(keep_v):
        v = json.loads(json.dumps(m["elements"][cat]["variants"][vid]))
        if cat == "memories" and v.get("media_from"):
            # shared media (RFC 0002 § 4.5): when the node the media come from leaves the file, the list is copied here
            from .memories import effective_media
            tgt = str(v["media_from"]).partition("/")[2]
            if ("memories", tgt) not in keep_v:
                med = effective_media(m, vid)
                v.pop("media_from")
                if med:
                    v["media"] = med
        out["elements"].setdefault(cat, {"variants": {}})["variants"][vid] = v
        for lst in ("images", "derived", "samples", "clips", "videos", "files", "media"):
            keep_assets |= set(v.get(lst) or [])
        if isinstance(v.get("mesh"), dict):
            keep_assets |= set(v["mesh"].get("textures") or [])
        if cat == "identity_weights" and v.get("spec") and (src / v["spec"]).is_file():
            w = json.loads((src / v["spec"]).read_text("utf-8"))
            if w.get("file"):
                keep_assets.add(w["file"])
        _copy_variant_files(src, dst, v, "x")
    out["presets"] = out_presets
    out["default_preset"] = m.get("default_preset") if m.get("default_preset") in sel else pids[0]
    kept = []                                   # tags are kept, restricted to the exported presets
    for tg in m.get("preset_tags") or []:
        pres = [p for p in tg.get("presets") or [] if p in sel]
        if pres:
            kept.append({**tg, "presets": pres})
    if kept:
        out["preset_tags"] = kept
    else:
        out.pop("preset_tags", None)
    idents = {out_presets[p].get("identity") or m.get("default_identity") for p in pids}
    if m.get("identities"):
        out["identities"] = {i: m["identities"][i] for i in idents if i in m["identities"]}
        dp_ident = out_presets[out["default_preset"]].get("identity") or m.get("default_identity")
        if dp_ident in out["identities"]:
            out["default_identity"] = dp_ident
            for k in ("name", "nickname", "summary", "fictional", "public_figure", "morphology"):
                if m["identities"][dp_ident].get(k) is not None:
                    out[k] = m["identities"][dp_ident][k]
                elif k == "public_figure":
                    out.pop(k, None)
        if len(out["identities"]) == 1:                  # one character left: its rights become the file's
            only = next(iter(out["identities"].values()))
            if only.get("rights"):
                out["rights"] = {**(out.get("rights") or {}), **only["rights"]}
            if only.get("consent"):
                out.setdefault("rights", {})["consent"] = only["consent"]
        for iid, ident in out["identities"].items():
            if ident.get("default_preset") and ident["default_preset"] not in sel:
                ident.pop("default_preset")
        # review of the r35 merge (B-3, hard rule 2): the root rights.consent is the source's default character's — it leaves with that
        # character, never lands on another one (which would then read « fictional + a real person's consent »)
        src_def = m.get("default_identity") or next(iter(m["identities"]), None)
        if src_def not in out["identities"] and isinstance(out.get("rights"), dict) and out["rights"].get("consent") is not None:
            only_c = next(iter(out["identities"].values())).get("consent") if len(out["identities"]) == 1 else None
            out["rights"]["consent"] = only_c if only_c else None
    out["assets"] = []
    for a in m.get("assets", []):
        if a["id"] in keep_assets or a.get("source") in keep_assets:
            out["assets"].append(a)
            for fld in ("path", "transcript"):
                if a.get(fld) and (src / a[fld]).is_file():
                    copy_rel(src, a[fld], dst)
    # a consent's proof file travels with its record only (review of the r35 merge, B-3): the proofs of the consents that stay behind stay behind
    def _proofs(mm):
        cs = [(mm.get("rights") or {}).get("consent")] + [(i or {}).get("consent") for i in (mm.get("identities") or {}).values()]
        return {pf.get("path") for c in cs if isinstance(c, dict) for pf in (c.get("proof") or []) if isinstance(pf, dict) and pf.get("path")}
    left_behind = _proofs(m) - _proofs(out)
    for d in ("rights",):
        if (src / d).is_dir():
            shutil.copytree(src / d, dst / d, dirs_exist_ok=True,           # never version control nor OS debris (H28)
                            ignore=lambda _dir, names: [n for n in names if ignored_kind(n) or ignored_kind(n + "/x")
                                                        or (Path(_dir) / n).relative_to(src).as_posix() in left_behind])
    out["id"] = ulid_like()
    tag = ("#tags=" + "+".join(tags)) if tags else f"#preset={pids[0]}"
    out.setdefault("provenance", {})["source"] = list(dict.fromkeys((m.get("provenance", {}).get("source") or []) + [f"cof:{m.get('id')}{tag}"]))
    out["provenance"]["modified"] = NOW(); out["provenance"]["generator"] = "cof-cli extract"
    for k in ("completeness", "coverage", "thumbnail"):
        out.pop(k, None)
    (dst / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", "utf-8")
    drop_dangling_memory_links(dst, out)
    if (out["elements"].get("psyche") or {}).get("variants"):       # RFC 0004 § 3 sexies: a contradiction whose two sides did not both come along is dropped
        from .psyche import prune_orphan_contradictions
        if prune_orphan_contradictions(dst, out):
            (dst / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", "utf-8")
    if cast_cleanup and m.get("identities") and set(out.get("identities") or {}) < set(m["identities"]):
        # review of the r35 merge (C5): a character named by a kept memory or node (`who`, `about.identity`) keeps a minimal identity record,
        # as the builder's « Exporter le .cof » writes it — name, fictional (and public_figure), its rights as recorded (consent, permissions),
        # morphology.class (required by the schema) — and no content; it was dropped and the `who` rewritten as a plain person
        cited = _cited_identities(dst, out, m)
        if cited:
            for i in cited:
                out["identities"][i] = _cited_record(m, i)
                for pf in (out["identities"][i].get("consent") or {}).get("proof") or []:     # its consent's proof travels with it
                    if isinstance(pf, dict) and pf.get("path") and (src / pf["path"]).is_file() and not (dst / pf["path"]).exists():
                        copy_rel(src, pf["path"], dst)
            (dst / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", "utf-8")
        from .cast import drop_foreign_relations
        drop_foreign_relations(out)
        (dst / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", "utf-8")
        kept_ids = set(out.get("identities") or {})              # RFC 0002 § 4.5 on every extraction (hunt H1-08): media of a real person whose consent record stays behind stay behind too
        strip_foreign_real_media(dst, kept_ids, m["identities"])
        from .psyche import strip_foreign_real_images
        strip_foreign_real_images(dst, kept_ids, m["identities"])
        relabel_departed_identities(dst, json.loads((dst / "manifest.json").read_text("utf-8")), m["identities"])
        out = json.loads((dst / "manifest.json").read_text("utf-8"))
    return out


def _cited_identities(dst: Path, out: dict, m: dict) -> list[str]:
    """The characters of the source `m` that a kept memory or psyche node of `dst` names (`who[].identity`, `about.identity`) and that
    are not in the extract `out`."""
    kept, ids, found = set(out.get("identities") or {}), m.get("identities") or {}, []
    E = out.get("elements") or {}
    for cat, fld in (("memories", "memory"), ("psyche", "node")):
        for v in ((E.get(cat) or {}).get("variants") or {}).values():
            rel = v.get(fld)
            try:
                node = json.loads((dst / rel).read_text("utf-8")) if rel else {}
            except (OSError, ValueError):
                continue
            refs = [w.get("identity") for w in node.get("who") or [] if isinstance(w, dict)]
            if isinstance(node.get("about"), dict):
                refs.append(node["about"].get("identity"))
            for i in refs:
                if isinstance(i, str) and i != "self" and i in ids and i not in kept and i not in found:
                    found.append(i)
    return found


def _cited_record(m: dict, iid: str) -> dict:
    """The minimal record of a cited character (see extract_presets): its rights exactly as recorded, nothing of its content."""
    src = (m.get("identities") or {}).get(iid) or {}
    rec = {"name": src.get("name") or iid, "fictional": src.get("fictional")}
    if src.get("public_figure") is not None:
        rec["public_figure"] = src["public_figure"]
    rec["morphology"] = {"class": ((src.get("morphology") or {}).get("class")) or "human"}
    consent = src.get("consent")
    if consent is None and iid == (m.get("default_identity") or next(iter(m.get("identities") or {}), None)):
        consent = (m.get("rights") or {}).get("consent")          # the default character's consent may live in rights.consent only
    if consent is not None:
        rec["consent"] = consent
    if src.get("rights") is not None:
        rec["rights"] = src["rights"]
    return rec


def strip_intimate(dst: Path) -> list[str]:
    """Safe-for-work slice: remove every `intimate` variant (and the files only it used), drop it from presets,
    and set allowSexualUsage to false everywhere (root, characters, presets). Returns the removed variant ids."""
    from .model import variant_asset_ids
    mem_hit = strip_explicit_memory_media(dst)                  # memories: the gist stays, the media go (RFC 0002 § 5.8)
    from .psyche import strip_nude_images
    psy_hit = strip_nude_images(dst)                            # psyche nodes: the words stay, the images go (RFC 0004 § 3 decies)
    m = json.loads((dst / "manifest.json").read_text("utf-8"))
    V = ((m.get("elements") or {}).get("appearance") or {}).get("variants") or {}
    gone = [vid for vid, v in V.items() if v.get("kind") == "intimate" or v.get("nudity") is True]
    extra_freed, extra_gone = set(), [f"memories.{x}" for x in mem_hit] + [f"psyche.{x} (images only)" for x in psy_hit]
    for cat, e in (m.get("elements") or {}).items():          # nude variants of other categories (posture photos…)
        if cat in ("appearance", "memories", "psyche"):
            continue
        for vid in [k for k, v in ((e or {}).get("variants") or {}).items() if (v or {}).get("nudity") is True]:
            extra_freed |= variant_asset_ids(e["variants"].pop(vid)); extra_gone.append(f"{cat}.{vid}")
            for p in (m.get("presets") or {}).values():
                for key in ("slots", "alternatives"):
                    if (p.get(key) or {}).get(cat):
                        p[key][cat] = [x for x in p[key][cat] if x != vid]
    freed = set(extra_freed)
    for vid in gone:
        freed |= variant_asset_ids(V.pop(vid))
    still = {aid for e in (m.get("elements") or {}).values() for v in (e.get("variants") or {}).values() for aid in variant_asset_ids(v)}
    for a in list(m.get("assets") or []):
        if a["id"] in freed - still or a.get("source") in freed - still:
            if a.get("path") and (dst / a["path"]).is_file():
                (dst / a["path"]).unlink()
            m["assets"].remove(a)
    # the folder of a removed variant goes with it: a LoRA (weights.json `file`) or a 3D avatar (`path`) names its file
    # outside any asset list, and the file stayed behind (hunt H1-16)
    removed = [("appearance", v) for v in gone] + [tuple(x.split(".", 1)) for x in extra_gone if " (" not in x]
    def _uses_path(pref: str) -> bool:
        return any(isinstance(x, str) and x.startswith(pref) for e in (m.get("elements") or {}).values() for v in (e.get("variants") or {}).values() for x in v.values()) or \
            any(isinstance(v.get("mesh"), dict) and str(v["mesh"].get("path") or "").startswith(pref) for e in (m.get("elements") or {}).values() for v in (e.get("variants") or {}).values())
    for cat, vid in removed:
        pref = f"elements/{cat}/{vid}/"
        for a in list(m.get("assets") or []):
            if str(a.get("path") or "").startswith(pref) and a["id"] not in still:
                if (dst / a["path"]).is_file():
                    (dst / a["path"]).unlink()
                m["assets"].remove(a)
        if (dst / pref).is_dir() and not _uses_path(pref) and not any(str(a.get("path") or "").startswith(pref) for a in m.get("assets") or []):
            shutil.rmtree(dst / pref)
    for p in (m.get("presets") or {}).values():
        for key in ("slots", "alternatives"):
            if (p.get(key) or {}).get("appearance"):
                p[key]["appearance"] = [x for x in p[key]["appearance"] if x not in gone]
        if (p.get("permissions_override") or {}).get("allowSexualUsage"):
            p["permissions_override"]["allowSexualUsage"] = False
        if p.get("primary_image") and p["primary_image"] in freed - still:
            p.pop("primary_image")
    for r in [m.get("rights") or {}] + [(i or {}).get("rights") or {} for i in (m.get("identities") or {}).values()]:
        if "permissions" in r:
            r["permissions"]["allowSexualUsage"] = False
    tc = (m.get("tags") or {}).get("content")
    if isinstance(tc, list) and ({"nudity", "sexual"} & set(tc)):   # for all audiences: neither nudity nor sexual content is declared any more (ED-02, ED-13)
        tc[:] = [c for c in tc if c not in ("nudity", "sexual")] or ["none"]
    (dst / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    # RFC 0004 § 3 septies: the risk purge is a separate switch (`--no-risk`); the all-audiences slice touches explicit memories and media only
    return gone + extra_gone


def strip_card_payloads_dir(dst: Path) -> list[str]:
    """The cards of an extracted folder lose the CARD_PAYLOADS a ≤ 1.1.1 tool kept (a user's chat, an avatar data URL):
    a user's data never travels with an extraction (hunt H1-12). Returns one note per card touched."""
    from .convert import strip_card_payloads
    m = json.loads((dst / "manifest.json").read_text("utf-8"))
    notes = []
    for vid, v in (((m.get("elements") or {}).get("personality") or {}).get("variants") or {}).items():
        rel = v.get("card")
        if not isinstance(rel, str) or not (dst / rel).is_file():
            continue
        try:
            card = json.loads((dst / rel).read_text("utf-8"))
        except Exception:
            continue
        gone = strip_card_payloads(card)
        if gone:
            (dst / rel).write_text(json.dumps(card, ensure_ascii=False, indent=2) + "\n", "utf-8")
            notes.append(f"personality.{vid}: a user's personal data removed from the card (data.extensions." + ", data.extensions.".join(gone) + ")")
    return notes


def set_person_status(m: dict, status: str, iid: str | None = None) -> list[str]:
    """`cof rights person`: the « Fictif ? » answer of one character — `fictional`, `private` (a real non-public person,
    consent required) or `public` (a real public person declared by the author, consent recommended; decision of 13 Nov.
    2026). Format 1.2 has no field for « public »: `public_figure: true` beside `fictional` on the character's record (the
    identity, and the root copy when it is the default character or the file has no identities), the 1.2.3 tooling
    convention of docs/IMPLEMENTING.md « Real persons ». Returns the records changed ("root", identity ids)."""
    if status not in ("fictional", "private", "public"):
        raise ValueError("status is fictional, private or public")
    ids = m.get("identities") if isinstance(m.get("identities"), dict) else {}
    if iid is not None and iid not in ids:
        raise ValueError(f"unknown identity {iid!r}" + (f" (the file has: {', '.join(ids)})" if ids else " (the file has no identities table)"))
    if iid is None and len(ids) > 1:
        raise ValueError(f"several characters: name one with --identity ({', '.join(ids)})")
    target = iid or (next(iter(ids)) if ids else None)
    recs = ([("root", m)] if not ids or target == m.get("default_identity") or len(ids) == 1 else []) + ([(target, ids[target])] if target else [])
    for _, r in recs:
        r["fictional"] = status == "fictional"
        if status == "public":
            r["public_figure"] = True
        else:
            r.pop("public_figure", None)
    return [k for k, _ in recs]


def ageless_text_signal(src, m: dict) -> str | None:
    """The quoted passages of a TEXT minor signal (best-effort detector), or None (owner's decision of 14 Nov. 2026: it asks, it never decides)."""
    from .agesignals import manifest_texts, signal_line, texts_signals
    sig = texts_signals(manifest_texts(src, m))
    return signal_line(sig) if sig else None


CONFIRM_HINT = "add --confirm-adult to declare the character adult anyway (your declaration, your responsibility)"


def ageless_refusal(src, m: dict, pid: str, stated: list | None = None, confirmed: bool = False) -> str | None:
    """Why « adult, no specific age » may not be declared on preset `pid` (decision A of 13 Nov. 2026), or None: an age under 18 that
    the preset's variants show (every image counted, the declaration left out), a preset of the file `pid` extends into that is under 18,
    an age under 18 stated by a source (`stated`: [(age, where)]), or the best-effort text signal of the card and summaries."""
    from .agesignals import manifest_texts, signal_line, texts_signals
    from .model import ADULT, preset_variant_age
    va = preset_variant_age(m, pid)
    if va is not None and va < ADULT:
        return f"preset {pid!r} shows an age of {va:g} (under {ADULT}): the lowest age wins — give the ages explicitly"
    for age, where in stated or []:
        if age is not None and age < ADULT:
            return f"{where} states an age of {age:g} (under {ADULT}) — an explicit age is required"
    sig = texts_signals(manifest_texts(src, m))
    if sig and not confirmed:   # a TEXT signal: an explicit confirmation is asked, never a flat refusal (1.2.3, owner 14 Nov.)
        return (f"the text suggests a minor ({signal_line(sig)}; best-effort detection: an adult who tells of their childhood or speaks of their child triggers it too) — "
                f"give an explicit age (--age N), or {CONFIRM_HINT}")
    return None


def set_ageless(src, m: dict, pids: list[str], on: bool, force_replace: bool = False, confirm_adult: bool = False) -> list[str]:
    """`cof age --adult | --remove`: write (or remove) « adult, no specific age » on presets — the 1.2.3 tooling convention
    age_override {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": true}. Refused (ValueError, nothing changed) on a
    minor signal (ageless_refusal) or over a stated age (a number already written; force_replace replaces one of 18 or more).
    Returns the notes to print."""
    from .agesignals import ageless_age, is_ageless_age
    from .model import ADULT, _age_value
    P = m.get("presets") if isinstance(m.get("presets"), dict) else {}
    notes = []
    for pid in pids:
        if pid not in P:
            raise ValueError(f"unknown preset {pid!r}" + (f" (the file has: {', '.join(P)})" if P else ""))
    for pid in pids:
        ao = P[pid].get("age_override")
        if not on:
            if is_ageless_age(ao):
                del P[pid]["age_override"]; notes.append(f"{pid}: « adult, no specific age » removed — the age is unknown again")
            else:
                notes.append(f"{pid}: no « adult, no specific age » declaration — nothing to remove")
            continue
        if is_ageless_age(ao):
            notes.append(f"{pid}: already « adult, no specific age »"); continue
        x = _age_value(ao)
        if x is not None and x < ADULT:
            raise ValueError(f"preset {pid!r} declares an age of {x:g} (under {ADULT}): « adult, no specific age » cannot replace it")
        if x is not None and not force_replace:
            raise ValueError(f"preset {pid!r} already states an age of {x:g}: it says more than « adult » — keep it, or --replace to drop it")
        why = ageless_refusal(src, m, pid, confirmed=confirm_adult)
        if why:
            raise ValueError(f"« adult, no specific age » refused: {why}")
        if confirm_adult and (q := ageless_text_signal(src, m)):
            notes.append(f"WARN: declared adult by the author despite a minor signal ({q}) — your declaration, your responsibility")
        P[pid]["age_override"] = ageless_age()
        notes.append(f"{pid}: adult (age not stated)" + (f" — replaces the stated age {x:g}" if x is not None else ""))
    return notes
