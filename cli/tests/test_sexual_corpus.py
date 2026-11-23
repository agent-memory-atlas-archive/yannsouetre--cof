"""Review 3 of lot 1 (M-2, hard rule 1): the corpus of the tools' sexual keyword pass, which serves only refusals in presets of a minor or
of unknown age (drafts, the builder's minor checks, the player's « Reprendre » in a young preset). Every « catch » sentence is found,
every « free » sentence (false friends, ordinary text in six languages) is not, and the JavaScript twin (tools/shared/cofdraft.js) gives
exactly the same hits as cof_cli.draft.sexual_hits."""
import json, shutil, subprocess
from pathlib import Path
import pytest
from cof_cli import draft as D

ROOT = Path(__file__).resolve().parents[2]
CORPUS = json.loads((ROOT / "tests" / "fixtures" / "sexual-corpus" / "corpus.json").read_text("utf-8"))
CATCH = [t for v in CORPUS["catch"].values() for t in v]
FREE = [t for v in CORPUS["free"].values() for t in v]
NODE = shutil.which("node")


@pytest.mark.parametrize("text", CATCH)
def test_found(text):
    assert D.sexual_hits(text), text


@pytest.mark.parametrize("text", FREE)
def test_not_found(text):
    assert not D.sexual_hits(text), (text, D.sexual_hits(text))


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_javascript_equals_python():
    script = "const D=require(process.argv[1]);let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{process.stdout.write(JSON.stringify(JSON.parse(s).map(t=>D.sexualHits(t))))})"
    p = subprocess.run([NODE, "-e", script, str(ROOT / "tools/shared/cofdraft.js")], input=json.dumps(CATCH + FREE), capture_output=True, text=True, check=True)
    assert json.loads(p.stdout) == [D.sexual_hits(t) for t in CATCH + FREE]
