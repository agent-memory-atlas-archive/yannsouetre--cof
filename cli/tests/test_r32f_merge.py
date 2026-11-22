"""r32-F: `cof merge` — what the hand test of r32 found (fixtures built here, by program, from tests/fixtures/hardrules/ and
viewer/samples/).

M1 (hard rule 2) tags.ip is a file-level mark and the merge kept the FIRST file's: a licensed character merged second became
   playable. The merged file now carries the most protective reading (original false if any source says so, the union of the
   named works), and says it with a `note:` line.
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.model import effective_permissions, preset_owner
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
HARD = ROOT / "tests" / "fixtures" / "hardrules"
SAMPLES = ROOT / "viewer" / "samples"
CLI_122 = Path(os.environ.get("COF_REL_CLI") or "/home/claude/cof-work/cof-psyche/cli")   # COF_REL_CLI: where the released 1.2.2 CLI is


def _manifest(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def _write(d: Path, m: dict) -> None:
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", "utf-8")


def _fixture(tmp: Path, name: str, folder: str, **edit) -> Path:
    """A copy of a hardrules fixture folder; `name` renames its character; `ip` replaces tags.ip; `perms` updates rights."""
    d = tmp / "src" / folder
    shutil.copytree(HARD / name, d)
    m = _manifest(d)
    if "char" in edit:
        m["name"] = edit["char"]
        for i in (m.get("identities") or {}).values():
            i["name"] = edit["char"]
    if "ip" in edit:
        if edit["ip"] is None:
            m["tags"].pop("ip", None)
        else:
            m["tags"]["ip"] = edit["ip"]
    if "perms" in edit:
        m["rights"]["permissions"].update(edit["perms"])
    if edit.get("distinct"):                     # another character's files: one byte different (a likeness is never shared)
        import hashlib
        for a in m.get("assets") or []:
            f = d / a["path"] if a.get("path") else None
            if f and f.is_file():
                f.write_bytes(f.read_bytes() + b"\0")
                a["sha256"], a["bytes"] = hashlib.sha256(f.read_bytes()).hexdigest(), f.stat().st_size
    _write(d, m)
    return d


def _merge(tmp: Path, sources: list[Path], name: str, capsys) -> tuple[Path, str]:
    out = tmp / "out" / name
    out.parent.mkdir(parents=True, exist_ok=True)
    capsys.readouterr()
    main(["merge", *map(str, sources), "-o", str(out)])
    text = capsys.readouterr().out
    assert (out / "manifest.json").is_file(), "merge wrote nothing: " + text
    return out, text


def _validates(out: Path, tmp: Path) -> None:
    rep = Report()
    validate_dir(out, rep, recompute=True)
    assert rep.ok, rep.errors
    if not (CLI_122 / "cof_cli").is_dir():
        return
    env = dict(os.environ, PYTHONPATH=str(CLI_122))
    r = subprocess.run([sys.executable, "-m", "cof_cli.cli", "validate", str(out.resolve())], capture_output=True, text=True, env=env, cwd=tmp)
    assert r.returncode == 0 and r.stdout.strip().endswith("OK"), r.stdout[-3000:] + r.stderr[-2000:]


def _blocked_as_licensed(m: dict, pid: str) -> bool:
    """The player's licence gate (tools/player/player.js gateFor): tags.ip `original: false` or a named work, and the preset's
    effective avatarPermission is not « everyone »."""
    ip = (m.get("tags") or {}).get("ip") or {}
    work = any(isinstance(ip.get(k), str) and ip[k].strip() for k in ("franchise", "based_on"))
    return (ip.get("original") is False or work) and effective_permissions(m, pid).get("avatarPermission") != "everyone"


def _pid_of(m: dict, char: str) -> str:
    iid = next(i for i, x in m["identities"].items() if x.get("name") == char)
    return next(p for p in m["presets"] if preset_owner(m, p) == iid)


# ---- M1 ------------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("order", ["licensed-first", "licensed-second"])
@pytest.mark.parametrize("lic", ["f01b-control-original-false", "f01-franchise-original-true"])
def test_m1_licence_mark_survives_the_merge_in_both_orders(tmp_path, capsys, order, lic):
    L = _fixture(tmp_path, lic, "lic")
    O = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "orig", char="Original Trente", perms={"allowSexualUsage": False})
    lname = _manifest(L)["name"]
    srcs = [L, O] if order == "licensed-first" else [O, L]
    alone = _manifest(L)
    assert _blocked_as_licensed(alone, "default")
    out, text = _merge(tmp_path, srcs, f"{lic}-{order}", capsys)
    m = _manifest(out)
    ip = m["tags"]["ip"]
    if lic == "f01b-control-original-false":
        assert ip["original"] is False, ip
    else:
        assert ip["franchise"] == "Zorbland Chronicles", ip
    assert _blocked_as_licensed(m, _pid_of(m, lname)), (ip, m["identities"])
    assert not _blocked_as_licensed(m, _pid_of(m, "Original Trente"))     # avatarPermission everyone: played (the licence is named, and said)
    note = [x for x in text.splitlines() if x.startswith("note: licence mark")]
    assert len(note) == 1 and repr(lname) in note[0] and "Original Trente" not in note[0], text
    assert text.index("merged into") < text.index(note[0])
    _validates(out, tmp_path)


def test_m1_two_franchises_are_both_named(tmp_path, capsys):
    A = _fixture(tmp_path, "f01-franchise-original-true", "a", ip={"original": False, "franchise": "Zorbland Chronicles", "based_on": None})
    B = _fixture(tmp_path, "f01-franchise-original-true", "b", char="Krell Saga Hero", distinct=True, ip={"original": False, "franchise": "Krell Saga", "based_on": "The Krell Novels"})
    for srcs, first in (([A, B], "Zorbland Chronicles"), ([B, A], "Krell Saga")):
        out, text = _merge(tmp_path, srcs, f"two-{first[:4]}", capsys)
        ip = _manifest(out)["tags"]["ip"]
        assert ip["original"] is False
        assert set(ip["franchise"].split("; ")) == {"Zorbland Chronicles", "Krell Saga"} and ip["franchise"].startswith(first), ip
        assert ip["based_on"] == "The Krell Novels", ip
        assert "Zorbland Chronicles" in text and "Krell Saga" in text and "note: licence mark" in text
        _validates(out, tmp_path)


def test_m1_merged_twice_never_repeats_a_name_and_a_source_without_ip_adds_nothing(tmp_path, capsys):
    A = _fixture(tmp_path, "f01-franchise-original-true", "a", ip={"original": False, "franchise": "Zorbland Chronicles", "based_on": None})
    O = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "orig", char="Original Trente")
    out1, _ = _merge(tmp_path, [A, O], "once", capsys)
    out2, _ = _merge(tmp_path, [out1, A], "twice", capsys)
    assert _manifest(out2)["tags"]["ip"]["franchise"] == "Zorbland Chronicles"
    N = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "noip", char="Sans Ip", ip=None)
    out3, text = _merge(tmp_path, [O, N], "noip", capsys)
    assert _manifest(out3)["tags"]["ip"] == {"original": True, "franchise": None, "based_on": None}
    assert "note: licence mark" not in text


def test_m1_two_originals_say_nothing(tmp_path, capsys):
    O = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "o1")
    P = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "o2", char="Autre Original")
    out, text = _merge(tmp_path, [O, P], "originals", capsys)
    assert _manifest(out)["tags"]["ip"]["original"] is True and "note: licence mark" not in text


# ---- M2 ------------------------------------------------------------------------------------------------------------

def _sample_dir(tmp: Path, name: str, folder: str, twin: str | None = None, p2: bool = False, edit=None) -> Path:
    """An unpacked copy of a sample. `twin`: every character renamed « <name> <twin> » (labels too) and every file one byte different
    (another character: a likeness is never shared); `p2`: a French personality card deriving from p1 (a multilingual file)."""
    from cof_cli.container import unpack
    import hashlib
    d = tmp / "src" / folder
    unpack(SAMPLES / f"{name}.cof", d)
    m = _manifest(d)
    if twin:
        old = {i: x.get("name") for i, x in (m.get("identities") or {}).items()}
        for x in (m.get("identities") or {}).values():
            x["name"] = f"{x['name']} {twin}"
        m["name"] = f"{m['name']} {twin}"
        for p in m["presets"].values():
            for nm in set(old.values()) | {m["name"][: -len(twin) - 1]}:
                if nm:
                    p["label"] = (p.get("label") or "").replace(nm, f"{nm} {twin}")
        for a in m.get("assets") or []:
            f = d / a["path"] if a.get("path") else None
            if f and f.is_file():
                f.write_bytes(f.read_bytes() + b"\0" + twin.encode())          # each twin its own bytes
                a["sha256"], a["bytes"] = hashlib.sha256(f.read_bytes()).hexdigest(), f.stat().st_size
    if p2:
        P = m["elements"]["personality"]["variants"]
        (d / "elements/personality/p2").mkdir(parents=True, exist_ok=True)
        shutil.copyfile(d / P["p1"]["card"], d / "elements/personality/p2/card.json")
        P["p2"] = {"kind": P["p1"]["kind"], "derives_from": "p1", "language": "fr", "label": "FR", "card": "elements/personality/p2/card.json"}
    if edit:
        edit(m)
    _write(d, m)
    return d


def test_m2_derives_from_stays_inside_its_character(tmp_path, capsys):
    A = _sample_dir(tmp_path, "wren-calloway", "a", p2=True)
    B = _sample_dir(tmp_path, "wren-calloway", "b", twin="Twin", p2=True)
    out, _ = _merge(tmp_path, [A, B], "p2", capsys)
    V = _manifest(out)["elements"]["personality"]["variants"]
    assert V["p2"]["derives_from"] == "p1" and V["m1-p2"]["derives_from"] == "m1-p1", {k: v.get("derives_from") for k, v in V.items()}
    _validates(out, tmp_path)


def test_m2_psyche_derives_from_stays_inside_its_character(tmp_path, capsys):
    A = _sample_dir(tmp_path, "clara-mercier", "a")
    B = _sample_dir(tmp_path, "clara-mercier", "b", twin="Twin")
    out, _ = _merge(tmp_path, [A, B], "psy", capsys)
    V = _manifest(out)["elements"]["psyche"]["variants"]
    assert V["bel4"]["derives_from"] == "bel3" and V["m1-bel4"]["derives_from"] == "m1-bel3"
    _validates(out, tmp_path)


def test_m2_asset_sources_and_preset_defaults_follow_their_own_file(tmp_path, capsys):
    def dflt(m):
        m["presets"][m["default_preset"]]["defaults"] = {"posture": "ps1"}
    A = _sample_dir(tmp_path, "clara-martien", "a", edit=dflt)
    B = _sample_dir(tmp_path, "clara-martien", "b", twin="Twin", edit=dflt)
    src = {a["id"]: (a.get("source"), a.get("derived_from")) for a in _manifest(A)["assets"]}
    out, _ = _merge(tmp_path, [A, B], "assets", capsys)
    m = _manifest(out)
    got = {a["id"]: (a.get("source"), a.get("derived_from")) for a in m["assets"]}
    for aid, refs in src.items():
        if aid in got:
            assert got[aid] == refs, (aid, got[aid], refs)      # the first file's asset still derives from ITS asset
    renamed = {a: b for a, b in got.items() if a.startswith("m1-")}
    assert renamed and all((s is None or s.startswith("m1-")) and (d is None or d.startswith("m1-")) for s, d in renamed.values()), renamed
    twin = next(i for i, x in m["identities"].items() if x["name"] == "Clara Mercier Twin")
    got_d = {pid: (p["defaults"]["posture"], preset_owner(m, pid)) for pid, p in m["presets"].items() if p.get("defaults")}
    assert sorted(got_d.values()) == sorted([("ps1", m["default_identity"]), ("m1-ps1", twin)]), got_d
    _validates(out, tmp_path)


# ---- M3 ------------------------------------------------------------------------------------------------------------

def _duo(tmp: Path, capsys, tag: str, a: str, b: str) -> Path:
    """A two-character file built by program: Clara Mercier renamed `a` merged with Clara renamed `b` (ids id1 and m1-id1), then a
    relation from the first to the second (RFC 0003 § 3)."""
    A = _sample_dir(tmp, "clara-mercier", f"{tag}-a", twin=a)
    B = _sample_dir(tmp, "clara-mercier", f"{tag}-b", twin=b)
    d, _ = _merge(tmp, [A, B], f"duo-{tag}", capsys)
    m = _manifest(d)
    first, second = list(m["identities"])
    m["identities"][first]["relations"] = [{"to": second, "type": "friend"}]
    _write(d, m)
    return d


def _relations(m: dict) -> dict:
    return {m["identities"][i]["name"]: [m["identities"].get(r["to"], {}).get("name") for r in m["identities"][i].get("relations") or []] for i in m["identities"]}


def test_m3_a_duo_merged_after_another_character_keeps_its_relation(tmp_path, capsys):
    D = _duo(tmp_path, capsys, "d1", "Mai", "Theo")
    S = _sample_dir(tmp_path, "wren-calloway", "solo")
    W = _sample_dir(tmp_path, "clara-mercier", "solo2", twin="Solo")          # holds id1: the duo's id1 is renamed
    for srcs, name in (([W, D], "solo-duo"), ([S, W, D], "two-solos-duo")):
        out, _ = _merge(tmp_path, srcs, name, capsys)
        rel = _relations(_manifest(out))
        assert rel["Clara Mercier Mai"] == ["Clara Mercier Theo"], rel
        _validates(out, tmp_path)


def test_m3_duo_plus_duo(tmp_path, capsys):
    D1 = _duo(tmp_path, capsys, "d1", "Mai", "Theo")
    D2 = _duo(tmp_path, capsys, "d2", "Clemence", "Jules")
    for srcs, name in (([D1, D2], "duo-duo"), ([D2, D1], "duo-duo-rev")):
        out, _ = _merge(tmp_path, srcs, name, capsys)
        rel = _relations(_manifest(out))
        assert rel["Clara Mercier Mai"] == ["Clara Mercier Theo"] and rel["Clara Mercier Clemence"] == ["Clara Mercier Jules"], rel
        assert rel["Clara Mercier Theo"] == [] and rel["Clara Mercier Jules"] == [], rel
        _validates(out, tmp_path)


def test_m3_a_unified_character_keeps_its_own_relation(tmp_path, capsys):
    """The duo's first character is also in the merged file (same name) next to another character whose id is the duo's partner's:
    the duo's relation still names its partner, never the newcomer."""
    D = _duo(tmp_path, capsys, "d1", "Mai", "Theo")
    F = _duo(tmp_path, capsys, "f", "Mai", "Zoe")         # Mai (id1, unified) and Zoé (m1-id1 — the id of Théo in D)
    out, text = _merge(tmp_path, [D, F], "unified", capsys)
    rel = _relations(_manifest(out))
    assert rel["Clara Mercier Mai"] == ["Clara Mercier Theo"], rel
    _validates(out, tmp_path)


# ---- M6 ------------------------------------------------------------------------------------------------------------

def _adult_nude(tmp: Path) -> Path:
    """An adult with an intimate appearance variant, tags.content ['nudity'] (the hand test's AN: f03b with its adult preset only, no memories)."""
    d = _fixture(tmp, "f03b-shared-asset-memory-media-jeune", "an", char="Adulte Nu")
    m = _manifest(d)
    m["presets"] = {"default": m["presets"]["adulte"]}
    m["default_preset"] = "default"
    for p in m["presets"].values():
        p.get("slots", {}).pop("memories", None)
    m["elements"].pop("memories", None)
    shutil.rmtree(d / "elements" / "memories", ignore_errors=True)
    m["assets"] = [a for a in m["assets"] if "memories" not in a.get("path", "")]
    _write(d, m)
    return d


@pytest.mark.parametrize("order", ["nude-first", "nude-second"])
def test_m6_tags_content_is_the_union_of_the_sources(tmp_path, capsys, order):
    AN = _adult_nude(tmp_path)
    O = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "orig", char="Original Trente", distinct=True)
    m0 = _manifest(O)
    m0["tags"]["content"] = ["violence"]
    _write(O, m0)
    out, text = _merge(tmp_path, [AN, O] if order == "nude-first" else [O, AN], f"content-{order}", capsys)
    content = _manifest(out)["tags"]["content"]
    assert set(content) == {"nudity", "violence"} and "none" not in content, content
    _validates(out, tmp_path)


def test_m6_two_none_stay_none(tmp_path, capsys):
    O = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "o1")
    P = _fixture(tmp_path, "f04b-control-adult-30-allow-sexual", "o2", char="Autre Original", distinct=True)
    out, _ = _merge(tmp_path, [O, P], "none", capsys)
    assert _manifest(out)["tags"]["content"] == ["none"]


# ---- M9 ------------------------------------------------------------------------------------------------------------

def test_m9_a_character_unified_by_name_is_said(tmp_path, capsys):
    W = _sample_dir(tmp_path, "wren-calloway", "w1")
    W2 = _sample_dir(tmp_path, "wren-calloway", "w2")
    T = _sample_dir(tmp_path, "wren-calloway", "t", twin="Twin")
    out, text = _merge(tmp_path, [W, W2, T], "unified", capsys)
    lines = [x for x in text.splitlines() if x.startswith("note: 'Wren Calloway'")]
    assert lines == ["note: 'Wren Calloway' is in 2 sources: merged as one character (8 presets, 8 memories)"], text
    assert "Twin' is in" not in text
    out2, text2 = _merge(tmp_path, [W, T], "distinct", capsys)
    assert " sources: merged as one character" not in text2
