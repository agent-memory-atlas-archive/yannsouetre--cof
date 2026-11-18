"""r31-C (the PNG half of r31 R12, cli.py): `cof export --format png --keep-intimate` used an intimate or nude front head image
although the author refused sexual usage (`allowSexualUsage: false`). The CHARX half (5b88085, convert.charx_image_plan) and
explicit memories already follow convert.explicit_block; the PNG card now does too: without the author's allowSexualUsage
(or, for a real person, the consent scope `intimate`) the card carries the grey placeholder, and the warning names why.

Fixture: as cli/tests/test_r31a_r12_keep_intimate_images.py — tests/fixtures/hardrules/f04b-control-adult-30-allow-sexual
(adult preset, 30) with an intimate appearance variant (age 30) whose image is the preset's primary image."""
import struct
import zlib

import pytest

from cof_cli.cli import main
from test_r31a_r12_keep_intimate_images import FACE, _fixture


def _idat(b: bytes) -> bytes:
    """The decompressed image data of a PNG (what a viewer shows, whatever text chunks a card adds)."""
    i, out = 8, b""
    while i < len(b):
        n, t = struct.unpack(">I4s", b[i:i + 8])
        if t == b"IDAT":
            out += b[i + 8:i + 8 + n]
        i += 12 + n
    return zlib.decompress(out)


@pytest.mark.parametrize("sexual", [False, True])
def test_png_keep_intimate_needs_allow_sexual_usage(tmp_path, capsys, sexual):
    d = _fixture(tmp_path, sexual)
    out = tmp_path / "card.png"
    assert main(["export", str(d), "--format", "png", "-o", str(out), "--keep-intimate"]) == 0
    text = capsys.readouterr().out
    used = _idat(out.read_bytes()) == _idat(FACE.read_bytes())
    assert used is sexual, text
    if sexual:
        assert "included on request: the front head image is an intimate or nude image (--keep-intimate)" in text, text
    else:
        line = next((l for l in text.splitlines() if "left out: the front head image" in l), "")
        assert "allowSexualUsage is not true" in line and "--keep-intimate uses it" not in line, text
        assert "included on request" not in text, text


@pytest.mark.parametrize("sexual", [False, True])
def test_png_without_the_flag_is_unchanged(tmp_path, capsys, sexual):
    d = _fixture(tmp_path, sexual)
    out = tmp_path / "card.png"
    assert main(["export", str(d), "--format", "png", "-o", str(out)]) == 0
    text = capsys.readouterr().out
    assert _idat(out.read_bytes()) != _idat(FACE.read_bytes()), text
    assert "left out: the front head image (an intimate or nude image) — the PNG card carries a grey placeholder; --keep-intimate uses it" in text, text
