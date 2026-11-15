"""cof-cli 1.2.3: the version reported by `cof --version`, the package and pyproject agree."""
import re
from pathlib import Path

import pytest

from cof_cli import __version__
from cof_cli.cli import main


def test_version_is_1_2_3(capsys):
    assert __version__ == "1.2.3"
    with pytest.raises(SystemExit) as e:
        main(["--version"])
    assert e.value.code == 0
    assert capsys.readouterr().out.strip() == "cof-cli 1.2.3"
    py = (Path(__file__).resolve().parents[1] / "pyproject.toml").read_text("utf-8")
    assert re.search(r'^version = "1\.2\.3"$', py, re.M)
