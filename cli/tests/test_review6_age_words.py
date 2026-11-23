"""Addendum to review 6 (c): the age alert on typed text (best-effort, it alerts and never blocks) knows the everyday words for a
teenager and a middle-school pupil in the six languages — Python and the shared JavaScript (tools/shared/cofage.js, the builder) alike."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from cof_cli import agesignals as A

ROOT = Path(__file__).resolve().parents[2]
POS = ["Une adolescente de Nantes.", "Elle va encore au collège.", "Il est collégien.", "Un ado timide.", "Elle est lycéenne.", "Une écolière.",
       "A teenager from Leeds.", "She is still in middle school.", "A teenage girl.",
       "Eine Jugendliche aus Köln.", "Sie geht noch auf die Realschule.", "Ein Gymnasiast.",
       "Una adolescente de Sevilla.", "Va al instituto.", "Una estudiante de secundaria.",
       "ティーンエイジャーの女の子。", "一个青少年。"]
NEG = ["Une adolescence difficile, aujourd'hui graphiste.", "Elle est professeure au collège.", "Il enseigne au collège de Lyon.", "A designer from Leeds."]


@pytest.mark.parametrize("text", POS)
def test_alerts(text):
    assert A.minor_signals(text), text


@pytest.mark.parametrize("text", NEG)
def test_no_alert(text):
    assert not A.minor_signals(text), (text, A.minor_signals(text))


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_js_same():
    js = ROOT / "tools/shared/cofage.js"
    r = subprocess.run(["node", "-e", "const A=require(%s);console.log(JSON.stringify(JSON.parse(process.argv[1]).map(t=>A.minorSignals(t))))" % json.dumps(str(js)), json.dumps(POS + NEG)], capture_output=True, text=True, check=True)
    assert json.loads(r.stdout) == [A.minor_signals(t) for t in POS + NEG]
