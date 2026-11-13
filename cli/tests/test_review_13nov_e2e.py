"""Review of 13 November 2026, end to end across tools (hunt D): one regression test per finding ED-01…ED-16 (CLI side;
the builder and player sides are in tests/builder/ and tests/player/)."""
import json
import shutil
from pathlib import Path

from cof_cli.cli import main
from cof_cli.selection import select

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"


def load(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def save(d: Path, m: dict) -> None:
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")


def cof(capsys, *args) -> tuple[int, str, str]:
    capsys.readouterr()
    rc = main([str(a) for a in args])
    out = capsys.readouterr()
    return rc, out.out, out.err


def light_clara(tmp_path: Path, name: str = "clara") -> Path:
    d = tmp_path / name
    d.mkdir()
    shutil.copy(CLARA / "manifest.json", d / "manifest.json")
    for f in list((CLARA / "elements").glob("*/*/*.json")) + list((CLARA / "elements").glob("*/*/*.md")):
        rel = f.relative_to(CLARA)
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(f, d / rel)
    return d


def mem_node(d: Path, vid: str) -> dict:
    m = load(d)
    return json.loads((d / m["elements"]["memories"]["variants"][vid]["memory"]).read_text("utf-8"))


# ---- ED-01: a lived memory comes back in the preset it was lived in ---------------------------------------------------

def test_ed01_memory_add_date_today_gets_the_life_age_and_comes_back(tmp_path, capsys):
    from datetime import date
    d = shutil.copytree(CLARA, tmp_path / "c")
    rc, out, err = cof(capsys, "memory", "add", d, "--gist", "en=Today a visitor told me about Lyon", "--date", date.today().isoformat(), "--personal")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert mem_node(d, vid)["when"] == {"age": {"value": 29, "unit": "years"}, "date": date.today().isoformat()}
    r = select(d, load(d), personal=True, budget=60)
    assert f"memories/{vid}" not in r["excluded"]


def test_ed01_an_old_date_keeps_no_age(tmp_path, capsys):
    d = shutil.copytree(CLARA, tmp_path / "c")
    rc, out, err = cof(capsys, "memory", "add", d, "--gist", "en=A summer in Lyon", "--date", "2010-07")
    assert rc == 0, err
    vid = out.split("added ")[1].split()[0]
    assert mem_node(d, vid)["when"] == {"date": "2010-07"}


def test_ed01_lived_memory_is_never_after_now_in_its_preset(tmp_path):
    d = light_clara(tmp_path)
    m = load(d)
    m["elements"]["memories"]["variants"]["ev99"] = {"kind": "moment", "label": "lived today", "memory": "elements/memories/ev99/memory.json"}
    m["presets"]["default"]["slots"]["memories"].append("ev99")
    save(d, m)
    p = d / "elements" / "memories" / "ev99"; p.mkdir(parents=True)
    node = {"gist": {"en": "A visitor talked about Lyon."}, "when": {"date": "2099-01-01"}, "origin": "lived", "visibility": "canon", "disclosure": "open"}
    (p / "memory.json").write_text(json.dumps(node), "utf-8")
    assert select(d, load(d), budget=60)["excluded"].get("memories/ev99") is None
    node["origin"] = "authored"
    (p / "memory.json").write_text(json.dumps(node), "utf-8")
    assert select(d, load(d), budget=60)["excluded"].get("memories/ev99") == "after-now"


# ---- ED-02 / ED-13: the all-audiences purge removes an explicit memory without media whole ---------------------------

def _explicit_text_memory(d: Path, vid: str = "ev99") -> None:
    m = load(d)
    m["elements"]["memories"]["variants"][vid] = {"kind": "moment", "label": "intimate night", "memory": f"elements/memories/{vid}/memory.json",
                                                  "nudity": True, "age": {"value": 29, "unit": "years"}}
    m["presets"]["default"]["slots"]["memories"].append(vid)
    m["presets"]["default"].setdefault("permissions_override", {})["allowSexualUsage"] = True
    m["tags"]["content"] = ["nudity", "sexual"]
    save(d, m)
    p = d / "elements" / "memories" / vid; p.mkdir(parents=True)
    (p / "memory.json").write_text(json.dumps({"gist": {"en": "An intimate night."}, "explicit": "intimate", "when": {"age": {"value": 29, "unit": "years"}},
                                               "who": [{"identity": "self", "shown": True}], "origin": "lived", "visibility": "canon", "disclosure": "open"}), "utf-8")


def test_ed02_all_audiences_removes_an_explicit_text_memory_whole(tmp_path, capsys):
    d = shutil.copytree(CLARA, tmp_path / "c")
    _explicit_text_memory(d)
    rc, out, err = cof(capsys, "extract", d, "--preset", "default", "--all-audiences", "-o", tmp_path / "x")
    assert rc == 0, out + err
    assert "memories.ev99" in out and "(media only)" not in out.split("memories.ev99")[1][:14]
    x = load(tmp_path / "x")
    assert "ev99" not in x["elements"]["memories"]["variants"] and "ev99" not in x["presets"]["default"]["slots"]["memories"]
    assert not (tmp_path / "x" / "elements" / "memories" / "ev99").exists()
    assert x["presets"]["default"]["permissions_override"]["allowSexualUsage"] is False   # ED-13
    assert not {"nudity", "sexual"} & set(x["tags"]["content"])
