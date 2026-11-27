"""Re-check « final 3 », m-2 (rule 2): when several full characters share the name of a cited record, the one whose consent record
is identical to the cited record's is chosen (only then the first by name); and « the other (granted …) is not written » is said only
when it is true — a consent written on another character is said to stay there. Reproduction: the reviewer's mg/j.py J4 —
example 04 made a real « Martien » nicknamed « Marty » with another consent (2020-02-02), then the two preset extracts of the duo.
"""
import hashlib
import json
import shutil

from cof_cli.cli import main

from test_retouches_merge_cited_records import CB, _source, e_both, ROOT

EX04 = ROOT / "spec" / "examples" / "04-martien"
PX = b"%PDF-1.4 proof of ANOTHER Martien\n"
CX = {"subject_is_real_person": True, "scope": ["conversational-persona"], "granted": "2020-02-02", "jurisdictions": ["FR"],
      "proof": [{"type": "signed-document", "path": "rights/consent-martien.pdf", "sha256": hashlib.sha256(PX).hexdigest()}]}


def _marty(tmp, nickname="Marty"):
    d = tmp / "marty"; shutil.copytree(EX04, d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    m["fictional"] = False; m["rights"]["consent"] = CX
    if nickname:
        m["nickname"] = nickname
    (d / "rights").mkdir(exist_ok=True); (d / "rights" / "consent-martien.pdf").write_bytes(PX)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    return d


def _extracts(tmp):
    d = _source(tmp, e_both); xs = []
    for pid in ("default", "m1-default"):
        s = tmp / f"in-{pid}"; x = tmp / f"x-{pid}"; shutil.copytree(d, s)
        assert main(["extract", str(s), "--preset", pid, "-o", str(x)]) == 0
        xs.append(x)
    return xs


def _who(out, m):
    return {k: [w.get("identity") for w in json.loads((out / v["memory"]).read_text("utf-8")).get("who") or []]
            for k, v in m["elements"]["memories"]["variants"].items()}


def test_the_cited_record_joins_the_character_with_its_own_consent(tmp_path, capsys):
    marty = _marty(tmp_path); xa, xb = _extracts(tmp_path); out = tmp_path / "out"
    capsys.readouterr()
    main(["merge", str(marty), str(xa), str(xb), "-o", str(out)])        # exit 1 for another reason (the two Martians share their body pictures)
    text = capsys.readouterr().out
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    duo_martien = next(k for k, i in m["identities"].items() if i.get("name") == "Martien" and not i.get("nickname"))
    got = m["identities"][duo_martien]["consent"]
    assert got["granted"] == CB["granted"] and got["proof"][0]["sha256"] == CB["proof"][0]["sha256"] and len(m["identities"]) == 3, m["identities"]
    assert hashlib.sha256((out / got["proof"][0]["path"]).read_bytes()).hexdigest() == CB["proof"][0]["sha256"]   # a colliding path is renamed, the bytes are its own
    clara_mem = next(k for k, v in m["elements"]["memories"]["variants"].items() if v.get("identity") == "clara-mercier")
    assert duo_martien in _who(out, m)[clara_mem], _who(out, m)            # Clara's memory names the duo's Martian, not Marty
    assert "two different consent records" not in text, text


def test_a_consent_written_on_another_character_is_said_to_stay_there(tmp_path, capsys):
    """Marty, the cited record's character with another consent; the duo's own Martian is not in the merge: the cited record joins
    Marty (first by name) and its consent is not written — then the line says « is not written »; with a third, identical record in
    the merge it says where it stays."""
    marty = _marty(tmp_path, nickname=None); xa, _ = _extracts(tmp_path); out = tmp_path / "out"
    capsys.readouterr()
    assert main(["merge", str(marty), str(xa), "-o", str(out)]) == 0
    text = capsys.readouterr().out
    assert "'Martien': two different consent records in the sources — the one of the full character is kept (granted 2020-02-02); the other (granted 2025-05-05) is not written" in text, text
    # a full real « Martien » of another class holding the identical consent: the record stays written there, and the line says so
    other = tmp_path / "other"; shutil.copytree(EX04, other)
    mo = json.loads((other / "manifest.json").read_text("utf-8"))
    mo["fictional"] = False; mo["rights"]["consent"] = CB; mo["name"] = "Martien"; mo["morphology"] = {"class": "creature"}
    (other / "rights").mkdir(exist_ok=True); (other / "rights" / "consent-martien.pdf").write_bytes(b"%PDF-1.4 proof of Martien\n")
    (other / "manifest.json").write_text(json.dumps(mo, ensure_ascii=False, indent=1), "utf-8")
    out2 = tmp_path / "out2"; capsys.readouterr()
    main(["merge", str(marty), str(xa), str(other), "-o", str(out2)])
    text = capsys.readouterr().out
    assert "the other (granted 2025-05-05) stays written on 'Martien' (" in text, text
