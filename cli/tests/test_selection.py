"""Weighted selection of memories and psyche nodes (1.2.3, docs/IMPLEMENTING.md § 7 quater; cof_cli/selection.py)."""
import json
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest

from cof_cli.selection import fold, mulberry32, render, select, tokens

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"
CONTEXT = "Tell me about the Martian — do you still dream of electric sheep?"
CORE = {"wound1", "val1", "val2", "bel2", "hab2"}


def light_copy(tmp_path: Path) -> Path:
    """Clara without her media: the manifest and the node files, all the selection reads."""
    d = tmp_path / "clara"
    d.mkdir()
    shutil.copy(CLARA / "manifest.json", d / "manifest.json")
    for f in list((CLARA / "elements" / "memories").glob("*/memory.json")) + list((CLARA / "elements" / "psyche").glob("*/psyche-node.json")):
        rel = f.relative_to(CLARA)
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(f, d / rel)
    return d


def manifest(d: Path) -> dict:
    return json.loads((d / "manifest.json").read_text("utf-8"))


def edit_node(d: Path, cat: str, vid: str, **fields):
    m = manifest(d)
    v = m["elements"][cat]["variants"][vid]
    p = d / (v["memory"] if cat == "memories" else v["node"])
    n = json.loads(p.read_text("utf-8"))
    for k, x in fields.items():
        if x is None:
            n.pop(k, None)
        else:
            n[k] = x
    p.write_text(json.dumps(n, ensure_ascii=False), "utf-8")


def edit_manifest(d: Path, fn):
    m = manifest(d)
    fn(m)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False), "utf-8")


def run(d: Path, **kw) -> dict:
    return select(d, manifest(d), kw.pop("preset", None), **kw)


def ids(res: dict) -> set[str]:
    return {s["id"] for s in res["selected"]}


# ---- the worked example of § 7 quater -------------------------------------------------------------------------------

def test_worked_example_numbers():
    res = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=10)
    assert res["now"] == {"age": 29, "date": None, "source": "preset-life-age"}
    score = {r["id"]: r["score"] for r in res["ranking"]}
    assert score["ev3"] == 58.78125 and score["ev4"] == 48.75 and score["val1"] == 47.777778
    assert score["ev2"] == 46.665165 and score["want1"] == 45.555556 and score["bel1"] == 41.111111
    assert score["stance1"] == 39.027778 and score["ep1"] == 37.165165 and score["ev1"] == 33.166291
    ev3 = next(s for s in res["selected"] if s["id"] == "ev3")
    assert ev3["features"] == {"base": 0.95, "focus": 0.0, "lexical": 0.5, "recency": 1.0, "fidelity": 1.0, "link": 0.328125}
    assert res["psyche"] == ["wound1", "val1", "val2", "bel1", "bel2", "want1", "hab2"]
    assert res["memories"] == ["ev2", "ev3", "ev4"]
    reasons = {s["id"]: s["reason"] for s in res["selected"]}
    assert {k for k, r in reasons.items() if r == "core"} == CORE
    assert res["budget"] == {"value": 10, "unit": "items", "used": 10, "over": False}
    text = render(CLARA, manifest(CLARA), res)
    assert text.startswith("## Who she is") and "## Memories" in text and "electric" in text
    assert text.index("The first morning") < text.index("A March evening") < text.index("The night after")   # timeline order


def test_worked_example_sampled():
    res = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=10, temperature=8, seed=7)
    assert res["seed"] == 7
    assert res["psyche"] == ["wound1", "val1", "val2", "val4", "bel2", "need1", "stance2", "hab2"]
    assert res["memories"] == ["ev3", "ev4"]


# ---- filters, never weighted away -----------------------------------------------------------------------------------

def test_personal_only_for_that_user(tmp_path):
    d = light_copy(tmp_path)
    edit_node(d, "memories", "ev3", visibility="personal")
    assert run(d, context=CONTEXT)["excluded"]["memories/ev3"] == "personal"
    assert "ev3" in ids(run(d, context=CONTEXT, personal=True))


def test_secret_never_unless_asked_as_context(tmp_path):
    d = light_copy(tmp_path)
    edit_node(d, "memories", "ev3", disclosure="secret")
    edit_node(d, "psyche", "bel2", disclosure="secret")
    res = run(d, context=CONTEXT, budget=30)
    assert res["excluded"]["memories/ev3"] == "secret" and res["excluded"]["psyche/bel2"] == "secret"
    res = run(d, context=CONTEXT, budget=30, keep_secrets=True)
    assert {"ev3", "bel2"} <= ids(res)
    text = render(d, manifest(d), res)
    # H5-11: one rule — a kept secret psyche node is context like a kept secret memory: rendered marked, in « What she never tells »
    assert "There are things she does not tell." not in text and "Simplicity is a form of respect" in text
    assert text.index("### What she never tells") < text.index("Simplicity is a form of respect") and "These are secrets she never reveals" in text
    text = render(d, manifest(d), run(d, context=CONTEXT, budget=30))
    assert "Simplicity is a form of respect" not in text and "What she never tells" not in text


def test_dangerous_only_for_a_host_that_does_not_act(tmp_path):
    d = light_copy(tmp_path)
    edit_node(d, "psyche", "taste2", risk="dangerous")
    assert run(d, budget=40)["excluded"]["psyche/taste2"] == "dangerous"
    assert "taste2" in ids(run(d, budget=40, host_acts=False))


def test_explicit_never_for_a_minor_preset(tmp_path):
    d = light_copy(tmp_path)
    edit_node(d, "memories", "ev1", explicit="intimate")
    def allow(m):
        for p in ("en-12", "default"):
            m["presets"][p]["permissions_override"] = {"allowSexualUsage": True}
    edit_manifest(d, allow)
    res = run(d, preset="en-12", budget=40, allow_explicit=True)                       # minor preset: hard rule, whatever the flags
    assert res["excluded"]["memories/ev1"] == "explicit" and "ev1" not in ids(res)
    assert run(d, preset="default", budget=40)["excluded"]["memories/ev1"] == "explicit"   # adult, but nobody asked
    assert "ev1" in ids(run(d, preset="default", budget=40, allow_explicit=True))


def test_inappropriate_never_in_a_minor_preset(tmp_path):
    d = light_copy(tmp_path)
    edit_node(d, "psyche", "taste1", risk="inappropriate")
    assert run(d, preset="en-12", budget=40, host_acts=False)["excluded"]["psyche/taste1"] == "inappropriate-minor"
    res = run(d, preset="default", budget=40)
    assert "taste1" in ids(res) and any("taste1" in w for w in res["warnings"])


def test_since_until_and_memories_after_now(tmp_path):
    res = select(CLARA, manifest(CLARA), "default", now="20", budget=40)
    ex = res["excluded"]
    assert ex["psyche/val1"] == "not-yet" and ex["psyche/wound1"] == "not-yet" and ex["memories/ev2"] == "after-now" and ex["memories/ep1"] == "after-now"
    assert "val1" not in ids(res) and "ev1" in ids(res)
    res = select(CLARA, manifest(CLARA), "default", now=50, budget=40)
    assert res["excluded"]["psyche/bel3"] == "ended" and res["excluded"]["psyche/contra1"] == "ended"
    res = select(CLARA, manifest(CLARA), "en-65", budget=40)                            # life age 65: bel4 held, bel3 not listed
    assert res["now"]["age"] == 65 and "bel4" in ids(res)
    res = select(CLARA, manifest(CLARA), "default", now="2010", budget=40)               # a date: the age through the implied birth year
    assert res["now"]["date"] == "2010" and 12 < res["now"]["age"] < 14 and res["excluded"]["psyche/val1"] == "not-yet"


def test_real_person_without_consent_gives_nothing(tmp_path):
    d = light_copy(tmp_path)
    edit_manifest(d, lambda m: m["identities"]["id1"].update({"fictional": False, "consent": {"scope": ["likeness-image"]}}))
    res = run(d, context=CONTEXT)
    assert res["selected"] == [] and set(res["excluded"].values()) == {"consent"}
    edit_manifest(d, lambda m: m["identities"]["id1"].update({"consent": {"scope": ["conversational-persona"]}}))
    assert run(d, context=CONTEXT)["selected"] == []                    # no `granted` date: not a valid consent (review 13 Nov., CB-05)
    edit_manifest(d, lambda m: m["identities"]["id1"].update({"consent": {"scope": ["conversational-persona"], "granted": "2026-01-01"}}))
    assert run(d, context=CONTEXT)["selected"]


# ---- the pick -------------------------------------------------------------------------------------------------------

def test_deterministic_at_temperature_zero():
    a = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=9)
    b = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=9)
    assert a == b and a["seed"] is None


def test_seed_reproducible_and_seeds_differ():
    runs = [select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=9, temperature=10, seed=s) for s in range(12)]
    again = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=9, temperature=10, seed=3)
    assert again["selected"] == runs[3]["selected"]
    assert len({tuple(r["psyche"] + r["memories"]) for r in runs}) > 3


def test_softmax_prefers_higher_scores():
    m = manifest(CLARA)
    first = Counter()
    for s in range(300):                                    # five core nodes + exactly one sampled item
        r = select(CLARA, m, "default", context=CONTEXT, budget=6, temperature=8, seed=s)
        first.update(x["id"] for x in r["selected"] if x["reason"] == "sampled")
    assert sum(first.values()) == 300
    assert first["ev3"] > first["ev4"] > first["ev1"] and first["ev3"] > 300 / 6


def test_core_nodes_always_in_even_over_budget():
    res = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=1)
    assert ids(res) == CORE and res["budget"]["over"] and res["warnings"]
    for s in range(5):
        assert CORE <= ids(select(CLARA, manifest(CLARA), "default", context="", budget=7, temperature=20, seed=s))


def test_stance_toward_the_user_is_forced(tmp_path):
    d = light_copy(tmp_path)
    edit_node(d, "psyche", "stance2", about={"user": True}, strength=10)
    res = run(d, budget=8)
    assert next(s for s in res["selected"] if s["id"] == "stance2")["reason"] == "about-user"


def test_budget_items_and_tokens():
    for n in (6, 8, 12):
        res = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=n)
        assert len(res["selected"]) == n == res["budget"]["used"]
    res = select(CLARA, manifest(CLARA), "default", context=CONTEXT, budget=400, budget_unit="tokens")
    assert res["budget"]["used"] <= 400 and res["budget"]["used"] == sum(s["cost"] for s in res["selected"])
    assert all(s["cost"] > 8 for s in res["selected"])


def test_period_cap(tmp_path):
    ctx = "the AI war: briefing with Miss Tral, then the chase"
    res = select(CLARA, manifest(CLARA), "en-future", context=ctx, budget=40)
    assert {"ev9", "ev10"} <= ids(res)                       # default cap 2
    res = select(CLARA, manifest(CLARA), "en-future", context=ctx, budget=40, period_cap=1)
    assert len({"ev9", "ev10"} & ids(res)) == 1
    assert any(v == "period-cap:ep2" for v in res["excluded"].values())


def test_same_event_never_twice(tmp_path):
    d = light_copy(tmp_path)
    edit_node(d, "memories", "ev4", links=[{"to": "memories/ev3", "type": "same-event"}])
    res = run(d, context=CONTEXT, budget=40)
    assert "ev3" in ids(res) and "ev4" not in ids(res) and res["excluded"]["memories/ev4"] == "same-event:ev3"


def test_contradiction_brings_its_two_sides(tmp_path):
    res = select(CLARA, manifest(CLARA), "default", focus=["psyche/contra1", "tag:self"], budget=9)
    got = {s["id"]: s["reason"] for s in res["selected"]}
    assert "contra1" in got and got.get("bel3") in ("side-of:contra1", "score") and "val1" in got


def test_focus_keys_match_people_places_objects():
    res = select(CLARA, manifest(CLARA), "default", focus=["label:the notebook", "appearance/x1"], budget=40)
    hits = {s["id"]: s["hits"]["focus"] for s in res["selected"]}
    assert hits["ev1"] == 1 and hits["hab1"] == 1 and hits["ev2"] == 1 and hits["contra1"] == 1 and hits["val1"] == 0


# ---- helpers of the spec --------------------------------------------------------------------------------------------

def test_prng_vector_and_tokens():
    r = mulberry32(1)
    assert [r(), r(), r()] == [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]
    assert fold("  Électrique\tÉLAN ") == "electrique elan"
    assert tokens("Tell me about the Martian — do you still dream of electric sheep?") == {"martian", "dream", "electric", "sheep"}


def test_cli_select(tmp_path):
    p = subprocess.run([sys.executable, "-m", "cof_cli.cli", "select", str(CLARA), "--context", CONTEXT, "--budget", "10", "--json"],
                       capture_output=True, text=True, cwd=ROOT / "cli")
    assert p.returncode == 0, p.stderr
    out = json.loads(p.stdout)
    assert out["memories"] == ["ev2", "ev3", "ev4"] and out["text"].startswith("## Who she is")
    p = subprocess.run([sys.executable, "-m", "cof_cli.cli", "select", str(CLARA), "--budget", "300t", "--temperature", "6", "--seed", "1"],
                       capture_output=True, text=True, cwd=ROOT / "cli")
    assert p.returncode == 0 and "## Memories" in p.stdout
    p = subprocess.run([sys.executable, "-m", "cof_cli.cli", "select", str(CLARA), "--now", "yesterday"], capture_output=True, text=True, cwd=ROOT / "cli")
    assert p.returncode == 1 and "--now" in p.stderr
