"""Regression check of 13 November 2026 at 4c569b0 — the residual findings (RG-01…RG-04, BC-02, PA-15, CB-28, ED-08):
one test per item that cof-cli can show. The browser sides are in tests/builder/ux_review_test.js and tests/shared/."""
import json
import shutil
import zipfile
from pathlib import Path

import pytest

from cof_cli.cli import main

ROOT = Path(__file__).resolve().parents[2]
TEXT_ONLY = ROOT / "spec" / "examples" / "01-clara-text-only"


def cof(capsys, *args) -> tuple[int, str, str]:
    capsys.readouterr()
    rc = main([str(a) for a in args])
    out = capsys.readouterr()
    return rc, out.out, out.err


def text_of(p: Path) -> str:
    if p.is_dir():
        return "".join(f.read_text("utf-8", "ignore") for f in p.rglob("*") if f.is_file())
    if zipfile.is_zipfile(p):
        z = zipfile.ZipFile(p)
        return "".join(z.read(n).decode("utf-8", "ignore") for n in z.namelist())
    import base64, re
    t = p.read_bytes().decode("latin1")
    return t + "".join(base64.b64decode(x).decode("utf-8", "ignore") for x in re.findall(r"(?:chara|ccv3)\x00([A-Za-z0-9+/=]+)", t))


@pytest.fixture
def unknown_age_inappropriate(tmp_path, capsys):
    """Example 01 with no age anywhere on its preset, and an inappropriate taste node."""
    src = tmp_path / "src"
    shutil.copytree(TEXT_ONLY, src)
    m = json.loads((src / "manifest.json").read_text("utf-8"))
    for p in m["presets"].values():
        p.pop("age_override", None)
    (src / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    a, b = tmp_path / "a.cof", tmp_path / "b.cof"
    assert cof(capsys, "pack", src, "-o", a, "--force")[0] == 0
    assert cof(capsys, "psyche", "add", a, "--kind", "taste", "--gist", "en=INAPPROPRIATE-TASTE-XYZ", "--risk", "inappropriate", "--canon", "-o", b)[0] == 0
    return b


@pytest.mark.parametrize("fmt", ["card", "png", "charx", "agent", "hermes", "soul"])
def test_rg01_unknown_age_inappropriate_left_out_of_every_export(unknown_age_inappropriate, tmp_path, capsys, fmt):
    out = tmp_path / f"out.{fmt}"
    rc, o, e = cof(capsys, "export", "--format", fmt, unknown_age_inappropriate, "-o", out)
    assert rc == 0, o + e
    assert "INAPPROPRIATE-TASTE-XYZ" not in text_of(out)
    assert "inappropriate psyche node" in o + e


def test_pa15_bounded_selection(tmp_path):
    """PA-15: a huge gist read by many variants and an enormous preset stay bounded — only the first MAX_TEXT code points
    of a text are read, at most MAX_CANDIDATES candidates per category (the rest `cap`), the same in cofselect.js."""
    import random
    import time
    from cof_cli.selection import MAX_CANDIDATES, MAX_TEXT, select, tokens
    assert "zebra" not in tokens("lantern " * 10 + "x" * MAX_TEXT + " zebra") and "zebra" in tokens("lantern zebra")   # past MAX_TEXT: not read
    d = tmp_path / "big"
    shutil.copytree(TEXT_ONLY, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    pid = m.get("default_preset") or next(iter(m["presets"]))
    rnd = random.Random(1)
    words = ["".join(rnd.choice("abcdefghij") for _ in range(6)) for _ in range(3000)]
    (d / "elements/memories/big").mkdir(parents=True)
    (d / "elements/memories/big/memory.json").write_text(json.dumps({"gist": {"en": "hello " + " ".join(rnd.choice(words) for _ in range(150000))}}), "utf-8")
    n = MAX_CANDIDATES + 10
    m.setdefault("elements", {})["memories"] = {"variants": {f"m{i}": {"kind": "moment", "label": f"m{i}", "memory": "elements/memories/big/memory.json"} for i in range(n)}}
    m["presets"][pid].setdefault("slots", {})["memories"] = [f"m{i}" for i in range(n)]
    (d / "manifest.json").write_text(json.dumps(m), "utf-8")
    t = time.time()
    r = select(d, m, pid, context="hello")
    assert time.time() - t < 60
    assert sum(1 for v in r["excluded"].values() if v == "cap") == 10 and any("(cap)" in w for w in r["warnings"])


def test_cb28_non_utf8_name_and_card_lists(tmp_path, capsys):
    """CB-28 residual: a member name flagged UTF-8 that is not is refused by charx.py's clear STOP (not a bare codec error
    from the sniffing); non-text tags and a non-list alternate_greetings are dropped with a NOTE, the folder conforms."""
    from tests.test_review_13nov import charx_zip
    p = charx_zip(tmp_path / "bad.charx", {}, members=[("assets/xé.png", b"\x89PNG")])
    raw = p.read_bytes().replace("xé".encode("utf-8"), b"x\xff\xfe")
    p.write_bytes(raw)
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "b")
    assert rc == 1 and "not valid UTF-8" in se and "codec" not in se and not (tmp_path / "b").exists(), so + se
    p = charx_zip(tmp_path / "l.charx", {"tags": [1, 2, {}, "kept"], "alternate_greetings": "str"})
    rc, so, se = cof(capsys, "import", p, "-o", tmp_path / "l")
    assert rc == 0, so + se
    assert "data.tags is not a list of text" in so + se and "data.alternate_greetings is not a list of text" in so + se
    cards = [json.loads(f.read_text("utf-8")) for f in (tmp_path / "l").rglob("card.json")]
    assert cards and all(c["data"]["tags"] == ["kept"] and c["data"]["alternate_greetings"] == [] for c in cards)
    assert cof(capsys, "validate", tmp_path / "l")[0] == 0


def test_rg02_rights_line_says_licensed_only_when_a_work_is_named():
    from cof_cli.convert import _rights_line
    m = json.loads((TEXT_ONLY / "manifest.json").read_text("utf-8"))
    pid = m.get("default_preset") or next(iter(m["presets"]))
    m.setdefault("tags", {})["ip"] = {"original": False}
    line = _rights_line(m, pid)
    assert "unknown origin" in line and "licensed" not in line
    m["tags"]["ip"] = {"original": False, "franchise": "Saga"}
    assert "licensed or derived character (Saga)" in _rights_line(m, pid)
