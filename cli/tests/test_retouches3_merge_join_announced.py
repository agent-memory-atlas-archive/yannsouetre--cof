"""Re-check « final 3 », F-1 (rule 2; « nothing is done that the user is not told »): when `cof merge` joins a minimal cited record
to a full character, it says so, as the published 1.2.3 did (« note: 'Martien' is in 2 sources: merged as one character (…) »), and
when the kept character receives its consent and proof from the cited record, the same note says it (granted when, which proof).
Reproduction: the reviewer's mg/j.py J2 — a `cof extract --preset` of the duo (the Martian real, consent 2025-05-05) merged with
example 04 made real, no consent (a character of the same name, class and status in an unrelated file), both orders.
"""
import json
import shutil

import pytest

from cof_cli.cli import main

from test_retouches_merge_cited_records import CB, PB, VARIANTS, _extract_and_merge, _source, e_both, ROOT

EX04 = ROOT / "spec" / "examples" / "04-martien"


def _m04_real(tmp):
    d = tmp / "m04r"; shutil.copytree(EX04, d)
    m = json.loads((d / "manifest.json").read_text("utf-8")); m["fictional"] = False
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    return d


@pytest.mark.parametrize("order", ["xa-first", "m04-first"])
def test_a_join_that_brings_a_consent_is_announced(tmp_path, capsys, order):
    d = _source(tmp_path, e_both)
    xa = tmp_path / "xa"; s = tmp_path / "in"; shutil.copytree(d, s)
    assert main(["extract", str(s), "--preset", "default", "-o", str(xa)]) == 0
    m04 = _m04_real(tmp_path); out = tmp_path / "out"
    srcs = [xa, m04] if order == "xa-first" else [m04, xa]
    capsys.readouterr()
    assert main(["merge", *map(str, srcs), "-o", str(out)]) == 0
    text = capsys.readouterr().out
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    assert sorted(m["identities"]) == ["clara-mercier", "martien"] and m["identities"]["martien"]["consent"] == CB
    assert (out / "rights" / "consent-martien.pdf").read_bytes() == PB
    assert ("note: 'Martien' is in 2 sources: merged as one character (1 preset, 0 memories); its consent (granted 2025-05-05, "
            "with its proof rights/consent-martien.pdf) comes from the record of it that another source cites") in text, text


@pytest.mark.parametrize("variant", list(VARIANTS))
def test_the_five_wanted_variants_announce_the_join(tmp_path, capsys, variant):
    rc, out, text = _extract_and_merge(tmp_path, _source(tmp_path, VARIANTS[variant]), capsys)
    assert rc == 0
    assert "note: 'Martien' is in 2 sources: merged as one character" in text and "note: 'Clara Mercier' is in 2 sources: merged as one character" in text, text
