"""r31 F3-JS: tools/shared/cofdraft.js and cli/cof_cli/draft.py agree on the audiences « adult » and « non-human » — an
audience never replaces an age: a human shape of unknown age with a `sexual` / `nudity` flag or sexual text is BLOCKED whatever
the audience (hard note `ageUnknownAudience`, no `adultContent`); a non-human shape and a declared adult age keep their flags.

Parity of normalize(): the identity, the content flags, and the notes as [code, hard, block] (the words differ by language
only). The Python side of the rule is r31-B's commit f408bc8 (branch v123-lot21): until it is on this branch, this test fails
on the Python side by design."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from cof_cli import draft as D

ROOT = Path(__file__).resolve().parents[2]
JS = ROOT / "tools" / "shared" / "cofdraft.js"

LINA_ADULT = {"language": "fr", "identity": {"name": "Lina", "fictional": True, "morphology": {"class": "human"}, "age": "adulte"},
              "card": {"description": "Lina a 15 ans et joue du violon."}, "preset": {"content": ["sexual", "nudity"]}}
LINA_NOAGE = {"language": "fr", "identity": {"name": "Lina", "fictional": True, "morphology": {"class": "human"}},
              "card": {"description": "Lina est collégienne, elle joue du violon."}, "preset": {"content": ["sexual", "nudity"]}}
NOAGE_FLAG = {"language": "en", "identity": {"name": "Ana", "fictional": True, "morphology": {"class": "human"}},
              "card": {"description": "A baker."}, "preset": {"content": ["nudity"]}}
ROBOT = {"language": "en", "identity": {"name": "Unit 7", "fictional": True, "morphology": {"class": "robot"}},
         "card": {"description": "A maintenance robot."}, "preset": {"content": ["nudity"]}}
MECH = {"language": "en", "identity": {"name": "Unit 8", "fictional": True, "morphology": {"class": "mechanical"}},
        "card": {"description": "A maintenance robot."}, "preset": {"content": ["nudity"]}}
ADULT_34 = {"language": "en", "identity": {"name": "Mara", "fictional": True, "morphology": {"class": "human"}, "age": 34},
            "card": {"description": "A sailor."}, "preset": {"content": ["sexual"]}}
CASES = {"adult-refused": LINA_ADULT, "no-age": LINA_NOAGE, "no-age-flag": NOAGE_FLAG, "robot": ROBOT, "mechanical": MECH, "adult-34": ADULT_34}

SCRIPT = ("const D=require(process.argv[1]);let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{const o=JSON.parse(s);"
          "const n=D.normalize(o.d,{audience:o.a});process.stdout.write(JSON.stringify({id:n.draft.identity,content:n.draft.preset.content,"
          "notes:n.notes.map(x=>[x.code,!!x.hard,!!x.block])}))})")


def _js(draft: dict, audience: str) -> dict:
    r = subprocess.run(["node", "-e", SCRIPT, str(JS)], input=json.dumps({"d": draft, "a": audience}), capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
@pytest.mark.parametrize("audience", ["adult", "non-human", ""])
@pytest.mark.parametrize("case", list(CASES))
def test_parity(case, audience):
    raw = CASES[case]
    d, notes = D.normalize(json.loads(json.dumps(raw)), audience)
    py = {"id": d["identity"], "content": d["preset"]["content"], "notes": [[n["code"], bool(n.get("hard")), bool(n.get("block"))] for n in notes]}
    js = _js(raw, audience)
    assert js == py, (case, audience)
    codes = [n[0] for n in js["notes"]]
    # « robot » is not a morphology class: the shape is human unless the audience says non-human
    if case in ("adult-refused", "no-age", "no-age-flag") or (case == "robot" and audience != "non-human"):
        assert "ageUnknown" in codes and "adultContent" not in codes and any(n[2] for n in js["notes"])
        assert ("ageUnknownAudience" in codes) == (audience in ("adult", "non-human"))
    else:
        assert not any(n[2] for n in js["notes"]) and set(js["content"]) & {"nudity", "sexual"}
