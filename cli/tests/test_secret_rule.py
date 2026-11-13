"""COF 1.2.3, H5-11: `disclosure: secret` is one rule for memories and psyche nodes, in every export — left out by default
(the WARN names --keep-secrets), included with --keep-secrets, marked, in a « What she never tells » sub-section of
« Who she is », never in the open text, with the line that the character never reveals them."""
import json

import pytest

from cof_cli.convert import export_agent, export_soul
from test_card_psyche_charx import clara, cof, gist

PRESET = "en-agent"
FORMATS = ["card", "png", "charx", "agent", "hermes", "soul"]


def run(d, tmp_path, fmt, *flags):
    out = tmp_path / ("out-" + fmt + "-" + str(len(flags)))
    return cof("export", d, "--preset", PRESET, "--format", fmt, *flags, "-o", out), out


@pytest.mark.parametrize("fmt", FORMATS)
def test_every_format_leaves_secrets_out_and_names_the_flag(tmp_path, fmt):
    d = clara(tmp_path)
    r, _ = run(d, tmp_path, fmt)
    assert r.returncode == 0, r.stdout + r.stderr
    warn = [l for l in r.stdout.splitlines() if l.startswith("WARN   left out:")]
    assert any("secret" in l and "psyche node" in l and "(--keep-secrets)" in l for l in warn), r.stdout
    assert "included on request" not in r.stdout


@pytest.mark.parametrize("fmt", ["card", "png", "charx", "agent", "hermes", "soul"])
def test_every_format_includes_secrets_on_request_marked(tmp_path, fmt):
    d = clara(tmp_path)
    r, _ = run(d, tmp_path, fmt, "--keep-secrets")
    assert r.returncode == 0, r.stdout + r.stderr
    forced = [l for l in r.stdout.splitlines() if l.startswith("WARN   included on request:")]
    assert any("secret" in l and "psyche node" in l and "the character never reveals them" in l for l in forced), r.stdout
    assert not any("secret" in l and "(--keep-secrets)" in l for l in r.stdout.splitlines() if l.startswith("WARN   left out:"))


def test_agent_soul_keeps_a_secret_node_only_with_the_flag_in_its_own_subsection(tmp_path):
    """The bug of H5-11: the agent export used to drop a secret wound even with --keep-secrets."""
    d = clara(tmp_path)
    wound = gist(d, "wound1")
    done = export_agent(d, tmp_path / "ws", PRESET)
    soul = (tmp_path / "ws" / "SOUL.md").read_text("utf-8")
    assert wound not in soul and "What she never tells" not in soul
    assert done["psyche_secret_dropped"] == 1 and done["psyche_secret_kept"] == 0 and done["secret_dropped"] == 1
    done = export_agent(d, tmp_path / "ws2", PRESET, keep_secrets=True)
    soul = (tmp_path / "ws2" / "SOUL.md").read_text("utf-8")
    head = soul.index("### What she never tells")
    assert head < soul.index(wound) and "These are secrets she never reveals" in soul[head:]
    assert soul.count(wound) == 1 and soul.index(wound) > head                 # never in the open text
    assert done["psyche_secret_kept"] == 1 and done["secret_kept"] == 1
    assert "burned the letter" in (tmp_path / "ws2" / "MEMORY.md").read_text("utf-8")


def test_hermes_soul_carries_the_secret_node_on_request(tmp_path):
    d = clara(tmp_path)
    r, out = run(d, tmp_path, "hermes", "--keep-secrets")
    assert r.returncode == 0, r.stdout + r.stderr
    soul = (out / "SOUL.md").read_text("utf-8")
    assert gist(d, "wound1") in soul and soul.index("### What she never tells") < soul.index(gist(d, "wound1"))
    r, out = run(d, tmp_path, "hermes")
    assert gist(d, "wound1") not in (out / "SOUL.md").read_text("utf-8")


def test_soul_export_stats_and_psyche_text_flag(tmp_path):
    d = clara(tmp_path)
    st: dict = {}
    soul, _ = export_soul(d, PRESET, stats=st)
    assert st["secret"] == 1 and gist(d, "wound1") not in soul
    st = {}
    soul, _ = export_soul(d, PRESET, keep_secrets=True, stats=st)
    assert st["secret_kept"] == 1 and "### What she never tells" in soul
    r = cof("psyche", "text", d, "--preset", PRESET)
    assert gist(d, "wound1") not in r.stdout and "--keep-secrets" in r.stderr
    r = cof("psyche", "text", d, "--preset", PRESET, "--keep-secrets")
    assert "### What she never tells" in r.stdout and gist(d, "wound1") in r.stdout
