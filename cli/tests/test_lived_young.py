"""1.2.3: a memory lived with an adult preset never reaches a minor (or unknown-age) preset — the write path (`cof memory add`,
`--from-agent`) lists a lived memory only where it was lived, and every reader (selection § 7 quater 2.6, exports, `cof extract`)
protects itself against files of 1.2.2 that list it everywhere; `cof validate` warns and `cof memory unlist` fixes."""
import json
import shutil
import zipfile
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.selection import lived_out_of_reach, select, young_preset

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"
MARK = "LIVEDADULTTEXT"


def load(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def save(d: Path, m: dict) -> None:
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")


def cof(capsys, *args):
    capsys.readouterr()
    rc = main([str(a) for a in args])
    o = capsys.readouterr()
    return rc, o.out, o.err


@pytest.fixture
def clara(tmp_path):
    return shutil.copytree(CLARA, tmp_path / "clara")


@pytest.fixture
def agent(tmp_path):
    a = tmp_path / "agent"
    (a / "memory").mkdir(parents=True)
    (a / "memory" / "2026-11-10.md").write_text(f"# 2026-11-10\n\n- {MARK} we talked late about the launch.\n", "utf-8")
    return a


def listed_in(d: Path, vid: str) -> list[str]:
    from cof_cli.memories import preset_memories
    m = load(d)
    return [p for p in m["presets"] if vid in preset_memories(m, p)]


def old_style(d: Path, vid: str, when: dict | None = None) -> None:
    """What 1.2.2 wrote: the lived memory listed in every preset (and, `when` given, its `when` replaced)."""
    m = load(d)
    for q in m["presets"].values():
        sl = q.setdefault("slots", {})
        if "memories" in sl and vid not in sl["memories"]:
            sl["memories"].append(vid)
    save(d, m)
    if when is not None:
        p = d / m["elements"]["memories"]["variants"][vid]["memory"]
        n = json.loads(p.read_text("utf-8")); n["when"] = when
        p.write_text(json.dumps(n), "utf-8")


def tree_has(root: Path, mark: str = MARK) -> bool:
    for f in ([root] if root.is_file() else root.rglob("*")):
        if f.is_file():
            data = f.read_bytes()
            if mark.encode() in data:
                return True
            if zipfile.is_zipfile(f):
                with zipfile.ZipFile(f) as z:
                    if any(mark.encode() in z.read(n) for n in z.namelist()):
                        return True
    return False


# ---- the write path ----------------------------------------------------------------------------------------------------

def test_from_agent_lists_the_lived_memory_only_in_the_default_preset(clara, agent, capsys):
    rc, out, err = cof(capsys, "memory", "add", clara, "--from-agent", agent)
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert "default" in listed_in(clara, vid) and all(not young_preset(load(clara), p) for p in listed_in(clara, vid))
    assert "en-12" not in listed_in(clara, vid) and "fr-12" not in listed_in(clara, vid)
    assert "listed in preset default" in out and "--preset" in out
    rc, out, _ = cof(capsys, "select", clara, "--preset", "en-12", "--personal", "--context", f"{MARK} launch", "--json")
    assert MARK not in out
    rc, out, _ = cof(capsys, "select", clara, "--preset", "default", "--personal", "--context", f"{MARK} launch", "--json")
    assert MARK in out


def test_memory_add_lived_without_preset_goes_to_the_default_preset(clara, capsys):
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", f"en={MARK} a dinner", "--date", "2026-11-11", "--personal")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    m = load(clara)
    assert "default" in listed_in(clara, vid) and not {"en-12", "fr-12"} & set(listed_in(clara, vid))
    assert vid in m["presets"]["default"]["slots"]["memories"] and all(vid not in (q.get("slots") or {}).get("memories", []) for p, q in m["presets"].items() if p != "default")


def test_memory_add_authored_keeps_every_preset_of_the_character(clara, capsys):
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", "en=A canon fact", "--origin", "authored")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert "en-12" in listed_in(clara, vid)


def test_memory_add_named_minor_preset_is_allowed_alone(clara, capsys):
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", "en=School trip", "--preset", "en-12", "--personal")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert listed_in(clara, vid) == ["en-12"]
    node = json.loads((clara / load(clara)["elements"]["memories"]["variants"][vid]["memory"]).read_text("utf-8"))
    assert not node.get("explicit")


def test_memory_add_adult_and_minor_at_once_is_refused(clara, agent, capsys):
    rc, out, err = cof(capsys, "memory", "add", clara, "--from-agent", agent, "--preset", "default", "--preset", "en-12")
    assert rc == 2 and "one present" in err
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", "en=x", "--preset", "en-12", "--preset", "en-65")
    assert rc == 2


def test_memory_add_default_preset_minor_needs_preset(clara, capsys):
    m = load(clara); m["default_preset"] = "en-12"; save(clara, m)
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", "en=x", "--personal")
    assert rc == 2 and "--preset" in err
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", "en=x", "--personal", "--preset", "en-12")
    assert rc == 0, err


def test_young_preset_inheriting_the_target_list_keeps_its_own(clara, capsys):
    m = load(clara)
    m["presets"]["kid"] = {"identity": "id1", "label": "kid", "extends": "default", "age_override": {"value": 10, "unit": "years", "basis": "canonical"}}
    save(clara, m)
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", f"en={MARK}", "--personal")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert "kid" not in listed_in(clara, vid) and "default" in listed_in(clara, vid)


# ---- the readers: files written by 1.2.2 ---------------------------------------------------------------------------------

@pytest.fixture
def legacy(clara, agent, capsys):
    rc, out, err = cof(capsys, "memory", "add", clara, "--from-agent", agent)
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    old_style(clara, vid)
    return clara, vid


@pytest.mark.parametrize("when", [None, {"date": "2026-11-10"}, {"age": {"value": 29, "unit": "years"}}])
def test_selection_never_gives_a_minor_preset_an_adult_lived_memory(legacy, when):
    d, vid = legacy
    if when is not None:
        old_style(d, vid, when)
    m = load(d)
    for pid in ("en-12", "fr-12"):
        for now in (None, 29, "2026-11-12", 70):
            r = select(d, m, pid, personal=True, context=f"{MARK} launch", now=now, budget=60)
            assert r["excluded"].get(f"memories/{vid}") == "after-now", (pid, now)
    for pid in ("default", "en-65", "fr"):
        r = select(d, m, pid, personal=True, context=f"{MARK} launch", budget=60)
        assert f"memories/{vid}" not in r["excluded"], pid           # ED-01 still holds in adult presets


def test_selection_unknown_age_preset(legacy):
    d, vid = legacy
    m = load(d)
    m["presets"]["unk"] = {"identity": "id1", "label": "no age", "slots": {"memories": [vid]}}
    save(d, m)
    assert young_preset(m, "unk")
    r = select(d, m, "unk", personal=True, budget=60)
    assert r["excluded"].get(f"memories/{vid}") == "after-now"


def test_adult_tolerance(legacy):
    d, vid = legacy
    m = load(d)
    old_style(d, vid, {"age": {"value": 65, "unit": "years"}, "date": "2062-01-01"})
    assert select(d, m, "default", personal=True, budget=60)["excluded"].get(f"memories/{vid}") == "after-now"
    assert f"memories/{vid}" not in select(d, m, "en-65", personal=True, budget=60)["excluded"]
    old_style(d, vid, {"age": {"value": 30, "unit": "years"}, "date": "2027-11-01"})
    assert f"memories/{vid}" not in select(d, m, "default", personal=True, budget=60)["excluded"]     # within one year


def test_lived_in_the_minor_preset_stays_there(clara, capsys):
    rc, out, err = cof(capsys, "memory", "add", clara, "--gist", "en=SCHOOLTRIP", "--preset", "en-12", "--personal", "--age", "12")
    vid = out.split("added ")[1].split()[0]
    r = select(clara, load(clara), "en-12", personal=True, context="SCHOOLTRIP", budget=60)
    assert vid in r["memories"]
    assert not lived_out_of_reach(load(clara), {}, "en-12")(vid)


@pytest.mark.parametrize("fmt", ["agent", "hermes", "charx", "card"])
def test_exports_leave_it_out_for_a_minor_preset(legacy, tmp_path, capsys, fmt):
    d, vid = legacy
    out = tmp_path / ("o." + fmt if fmt in ("charx", "card") else "o")
    if fmt == "card":
        out = tmp_path / "o.json"
    rc, o, err = cof(capsys, "export", d, "--format", fmt, "--preset", "en-12", "--keep-personal", "--keep-secrets", "-o", out)
    assert rc == 0, err
    assert not tree_has(out)
    if fmt != "card":
        assert "lived with an adult preset" in o
    rc, o, err = cof(capsys, "export", d, "--format", fmt, "--preset", "default", "--keep-personal", "-o", tmp_path / ("adult-" + out.name))
    if fmt != "card":
        assert tree_has(tmp_path / ("adult-" + out.name))


def test_extract_unlists_it_from_minor_presets(legacy, tmp_path, capsys):
    d, vid = legacy
    rc, o, err = cof(capsys, "extract", d, "--preset", "en-12", "--keep-personal", "-o", tmp_path / "x")
    assert rc == 0, err
    assert not tree_has(tmp_path / "x") and "unlisted from a preset under 18" in o
    rc, o, err = cof(capsys, "extract", d, "--identity", "id1", "--keep-personal", "-o", tmp_path / "y")
    assert rc == 0, err
    assert vid not in listed_in(tmp_path / "y", "en-12") and "en-12" not in listed_in(tmp_path / "y", vid)
    assert "default" in listed_in(tmp_path / "y", vid)


def test_validate_warns_and_unlist_fixes(legacy, capsys):
    d, vid = legacy
    rc, o, _ = cof(capsys, "validate", d)
    assert f"memories.{vid}: lived with an adult preset, listed in a minor preset (en-12" in o
    assert f"cof memory unlist <file> {vid} --preset en-12" in o
    rc, o, err = cof(capsys, "memory", "unlist", d, vid, "--preset", "en-12")
    assert rc == 0, err
    assert "en-12" not in listed_in(d, vid) and "fr-12" in listed_in(d, vid)
    rc, o, err = cof(capsys, "memory", "unlist", d, "--lived-young")
    assert rc == 0, err
    assert set(listed_in(d, vid)).isdisjoint({"en-12", "fr-12"}) and "default" in listed_in(d, vid)
    rc, o, _ = cof(capsys, "validate", d)
    assert "listed in a minor preset" not in o


def test_unlist_from_the_last_preset_removes_the_node(legacy, capsys):
    d, vid = legacy
    m = load(d)
    pids = listed_in(d, vid)
    args = []
    for p in pids:
        args += ["--preset", p]
    rc, o, err = cof(capsys, "memory", "unlist", d, vid, *args)
    assert rc == 0, err
    assert vid not in load(d)["elements"]["memories"]["variants"]
    assert not (d / "elements" / "memories" / vid).exists()
