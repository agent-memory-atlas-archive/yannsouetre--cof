"""Decision 15 = B (owner, 22 Nov. 2026; hard rule on minors): a NUMERIC adult age next to a text that suggests a minor.

`cof import --age N` already warned (r31-B R11); `cof draft build` (and the builder's creation by AI, tools/shared/cofdraft.js) ran the
text detector only for « adult, no specific age ». Now a draft with a numeric age of 18 or more whose DESCRIBING texts (the card's fields
and the identity's summary — agesignals.DESCRIBING, one list, twin of COFAGE.DESCRIBING) carry a minor signal gets a note
`ageDeclaredSignal` — never a refusal; the memories and the psyche nodes are never read for it. The « adult, no specific age » path is
unchanged (every string of the draft, refused unless confirmed).

Parity: the same cases through draft.py and cofdraft.js give the same verdicts (the notes as [code, hard, block]) and the same quoted
passage; the two lists are equal."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from cof_cli import agesignals as A
from cof_cli import draft as D
from cof_cli.cli import main

ROOT = Path(__file__).resolve().parents[2]
JS_DRAFT = ROOT / "tools" / "shared" / "cofdraft.js"
JS_AGE = ROOT / "tools" / "shared" / "cofage.js"
NODE = shutil.which("node")


def mk(age, desc, memory=None, psyche=None, summary=None, apparent=None):
    ident = {"name": "Mara", "fictional": True, "morphology": {"class": "human"}}
    if age is not None:
        ident["age"] = age
    if apparent is not None:
        ident["apparent_age"] = apparent
    if summary:
        ident["summary"] = summary
    d = {"language": "en", "identity": ident, "card": {"description": desc, "personality": "Calm and precise."}}
    if memory:
        d["memories"] = [{"kind": "moment", "gist": memory}]
    if psyche:
        d["psyche"] = [{"kind": "belief", "gist": psyche}]
    return d


SIXTEEN = "She took in a 16-year-old runaway last winter."
CASES = {   # name: (draft, expected signal quoted or None)
    "description-34": (mk(34, SIXTEEN), "« 16-year-old »"),
    "memory-only-34": (mk(34, "A sailor who crossed every ocean.", memory="I left home when I was 16 years old; I was a schoolgirl."), None),
    "psyche-only-34": (mk(34, "A sailor who crossed every ocean.", psyche="At 16 years old, I learnt that nobody comes."), None),
    "mother-34": (mk(34, "Mother of a 10 year old boy, she runs the harbour."), "« 10 year old »"),   # a known false alert, accepted
    "summary-40": (mk(40, "A baker.", summary="A schoolgirl at heart."), "« schoolgirl »"),
    "apparent-30": (mk(None, SIXTEEN, apparent=30), "« 16-year-old »"),
    "age-17": (mk(17, SIXTEEN), None),          # a minor: other rules apply, not this note
    "no-age": (mk(None, SIXTEEN), None),         # unknown age: unchanged
    "no-signal-34": (mk(34, "A sailor who crossed every ocean."), None),
}

SCRIPT = ("const D=require(process.argv[1]);let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{const o=JSON.parse(s);"
          "const n=D.normalize(o.d,{audience:o.a,adultConfirmed:!!o.c});process.stdout.write(JSON.stringify({id:n.draft.identity,"
          "notes:n.notes.map(x=>[x.code,!!x.hard,!!x.block]),msgs:n.notes.filter(x=>x.code==='ageDeclaredSignal').map(x=>x.msg)}))})")


def _js(draft, audience="", confirmed=False):
    r = subprocess.run(["node", "-e", SCRIPT, str(JS_DRAFT)], input=json.dumps({"d": draft, "a": audience, "c": confirmed}),
                       capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


@pytest.mark.parametrize("case", list(CASES))
def test_python_verdict(case):
    draft, quote = CASES[case]
    d, notes = D.normalize(json.loads(json.dumps(draft)))
    hit = [n for n in notes if n["code"] == "ageDeclaredSignal"]
    if quote is None:
        assert not hit, hit
    else:
        assert len(hit) == 1 and not hit[0]["hard"] and not hit[0].get("block")      # a note, never a refusal
        assert quote in hit[0]["msg"] and hit[0]["msg"].startswith("Declared age ")
        assert "best-effort detection: an adult who tells of their childhood or speaks of their child triggers it too" in hit[0]["msg"]
        assert hit[0]["msg"].endswith("— your declaration, your responsibility.")
        assert not any(n.get("block") for n in notes)


@pytest.mark.skipif(not NODE, reason="node is not installed")
@pytest.mark.parametrize("case", list(CASES))
def test_parity_with_javascript(case):
    draft, quote = CASES[case]
    d, notes = D.normalize(json.loads(json.dumps(draft)))
    py = {"id": d["identity"], "notes": [[n["code"], bool(n.get("hard")), bool(n.get("block"))] for n in notes]}
    js = _js(draft)
    assert {"id": js["id"], "notes": js["notes"]} == py, case
    assert (quote is None) == (not js["msgs"])
    if quote:
        assert quote in js["msgs"][0]


@pytest.mark.skipif(not NODE, reason="node is not installed")
def test_one_list_on_both_sides():
    r = subprocess.run(["node", "-e", "const A=require(process.argv[1]);process.stdout.write(JSON.stringify(A.DESCRIBING))", str(JS_AGE)],
                       capture_output=True, text=True, check=True)
    assert json.loads(r.stdout) == list(A.DESCRIBING)
    card = {"data": {"name": "Mara", "description": SIXTEEN, "tags": ["sailor"], "alternate_greetings": ["Hi."], "extensions": {"x": "a 12 year old"}}}
    r = subprocess.run(["node", "-e", "const A=require(process.argv[1]);process.stdout.write(JSON.stringify(A.describingTexts(JSON.parse(process.argv[2]),"
                        "{summary:{fr:'une marin',en:'a sailor'}})))", str(JS_AGE), json.dumps(card)], capture_output=True, text=True, check=True)
    assert json.loads(r.stdout) == A.describing_texts(card, {"summary": {"fr": "une marin", "en": "a sailor"}})
    # the import path reads the same strings as before (the full card list)
    assert A.describing_texts(card) == A.card_texts(card)


def test_adult_no_specific_age_path_unchanged():
    """« adult, no specific age » still scans every string (a memory too) and refuses unless confirmed; no ageDeclaredSignal there."""
    d0 = mk("adult", "A sailor who crossed every ocean.", memory="She was a schoolgirl then.")
    d, notes = D.normalize(json.loads(json.dumps(d0)))
    codes = [n["code"] for n in notes]
    assert "ageAdultRefused" in codes and "ageDeclaredSignal" not in codes and "age" not in d["identity"]
    d, notes = D.normalize(json.loads(json.dumps(d0)), adult_confirmed=True)
    codes = [n["code"] for n in notes]
    assert "adultConfirmed" in codes and "ageDeclaredSignal" not in codes and d["identity"]["age"]["adult"]


def test_draft_build_says_it_and_builds(tmp_path, capsys):
    f = tmp_path / "draft.json"
    f.write_text(json.dumps(CASES["description-34"][0]), "utf-8")
    rc = main(["draft", "build", str(f), "-o", str(tmp_path / "out")])
    out = capsys.readouterr().out
    assert rc == 0 and (tmp_path / "out" / "manifest.json").is_file()
    assert "NOTE   Declared age 34 despite a minor signal (« 16-year-old »" in out
    f.write_text(json.dumps(CASES["memory-only-34"][0]), "utf-8")
    rc = main(["draft", "build", str(f), "-o", str(tmp_path / "out2")])
    out = capsys.readouterr().out
    assert rc == 0 and "despite a minor signal" not in out


def test_import_age_unchanged(tmp_path, capsys):
    p = tmp_path / "Lina.json"
    p.write_text(json.dumps({"spec": "chara_card_v2", "spec_version": "2.0", "data": {"name": "Lina", "description": SIXTEEN,
                                                                                         "personality": "calm", "first_mes": "Hello."}}), "utf-8")
    rc = main(["import", str(p), "--age", "34", "-o", str(tmp_path / "o")])
    out = capsys.readouterr().out
    assert rc == 0 and "WARN   declared age 34 despite a minor signal (« 16-year-old »" in out
