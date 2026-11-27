"""Last corrections of lot 1 (re-check « final 2 », F-1; hard rule 2): `cof merge` of two `cof extract --preset` extracts of a duo.

Since `cof extract --preset` keeps a minimal record of a character a kept memory names (review of the r35 merge, C5), merging the two
extracts of example 11 back gave three characters (`clara-mercier`, `martien`, `m1-clara-mercier`), a second copy of Clara's consent, and
« NOT CONFORMANT (3 error(s)) »: the memory the Martian borrows from Clara's (`media_from`) came out of its extract with its own copy of the
files, and the merge put the same files under two characters. Wanted: a minimal cited record and the full character it stands for are one
person (the full record kept, the references following); one consent per person (identical ones are one; if they differ, the full
character's is kept and a line says so; never dropped, never invented); the borrowed memory borrows again. The reviewer's five variants
(ex/ex.py: def, oth, both, rootonly, tag), « merge default + m1-default »: two characters, exit 0, valid (with the released command line too
when COF_REL_CLI names it).
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.validate import Report, validate_dir

ROOT = Path(__file__).resolve().parents[2]
EX11 = ROOT / "spec" / "examples" / "11-duo-clara-martien"
PA, PB = b"%PDF-1.4 proof of Clara\n", b"%PDF-1.4 proof of Martien\n"
REL = os.environ.get("COF_REL_CLI", "")


def _cons(scope, date, path, data):
    return {"subject_is_real_person": True, "scope": scope, "granted": date, "jurisdictions": ["FR"],
            "proof": [{"type": "signed-document", "path": path, "sha256": hashlib.sha256(data).hexdigest()}]}


CA = _cons(["conversational-persona", "likeness-image", "voice-synthesis"], "2024-01-01", "rights/consent-clara.pdf", PA)
CB = _cons(["likeness-image", "conversational-persona"], "2025-05-05", "rights/consent-martien.pdf", PB)


def e_def(m):
    m["fictional"] = False; m["identities"]["clara-mercier"]["fictional"] = False
    m["identities"]["clara-mercier"]["consent"] = CA; m["rights"]["consent"] = CA
    return {"rights/consent-clara.pdf": PA}


def e_oth(m):
    m["identities"]["martien"]["fictional"] = False; m["identities"]["martien"]["consent"] = CB
    return {"rights/consent-martien.pdf": PB}


def e_both(m):
    f = e_def(m); f.update(e_oth(m)); return f


def e_rootonly(m):
    m["fictional"] = False; m["identities"]["clara-mercier"]["fictional"] = False; m["rights"]["consent"] = CA
    return {"rights/consent-clara.pdf": PA}


def e_tag(m):
    f = e_both(m); m["presets"]["default"]["tags"] = ["tA"]; m["presets"]["m1-default"]["tags"] = ["tB"]; return f


VARIANTS = {"def": e_def, "oth": e_oth, "both": e_both, "rootonly": e_rootonly, "tag": e_tag}


def _source(tmp: Path, edit) -> Path:
    d = tmp / "src"
    shutil.copytree(EX11, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    for rel, data in (edit(m) or {}).items():
        (d / rel).parent.mkdir(parents=True, exist_ok=True); (d / rel).write_bytes(data)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    return d


def _extract_and_merge(tmp: Path, d: Path, capsys) -> tuple[int, Path, str]:
    xa, xb, out = tmp / "xa", tmp / "xb", tmp / "merged"
    for pid, x in (("default", xa), ("m1-default", xb)):
        s = tmp / f"in-{pid}"; shutil.copytree(d, s)
        rc = main(["extract", str(s), "--preset", pid, "-o", str(x)])
        assert rc == 0 or (rc == 1 and (x / "manifest.json").is_file()), rc     # « rootonly »: the source itself is refused (root consent only), as in ex.py
    capsys.readouterr()
    rc = main(["merge", str(xa), str(xb), "-o", str(out)])
    return rc, out, capsys.readouterr().out


def _consents(m):
    return {k: I.get("consent") for k, I in (m.get("identities") or {}).items()}


def _rel_valid(out: Path, tmp: Path):
    if not REL or not (Path(REL) / "cof_cli").is_dir():
        return
    c = tmp / "rel-copy"; shutil.copytree(out, c)
    r = subprocess.run([sys.executable, "-m", "cof_cli.cli", "validate", str(c)], cwd=REL, capture_output=True, text=True,
                       env=dict(os.environ, PYTHONDONTWRITEBYTECODE="1"))
    assert r.returncode == 0, r.stdout + r.stderr


@pytest.mark.parametrize("variant", list(VARIANTS))
def test_merge_of_two_preset_extracts_gives_back_two_characters(tmp_path, capsys, variant):
    d = _source(tmp_path, VARIANTS[variant])
    rc, out, text = _extract_and_merge(tmp_path, d, capsys)
    assert rc == 0, text
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    assert sorted(m["identities"]) == ["clara-mercier", "martien"], sorted(m["identities"])
    assert m["identities"]["martien"].get("summary") and m["identities"]["clara-mercier"].get("summary"), "the full records are kept"
    src = json.loads((d / "manifest.json").read_text("utf-8"))
    want = {"clara-mercier": src["identities"]["clara-mercier"].get("consent") or (CA if variant == "rootonly" else None),
            "martien": src["identities"]["martien"].get("consent")}
    assert _consents(m) == want, _consents(m)                         # one consent per person, as recorded — none dropped, none invented
    named = [p["path"] for c in _consents(m).values() if c for p in c["proof"]]
    assert sorted(x.relative_to(out).as_posix() for x in (out / "rights").glob("*")) == sorted(named) if named else not (out / "rights").exists() or not list((out / "rights").iterdir())
    who = set()
    for v in m["elements"]["memories"]["variants"].values():
        who |= {w.get("identity") for w in json.loads((out / v["memory"]).read_text("utf-8")).get("who") or []}
    assert who <= {"self", "clara-mercier", "martien"}, who
    V = m["elements"]["memories"]["variants"]
    borrowed = [k for k, v in V.items() if v.get("media_from")]
    assert len(borrowed) == 1 and V[V[borrowed[0]]["media_from"].split("/")[1]].get("media"), V
    assert "borrows them (media_from)" in text
    rep = Report(); validate_dir(out, rep)
    assert not rep.errors, rep.errors
    _rel_valid(out, tmp_path)


def test_a_consent_only_the_cited_record_carries_is_kept(tmp_path, capsys):
    """The minimal record names a consent the full record does not carry (an old file): kept on the full character, never dropped."""
    d = _source(tmp_path, e_both)
    xa, xb, out = tmp_path / "xa", tmp_path / "xb", tmp_path / "merged"
    for pid, x in (("default", xa), ("m1-default", xb)):
        s = tmp_path / f"in-{pid}"; shutil.copytree(d, s)
        assert main(["extract", str(s), "--preset", pid, "-o", str(x)]) == 0
    mb = json.loads((xb / "manifest.json").read_text("utf-8"))
    ma = json.loads((xa / "manifest.json").read_text("utf-8"))
    ma["identities"]["martien"]["consent"] = CB                       # make sure the cited record in xa carries it
    (xa / "rights" / "consent-martien.pdf").write_bytes(PB)
    mb["identities"]["martien"].pop("consent", None)                  # and the full record in xb does not
    mb["identities"]["martien"]["fictional"] = False
    (xa / "manifest.json").write_text(json.dumps(ma, ensure_ascii=False, indent=1), "utf-8")
    (xb / "manifest.json").write_text(json.dumps(mb, ensure_ascii=False, indent=1), "utf-8")
    capsys.readouterr()
    main(["merge", str(xa), str(xb), "-o", str(out)])
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    assert sorted(m["identities"]) == ["clara-mercier", "martien"]
    assert m["identities"]["martien"]["consent"] == CB and (out / "rights" / "consent-martien.pdf").read_bytes() == PB


def test_two_different_consents_keep_the_full_characters_and_say_so(tmp_path, capsys):
    d = _source(tmp_path, e_both)
    xa, xb, out = tmp_path / "xa", tmp_path / "xb", tmp_path / "merged"
    for pid, x in (("default", xa), ("m1-default", xb)):
        s = tmp_path / f"in-{pid}"; shutil.copytree(d, s)
        assert main(["extract", str(s), "--preset", pid, "-o", str(x)]) == 0
    ma = json.loads((xa / "manifest.json").read_text("utf-8"))
    other = json.loads(json.dumps(CB)); other["granted"] = "2023-03-03"; other["scope"] = ["conversational-persona"]
    ma["identities"]["martien"]["consent"] = other                    # the cited record of xa says something else
    (xa / "manifest.json").write_text(json.dumps(ma, ensure_ascii=False, indent=1), "utf-8")
    capsys.readouterr()
    assert main(["merge", str(xa), str(xb), "-o", str(out)]) == 0
    text = capsys.readouterr().out
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    assert sorted(m["identities"]) == ["clara-mercier", "martien"] and m["identities"]["martien"]["consent"] == CB
    assert "'Martien': two different consent records in the sources — the one of the full character is kept (granted 2025-05-05); the other (granted 2023-03-03) is not written" in text, text
    rep = Report(); validate_dir(out, rep)
    assert not rep.errors, rep.errors
