"""r31-B F3 (review 18 Nov., REVUE-cli F3): `cof draft build --audience adult` (or `non-human` on a human shape) kept
`content: sexual / nudity` for a human of unknown age — even right after « adult » was refused for a minor signal — and said
« allowed for an adult character ». An undeclared age is a minor's: the draft is blocked, and the notes say why."""
from __future__ import annotations

import json

import pytest

from cof_cli import draft as D
from cof_cli.cli import main

LINA_ADULT = {"language": "fr", "identity": {"name": "Lina", "fictional": True, "morphology": {"class": "human"}, "age": "adulte"},
              "card": {"description": "Lina a 15 ans et joue du violon."}, "preset": {"content": ["sexual", "nudity"]}}
LINA_NOAGE = {"language": "fr", "identity": {"name": "Lina", "fictional": True, "morphology": {"class": "human"}},
              "card": {"description": "Lina est collégienne, elle joue du violon."}, "preset": {"content": ["sexual", "nudity"]}}
ROBOT = {"language": "en", "identity": {"name": "Unit 7", "fictional": True, "morphology": {"class": "robot"}},
         "card": {"description": "A maintenance robot."}, "preset": {"content": ["nudity"]}}
ADULT_34 = {"language": "en", "identity": {"name": "Mara", "fictional": True, "morphology": {"class": "human"}, "age": 34},
            "card": {"description": "A sailor."}, "preset": {"content": ["sexual"]}}


@pytest.mark.parametrize("audience", ["adult", "non-human"])
@pytest.mark.parametrize("draft", ["adult-refused", "no-age"])
def test_unknown_age_with_sexual_content_is_blocked_whatever_the_audience(tmp_path, capsys, audience, draft):
    src = tmp_path / "d.json"
    src.write_text(json.dumps(LINA_ADULT if draft == "adult-refused" else LINA_NOAGE), "utf-8")
    out = tmp_path / "out"
    assert main(["draft", "build", str(src), "-o", str(out), "--audience", audience]) == 1
    err = capsys.readouterr().err
    assert "cannot be built" in err and "unknown age" in err
    assert not out.exists()
    _, notes = D.normalize(LINA_ADULT if draft == "adult-refused" else LINA_NOAGE, audience)
    codes = [n["code"] for n in notes]
    assert "adultContent" not in codes and "ageUnknown" in codes and "ageUnknownAudience" in codes
    assert ("ageAdultRefused" in codes) == (draft == "adult-refused")


def test_what_stays_allowed(tmp_path):
    """A non-human shape and a declared adult age keep their content flags (« permissive, but it warns »)."""
    for raw, aud in ((ROBOT, "non-human"), (ADULT_34, "adult"), (ADULT_34, "")):
        d, notes = D.normalize(raw, aud)
        assert not any(n.get("block") for n in notes), (raw["identity"]["name"], aud)
        assert set(d["preset"]["content"]) & {"nudity", "sexual"}
