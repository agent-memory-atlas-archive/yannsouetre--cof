"""Renders the README figures into docs/img/ (needs Playwright + Chromium and a local server at the repo root:
`python -m http.server 8765`). Diagrams from figures.html; slides from the launch clip; screenshots of the tools.
`python render.py builder` (or any of figures, clip, explorer, builder) renders only those parts."""
import asyncio, io, sys
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]; OUT = ROOT / "docs/img"; BASE = "http://localhost:8765"


def save_jpeg(png: bytes, path: Path, width: int = 1600):
    im = Image.open(io.BytesIO(png)).convert("RGB")
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, quality=86, optimize=True, progressive=True)


ONLY = set(sys.argv[1:]) or {"figures", "clip", "explorer", "builder"}


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        br = await p.chromium.launch()
        if "figures" in ONLY:
            pg = await br.new_page(viewport={"width": 1700, "height": 1000}, device_scale_factor=1)
            await pg.goto(f"{BASE}/tools/readme-figures/figures.html"); await pg.evaluate("document.fonts.ready"); await pg.wait_for_timeout(400)
            for fid in ("contents", "tools", "comfy"):
                await pg.locator(f"#{fid}").screenshot(path=str(OUT / f"cof-{fid}.png"), omit_background=True)
            soc = await br.new_page(viewport={"width": 1400, "height": 1000}, device_scale_factor=1)
            await soc.goto(f"{BASE}/tools/readme-figures/figures.html"); await soc.evaluate("document.fonts.ready"); await soc.wait_for_timeout(500)
            await soc.locator("#social").screenshot(path=str(OUT / "cof-social.png"))
            btn = await br.new_page(viewport={"width": 1700, "height": 1000}, device_scale_factor=2)
            await btn.goto(f"{BASE}/tools/readme-figures/figures.html"); await btn.evaluate("document.fonts.ready"); await btn.wait_for_timeout(300)
            for el in await btn.locator(".btnimg").all():
                await el.screenshot(path=str(OUT / f"{await el.get_attribute('id')}.png"), omit_background=True)
        if "clip" in ONLY:
            clip = await br.new_page(viewport={"width": 1920, "height": 1080})
            await clip.goto(f"{BASE}/clip/index.html?render"); await clip.evaluate("document.fonts.ready"); await clip.wait_for_timeout(500)
            for name, t in (("presets", 21.6), ("rights", 27.0), ("cast", 31.0)):   # clip times: Français + 29 on, every rights row in, both characters in
                await clip.evaluate(f"render({t})"); save_jpeg(await clip.screenshot(), OUT / f"cof-{name}.jpg")
        shots = await br.new_page(viewport={"width": 1440, "height": 900}, color_scheme="light")
        if "explorer" in ONLY:
            await shots.goto(f"{BASE}/viewer/#clara"); await shots.wait_for_selector(".pcard", timeout=20000); await shots.wait_for_timeout(1500)
            save_jpeg(await shots.screenshot(), OUT / "cof-explorer.jpg", 1440)
        if "builder" in ONLY:   # simple mode (« Mode simple », 1.2.3): a card, a photo and a voice sample dropped, the age given; ?nowelcome skips the welcome window
            ex = ROOT / "spec/examples"
            await shots.goto(f"{BASE}/builder/?nowelcome"); await shots.wait_for_timeout(1200)
            await shots.select_option("#langSel", "en"); await shots.wait_for_timeout(400)
            await shots.get_by_role("button", name="Simple mode").click(); await shots.wait_for_timeout(400)
            await shots.fill("#e_name", "Clara Mercier")
            await shots.set_input_files("#e_file", [str(ex / "01-clara-text-only/elements/personality/p1/card.json"), str(ex / "10-clara-mercier/elements/appearance/a1/body.front.jpg"), str(ex / "10-clara-mercier/elements/voice/v1/samples/clara-mercier.mp3")]); await shots.wait_for_timeout(2500)
            await shots.fill("#e_age", "29"); await shots.evaluate("document.activeElement.blur()"); await shots.wait_for_timeout(1500)
            save_jpeg(await shots.screenshot(), OUT / "cof-builder.jpg", 1440)
        await br.close()
    for f in sorted(OUT.iterdir()):
        print(f.name, f.stat().st_size // 1024, "KB")

asyncio.run(main())
