#!/usr/bin/env python3
"""Refresh the shared JavaScript inlined into builder/index.html (COF 1.2.3).

The builder stays one hand-edited, self-contained page; the files it shares with the player and cof-cli are copied into
one <script> block, between markers, by this script — edit the source files, never the copies:

  /* <inline:tools/shared/cofai.js> … */      the browser API layer (providers, settings, mock)
  /* <inline:tools/shared/cofage.js> … */     « adult, no specific age » and the minor-signal detector (= cli/cof_cli/agesignals.py)
  /* <inline:tools/shared/cofdraft.js> … */   the character draft: validate, normalise, hard rules, kit choice, toCof
  /* <inline:tools/shared/cofselect.js> … */  the selection (its resolution helpers serve cofsoul.js)
  /* <inline:tools/shared/cofsoul.js> … */    the card / PNG psyche and SOUL.md + IDENTITY.md (= cof export --format png | soul)
  /* <inline:kit> … */                        const COF_KIT = the compact placeholder-kit index (entries, palettes, styles,
                                              backdrops, voices) built from kit/index.json and kit/voices.json; the images
                                              themselves are fetched from ../kit/ when needed (not inlined)
Run:  python3 tools/shared/inline_builder.py            (writes builder/index.html)
      python3 tools/shared/inline_builder.py --check    (fails when the copies are out of date; tests/builder/assist_test.js runs it)
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
BUILDER = ROOT / "builder/index.html"
FILES = ("tools/shared/cofai.js", "tools/shared/cofage.js", "tools/shared/cofdraft.js", "tools/shared/cofselect.js", "tools/shared/cofsoul.js")


def kit_compact() -> str:
    idx = json.loads((ROOT / "kit/index.json").read_text("utf-8"))
    voices = json.loads((ROOT / "kit/voices.json").read_text("utf-8"))
    webp = sorted({i["palette"] for i in idx["items"] if i["kind"] == "face" and any(f["mediaType"] == "image/webp" for f in i["files"])})
    out = {
        "kit": idx["kit"], "version": idx["version"], "generator": idx["provenance"]["generator"], "license": idx["license"]["spdx"],
        "styles": {k: v["cof"] for k, v in idx["styles"].items()},
        "palettes": {k: v["skin_tone"] for k, v in idx["palettes"].items()},
        "webp": webp,
        "entries": [{"id": e["id"], "class": e["morphology"]["class"], "species": e["morphology"]["species"], "presentation": e["morphology"]["presentation"],
                     "build": e["morphology"].get("build"), "age": e.get("age_apparent"), "tags": e["tags"], "label": e["label"]} for e in idx["entries"]],
        "environments": [{"id": i["id"].removeprefix("environment."), "label": i["label"], "tags": i["tags"]} for i in idx["items"] if i["kind"] == "environment"],
        "voices": voices["voices"],
    }
    return "const COF_KIT=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"


def block(name: str, body: str) -> str:
    return f"/* <inline:{name}> (copied by tools/shared/inline_builder.py — edit the source, not this copy) */\n{body}/* </inline:{name}> */"


def render(html: str) -> str:
    parts = []
    for rel in FILES:
        body = (ROOT / rel).read_text("utf-8")
        if "</script" in body.lower():
            sys.exit(f"{rel}: contains </script, cannot be inlined")
        parts.append(block(rel, body if body.endswith("\n") else body + "\n"))
    parts.append(block("kit", kit_compact()))
    new = "<script id=\"cof-shared\">\n" + "\n".join(parts) + "\n</script>"
    pat = re.compile(r'<script id="cof-shared">\n.*?\n</script>', re.S)
    if pat.search(html):
        return pat.sub(lambda m: new, html, count=1)
    anchor = "<script>\n/* ============================ utilitaires ============================ */"
    if anchor not in html:
        sys.exit("builder/index.html: anchor of the main script not found")
    return html.replace(anchor, new + "\n" + anchor, 1)


def main():
    cur = BUILDER.read_text("utf-8")
    html = render(cur)
    if "--check" in sys.argv:
        if cur != html:
            sys.exit("builder/index.html: the shared copies are out of date: run python3 tools/shared/inline_builder.py")
        print("builder/index.html: shared copies up to date")
        return
    BUILDER.write_text(html, "utf-8", newline="\n")
    print(f"wrote {BUILDER.relative_to(ROOT)} ({len(html.encode()):,} bytes)")


if __name__ == "__main__":
    main()
