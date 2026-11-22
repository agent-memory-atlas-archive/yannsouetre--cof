"""r32-D: `cof merge` must write a file its own validator accepts when the second character has several presets.

Two defects of `merge_dirs` (reproduced on 0e25246 and in the published 1.2.2):
1. a preset's `extends` kept the bare parent id when that id already existed in the output — exactly the collision
   case (`default` → `m1-default`) — so the second character's presets inherited the FIRST character's preset;
2. the output copied the FIRST source's `cof` although another source declared a higher minor.
Every merged file here must validate with 1.2.3 and with the released 1.2.2 CLI, and every preset of every character must
resolve to the same elements as in its source file, inside its own character.
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.container import unpack
from cof_cli.model import preset_owner, resolve_preset_slots, resolve_preset_alternatives, variant_owner
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "viewer" / "samples"
CLI_122 = Path(os.environ.get("COF_REL_CLI") or "/home/claude/cof-work/cof-psyche/cli")   # COF_REL_CLI: where the released 1.2.2 CLI is


def _manifest(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def _sample(tmp: Path, name: str) -> Path:
    """A copy of a sample .cof (the merge reads it, never the original)."""
    dst = tmp / "src" / f"{name}.cof"
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SAMPLES / f"{name}.cof", dst)
    return dst


def _unpacked(tmp: Path, name: str, folder: str) -> Path:
    d = tmp / "src" / folder
    unpack(_sample(tmp, name), d)
    return d


def _rename_presets(d: Path, ren: dict[str, str], order: list[str] | None = None, **root) -> None:
    """Rename presets of an unpacked source (extends, tags and default_preset follow), optionally reorder them, set root fields."""
    m = _manifest(d)
    P = {ren.get(k, k): v for k, v in m["presets"].items()}
    for p in P.values():
        if p.get("extends"):
            p["extends"] = ren.get(p["extends"], p["extends"])
    if order:
        P = {k: P[k] for k in order}
    m["presets"] = P
    m["default_preset"] = ren.get(m["default_preset"], m["default_preset"])
    for t in m.get("preset_tags") or []:
        t["presets"] = [ren.get(x, x) for x in t["presets"]]
    m.update(root)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")


def _distinct_bytes(d: Path) -> None:
    """Make every file asset of an unpacked source differ by one trailing byte (sha256 and bytes updated)."""
    import hashlib
    m = _manifest(d)
    for a in m.get("assets") or []:
        f = d / a["path"] if a.get("path") else None
        if f and f.is_file():
            f.write_bytes(f.read_bytes() + b"\0")
            a["sha256"], a["bytes"] = hashlib.sha256(f.read_bytes()).hexdigest(), f.stat().st_size
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")


def _merge(tmp: Path, sources: list[Path], name="duo.cof") -> Path:
    out = tmp / "out" / name
    out.parent.mkdir(parents=True, exist_ok=True)
    main(["merge", *map(str, sources), "-o", str(out)])
    assert (out / "manifest.json").is_file(), "merge wrote nothing"
    return out


def _source_manifest(src: Path, tmp: Path) -> dict:
    if src.is_file():
        d = tmp / "peek" / src.name
        if not d.exists():
            unpack(src, d)
        return _manifest(d)
    return _manifest(src)


def _ver(v) -> tuple[int, int]:
    a, b = str(v).split(".")
    return int(a), int(b)


def _validates_123(out: Path) -> None:
    rep = Report()
    validate_dir(out, rep, recompute=True)
    assert rep.ok, rep.errors


def _validates_122(out: Path, tmp: Path) -> None:
    if not (CLI_122 / "cof_cli").is_dir():
        pytest.skip("the released 1.2.2 CLI is not here")
    env = dict(os.environ, PYTHONPATH=str(CLI_122))
    r = subprocess.run([sys.executable, "-m", "cof_cli.cli", "validate", str(out.resolve())], capture_output=True, text=True, env=env, cwd=tmp)
    assert r.returncode == 0 and r.stdout.strip().endswith("OK"), r.stdout[-3000:] + r.stderr[-2000:]


def _char_name(m: dict) -> str:
    di = m.get("default_identity")
    return ((m.get("identities") or {}).get(di) or {}).get("name") or m.get("name")


def _unprefix(n: int, x: str) -> str:
    return x[len(f"m{n}-"):] if x.startswith(f"m{n}-") else x


def _check_presets_kept(out_m: dict, n: int, src_m: dict) -> None:
    """Every preset of source n: one preset of the output, owned by that source's character, whose extends chain stays
    inside that character and maps onto the source chain, and which resolves to the same elements (through the renames)."""
    name = _char_name(src_m)
    iids = [i for i, x in out_m["identities"].items() if x.get("name") == name]
    assert len(iids) == 1, (name, out_m["identities"].keys())
    iid = iids[0]
    for pid in src_m["presets"]:
        cands = [c for c in (pid, f"m{n}-{pid}") if c in out_m["presets"] and preset_owner(out_m, c) == iid]
        assert len(cands) == 1, (n, pid, cands)
        new = cands[0]
        # the chain: each link owned by the same character, and the image of the source chain
        q, sq, seen = new, pid, set()
        while q:
            assert q not in seen, f"extends cycle at {q}"
            seen.add(q)
            assert q in out_m["presets"], f"{new}: extends {q}, not a preset of the output"
            assert out_m["presets"][q].get("identity") in (None, iid), (new, q, out_m["presets"][q].get("identity"))
            assert preset_owner(out_m, q) == iid, (new, q)
            assert _unprefix(n, q) == sq, (new, q, sq)
            q, sq = out_m["presets"][q].get("extends"), src_m["presets"][sq].get("extends")
        assert sq is None, (new, "the source chain is longer", sq)
        for fn in (resolve_preset_slots, resolve_preset_alternatives):
            got, want = fn(out_m, new), fn(src_m, pid)
            assert {k: [_unprefix(n, x) for x in v] for k, v in got.items()} == want, (fn.__name__, pid, new)
            for cat, vids in got.items():
                for vid in vids:
                    assert vid in out_m["elements"][cat]["variants"], (new, cat, vid)
                    assert variant_owner(out_m, cat, vid) == iid, (new, cat, vid, variant_owner(out_m, cat, vid))
    # the character's default preset is the image of its source default preset
    dp = out_m["identities"][iid].get("default_preset") or (out_m.get("default_preset") if iid == out_m.get("default_identity") else None)
    assert dp is not None and _unprefix(n, dp) == src_m["default_preset"] and preset_owner(out_m, dp) == iid, (iid, dp)
    # tags: each tag of the source still lists the images of its presets
    for t in src_m.get("preset_tags") or []:
        holders = [x for x in out_m.get("preset_tags") or [] if _unprefix(n, x["id"]) == t["id"] and x.get("label") == t.get("label")]
        assert holders, t["id"]
        listed = {p for x in holders for p in x["presets"] if preset_owner(out_m, p) == iid}
        assert {_unprefix(n, p) for p in listed} == set(t["presets"]), (t["id"], listed)


def _check(out: Path, tmp: Path, sources: list[Path], distinct=True) -> dict:
    out_m = _manifest(out)
    srcs = [_source_manifest(s, tmp) for s in sources]
    if distinct:
        for n, sm in enumerate(srcs):
            _check_presets_kept(out_m, n, sm)
    assert _ver(out_m["cof"]) == max(_ver(s["cof"]) for s in srcs), (out_m["cof"], [s["cof"] for s in srcs])
    _validates_123(out)
    _validates_122(out, tmp)
    return out_m


# ---- the reported case and its reverse -----------------------------------------------------------------------------

def test_wren_then_clara_validates_and_keeps_every_preset(tmp_path):
    srcs = [_sample(tmp_path, "wren-calloway"), _sample(tmp_path, "clara-mercier")]
    m = _check(_merge(tmp_path, srcs), tmp_path, srcs)
    assert m["presets"]["m1-default"]["identity"] == "id1"
    assert m["presets"]["en-manga"]["extends"] == "m1-default" and m["presets"]["fr-agent"]["extends"] == "fr"


def test_clara_then_wren_validates_and_keeps_every_preset(tmp_path):
    srcs = [_sample(tmp_path, "clara-mercier"), _sample(tmp_path, "wren-calloway")]
    m = _check(_merge(tmp_path, srcs), tmp_path, srcs)
    assert m["presets"]["look-f2"]["extends"] == "m1-default"


def test_cof_is_the_highest_of_the_sources_in_each_order(tmp_path):
    w, c = _sample(tmp_path, "wren-calloway"), _sample(tmp_path, "clara-mercier")
    assert _manifest_of(w, tmp_path)["cof"] == "1.1" and _manifest_of(c, tmp_path)["cof"] == "1.2"
    assert _manifest(_merge(tmp_path, [w, c], "wc.cof"))["cof"] == "1.2"
    assert _manifest(_merge(tmp_path, [c, w], "cw.cof"))["cof"] == "1.2"
    assert _manifest(_merge(tmp_path, [w, w], "ww.cof"))["cof"] == "1.1"     # nothing raises a version no source declares


def _manifest_of(src: Path, tmp: Path) -> dict:
    return _source_manifest(src, tmp)


# ---- harder shapes -------------------------------------------------------------------------------------------------

def test_child_before_its_parent_and_a_colliding_non_default_preset(tmp_path):
    """Wren rewritten: `look-f2` becomes `fr` (Clara has a `fr` too) and the children come BEFORE `default` in the file."""
    w = _unpacked(tmp_path, "wren-calloway", "wren-fr")
    _rename_presets(w, {"look-f2": "fr"}, order=["fr", "look-f3", "look-f4", "default"])
    assert list(_manifest(w)["presets"])[0] == "fr" and _manifest(w)["presets"]["fr"]["extends"] == "default"
    srcs = [_sample(tmp_path, "clara-mercier"), w]
    m = _check(_merge(tmp_path, srcs), tmp_path, srcs)
    assert m["presets"]["m1-fr"]["extends"] == "m1-default" and m["presets"]["m1-fr"]["identity"] == "wren-calloway"
    assert m["presets"]["fr"]["identity"] == "id1" and m["presets"]["fr-manga"]["extends"] == "fr"


def test_child_before_its_parent_in_the_first_position_too(tmp_path):
    """The rewritten Wren first, Clara second: now Clara's `fr` (a parent) is the one renamed, and its children follow it."""
    w = _unpacked(tmp_path, "wren-calloway", "wren-fr")
    _rename_presets(w, {"look-f2": "fr"}, order=["fr", "look-f3", "look-f4", "default"])
    srcs = [w, _sample(tmp_path, "clara-mercier")]
    m = _check(_merge(tmp_path, srcs), tmp_path, srcs)
    assert m["presets"]["m1-fr"]["identity"] == "id1" and m["presets"]["fr-manga"]["extends"] == "m1-fr"   # fr-manga does not collide, its parent does


def test_three_sources(tmp_path):
    """Wren, Clara and a third character built from Wren (another name ⇒ another character): every id collides twice."""
    twin = _unpacked(tmp_path, "wren-calloway", "twin")
    _rename_presets(twin, {}, order=["look-f4", "look-f3", "default", "look-f2"], name="Wren Twin")
    _distinct_bytes(twin)          # another character's face must not be the same bytes (a likeness is never shared)
    srcs = [_sample(tmp_path, "wren-calloway"), _sample(tmp_path, "clara-mercier"), twin]
    m = _check(_merge(tmp_path, srcs), tmp_path, srcs)
    assert len(m["identities"]) == 3 and m["cof"] == "1.2"
    assert m["presets"]["m2-look-f4"]["extends"] == "m2-default" and preset_owner(m, "m2-default") != preset_owner(m, "default")


def test_merging_a_file_with_itself_still_validates(tmp_path):
    """Same identity ⇒ one character (behaviour kept): its presets are duplicated under m1-, and the file validated
    before the fix; it must still validate, each copy extending its own copy of the parent."""
    for name in ("wren-calloway", "clara-mercier"):
        s = _sample(tmp_path, name)
        out = _merge(tmp_path, [s, s], f"self-{name}.cof")
        m = _check(out, tmp_path, [s, s], distinct=False)
        assert len(m["identities"]) == 1
        src = _source_manifest(s, tmp_path)
        assert len(m["presets"]) == 2 * len(src["presets"])
        for pid, p in src["presets"].items():
            if p.get("extends"):
                assert m["presets"][f"m1-{pid}"]["extends"] == f"m1-{p['extends']}"
                assert m["presets"][pid]["extends"] == p["extends"]


def test_cof_versions_compare_as_numbers_not_strings(tmp_path):
    """"1.10" is above "1.2" (a string comparison says the opposite); a source whose `cof` is not N.N raises nothing."""
    from cof_cli.ops import _cof_minor
    assert _cof_minor("1.10") > _cof_minor("1.2") > _cof_minor("1.1") and _cof_minor("0.5") < _cof_minor("1.0")
    assert _cof_minor(None) is None and _cof_minor("1.2.3") is None and _cof_minor(1.2) == (1, 2)
    a, b = _unpacked(tmp_path, "wren-calloway", "a"), _unpacked(tmp_path, "clara-mercier", "b")
    m = _manifest(b); m["cof"] = "1.10"; (b / "manifest.json").write_text(json.dumps(m), "utf-8")
    from cof_cli.ops import merge_dirs
    assert merge_dirs([a, b], tmp_path / "o1")["cof"] == "1.10"          # written as the source declared it
    m["cof"] = "x"; (b / "manifest.json").write_text(json.dumps(m), "utf-8")
    assert merge_dirs([a, b], tmp_path / "o2")["cof"] == "1.1"            # an unreadable version is not a candidate


# ---- r32-E: a renamed id never overwrites an id the output already holds -------------------------------------------
# A source that is itself a merge holds `m1-default` (and m1- variants, assets…): merging it with a third character
# renamed that one's `default` to `m1-default` too, silently replacing the first. `_free_id` picks `m1-default-2`.

def _by_label_check(out: Path, sources: list[Path], tmp: Path) -> None:
    """Every preset of every source is in the output (same label, same character's name), owned by that character, and
    resolves to the same elements, compared by (category, kind, label) since ids may carry any rename."""
    from cof_cli.model import resolve_variant
    out_m = _manifest(out)

    def name_of(m, iid):
        return ((m.get("identities") or {}).get(iid) or {}).get("name") or m.get("name")

    def sigs(m, pid):
        return {c: sorted((c, (resolve_variant(m, c, v) or {}).get("kind"), (resolve_variant(m, c, v) or {}).get("label")) for v in vs)
                for c, vs in resolve_preset_slots(m, pid).items() if vs}
    for src in sources:
        sm = _source_manifest(src, tmp)
        for pid, p in sm["presets"].items():
            name = name_of(sm, preset_owner(sm, pid))
            cands = [q for q, x in out_m["presets"].items() if x.get("label") == p.get("label") and name_of(out_m, preset_owner(out_m, q)) == name]
            assert len(cands) == 1, (src.name, pid, name, cands)
            q = cands[0]
            assert sigs(out_m, q) == sigs(sm, pid), (src.name, pid, q)
            for c, vs in resolve_preset_slots(out_m, q).items():
                for v in vs:
                    assert variant_owner(out_m, c, v) == preset_owner(out_m, q), (q, c, v)


def _twin(tmp: Path) -> Path:
    t = _unpacked(tmp, "wren-calloway", "twin")
    _rename_presets(t, {}, name="Wren Twin")
    m = _manifest(t)
    for p in m["presets"].values():                       # labels name the character: a twin's presets read « Wren Twin · … »
        p["label"] = (p.get("label") or "").replace("Wren Calloway", "Wren Twin")
    (t / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    _distinct_bytes(t)
    return t


def test_free_id_and_free_path(tmp_path):
    from cof_cli.ops import _free_id, _free_path
    assert _free_id("a", "m1", {"b"}) == "a" and _free_id("a", "m1", {"a"}) == "m1-a"
    assert _free_id("default", "m1", {"default", "m1-default"}) == "m1-default-2"
    assert _free_id("default", "m1", {"default", "m1-default", "m1-default-2"}) == "m1-default-3"
    (tmp_path / "e").mkdir(); (tmp_path / "e" / "x.png").write_bytes(b"1")
    assert _free_path(tmp_path, "e/y.png", "m1") == "e/y.png" and _free_path(tmp_path, "e/x.png", "m1") == "e/m1-x.png"
    (tmp_path / "e" / "m1-x.png").write_bytes(b"2")
    assert _free_path(tmp_path, "e/x.png", "m1") == "e/m1-2-x.png"


def test_a_merge_merged_with_a_third_character(tmp_path):
    """(Wren + Clara) + Twin and Wren + (Clara + Twin): the output of a merge already holds m1- ids."""
    w, c, t = _sample(tmp_path, "wren-calloway"), _sample(tmp_path, "clara-mercier"), _twin(tmp_path)
    wc = _merge(tmp_path, [w, c], "wc.cof")
    assert "m1-default" in _manifest(wc)["presets"]
    out1 = _merge(tmp_path, [wc, t], "wc_t.cof")
    m1 = _manifest(out1)
    assert len(m1["identities"]) == 3 and "m1-default-2" in m1["presets"] and preset_owner(m1, "m1-default") != preset_owner(m1, "m1-default-2")
    ct = _merge(tmp_path, [c, t], "ct.cof")
    out2 = _merge(tmp_path, [w, ct], "w_ct.cof")
    for out in (out1, out2):
        _by_label_check(out, [w, c, t], tmp_path)
        _validates_123(out)
        _validates_122(out, tmp_path)
        assert _manifest(out)["cof"] == "1.2"


def test_clara_martien_then_wren(tmp_path):
    """clara-martien.cof holds Martien's `m1-default`: Wren's renamed `default` must not replace it."""
    cm = tmp_path / "src" / "clara-martien.cof"
    cm.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SAMPLES / "clara-martien.cof", cm)
    w = _sample(tmp_path, "wren-calloway")
    out = _merge(tmp_path, [cm, w], "cm_w.cof")
    m = _manifest(out)
    assert {x["name"] for x in m["identities"].values()} == {"Clara Mercier", "Martien", "Wren Calloway"}
    assert m["identities"]["martien"]["default_preset"] == "m1-default" and preset_owner(m, "m1-default") == "martien"
    _by_label_check(out, [cm, w], tmp_path)
    _validates_123(out)
    _validates_122(out, tmp_path)


def test_a_preset_inheriting_its_character_through_extends(tmp_path):
    """A child preset without `identity` belongs to its parent's character (inherited through extends), not to the file's
    default character: Martien's « look » preset of clara-martien.cof stays Martien's after a merge."""
    d = tmp_path / "src" / "cm"
    unpack(_sample_path(tmp_path, "clara-martien"), d)
    m = _manifest(d)
    m["presets"]["m1-look"] = {"label": "Martien — look", "extends": "m1-default", "slots": {}}
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")
    assert preset_owner(_manifest(d), "m1-look") == "martien"
    _validates_123(d)
    out = _merge(tmp_path, [_sample(tmp_path, "wren-calloway"), d], "w_cm.cof")
    o = _manifest(out)
    look = next(k for k, p in o["presets"].items() if p.get("label") == "Martien — look")
    assert o["identities"][preset_owner(o, look)]["name"] == "Martien" and preset_owner(o, o["presets"][look]["extends"]) == preset_owner(o, look)
    _validates_123(out)
    _validates_122(out, tmp_path)


def _sample_path(tmp: Path, name: str) -> Path:
    dst = tmp / "src" / f"{name}.cof"
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SAMPLES / f"{name}.cof", dst)
    return dst
