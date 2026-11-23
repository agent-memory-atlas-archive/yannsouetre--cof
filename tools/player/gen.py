#!/usr/bin/env python3
"""Generate player/index.html (the COF 1.2.3 player) from tools/player/template.html.

One self-contained page: the template gets
  /*@fonts@*/                       the @font-face line of builder/index.html (COF Display, COF Sans, COF Mono, embedded)
  /*@shared:NAME@*/                 the builder's /* <shared:NAME> */ blocks (zip, selfdesc) — edit them in the builder only
  /*@inline:PATH@*/                 a file of the repository as is (tools/shared/cofai.js, tools/shared/cofselect.js,
                                    tools/player/player.js)
  /*@kit-portraits@*/               twelve kit WebP portraits (the stand-in picture of a character without one, ED-15)
Run:  python3 tools/player/gen.py            (writes player/index.html)
      python3 tools/player/gen.py --check    (fails when player/index.html is out of date; the player test runs it)
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "tools/player/template.html"
OUT = ROOT / "player/index.html"
INLINE_OK = ("tools/shared/cofai.js", "tools/shared/cofselect.js", "tools/shared/cofdraft.js", "tools/player/player.js")   # cofdraft: COFDRAFT.sexualHits, the hard-rule keyword pass (review 2 of lot 1, T-1)


# the kit portraits the player shows when a character has no picture of its own (ED-15): one per morphology (and, for humans,
# presentation and elder), the kit's own WebP render of the flat slate head — only these twelve are inlined
KIT_PORTRAITS = {"human-feminine": "human-feminine-slim", "human-masculine": "human-masculine-lean", "human-androgynous": "human-androgynous-slim",
                 "human-elder": "human-elder", "humanoid": "humanoid-elf", "anthropomorphic-animal": "animal-feline", "quadruped": "quadruped-dog",
                 "avian": "avian-owl", "aquatic": "aquatic-fish", "mechanical": "mechanical-robot", "amorphous": "amorphous-blob", "other": "other-agent-orb"}


def kit_portraits() -> str:
    import base64
    out = {}
    for key, entry in KIT_PORTRAITS.items():
        f = ROOT / "kit" / "portraits" / entry / "head.flat.slate.webp"
        if not f.is_file():
            sys.exit(f"kit portrait missing: {f.relative_to(ROOT)}")
        out[key] = {"entry": entry, "src": "data:image/webp;base64," + base64.b64encode(f.read_bytes()).decode()}
    import json
    return "const KIT_PORTRAITS = " + json.dumps(out, separators=(",", ":")) + ";   /* kit/portraits/<entry>/head.flat.slate.webp, CC0 (inlined by tools/player/gen.py) */"


def render() -> str:
    builder = (ROOT / "builder/index.html").read_text("utf-8")
    tpl = TEMPLATE.read_text("utf-8")
    fonts = next((ln for ln in builder.splitlines() if ln.startswith("@font-face")), None)
    if not fonts:
        sys.exit("builder/index.html: @font-face line not found")
    tpl = tpl.replace("/*@fonts@*/", fonts, 1)

    def shared(m):
        name = m.group(1)
        b = re.search(r"/\* <shared:%s>[^\n]*\*/\n(.*?)/\* </shared:%s> \*/" % (re.escape(name), re.escape(name)), builder, re.S)
        if not b:
            sys.exit(f"builder/index.html: shared block {name!r} not found")
        return f"/* <shared:{name}> (from builder/index.html) */\n{b.group(1)}/* </shared:{name}> */"
    tpl = re.sub(r"/\*@shared:([\w-]+)@\*/", shared, tpl)

    def inline(m):
        rel = m.group(1)
        if rel not in INLINE_OK:
            sys.exit(f"template.html: {rel} is not an inlinable file")
        body = (ROOT / rel).read_text("utf-8")
        if "</script" in body.lower():
            sys.exit(f"{rel}: contains </script, cannot be inlined")
        return f"/* ---- {rel} (inlined by tools/player/gen.py) ---- */\n{body}"
    tpl = re.sub(r"/\*@inline:([\w./-]+)@\*/", inline, tpl)
    tpl = tpl.replace("/*@kit-portraits@*/", kit_portraits(), 1)
    left = re.findall(r"/\*@[\w:./-]+@\*/", tpl)
    if left:
        sys.exit(f"template.html: unknown markers {left}")
    return tpl


def main():
    html = render()
    if "--check" in sys.argv:
        cur = OUT.read_text("utf-8") if OUT.exists() else ""
        if cur != html:
            sys.exit("player/index.html is out of date: run python3 tools/player/gen.py")
        print("player/index.html is up to date")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(html, "utf-8", newline="\n")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(html.encode()):,} bytes)")


if __name__ == "__main__":
    main()
