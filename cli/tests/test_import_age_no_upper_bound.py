"""`cof import --age` (lot 1 of 1.2.3.1, integration): no upper bound, as the format's `age` ({value ≥ 0, no maximum}) and the
three other age options freed by H32. `platform_import.parse_age` capped the age at 10 000; the rule is now the same as theirs:
a finite number of years, 0 or more.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import pytest

from cof_cli import platform_import as PI
from cof_cli.cli import main

ROOT = Path(__file__).resolve().parents[2]
FX = ROOT / "tests" / "fixtures" / "platform-import"
MSG = "must be a number of years, 0 or more"


@pytest.mark.parametrize("given,value", [("10001", 10001), ("5000", 5000), ("1e6", 1000000), ("0", 0), ("12.5", 12.5), ("1e300", int(1e300))])
def test_parse_age_has_no_upper_bound(given, value):
    assert PI.parse_age([given]) == {"": value}


def test_parse_age_by_name():
    assert PI.parse_age(["Wren Calloway=20000", "30"]) == {"wren calloway": 20000, "": 30}


@pytest.mark.parametrize("given", ["-1", "-0.5", "nan", "inf", "-inf", "Wren=nan", "Wren=1e400"])
def test_parse_age_refuses_negative_and_non_finite(given):
    with pytest.raises(ValueError) as e:
        PI.parse_age([given])
    assert MSG in str(e.value) and repr(given) in str(e.value)


@pytest.mark.parametrize("given", ["abc", "Wren=", "thirty"])
def test_parse_age_refuses_what_is_not_a_number(given):
    with pytest.raises(ValueError) as e:
        PI.parse_age([given])
    assert "expected a number of years" in str(e.value)


def test_import_writes_an_age_above_10000(tmp_path):
    out = tmp_path / "wren"
    assert main(["import", str(FX / "caitools-card.png"), "-o", str(out), "--age", "12000"]) == 0
    m = json.loads((out / "manifest.json").read_text("utf-8"))
    assert m["elements"]["appearance"]["variants"]["f1"]["age"] == {"value": 12000, "unit": "years", "basis": "declared"}
    r = subprocess.run([sys.executable, "-m", "cof_cli.cli", "validate", str(out)], capture_output=True, text=True, cwd=ROOT / "cli")
    assert r.returncode == 0 and "OK" in r.stdout, r.stdout + r.stderr


@pytest.mark.parametrize("given", ["-1", "nan", "inf"])
def test_import_refuses_and_writes_nothing(tmp_path, capsys, given):
    out = tmp_path / "wren"
    assert main(["import", str(FX / "caitools-card.png"), "-o", str(out), "--age", given]) == 2
    assert MSG in capsys.readouterr().err
    assert not out.exists()
