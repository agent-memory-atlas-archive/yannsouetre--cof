"""r31-B F2 (review 18 Nov., REVUE-cli F2, campaign 5): a plain schema error (missing asset licence, bad size_class, a non-string
summary, a non-list languages) made `validate_dir` return before the age and consent rules, so `pack --force` and `merge`
wrote a forbidden file and `cof validate` showed only the schema error. The matrix: every hard-rule case of
test_hard_rule_matrix × each schema error × (validate, pack --force, merge). The hard-rule errors found without the schema error
are all still found with it; every cell the matrix REFUSES is refused, and its markers are in no output."""
from __future__ import annotations

import pytest

from cof_cli.cli import main
from cof_cli.convert import hard_rule_errors
from cof_cli.validate import HARD_UNCHECKED, Report, validate_dir
from test_hard_rule_matrix import COMMANDS, M_IMG, M_TEXT, REFUSED, RULES, expect, load, save

SCHEMA_ERRORS = {
    "summary-int": lambda m: m.__setitem__("summary", 5),
    "bad-languages": lambda m: m.__setitem__("languages", "en"),      # (the review's « unknown-top-key » is not a schema error: left out)
    "asset-no-license": lambda m: [a.pop("license", None) for a in m["assets"][:1]],
    "size_class-bad": lambda m: m.__setitem__("size_class", "huge"),
}
CASES = ("r1-declared", "r1-apparent", "r1-unknown", "r1-ageless-apparent", "r1-text", "r2-missing", "r2-expired", "r2-under18", "r3-licensed")


def _build(tmp, case, se):
    d, pid = RULES[case][1](tmp)
    if se:
        m = load(d); SCHEMA_ERRORS[se](m); save(d, m)
    return d, pid


def _hard(d):
    rep = Report(); validate_dir(d, rep, recompute=False)
    return rep, hard_rule_errors(rep.errors)


@pytest.mark.parametrize("se", SCHEMA_ERRORS)
@pytest.mark.parametrize("case", CASES)
def test_validate_still_reports_the_hard_rules(tmp_path, case, se):
    _, plain = _hard(_build(tmp_path / "a", case, None)[0])
    rep, hard = _hard(_build(tmp_path / "b", case, se)[0])
    assert not rep.ok
    assert set(plain) <= set(hard), (plain, rep.errors)
    assert not any(e.startswith(HARD_UNCHECKED[:40]) for e in hard)          # these fixtures stay readable enough for the rules


def _markers(case):
    rule = RULES[case][0]
    return [M_TEXT[rule]] + ([M_IMG] if rule == 1 else [])


def _leaks(paths, markers):
    import io
    import zipfile
    hits = []
    for p in paths:
        for f in ([p] if p.is_file() else (list(p.rglob("*")) if p.is_dir() else [])):
            if not f.is_file():
                continue
            b = f.read_bytes(); blobs = [b]
            if b[:2] == b"PK":
                with zipfile.ZipFile(io.BytesIO(b)) as z:
                    blobs += [z.read(n) for n in z.namelist()]
            hits += [f"{f.name}:{mk[:12]!r}" for mk in markers if any(mk in x for x in blobs)]
    return hits


@pytest.mark.parametrize("cmd", ("pack --force", "merge"))
@pytest.mark.parametrize("se", SCHEMA_ERRORS)
@pytest.mark.parametrize("case", [c for c in CASES if expect("merge", c)[0] == REFUSED or expect("pack --force", c)[0] == REFUSED])
def test_force_and_merge_never_write_a_forbidden_file(tmp_path, capsys, case, se, cmd):
    if expect(cmd, case)[0] != REFUSED:
        pytest.skip(f"{cmd} × {case}: not a refused cell of the matrix")
    d, pid = _build(tmp_path, case, se)
    argv, outs = COMMANDS[cmd](d, pid, tmp_path)
    rc = main([str(x) for x in argv])
    err = capsys.readouterr().err
    assert rc != 0
    assert "hard rule" in err, err[-400:]
    assert not _leaks(outs, _markers(case))
