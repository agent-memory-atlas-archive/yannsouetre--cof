"""Re-check « final 3 », m-1 (rule 3): « … it borrows them (media_from), as in its source file » only when the two memories come from
one original character file (two extracts of it); two memories of two characters from unrelated sources that hold identical files get
the plain fact, naming both. Reproduction: the reviewer's u.py S2 — `cof extract --identity` of Clara (real, consent) and of the Martian
renamed « Zed » (his memory no longer naming Clara), merged in both orders.
"""
import json
import shutil

import pytest

from cof_cli.cli import main

from test_retouches_merge_cited_records import EX11, VARIANTS, _extract_and_merge, _source, e_def


def _zed(tmp):
    d = _source(tmp, e_def)                                           # Clara real, with her consent and proof
    ic, iz = tmp / "ic", tmp / "iz"
    for src, who, x in ((d, "clara-mercier", ic), (EX11, "martien", iz)):   # the Martian from the untouched fictional duo
        s = tmp / f"in-{who}"; shutil.copytree(src, s)
        assert main(["extract", str(s), "--identity", who, "-o", str(x)]) == 0
    m = json.loads((iz / "manifest.json").read_text("utf-8"))
    m["name"] = "Zed"
    for i in (m.get("identities") or {}).values():
        i["name"] = "Zed"
    for v in m["elements"]["memories"]["variants"].values():
        p = iz / v["memory"]; n = json.loads(p.read_text("utf-8")); n["who"] = [{"identity": "self", "shown": True}]
        p.write_text(json.dumps(n, ensure_ascii=False), "utf-8")
    (iz / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    return ic, iz


@pytest.mark.parametrize("order", ["clara-first", "zed-first"])
def test_unrelated_sources_get_the_plain_fact(tmp_path, capsys, order):
    ic, iz = _zed(tmp_path)
    srcs = [ic, iz] if order == "clara-first" else [iz, ic]
    out = tmp_path / "out"
    capsys.readouterr()
    assert main(["merge", *map(str, srcs), "-o", str(out)]) == 0
    text = capsys.readouterr().out
    assert "as in its source file" not in text, text
    a, b, na, nb = ("ev1", "ev2", "Clara Mercier", "Zed") if order == "clara-first" else ("ev2", "ev1", "Zed", "Clara Mercier")
    assert (f"note: memories.{a} ('{na}') and memories.{b} ('{nb}'), memories of two characters from two different sources, hold identical "
            f"files: memories.{b} now borrows them from memories.{a} (media_from)") in text, text


@pytest.mark.parametrize("variant", list(VARIANTS))
def test_two_extracts_of_one_file_keep_as_in_its_source_file(tmp_path, capsys, variant):
    rc, out, text = _extract_and_merge(tmp_path, _source(tmp_path, VARIANTS[variant]), capsys)
    assert rc == 0 and "it borrows them (media_from), as in its source file" in text, text
