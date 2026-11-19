"""r32-E: content checks on a .cof built by the builder after « Importer un personnage (.cof) » (used by r32_merge_test.js).

Usage: python r32_merge_check.py <built.cof> <source1.cof> [<source2.cof> ...] [--same]
Prints one JSON object {"problems": [...], "checked": n}; exit code 1 when there are problems.

Ids are renamed by the page's merge (m5-default, ev1-1, hab1-1…), so a source preset is found in the output by its label
and its character's name, and its elements are compared by signature (category, kind, label), never by id:
 - every preset of every source is in the output, owned by that source's character;
 - it resolves to the same elements (slots, memories expanded through their periods) as in its source;
 - every element a preset resolves to belongs to the preset's own character;
 - no memory is part-of a period of another character;
 - every media id named by a memory or a psyche node (media) and every memory media_from resolves.
`--same`: the sources are one file merged with itself (one character): only the ownership and reference checks run.
"""
import json
import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "cli"))
from cof_cli.model import preset_owner, resolve_preset_slots, resolve_variant, variant_owner  # noqa: E402


def load(cof: Path):
    d = Path(tempfile.mkdtemp(prefix="r32chk-"))
    with zipfile.ZipFile(cof) as z:
        z.extractall(d)
    return json.loads((d / "manifest.json").read_text("utf-8")), d


def char_name(m, iid):
    ids = m.get("identities") or {}
    return (ids.get(iid) or {}).get("name") or m.get("name")


def part_of(m, d, vid):
    v = ((m.get("elements") or {}).get("memories") or {}).get("variants", {}).get(vid) or {}
    rel = v.get("memory")
    if not rel or not (d / rel).is_file():
        return []
    node = json.loads((d / rel).read_text("utf-8"))
    return [str(l.get("to", "")).split("/", 1)[1] for l in node.get("links") or [] if isinstance(l, dict) and l.get("type") == "part-of" and str(l.get("to", "")).startswith("memories/")]


def expanded(m, d, slots):
    """The preset's elements by category; memories: the list plus the children (part-of) of its periods."""
    out = {k: list(v) for k, v in slots.items()}
    mem = set(out.get("memories") or [])
    V = ((m.get("elements") or {}).get("memories") or {}).get("variants") or {}
    for vid in V:
        if any(p in mem and (V.get(p) or {}).get("kind") == "period" for p in part_of(m, d, vid)):
            mem.add(vid)
    if mem:
        out["memories"] = sorted(mem)
    return out


def sig(m, cat, vid):
    v = resolve_variant(m, cat, vid) or {}
    return (cat, v.get("kind"), v.get("label"))


def sigs(m, d, pid):
    return {cat: sorted(sig(m, cat, x) for x in vids) for cat, vids in expanded(m, d, resolve_preset_slots(m, pid)).items() if vids}


def main(argv):
    same = "--same" in argv
    argv = [a for a in argv if a != "--same"]
    out_m, out_d = load(Path(argv[0]))
    problems, checked = [], 0
    E = out_m.get("elements") or {}
    assets = {a["id"] for a in out_m.get("assets") or []}
    # ownership of every resolved element, in every preset of the output
    for pid in out_m.get("presets") or {}:
        own = preset_owner(out_m, pid)
        for cat, vids in expanded(out_m, out_d, resolve_preset_slots(out_m, pid)).items():
            for vid in vids:
                checked += 1
                if vid not in ((E.get(cat) or {}).get("variants") or {}):
                    problems.append(f"preset {pid}: {cat}.{vid} is not in the file")
                elif variant_owner(out_m, cat, vid) != own:
                    problems.append(f"preset {pid} ({char_name(out_m, own)}): {cat}.{vid} belongs to {char_name(out_m, variant_owner(out_m, cat, vid))}")
    # part-of stays inside one character
    MV = (E.get("memories") or {}).get("variants") or {}
    for vid in MV:
        for p in part_of(out_m, out_d, vid):
            checked += 1
            if p in MV and variant_owner(out_m, "memories", p) != variant_owner(out_m, "memories", vid):
                problems.append(f"memories.{vid} ({char_name(out_m, variant_owner(out_m, 'memories', vid))}) is part-of {p} ({char_name(out_m, variant_owner(out_m, 'memories', p))})")
    # media references resolve
    for cat in ("memories", "psyche"):
        for vid, v in ((E.get(cat) or {}).get("variants") or {}).items():
            for aid in v.get("media") or []:
                checked += 1
                if aid not in assets:
                    problems.append(f"{cat}.{vid}: media {aid} is not an asset of the file")
            if cat == "memories" and v.get("media_from"):
                checked += 1
                if str(v["media_from"]).split("/")[-1] not in MV:
                    problems.append(f"memories.{vid}: media_from {v['media_from']} is not a memory of the file")
    # every source preset: same character, same content
    if not same:
        for src in argv[1:]:
            sm, sd = load(Path(src))
            for cat in ("memories", "psyche"):          # each memory and psyche node keeps its media (a psyche node may borrow a memory's picture)
                for vid, v in (((sm.get("elements") or {}).get(cat) or {}).get("variants") or {}).items():
                    checked += 1
                    name = char_name(sm, variant_owner(sm, cat, vid))
                    cands = [q for q, w in ((E.get(cat) or {}).get("variants") or {}).items() if (w.get("kind"), w.get("label")) == (v.get("kind"), v.get("label")) and char_name(out_m, variant_owner(out_m, cat, q)) == name]
                    if len(cands) != 1:
                        problems.append(f"{Path(src).name} {cat}.{vid} ({name}): {len(cands)} match(es) in the output")
                    elif len(E[cat]["variants"][cands[0]].get("media") or []) != len(v.get("media") or []):
                        problems.append(f"{Path(src).name} {cat}.{vid} → {cands[0]}: {len(v.get('media') or [])} media in the source, {len(E[cat]['variants'][cands[0]].get('media') or [])} in the output")
            for pid in sm.get("presets") or {}:
                checked += 1
                label, name = sm["presets"][pid].get("label") or pid, char_name(sm, preset_owner(sm, pid))
                cands = [q for q, p in out_m["presets"].items() if (p.get("label") or q) == label and char_name(out_m, preset_owner(out_m, q)) == name]
                if len(cands) != 1:
                    problems.append(f"{Path(src).name} preset {pid} ({label}, {name}): {len(cands)} preset(s) of that label and character in the output")
                    continue
                want, got = sigs(sm, sd, pid), sigs(out_m, out_d, cands[0])
                for cat in sorted(set(want) | set(got)):
                    if want.get(cat, []) != got.get(cat, []):
                        problems.append(f"{Path(src).name} preset {pid} → {cands[0]}: {cat} differs: source {want.get(cat, [])} / output {got.get(cat, [])}"[:600])
    print(json.dumps({"problems": problems, "checked": checked}, ensure_ascii=False))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
