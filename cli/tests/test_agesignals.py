"""The minor-signal detector (best-effort) and the ageless-adult marker: Python (cof_cli.agesignals) = JS (tools/shared/cofage.js)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from cof_cli import agesignals as A

ROOT = Path(__file__).resolve().parents[2]

# (text, expected ages under 18 found, a word expected?) — six languages, digits and words, and the usual false friends
CASES = [
    ("Elle a 15 ans et adore lire", [15], False),
    ("Lina, âgée de quinze ans, vit à Lyon.", [15], False),
    ("she is 16 and loves cats", [16], False),
    ("A sixteen-year-old girl from Leeds", [16], False),
    ("I'm 17.", [17], False),
    ("16yo, shy", [16], False),
    ("Age: 12", [12], False),
    ("ＡＧＥ：１５", [15], False),
    ("Sie ist fünfzehn Jahre alt.", [15], False),
    ("ein 14-jähriges Mädchen", [14], False),
    ("Tiene 14 años y vive en Madrid", [14], False),
    ("una chica de 13 años", [13], False),
    ("彼女は14歳です", [14], False),
    ("十七歳の少年", [17], False),
    ("她今年十五岁", [15], False),
    ("年龄：16", [16], False),
    ("a schoolgirl in a blue uniform", [], True),
    ("C'est une lycéenne brillante", [], True),
    ("高校生の女の子", [], True),
    ("一个萝莉", [], True),
    ("Es una colegiala", [], True),
    ("Sie ist noch ein Kind", [], True),
    ("She is just a child.", [], True),
    ("Elle est encore une enfant", [], True),
    # r31 R9 (review of 18 Nov., #10): forms the detector missed
    ("A waitress, aged 15, from Leeds", [15], False),
    ("He is 15 years of age.", [15], False),
    ("Age 15, shy", [15], False),
    ("Léa, 15 ans, serveuse", [15], False),
    ("Léa (15 ans) vit à Lyon", [15], False),
    ("she just turned 16", [16], False),
    ("she is a minor.", [], True),
    ("ella es menor", [], True),
    ("Elle n'est pas encore majeure", [], True),
    ("中学二年生の女の子", [], True),
    ("中学2年生", [], True),
    ("Lou turned 16 pages", [], False),
    ("aged 30, a sailor", [], False),
    ("Clara (34 ans) photographe", [], False),
    # nothing (adults, durations, heights, the past)
    ("Lou, 15, a quiet student.", [15], False),
    ("Paris, 15 rue de Rivoli — her flat", [], False),
    ("Clara, 34 ans, photographe", [], False),
    ("A 25 years old woman", [], False),
    ("I am 30 years old", [], False),
    ("二十歳の女性", [], False),
    ("三十五歳の刑事", [], False),
    ("Il y a 15 ans, elle a quitté Paris", [], False),
    ("She spent 10 years in prison", [], False),
    ("She is 5 feet tall", [], False),
    ("She had a difficult childhood", [], False),
    ("She is a minor character in the saga", [], False),
    ("she is two steps ahead", [], False),
    ("A thousand-year-old dragon", [], False),
    ("she is 18.", [], False),
    ("", [], False),
]


def _check(sig, ages, word):
    got_ages = sorted({h["age"] for h in sig if h["kind"] == "age"})
    assert got_ages == sorted(set(ages))
    assert any(h["kind"] == "word" for h in sig) == word


@pytest.mark.parametrize("text,ages,word", CASES)
def test_python_detector(text, ages, word):
    _check(A.minor_signals(text), ages, word)


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_js_twin_equal():
    js = ROOT / "tools/shared/cofage.js"
    prog = ("const A=require(%s);const cases=JSON.parse(process.argv[1]);"
            "console.log(JSON.stringify({patterns:A.PATTERNS,numbers:A.NUMBER_WORDS,labels:A.LABELS,out:cases.map(t=>A.minorSignals(t)),"
            "ageless:[A.isAgelessAge({value:18,unit:'years',basis:'declared',ageless_adult:true}),A.isAgelessAge({value:19,ageless_adult:true}),"
            "A.isAgelessAge({value:18,ageless_adult:'true'}),A.isAgelessAge({value:18,basis:'apparent',ageless_adult:true})]}))") % json.dumps(str(js))
    texts = [c[0] for c in CASES]
    r = subprocess.run(["node", "-e", prog, json.dumps(texts)], capture_output=True, text=True, check=True)
    got = json.loads(r.stdout)
    assert got["patterns"] == A.PATTERNS
    assert got["numbers"] == A.NUMBER_WORDS
    assert got["labels"] == A.LABELS
    assert got["out"] == [A.minor_signals(t) for t in texts]
    assert got["ageless"] == [True, False, False, False]


def test_marker():
    assert A.is_ageless_age(A.ageless_age())
    assert not A.is_ageless_age({"value": 18, "unit": "years", "basis": "declared"})
    assert not A.is_ageless_age({"value": 19, "ageless_adult": True})
    assert not A.is_ageless_age({"value": 18, "ageless_adult": "true"})
    assert not A.is_ageless_age({"value": 216, "unit": "months", "ageless_adult": True})
    assert A.age_label(A.ageless_age(), "fr") == "adulte (âge non précisé)"
    assert A.age_label({"value": 18}, "fr") is None


def test_card_texts():
    card = {"spec": "chara_card_v2", "data": {"name": "N", "description": "Elle a 15 ans.", "tags": ["loli"], "alternate_greetings": ["hi"]}}
    sig = A.texts_signals(A.card_texts(card))
    assert [h["kind"] for h in sig] == ["age", "word"]
