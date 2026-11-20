"""COF 1.2.3, freeze (hand test S, 20 Nov.): `cof export --format png` stretched the card's picture into the 1024² square.
Since 1.2.3 the picture is the preset's primary image when it has no front head view; Clara's is a full-body portrait
(about 1:3), so the flagship came out three times too wide. The picture is now fitted in the square, centred on white,
as the builder's PNG card does; a square image comes out exactly as before."""
import io
import shutil
from pathlib import Path

from PIL import Image

from cof_cli.cli import _placeholder_png, main

ROOT = Path(__file__).resolve().parents[2]
CLARA = ROOT / "spec" / "examples" / "10-clara-mercier"
RED, WHITE = (200, 10, 10), (255, 255, 255)


def near(px, colour, tol=12):   # JPEG is lossy: a few levels of tolerance
    return all(abs(a - b) <= tol for a, b in zip(px, colour))


def card_image(path, size, name):
    Image.new("RGB", size, RED).save(path / name)
    return Image.open(io.BytesIO(_placeholder_png(path / name))).convert("RGB")


def test_a_tall_image_is_fitted_not_stretched(tmp_path):
    im = card_image(tmp_path, (100, 300), "tall.jpg")
    assert im.size == (1024, 1024)
    assert near(im.getpixel((512, 512)), RED) and near(im.getpixel((512, 5)), RED) and near(im.getpixel((512, 1018)), RED)   # full height
    assert near(im.getpixel((10, 512)), WHITE) and near(im.getpixel((1013, 512)), WHITE)                                    # white margins
    assert near(im.getpixel((341 + 10, 512)), RED) and near(im.getpixel((341 - 10, 512)), WHITE)                            # a third of the width, centred
    assert near(im.getpixel((682 - 10, 512)), RED) and near(im.getpixel((682 + 10, 512)), WHITE)


def test_a_wide_image_is_fitted_not_stretched(tmp_path):
    im = card_image(tmp_path, (400, 100), "wide.webp")
    assert im.size == (1024, 1024)
    assert near(im.getpixel((5, 512)), RED) and near(im.getpixel((1018, 512)), RED)          # full width
    assert near(im.getpixel((512, 10)), WHITE) and near(im.getpixel((512, 1013)), WHITE)     # white bands above and below
    assert near(im.getpixel((512, 384 + 10)), RED) and near(im.getpixel((512, 384 - 10)), WHITE)


def test_a_square_image_fills_the_square_as_before(tmp_path):
    Image.new("RGB", (64, 64), RED).save(tmp_path / "sq.jpg")
    got = _placeholder_png(tmp_path / "sq.jpg")
    ref = io.BytesIO(); Image.open(tmp_path / "sq.jpg").convert("RGB").resize((1024, 1024)).save(ref, "PNG")
    assert got == ref.getvalue()                                    # byte for byte what 1.2.2 wrote for a square head


def test_the_flagship_card_keeps_claras_proportions(tmp_path):
    """Clara's default preset has no front head view: the card shows her full-body primary image, not three times too wide."""
    d = tmp_path / "clara"; shutil.copytree(CLARA, d)
    png = tmp_path / "clara.png"
    assert main(["export", str(d), "--format", "png", "-o", str(png)]) == 0
    im = Image.open(png).convert("RGB")
    assert im.size == (1024, 1024)
    for y in (100, 512, 900):                                       # white margins left and right, at every height
        assert near(im.getpixel((20, y)), WHITE, 6) and near(im.getpixel((1003, y)), WHITE, 6)
    cols = [x for x in range(1024) if any(not near(im.getpixel((x, y)), WHITE, 40) for y in range(60, 1000, 20))]
    assert cols and 200 < cols[-1] - cols[0] < 520                  # the figure spans about a third of the width, not all of it
