"""Placeholder media kit (1.2.3): index vs files, hashes, well-formed SVG, size, voices, reproducibility, example .cof.
Run:  python3 -m pytest -q tests/kit/kit_test.py      (or: python3 tests/kit/kit_test.py)
Stdlib only apart from pytest being optional."""
import hashlib, importlib.util, json, os, re, shutil, subprocess, sys, tempfile, unittest
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KIT = os.path.join(ROOT, "kit")
IDX = json.load(open(os.path.join(KIT, "index.json"), encoding="utf-8"))
CLASSES = {"human", "humanoid", "anthropomorphic-animal", "quadruped", "avian", "aquatic", "mechanical", "amorphous", "other"}


def sha(p):
    with open(p, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


class KitTest(unittest.TestCase):
    def test_index_files_exist_and_hashes(self):
        n = 0
        for it in IDX["items"]:
            self.assertTrue(it["files"], it["id"])
            for f in it["files"]:
                p = os.path.join(KIT, f["path"])
                self.assertTrue(os.path.isfile(p), f["path"])
                self.assertEqual(os.path.getsize(p), f["bytes"], f["path"])
                self.assertEqual(sha(p), f["sha256"], f["path"])
                n += 1
        self.assertGreater(n, 600)

    def test_no_orphan_media_files(self):
        listed = {f["path"] for it in IDX["items"] for f in it["files"]}
        found = set()
        for sub in ("portraits", "environments"):
            for r, _, fs in os.walk(os.path.join(KIT, sub)):
                for x in fs:
                    found.add(os.path.relpath(os.path.join(r, x), KIT).replace(os.sep, "/"))
        self.assertEqual(found, listed)

    def test_item_fields(self):
        ids = set()
        for it in IDX["items"]:
            self.assertNotIn(it["id"], ids)
            ids.add(it["id"])
            self.assertEqual(it["license"], "CC0-1.0")
            pv = it["provenance"]
            self.assertTrue(pv["generated"])
            self.assertTrue(pv["ip"]["original"])
            self.assertFalse(pv["real_person"])
            self.assertTrue(it["tags"])
            if it["kind"] in ("face", "body"):
                self.assertIn(it["morphology"]["class"], CLASSES)
                self.assertIn(it["view"]["framing"], ("bust", "full"))
                self.assertIn(it["style"]["kit"], IDX["styles"])
                self.assertIn(it["palette"], IDX["palettes"])
            else:
                self.assertEqual(it["kind"], "environment")
                self.assertEqual(it["aspect"], "16:9")
        # every class has a head and a body in every style and palette
        for c in CLASSES:
            for kind in ("face", "body"):
                got = {(i["style"]["kit"], i["palette"]) for i in IDX["items"] if i["kind"] == kind and (i["morphology"] or {}).get("class") == c}
                self.assertEqual(len(got), len(IDX["styles"]) * len(IDX["palettes"]), (c, kind))
        self.assertGreaterEqual(sum(1 for i in IDX["items"] if i["kind"] == "environment"), 8)

    def test_svg_well_formed_and_safe(self):
        for it in IDX["items"]:
            for f in it["files"]:
                if not f["path"].endswith(".svg"):
                    continue
                txt = open(os.path.join(KIT, f["path"]), encoding="utf-8").read()
                root = ET.fromstring(txt)
                self.assertTrue(root.tag.endswith("svg"), f["path"])
                self.assertNotRegex(txt, r"(?i)<script|onload=|onclick=|href=|<image|<foreignObject")
                self.assertIn("CC0", txt)
                vb = root.get("viewBox").split()
                self.assertEqual((int(vb[2]), int(vb[3])), (f["width"], f["height"]), f["path"])

    def test_webp_valid(self):
        seen = 0
        for it in IDX["items"]:
            for f in it["files"]:
                if f["path"].endswith(".webp"):
                    b = open(os.path.join(KIT, f["path"]), "rb").read(16)
                    self.assertEqual((b[:4], b[8:12]), (b"RIFF", b"WEBP"), f["path"])
                    seen += 1
        self.assertGreaterEqual(seen, 100)

    def test_total_size(self):
        total = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(KIT) for f in fs
                    if "/example" not in r.replace(os.sep, "/") and "__pycache__" not in r)
        self.assertLess(total, 5 * 1024 * 1024, total)

    def test_voices(self):
        v = json.load(open(os.path.join(KIT, "voices.json"), encoding="utf-8"))
        self.assertFalse(v["rendered"])
        self.assertGreaterEqual(len(v["voices"]), 5)
        enum_g = {"", "feminine", "masculine", "androgynous", "neutral", "nonhuman"}
        enum_p = {"", "very-low", "low", "medium", "high", "very-high"}
        for x in v["voices"]:
            self.assertEqual(x["samples"], [])
            self.assertFalse(x["kit"]["rendered"])
            self.assertEqual(x["kit"]["kind"], "described")
            c = x["canonical"]
            self.assertIn(c["gender_presentation"], enum_g)
            self.assertIn(c["pitch"]["range"], enum_p)
            self.assertTrue(40 <= c["pitch"]["f0_median_hz"] <= 1200)
        self.assertEqual([x["id"] for x in v["voices"]], IDX["voices"]["ids"])
        self.assertFalse([f for f in os.listdir(KIT) if f.endswith((".wav", ".mp3", ".ogg", ".flac"))])

    def test_svg_reproducible(self):
        spec = importlib.util.spec_from_file_location("gen_kit", os.path.join(KIT, "gen_kit.py"))
        g = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(g)
        by_path = {f["path"]: f for it in IDX["items"] for f in it["files"]}
        for e in g.ENTRIES[::5]:
            for view in ("head", "body"):
                svg, w, h = g.build_portrait(e, view, "line", "plum")
                p = "portraits/%s/%s.line.plum.svg" % (e["id"], view)
                self.assertEqual(hashlib.sha256(svg.encode()).hexdigest(), by_path[p]["sha256"], p)
        env = g.ENVS[0]
        self.assertEqual(hashlib.sha256(g.build_env(env).encode()).hexdigest(), by_path["environments/%s.svg" % env[0]]["sha256"])

    def test_example_cof_validates(self):
        src = os.path.join(KIT, "example", "ilan-merrow")
        self.assertTrue(os.path.isdir(src))
        with tempfile.TemporaryDirectory() as tmp:
            work = os.path.join(tmp, "ilan")
            shutil.copytree(src, work)       # `cof pack` rewrites the folder it packs: pack a copy
            env = dict(os.environ, PYTHONPATH=os.path.join(ROOT, "cli"))
            for cmd in (["pack", work], ["validate", work + ".cof"], ["validate", work]):
                r = subprocess.run([sys.executable, "-m", "cof_cli.cli"] + cmd, capture_output=True, text=True, env=env, cwd=ROOT)
                self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertNotIn("WARN", r.stdout)
        m = json.load(open(os.path.join(src, "manifest.json"), encoding="utf-8"))
        kit_hashes = {f["sha256"] for it in IDX["items"] for f in it["files"]}
        for a in m["assets"]:
            self.assertIn(a["sha256"], kit_hashes, a["path"])     # built only from the kit
            self.assertEqual(a["license"], "CC0-1.0")


if __name__ == "__main__":
    unittest.main()
