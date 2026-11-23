"""What a written .cof holds, for fusion_fixes_test.js R6: every element's label per category, every preset's lists as labels, tags.content,
and both command lines' verdicts (on copies). Usage: python3 file_facts.py file.cof cli-dir [released-cli-dir]"""
import json, shutil, subprocess, sys, tempfile, zipfile, os
f = sys.argv[1]; z = zipfile.ZipFile(f); m = json.loads(z.read("manifest.json")); E = m.get("elements") or {}
lab = lambda c, v: ((E.get(c) or {}).get("variants") or {}).get(v, {}).get("label") or v
out = {"all": {c: [lab(c, v) for v in (e.get("variants") or {})] for c, e in E.items()},
       "presets": {pid: {"label": p.get("label") or pid, "identity": p.get("identity"), "slots": {c: [lab(c, v) for v in l] for c, l in (p.get("slots") or {}).items() if isinstance(l, list)}} for pid, p in (m.get("presets") or {}).items()},
       "content": (m.get("tags") or {}).get("content"), "derives": {f"{c}.{v}": x.get("derives_from") for c, e in E.items() for v, x in (e.get("variants") or {}).items() if x.get("derives_from")},
       "names": sorted(z.namelist()), "val": {}}
for k, d in (("wt", sys.argv[2]), ("rel", sys.argv[3] if len(sys.argv) > 3 else "")):
    if not d: continue
    t = tempfile.mkdtemp(); c = os.path.join(t, "c.cof"); shutil.copy(f, c)
    r = subprocess.run([sys.executable, "-m", "cof_cli.cli", "validate", c], capture_output=True, text=True, cwd=d)
    lines = (r.stdout + r.stderr).splitlines()
    out["val"][k] = {"code": r.returncode, "errors": [l.strip() for l in lines if l.strip().startswith("ERROR")], "warns": [l.strip() for l in lines if l.strip().startswith("WARN")]}
    shutil.rmtree(t)
print(json.dumps(out))
