"""What a written .cof holds, for fusion_fixes_test.js F6 (item 6): per written preset, how many of the elements the minor rule concerns
(nude / intimate / explicit / flagged memories, nude or risk-marked psyche nodes) the file holds outside that preset's lists (a moment
part-of a listed period counts as listed), which presets are minors, how many such elements no preset lists (the validator's backstage
warnings), and whether explicit memories or intimate variants are in the file. Usage: python3 window_facts.py file.cof cli-dir"""
import json, sys, zipfile, subprocess
z = zipfile.ZipFile(sys.argv[1]); m = json.loads(z.read("manifest.json")); sys.path.insert(0, sys.argv[2])
from cof_cli.model import preset_age
E = m.get("elements") or {}
def node(cat, vid):
    v = ((E.get(cat) or {}).get("variants") or {}).get(vid) or {}
    p = v.get("memory") if cat == "memories" else v.get("node")
    try: return v, json.loads(z.read(p)) if p else {}
    except Exception: return v, {}
hidden = set(); explicit = False
for vid in ((E.get("memories") or {}).get("variants") or {}):
    v, n = node("memories", vid)
    if v.get("nudity") is True or n.get("explicit") or "mentions:sexual" in (n.get("tags") or []): hidden.add("memories/" + vid)
    if n.get("explicit") or v.get("nudity") is True: explicit = True
for vid in ((E.get("psyche") or {}).get("variants") or {}):
    v, n = node("psyche", vid)
    if v.get("nudity") is True or n.get("risk") in ("dangerous", "inappropriate"): hidden.add("psyche/" + vid)
intimate = any((c == "appearance" and v.get("kind") == "intimate") or v.get("nudity") is True for c, e in E.items() if c not in ("memories", "psyche") for v in (e.get("variants") or {}).values())
parent = {}
for vid in ((E.get("memories") or {}).get("variants") or {}):
    _, n = node("memories", vid)
    for l in n.get("links") or []:
        if l.get("type") == "part-of": parent["memories/" + vid] = l.get("to")
out = {"presets": {}, "explicit": explicit, "intimate": intimate}
for pid, p in (m.get("presets") or {}).items():
    sl = p.get("slots") or {}
    listed = {"memories/" + x for x in sl.get("memories") or []} | {"psyche/" + x for x in sl.get("psyche") or []}
    if "memories" not in sl: listed |= {h for h in hidden if h.startswith("memories/")}   # no list of its own: it holds every memory
    if "psyche" not in sl: listed |= {h for h in hidden if h.startswith("psyche/")}
    listed |= {k for k, par in parent.items() if par in listed}
    a = preset_age(m, pid)
    out["presets"][pid] = {"label": p.get("label") or pid, "minor": a is None or a < 18, "outside": len([h for h in hidden if h not in listed])}
r = subprocess.run([sys.executable, "-m", "cof_cli.cli", "validate", sys.argv[1]], capture_output=True, text=True, cwd=sys.argv[2])
bs = [l for l in (r.stdout + r.stderr).splitlines() if "is backstage" in l]
out["backstage"] = len([l for l in bs if any(("elements." + h.replace("/", ".") + " is backstage") in l for h in hidden)])
out["valid"] = r.returncode == 0
print(json.dumps(out))
