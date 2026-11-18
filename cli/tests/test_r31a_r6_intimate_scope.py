"""r31 R6 (hard rule 2): an explicit memory of a real person needs the person's consent scope `intimate`.

Fixture: tests/fixtures/hardrules/f06-real-person-explicit-memory-no-intimate-scope (from the runtime reproduction of the
review of 18 Nov., rev29-R): a real person whose consent holds `conversational-persona` and `nudity` but not `intimate`,
allowSexualUsage true, an adult preset (30), an explicit memory x1 (`explicit: intimate`, nudity) and an ordinary one m2.
Before r31: `select --allow-explicit` selected x1, `export agent / hermes --keep-intimate` wrote its summary, `charx
--keep-intimate` put it in the lorebook — the player excluded it. Now none of the four paths carries it; with the scope
`intimate` added (control) they all do. The JS twin (cofselect.js) is held equal by tests/shared/cofselect_parity.js.
"""
import json
import shutil
import zipfile
from pathlib import Path

import pytest

from cof_cli.convert import explicit_block, export_agent, export_charx
from cof_cli.agents import export_hermes
from cof_cli.selection import select

FIX = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "hardrules" / "f06-real-person-explicit-memory-no-intimate-scope"
TODAY = "2026-11-18"


def _copy(tmp_path: Path, intimate: bool) -> Path:
    d = tmp_path / ("with" if intimate else "without")
    shutil.copytree(FIX, d)
    if intimate:
        p = d / "manifest.json"
        m = json.loads(p.read_text("utf-8"))
        m["identities"]["r"]["consent"]["scope"].append("intimate")
        p.write_text(json.dumps(m, ensure_ascii=False), "utf-8")
    return d


@pytest.mark.parametrize("intimate", [False, True])
def test_select(tmp_path, intimate):
    d = _copy(tmp_path, intimate)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    r = select(d, m, "default", allow_explicit=True, budget=40, today=TODAY)
    assert ("x1" in r["memories"]) is intimate, r
    if not intimate:
        assert r["excluded"].get("memories/x1") == "explicit"
    assert "m2" in r["memories"]


@pytest.mark.parametrize("intimate", [False, True])
def test_explicit_block(tmp_path, intimate):
    d = _copy(tmp_path, intimate)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    assert explicit_block(m, "default", True) == ("" if intimate else "consent")
    assert explicit_block(m, "default", False) == "flag"


@pytest.mark.parametrize("intimate", [False, True])
def test_agent_and_hermes(tmp_path, intimate):
    d = _copy(tmp_path, intimate)
    a = tmp_path / "agent"
    done = export_agent(d, a, "default", keep_intimate=True)
    mem = (a / "MEMORY.md").read_text("utf-8")
    assert ("### x1" in mem) is intimate, mem
    if not intimate:
        assert done["explicit_dropped"] == 1 and done["explicit_why"] == "consent"
    h = tmp_path / "hermes"
    export_hermes(d, h, "default", keep_intimate=True)
    hm = "\n".join(p.read_text("utf-8") for p in h.rglob("MEMORY.md"))
    assert ("x1" in hm) is intimate, hm


@pytest.mark.parametrize("intimate", [False, True])
def test_charx(tmp_path, intimate):
    d = _copy(tmp_path, intimate)
    out = tmp_path / "x.charx"
    export_charx(d, out, "default", keep_intimate=True)
    card = json.loads(zipfile.ZipFile(out).read("card.json"))
    book = json.dumps((card.get("data") or {}).get("character_book") or {}, ensure_ascii=False)
    assert ("souvenir marque explicite" in book) is intimate, book


# r31-C: the scope follows the validator (SPEC § 9.2) — `explicit: nudity` needs `nudity` OR `intimate`, `explicit: intimate`
# needs `intimate`, a memory flagged only by its variant's `nudity: true` follows the nudity rule. f06's x1 marked
# `explicit: nudity` (scope `nudity` only) is now selected and exported; f06 as is (explicit intimate) stays out (above).
def _nudity(tmp_path: Path, how: str) -> Path:
    """how: "nudity" (x1 explicit: nudity) or "flag" (x1 without `explicit`, only its variant's nudity: true)."""
    d = tmp_path / ("nud-" + how)
    shutil.copytree(FIX, d)
    mj = d / "elements" / "memories" / "x1" / "memory.json"
    n = json.loads(mj.read_text("utf-8"))
    if how == "nudity":
        n["explicit"] = "nudity"
    else:
        n.pop("explicit")
    mj.write_text(json.dumps(n, ensure_ascii=False), "utf-8")
    return d


@pytest.mark.parametrize("how", ["nudity", "flag"])
def test_nudity_memory_with_scope_nudity(tmp_path, how):
    from cof_cli.convert import explicit_memory_block
    from cof_cli.model import resolve_variant
    d = _nudity(tmp_path, how)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    node = json.loads((d / "elements" / "memories" / "x1" / "memory.json").read_text("utf-8"))
    assert explicit_memory_block(m, "default", True, node, resolve_variant(m, "memories", "x1")) == ""
    assert explicit_memory_block(m, "default", False, node, resolve_variant(m, "memories", "x1")) == "flag"
    r = select(d, m, "default", allow_explicit=True, budget=40, today=TODAY)
    assert "x1" in r["memories"], r
    assert "x1" not in select(d, m, "default", allow_explicit=False, budget=40, today=TODAY)["memories"]
    a = tmp_path / "agent"
    done = export_agent(d, a, "default", keep_intimate=True)
    assert "### x1" in (a / "MEMORY.md").read_text("utf-8") and done["explicit_kept"] == 1, done
    h = tmp_path / "hermes"
    export_hermes(d, h, "default", keep_intimate=True)
    assert "souvenir marque explicite" in "\n".join(p.read_text("utf-8") for p in h.rglob("MEMORY.md"))
    out = tmp_path / "x.charx"
    export_charx(d, out, "default", keep_intimate=True)
    assert "souvenir marque explicite" in zipfile.ZipFile(out).read("card.json").decode("utf-8")


def test_nudity_memory_without_any_scope_stays_out(tmp_path):
    """x1 explicit: nudity, consent without `nudity` nor `intimate`: out everywhere (the validator refuses the file too)."""
    d = _nudity(tmp_path, "nudity")
    p = d / "manifest.json"
    m = json.loads(p.read_text("utf-8"))
    m["identities"]["r"]["consent"]["scope"] = ["conversational-persona"]
    p.write_text(json.dumps(m, ensure_ascii=False), "utf-8")
    r = select(d, m, "default", allow_explicit=True, budget=40, today=TODAY)
    assert "x1" not in r["memories"] and r["excluded"].get("memories/x1") == "explicit", r
    done = export_agent(d, tmp_path / "agent", "default", keep_intimate=True)
    assert done["explicit_dropped"] == 1 and done["explicit_why"] == "consent", done
    assert export_charx(d, tmp_path / "x.charx", "default", keep_intimate=True)["explicit_consent"] == 1
