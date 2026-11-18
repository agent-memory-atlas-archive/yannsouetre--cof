"""r31-B F4 / F5 (review 18 Nov., REVUE-cli): `cof validate` crashed (traceback) on a .cof whose `assets` holds non-objects or
whose `size_class` is a list (the hashes were checked before the schema), and on a memory written `"when": {"from": "2019"}` or
`"when": [...]` (memories.node_point). Now: a clean NOT CONFORMANT, the same verdict for the folder and for its archive."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from cof_cli.cli import main
from cof_cli.container import pack
from cof_cli.memories import node_point

ROOT = Path(__file__).resolve().parents[2]
EX04 = ROOT / "spec" / "examples" / "04-martien"
EX10 = ROOT / "spec" / "examples" / "10-clara-mercier"
CLI = Path(__file__).resolve().parents[1]


def _zip(folder: Path, out: Path) -> Path:
    """The folder as a .cof, its manifest kept as is (container.pack without the asset refresh; never `cof pack`)."""
    return pack(folder, out, refresh=False)


def _validate(path: Path) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, "-c", "import sys; from cof_cli.cli import main; sys.exit(main())", "validate", str(path)],
                          capture_output=True, text=True, cwd=CLI, env={"PYTHONPATH": str(CLI), "PYTHONDONTWRITEBYTECODE": "1", "PATH": "/usr/bin:/bin"})


def _mutate_manifest(d: Path, f) -> None:
    m = json.loads((d / "manifest.json").read_text("utf-8")); f(m)
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False), "utf-8")


def _mutate_period(d: Path, when) -> None:
    p = d / "elements" / "memories" / "ep1" / "memory.json"
    n = json.loads(p.read_text("utf-8")); n["when"] = when; p.write_text(json.dumps(n, ensure_ascii=False), "utf-8")


CASES = {
    "F4 assets non-objects": (EX04, lambda d: _mutate_manifest(d, lambda m: m.__setitem__("assets", m["assets"] + [1, 2, "x", None]))),
    "F4 asset path list": (EX04, lambda d: _mutate_manifest(d, lambda m: m["assets"][0].__setitem__("path", ["a", "b"]))),
    "F4 assets null": (EX04, lambda d: _mutate_manifest(d, lambda m: m.__setitem__("assets", None))),
    "F4 size_class list": (EX04, lambda d: _mutate_manifest(d, lambda m: m.__setitem__("size_class", ["lite"]))),
    "F5 when.from string": (EX10, lambda d: _mutate_period(d, {"from": "2019"})),
    "F5 when list": (EX10, lambda d: _mutate_period(d, [{"age": {"value": 3, "unit": "years"}}])),
}


@pytest.mark.parametrize("case", CASES)
def test_validate_folder_and_archive_without_traceback(tmp_path, case):
    src, mutate = CASES[case]
    d = Path(shutil.copytree(src, tmp_path / "d"))
    mutate(d)
    rf, ra = _validate(d), _validate(_zip(d, tmp_path / "d.cof"))
    for r in (rf, ra):
        assert "Traceback" not in r.stderr, r.stderr[-800:]
        assert r.returncode == 1 and "NOT CONFORMANT" in r.stdout, (r.stdout[-400:], r.stderr[-400:])


def test_the_controls_stay_valid(tmp_path, capsys):
    for src in (EX04, EX10):
        d = Path(shutil.copytree(src, tmp_path / src.name))
        assert _validate(_zip(d, tmp_path / (src.name + ".cof"))).returncode == 0
        assert main(["validate", str(d)]) == 0


def test_node_point_reads_no_point_from_a_malformed_when():
    for w in ({"from": "2019"}, {"from": 5, "to": "x"}, [1], "2019", None):
        assert node_point("period", {"when": w}) == (None, None)
        assert node_point("moment", {"when": w}) == (None, None)
    assert node_point("period", {"when": {"from": {"age": {"value": 3, "unit": "years"}, "date": "2019"}}}) == (3.0, 2019 + 6 / 12 + 14 / 365)
