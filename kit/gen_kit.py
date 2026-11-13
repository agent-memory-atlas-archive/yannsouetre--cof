#!/usr/bin/env python3
"""COF placeholder media kit — procedural vector art, deterministic, stdlib only.

    python3 kit/gen_kit.py            # SVG (portraits, environments), voices.json, index.json, preview.html
    python3 kit/gen_kit.py --render   # also (re)render the WebP files with Playwright (Chromium)

Everything in the kit is generated here, from code, with no image model and no real person.
Licence of the kit: CC0 1.0 (public domain dedication). See README.md.
The SVG files are byte-for-byte reproducible; the WebP files depend on the browser's encoder
(index.json records the hash of the files actually shipped).
"""
import argparse, base64, hashlib, json, math, os, random, sys

HERE = os.path.dirname(os.path.abspath(__file__))
KIT_VERSION = "1.0.0"
KIT_DATE = "2026-11-12"
LICENSE = {"spdx": "CC0-1.0", "url": "https://creativecommons.org/publicdomain/zero/1.0/",
           "holder": "Yann Souetre (dedicated to the public domain)"}
DST_AI = "http://cv.iptc.org/newscodes/digitalsourcetype/algorithmicMedia"   # made by code, not by a trained model
PROVENANCE = {"generated": True, "generator": "cof-placeholder-kit/" + KIT_VERSION + " (kit/gen_kit.py)",
              "digitalSourceType": DST_AI, "ip": {"original": True, "franchise": None, "based_on": None},
              "real_person": False, "fictional": True}

# ----------------------------------------------------------------------------------------------
# palettes (skin tones are part of the palette: slate is a neutral grey "mannequin")
# ----------------------------------------------------------------------------------------------
PALETTES = {
    "slate": dict(label={"en": "Slate (neutral mannequin)", "fr": "Ardoise (mannequin neutre)"}, skin_tone="neutral",
                  bg1="#e6eaf0", bg2="#b7c0cf", skin="#b4bcc8", hair="#4a5565", hair2="#d3d8e0", cloth="#5f7fa8", cloth2="#38445a",
                  accent="#e0a23c", body="#8896ab", body2="#d5dbe5", ink="#1d2430", paper="#f6f8fb", dk="#26303f", lt="#e4e9f1"),
    "amber": dict(label={"en": "Amber (light skin tone)", "fr": "Ambre (teint clair)"}, skin_tone="light",
                  bg1="#ffeed8", bg2="#f4c48e", skin="#f2cba9", hair="#5b3a29", hair2="#d2cdc6", cloth="#c1553b", cloth2="#3e4a5c",
                  accent="#2f8f83", body="#d98c3a", body2="#f3dba8", ink="#2b2118", paper="#fff8ee", dk="#4a2a14", lt="#fbe6c8"),
    "ocean": dict(label={"en": "Ocean (medium skin tone)", "fr": "Océan (teint moyen)"}, skin_tone="medium",
                  bg1="#e0f1f8", bg2="#98c7df", skin="#c68e63", hair="#1f2a38", hair2="#d8dce1", cloth="#2f6fa3", cloth2="#e6ecf1",
                  accent="#f2a541", body="#3f9fb7", body2="#cfe9ee", ink="#14202b", paper="#f4fafc", dk="#0f3550", lt="#d8eef6"),
    "plum": dict(label={"en": "Plum (deep skin tone)", "fr": "Prune (teint foncé)"}, skin_tone="deep",
                 bg1="#efe3f6", bg2="#b69bd3", skin="#6a4332", hair="#150e17", hair2="#d9d3df", cloth="#7b4088", cloth2="#2f2b47",
                 accent="#e8b84a", body="#9b70c1", body2="#e5d6f3", ink="#1b1226", paper="#faf5fd", dk="#2d1a42", lt="#eadcf7"),
}
STYLES = {  # kit style -> COF visual-styles vocabulary value
    "flat": dict(cof="cartoon", label={"en": "Flat", "fr": "Aplats"}),
    "line": dict(cof="lineart", label={"en": "Line art", "fr": "Trait"}),
    "duotone": dict(cof="other:duotone", label={"en": "Duotone", "fr": "Bichromie"}),
}


def hx(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def mix(a, b, t):
    A, B = hx(a), hx(b)
    return "#%02x%02x%02x" % tuple(round(A[i] + (B[i] - A[i]) * t) for i in range(3))


def n(x):
    s = ("%.1f" % x).rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def role_color(role, style, p):
    if style == "flat":
        return {"eye": p["ink"], "hl": "#ffffff", "shade": p["ink"]}.get(role) or p[role]
    if style == "duotone":
        dk, lt = p["dk"], p["lt"]
        return {"skin": lt, "body": lt, "body2": mix(lt, dk, .30), "hair": dk, "hair2": mix(lt, dk, .55),
                "cloth": mix(dk, lt, .28), "cloth2": mix(dk, lt, .58), "accent": mix(lt, dk, .12),
                "eye": dk, "hl": lt, "shade": dk}[role]
    # line
    if role == "eye":
        return p["ink"]
    if role == "hl":
        return p["paper"]
    if role == "shade":
        return p["ink"]
    return mix(p["paper"], p[role], .30 if role in ("hair", "hair2") else .22)


# ----------------------------------------------------------------------------------------------
# scene: a list of shapes with roles, rendered per style
# ----------------------------------------------------------------------------------------------
class Scene:
    def __init__(self, w, h):
        self.w, self.h, self.items = w, h, []

    def push(self, tx=0, ty=0, s=1.0):
        self.items.append(("push", tx, ty, s))

    def pop(self):
        self.items.append(("pop",))

    def _add(self, tag, attrs, role, grp, o):
        self.items.append(("el", tag, attrs, role, grp, o))

    def path(self, d, role, grp=None, **o):
        self._add("path", {"d": d}, role, grp, o)

    def ell(self, cx, cy, rx, ry, role, grp=None, rot=0, **o):
        a = {"cx": cx, "cy": cy, "rx": rx, "ry": ry}
        if rot:
            a["transform"] = "rotate(%s %s %s)" % (n(rot), n(cx), n(cy))
        self._add("ellipse", a, role, grp, o)

    def circ(self, cx, cy, r, role, grp=None, **o):
        self._add("circle", {"cx": cx, "cy": cy, "r": r}, role, grp, o)

    def rect(self, x, y, w, h, role, rx=0, grp=None, **o):
        self._add("rect", {"x": x, "y": y, "width": w, "height": h, "rx": rx}, role, grp, o)

    def stroke(self, d, w=6, op=1.0, grp=None, **o):
        o.update(w=w, op=op)
        self._add("path", {"d": d}, "detail", grp, o)

    def cap(self, ax, ay, bx, by, ra, rb, role, grp=None, **o):
        self.path(capsule(ax, ay, bx, by, ra, rb), role, grp, **o)


def capsule(ax, ay, bx, by, ra, rb):
    dx, dy = bx - ax, by - ay
    L = math.hypot(dx, dy) or 1
    ux, uy = dx / L, dy / L
    nx, ny = -uy, ux
    return ("M%s %sL%s %sA%s %s 0 0 0 %s %sL%s %sA%s %s 0 0 0 %s %sZ" % (
        n(ax + nx * ra), n(ay + ny * ra), n(bx + nx * rb), n(by + ny * rb), n(rb), n(rb),
        n(bx - nx * rb), n(by - ny * rb), n(ax - nx * ra), n(ay - ny * ra), n(ra), n(ra),
        n(ax + nx * ra), n(ay + ny * ra)))


def mirror(d):
    """mirror a path made only of absolute M/L/C/Q/Z commands around x = 512 (not for arcs)."""
    out, tok = [], []
    import re
    for m in re.finditer(r"([MLCQZ])([^MLCQZ]*)", d):
        cmd, args = m.group(1), re.findall(r"-?\d+\.?\d*", m.group(2))
        nums = [float(a) for a in args]
        for i in range(0, len(nums), 2):
            nums[i] = 1024 - nums[i]
        out.append(cmd + " ".join(n(v) for v in nums))
    return "".join(out)


def render(scene, style, pal, backdrop, title, desc, ident):
    p = PALETTES[pal]
    W, H = scene.w, scene.h
    ink = p["ink"] if style != "duotone" else p["dk"]
    sw_base = 7.0
    out = []
    out.append('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img" aria-labelledby="t d">' % (W, H, W, H))
    out.append('<title id="t">%s</title><desc id="d">%s</desc>' % (esc(title), esc(desc)))
    out.append('<metadata>CC0 1.0 Universal — public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/). '
               'Generated by code (cof-placeholder-kit %s); original, fictional, no real person. id=%s</metadata>' % (KIT_VERSION, ident))
    if backdrop:
        if style == "flat":
            c1, c2 = p["bg1"], p["bg2"]
        elif style == "duotone":
            c1, c2 = mix(p["lt"], p["dk"], .25), mix(p["lt"], p["dk"], .65)
        else:
            c1, c2 = p["paper"], mix(p["paper"], p["bg2"], .35)
        out.append('<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient></defs>' % (c1, c2))
        out.append('<rect width="%d" height="%d" fill="url(#bg)"/>' % (W, H))
        halo = {"flat": mix(p["bg1"], "#ffffff", .5), "duotone": mix(p["lt"], p["dk"], .45), "line": p["paper"]}[style]
        out.append('<circle cx="%d" cy="%d" r="%d" fill="%s" opacity="%s"/>' % (W // 2, int(H * .44), int(min(W, H) * .42), halo, ".55" if style != "line" else "1"))
        if style == "line":
            out.append('<circle cx="%d" cy="%d" r="%d" fill="none" stroke="%s" stroke-width="4" opacity=".35"/>' % (W // 2, int(H * .44), int(min(W, H) * .42), ink))
    scales = [1.0]

    def attrs(it, fill_pass=None):
        _, tag, a, role, grp, o = it
        s = scales[-1]
        at = " ".join('%s="%s"' % (k, n(v) if isinstance(v, (int, float)) else v) for k, v in a.items())
        if role == "detail":
            w = o.get("w", 6) / s
            op = o.get("op", 1.0)
            return '<%s %s fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round" stroke-linejoin="round"%s/>' % (
                tag, at, ink if style != "flat" else p["ink"], n(w), ' opacity="%s"' % n(op) if op != 1 else "")
        col = role_color(role, style, p)
        op = o.get("op", 1.0)
        if role == "shade":
            if style == "line":
                return ""
            op *= .16 if style == "flat" else .30
        extra = ' opacity="%s"' % n(op) if op != 1 else ""
        if style == "line" and role not in ("eye", "shade") and not o.get("nostroke"):
            if fill_pass == "stroke":
                return '<%s %s fill="%s" stroke="%s" stroke-width="%s" stroke-linejoin="round"%s/>' % (tag, at, col, ink, n(sw_base * 2 / s), extra)
            if fill_pass == "fill":
                return '<%s %s fill="%s"%s/>' % (tag, at, col, extra)
            return '<%s %s fill="%s" stroke="%s" stroke-width="%s" stroke-linejoin="round"%s/>' % (tag, at, col, ink, n(sw_base / s), extra)
        return '<%s %s fill="%s"%s/>' % (tag, at, col, extra)

    items, i = scene.items, 0
    while i < len(items):
        it = items[i]
        if it[0] == "push":
            out.append('<g transform="translate(%s %s) scale(%s)">' % (n(it[1]), n(it[2]), n(it[3])) if it[3] != 1 else '<g transform="translate(%s %s)">' % (n(it[1]), n(it[2])))
            scales.append(scales[-1] * it[3])
            i += 1
        elif it[0] == "pop":
            out.append("</g>")
            scales.pop()
            i += 1
        else:
            grp = it[4]
            if style == "line" and grp and it[3] != "detail":
                j = i
                while j < len(items) and items[j][0] == "el" and items[j][4] == grp and items[j][3] != "detail":
                    j += 1
                for k in range(i, j):
                    out.append(attrs(items[k], "stroke"))
                for k in range(i, j):
                    out.append(attrs(items[k], "fill"))
                i = j
            else:
                out.append(attrs(it))
                i += 1
    out.append("</svg>")
    return "\n".join(x for x in out if x) + "\n"


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# ----------------------------------------------------------------------------------------------
# human-shaped figures (human, humanoid, anthropomorphic animal share the body)
# ----------------------------------------------------------------------------------------------
BUILDS = {  # bust shoulder half-width ; body: shoulder, waist, hip half-widths, limb thickness factor
    "slim": dict(bs=255, sw=118, ww=92, hw=104, lf=.9, head=.98),
    "average": dict(bs=290, sw=135, ww=112, hw=120, lf=1.0, head=1.0),
    "curvy": dict(bs=280, sw=128, ww=96, hw=140, lf=1.0, head=1.0),
    "lean": dict(bs=290, sw=140, ww=104, hw=108, lf=.95, head=1.0),
    "broad": dict(bs=345, sw=172, ww=146, hw=140, lf=1.18, head=1.04),
}


def head_path(rx, ry, jaw):
    return ("M%s 0C%s %s %s %s 0 %sC%s %s %s %s %s 0C%s %s %s %s 0 %sC%s %s %s %s %s 0Z" % (
        n(-rx), n(-rx), n(-ry * .58), n(-rx * .55), n(-ry), n(-ry),
        n(rx * .55), n(-ry), n(rx), n(-ry * .58), n(rx),
        n(rx), n(ry * .55), n(rx * jaw), n(ry), n(ry),
        n(-rx * jaw), n(ry), n(-rx), n(ry * .55), n(-rx)))


def draw_head(sc, kind, o):
    """head in local coordinates: centre (0,0), about 280 wide and 350 tall. Hair styles and face by kind."""
    sk = o.get("skin", "skin")
    hair = o.get("haircol", "hair")
    style = o.get("hair", "short")
    if kind in ("human", "elf", "android", "alien"):
        rx, ry, jaw = (140, 175, .66)
        if o.get("presentation") == "masculine":
            rx, jaw = 148, .8
        elif o.get("presentation") == "feminine":
            rx, jaw = 134, .6
        if kind == "alien":
            rx, ry, jaw = 138, 196, .42
        if style in ("long", "bob"):
            back = {"long": "M-168 -10C-196 -210 -92 -222 0 -222C92 -222 196 -210 168 -10L212 330L-212 330Z",
                    "bob": "M-166 -10C-194 -208 -92 -220 0 -220C92 -220 194 -208 166 -10L178 150Q0 205 -178 150Z"}[style]
            sc.path(back, hair, "hr")
        if style == "curly":
            for ang in range(-200, 21, 22):
                a = math.radians(ang)
                sc.circ(math.cos(a) * 150, math.sin(a) * 190 - 8, 56, hair, "hr")
            for yy in (20, 80):
                sc.circ(-150, yy, 50, hair, "hr")
                sc.circ(150, yy, 50, hair, "hr")
        if style == "bun":
            sc.circ(0, -222, 64, hair, "hr")
        # ears
        if kind == "elf":
            sc.path("M-128 -20L-262 -92L-236 -16L-124 44Z", sk, "ear")
            sc.path("M128 -20L262 -92L236 -16L124 44Z", sk, "ear")
        elif kind == "alien":
            sc.path("M-130 -10L-238 -128L-214 -22L-124 40Z", sk, "ear")
            sc.path("M130 -10L238 -128L214 -22L124 40Z", sk, "ear")
        elif kind == "android":
            sc.circ(-146, 0, 34, "body2", "ear")
            sc.circ(146, 0, 34, "body2", "ear")
            sc.circ(-146, 0, 14, "accent", "ear")
            sc.circ(146, 0, 14, "accent", "ear")
        else:
            sc.ell(-143, 10, 22, 40, sk, "ear")
            sc.ell(143, 10, 22, 40, sk, "ear")
        sc.path(head_path(rx, ry, jaw), sk, "hd")
        if o.get("beard"):
            sc.path("M-%s 30C-%s 150 -70 188 0 192C70 188 %s 150 %s 30C112 100 62 116 0 114C-62 116 -112 100 -%s 30Z" % (
                n(rx - 6), n(rx - 6), n(rx - 6), n(rx - 6), n(rx - 6)), hair, "bd")
        # face
        if kind == "alien":
            sc.ell(-60, 12, 46, 26, "eye", rot=24)
            sc.ell(60, 12, 46, 26, "eye", rot=-24)
            sc.ell(-72, 4, 9, 6, "hl", rot=24)
            sc.ell(48, 4, 9, 6, "hl", rot=-24)
            sc.circ(-8, 88, 3.5, "eye")
            sc.circ(8, 88, 3.5, "eye")
            sc.stroke("M-24 128Q0 138 24 128", 6, .8)
            sc.stroke("M-30 -190Q-52 -250 -36 -276", 6)
            sc.stroke("M30 -190Q52 -250 36 -276", 6)
            sc.circ(-36, -278, 13, "accent")
            sc.circ(36, -278, 13, "accent")
        elif kind == "android":
            sc.rect(-104, -18, 208, 46, "eye", 22)
            sc.rect(-88, -8, 70, 26, "accent", 12)
            sc.rect(18, -8, 70, 26, "accent", 12)
            sc.stroke("M-24 100Q0 110 24 100", 6, .8)
            sc.stroke("M0 -176L0 -112", 5, .55)
            sc.stroke("M-60 -150Q0 -168 60 -150", 5, .45)
        else:
            sc.ell(-52, -2, 12, 9, "eye")
            sc.ell(52, -2, 12, 9, "eye")
            sc.stroke("M-82 -34Q-52 -50 -24 -36", 6, .75)
            sc.stroke("M24 -36Q52 -50 82 -34", 6, .75)
            sc.stroke("M2 14Q-12 56 6 62", 5, .45)
            sc.stroke("M-28 104Q0 122 28 104", 6.5, .85)
            if o.get("elder"):
                sc.stroke("M-84 6L-100 14M-84 20L-98 32M84 6L100 14M84 20L98 32M-62 60Q-52 90 -40 104M62 60Q52 90 40 104M-40 -92Q0 -100 40 -92", 4, .4)
        # front hair
        if style in ("short", "long", "bob", "bun"):
            sc.path("M-152 -4C-168 -176 -92 -200 0 -200C92 -200 168 -176 152 -4C140 -78 96 -126 18 -122C-46 -118 -104 -92 -152 -4Z", hair, "hf")
        elif style == "curly":
            for x, y in ((-90, -150), (-30, -176), (30, -176), (90, -150), (-120, -104), (120, -104)):
                sc.circ(x, y, 50, hair, "hf")
        elif style == "buzz":
            sc.path("M-148 -14C-154 -168 -82 -184 0 -184C82 -184 154 -168 148 -14C122 -100 72 -132 0 -134C-72 -132 -122 -100 -148 -14Z", hair, "hf")
    elif kind in ("cat", "fox"):
        if kind == "cat":
            sc.path("M-150 -60L-138 -236L-30 -124Z", sk, "ear")
            sc.path("M150 -60L138 -236L30 -124Z", sk, "ear")
            sc.path("M-124 -88L-118 -190L-62 -122Z", "accent", "ear2")
            sc.path("M124 -88L118 -190L62 -122Z", "accent", "ear2")
            sc.ell(0, 20, 156, 140, sk, "hd")
            sc.ell(0, 76, 70, 48, "body2", "mz")
            sc.path("M-14 56L14 56L0 74Z", "accent")
            sc.stroke("M0 74Q-4 100 -26 96M0 74Q4 100 26 96", 5.5, .85)
            for sgn in (-1, 1):
                for k, dy in enumerate((-8, 12, 32)):
                    sc.stroke("M%s %sQ%s %s %s %s" % (sgn * 84, 70 + dy * .5, sgn * 130, 60 + dy, sgn * 190, 56 + dy * 1.6), 3.5, .6)
            sc.ell(-58, 4, 24, 28, "eye")
            sc.ell(58, 4, 24, 28, "eye")
            sc.circ(-50, -6, 8, "hl")
            sc.circ(66, -6, 8, "hl")
        else:
            sc.path("M-140 -40L-150 -250L-36 -130Z", sk, "ear")
            sc.path("M140 -40L150 -250L36 -130Z", sk, "ear")
            sc.path("M-118 -80L-122 -196L-60 -122Z", "hair", "ear2")
            sc.path("M118 -80L122 -196L60 -122Z", "hair", "ear2")
            sc.path("M-146 -30C-132 -142 -60 -152 0 -152C60 -152 132 -142 146 -30C140 60 80 124 30 196Q0 214 -30 196C-80 124 -140 60 -146 -30Z", sk, "hd")
            sc.path("M-146 20C-100 60 -60 70 0 120C60 70 100 60 146 20C130 100 80 140 30 196Q0 214 -30 196C-80 140 -130 100 -146 20Z", "body2", "mz")
            sc.ell(0, 190, 26, 18, "eye")
            sc.stroke("M0 206L0 226M0 226Q-22 244 -40 232M0 226Q22 244 40 232", 5.5, .85)
            sc.ell(-62, -4, 17, 24, "eye", rot=14)
            sc.ell(62, -4, 17, 24, "eye", rot=-14)
            sc.circ(-58, -12, 6, "hl")
            sc.circ(66, -12, 6, "hl")
    elif kind == "dog":
        sc.ell(-150, 20, 52, 120, sk if o.get("ears", "body2") == "skin" else "body2", "ear", rot=14)
        sc.ell(150, 20, 52, 120, "body2", "ear", rot=-14)
        sc.path("M-134 -30C-130 -150 -60 -170 0 -170C60 -170 130 -150 134 -30C136 80 84 150 0 150C-84 150 -136 80 -134 -30Z", sk, "hd")
        sc.path("M-90 40C-90 -10 90 -10 90 40C94 120 50 168 0 168C-50 168 -94 120 -90 40Z", "body2", "mz")
        sc.ell(0, 76, 36, 26, "eye")
        sc.stroke("M0 100L0 124M0 124Q-26 148 -50 130M0 124Q26 148 50 130", 6, .85)
        sc.ell(-56, -34, 17, 21, "eye")
        sc.ell(56, -34, 17, 21, "eye")
        sc.circ(-51, -41, 5.5, "hl")
        sc.circ(61, -41, 5.5, "hl")
        sc.stroke("M-88 -76Q-58 -94 -30 -80M30 -80Q58 -94 88 -76", 6, .7)
    elif kind == "horse":
        sc.path("M-62 -190L-84 -300L-20 -214Z", sk, "ear")
        sc.path("M62 -190L84 -300L20 -214Z", sk, "ear")
        sc.path("M-84 -110C-96 -10 -96 70 -76 150C-66 200 -56 220 0 222C56 220 66 200 76 150C96 70 96 -10 84 -110C70 -190 -70 -190 -84 -110Z", sk, "hd")
        sc.path("M-70 110C-72 190 -60 240 0 242C60 240 72 190 70 110C40 140 -40 140 -70 110Z", "body2", "mz")
        sc.ell(-30, 196, 12, 18, "eye", rot=-10)
        sc.ell(30, 196, 12, 18, "eye", rot=10)
        sc.path("M-88 -150C-60 -120 -40 -60 0 -40C40 -60 60 -120 88 -150C96 -200 -96 -200 -88 -150Z", "hair", "mane")
        sc.ell(-66, -40, 14, 20, "eye")
        sc.ell(66, -40, 14, 20, "eye")
        sc.circ(-62, -48, 4.5, "hl")
        sc.circ(70, -48, 4.5, "hl")
        sc.stroke("M0 -150L0 100", 5, .25)


def human_bust(o=None):
    sc = Scene(1024, 1024)
    b = BUILDS[o["build"]]
    kind = o.get("kind", "human")
    sk = o.get("skin", "skin")
    bs = b["bs"]
    sy = 720
    outfit = o["outfit"]
    cx = 512
    if o.get("back"):
        o["back"](sc)
    tmp = Scene(0, 0)
    draw_head(tmp, kind, o)
    back_items = [it for it in tmp.items if it[0] == "el" and it[4] == "hr"]
    front_items = [it for it in tmp.items if not (it[0] == "el" and it[4] == "hr")]
    if back_items:
        sc.push(512, 400, b["head"])
        sc.items.extend(back_items)
        sc.pop()
    if outfit == "hoodie":
        sc.ell(512, sy - 10, 170, 90, "cloth2", "hood")
    # neck + torso
    sc.cap(512, 560, 512, sy + 10, 52, 58, sk, "neck")
    sc.path("M%s 1024L%s %sC%s %s %s %s %s %sL%s %sC%s %s %s %s %s %sL%s 1024Z" % (
        n(cx - bs), n(cx - bs), n(sy + 100), n(cx - bs), n(sy + 30), n(cx - bs + 70), n(sy), n(cx - bs + 170), n(sy - 6),
        n(cx + bs - 170), n(sy - 6), n(cx + bs - 70), n(sy), n(cx + bs), n(sy + 30), n(cx + bs), n(sy + 100), n(cx + bs)),
        "cloth", "torso")
    neck_skin = o.get("neckskin", sk)
    if outfit == "tee":
        sc.path("M418 %sQ512 %s 606 %sQ512 %s 418 %sZ" % (n(sy - 4), n(sy + 100), n(sy - 4), n(sy + 20), n(sy - 4)), neck_skin, "nk")
    elif outfit == "vneck":
        sc.path("M424 %sL512 %sL600 %sQ512 %s 424 %sZ" % (n(sy - 4), n(sy + 130), n(sy - 4), n(sy + 8), n(sy - 4)), neck_skin, "nk")
    elif outfit == "turtle":
        sc.cap(512, 600, 512, sy + 18, 62, 74, "cloth2", "tn")
        sc.stroke("M452 %sQ512 %s 572 %s" % (n(sy - 40), n(sy - 20), n(sy - 40)), 5, .4)
    elif outfit == "jacket":
        sc.path("M424 %sL512 %sL600 %sL560 %sL512 %sL464 %sZ" % (n(sy - 4), n(sy + 150), n(sy - 4), n(sy + 330), n(sy + 190), n(sy + 330)), "cloth2", "inner")
        sc.path("M424 %sL512 %sL470 %sL404 %sL396 %sZ" % (n(sy - 8), n(sy + 150), n(sy + 110), n(sy + 40), n(sy - 6)), "cloth2", "lap")
        sc.path("M600 %sL512 %sL554 %sL620 %sL628 %sZ" % (n(sy - 8), n(sy + 150), n(sy + 110), n(sy + 40), n(sy - 6)), "cloth2", "lap")
        sc.path("M470 %sL512 %sL554 %sL540 %sL512 %sL484 %sZ" % (n(sy + 20), n(sy + 150), n(sy + 20), n(sy - 4), n(sy + 40), n(sy - 4)), neck_skin, "nk")
    elif outfit == "hoodie":
        sc.path("M432 %sQ512 %s 592 %sQ512 %s 432 %sZ" % (n(sy - 6), n(sy + 80), n(sy - 6), n(sy - 10), n(sy - 6)), "cloth2", "nk")
        sc.stroke("M486 %sL482 %s M538 %sL542 %s" % (n(sy + 50), n(sy + 150), n(sy + 50), n(sy + 150)), 6, .7)
    elif outfit == "robe":
        sc.path("M424 %sL512 %sL600 %sL570 %sL512 %sL454 %sZ" % (n(sy - 4), n(sy + 190), n(sy - 4), n(sy - 4), n(sy + 100), n(sy - 4)), neck_skin, "nk")
        sc.stroke("M424 %sL512 %sL600 %s" % (n(sy - 4), n(sy + 190), n(sy - 4)), 12, 1)
        sc.path("M424 %sL512 %sL600 %sL586 %sL512 %sL438 %sZ" % (n(sy - 4), n(sy + 190), n(sy - 4), n(sy - 4), n(sy + 146), n(sy - 4)), "accent", "trim", op=.0)
    elif outfit == "suit":
        sc.path("M418 %sQ512 %s 606 %sL606 %sQ512 %s 418 %sZ" % (n(sy - 8), n(sy + 70), n(sy - 8), n(sy + 14), n(sy + 116), n(sy + 14)), "body2", "nk")
        sc.rect(486, sy + 150, 52, 52, "accent", 12)
    if o.get("collar_stripe"):
        sc.stroke("M%s %sL%s %s" % (cx - bs + 28, sy + 140, cx - bs + 28, 1024), 5, .35)
    sc.push(512, 400, b["head"])
    sc.items.extend(front_items)
    sc.pop()
    return sc


def limb_widths(b):
    return b["lf"]


def human_body(o=None):
    sc = Scene(1024, 2048)
    b = BUILDS[o["build"]]
    kind = o.get("kind", "human")
    sk = o.get("skin", "skin")
    lf = b["lf"]
    sw, ww, hw = b["sw"], b["ww"], b["hw"]
    cx = 512
    outfit = o["outfit"]
    skin_arm = sk
    if o.get("tail"):
        o["tail"](sc)
    # head (scaled): collect hair back
    hs = .68 * b["head"]
    head_cy = 256
    tmp = Scene(0, 0)
    draw_head(tmp, kind, o)
    back_items = [it for it in tmp.items if it[0] == "el" and it[4] == "hr"]
    front_items = [it for it in tmp.items if not (it[0] == "el" and it[4] == "hr")]
    if back_items:
        sc.push(512, head_cy, hs)
        sc.items.extend(back_items)
        sc.pop()
    # legs
    long_skirt = outfit in ("dress", "robe")
    leg_role = "cloth2" if outfit in ("jacket-trousers", "tee-trousers", "suit") else sk
    if outfit == "robe":
        leg_role = "cloth2"
    xs = hw * .5
    for sgn in (-1, 1):
        sc.cap(cx + sgn * xs, 980, cx + sgn * (xs - 4), 1440, 60 * lf, 46 * lf, leg_role, "legs" if leg_role != sk else "legs")
        sc.cap(cx + sgn * (xs - 4), 1440, cx + sgn * (xs - 10), 1850, 46 * lf, 32 * lf, leg_role, "legs" if leg_role != sk else "legs")
    for sgn in (-1, 1):
        shoe_role = "accent" if outfit in ("dress", "robe") else "cloth"
        if outfit in ("suit",):
            shoe_role = "body2"
        sc.ell(cx + sgn * (xs - 10) + sgn * 14, 1888, 56 * lf, 40, shoe_role, "shoes")
    # torso
    top_y = 428
    torso = ("M%s 450C%s 430 %s 426 %s 424L%s 424C%s 426 %s 430 %s 450C%s 570 %s 660 %s 760C%s 860 %s 900 %s 996L%s 996C%s 900 %s 860 %s 760C%s 660 %s 570 %s 450Z" % (
        n(cx - sw), n(cx - sw), n(cx - sw + 24), n(cx - sw + 52),
        n(cx + sw - 52), n(cx + sw - 24), n(cx + sw), n(cx + sw),
        n(cx + sw), n(cx + ww), n(cx + ww), n(cx + ww), n(cx + hw), n(cx + hw),
        n(cx - hw), n(cx - hw), n(cx - ww), n(cx - ww), n(cx - ww), n(cx - sw), n(cx - sw)))
    # neck
    sc.cap(512, 330, 512, 440, 30 * lf, 34 * lf, sk, "neck")
    if outfit == "dress":
        skirt = "M%s 760C%s 860 %s 900 %s 996L%s 1380C%s 1420 %s 1430 %s 1430L%s 1430C%s 1430 %s 1420 %s 1380L%s 996C%s 900 %s 860 %s 760Z" % (
            n(cx - ww), n(cx - ww), n(cx - hw), n(cx - hw), n(cx - hw - 90), n(cx - hw - 100), n(cx - hw - 70), n(cx - hw - 40),
            n(cx + hw + 40), n(cx + hw + 70), n(cx + hw + 100), n(cx + hw + 90), n(cx + hw), n(cx + hw), n(cx + ww), n(cx + ww))
        sc.path(skirt, "cloth2", "skirt")
    if outfit == "robe":
        robe = "M%s 996L%s 1840L%s 1840L%s 996Z" % (n(cx - hw), n(cx - hw - 70), n(cx + hw + 70), n(cx + hw))
        sc.path(robe, "cloth2", "skirt")
    sc.path(torso, "cloth", "torso")
    if outfit in ("tee-trousers", "dress", "suit", "jacket-trousers"):
        pass
    # waist band / belt
    if outfit in ("tee-trousers", "jacket-trousers"):
        sc.path("M%s 930L%s 930L%s 962L%s 962Z" % (n(cx - hw + 4), n(cx + hw - 4), n(cx + hw), n(cx - hw)), "cloth2", op=.0)
    # neckline
    if outfit in ("tee-trousers", "dress"):
        sc.path("M470 424Q512 478 554 424Z", sk, "nk")
    elif outfit == "jacket-trousers":
        sc.path("M478 424L512 520L546 424Z", "cloth2", "nk")
        sc.path("M494 424L512 470L530 424Z", sk, "nk2")
        sc.stroke("M512 520L512 996", 5, .45)
    elif outfit == "robe":
        sc.path("M470 424L512 600L554 424Z", sk, "nk")
        sc.stroke("M470 424L512 600L554 424", 9, 1)
        sc.stroke("M512 600L512 1840", 5, .35)
    elif outfit == "suit":
        sc.path("M476 424Q512 470 548 424Z", "body2", "nk")
        sc.rect(486, 560, 52, 52, "accent", 12)
        sc.stroke("M%s 760L%s 760" % (cx - ww, cx + ww), 8, .5)
    if outfit == "tee-trousers" and not o.get("long_sleeve"):
        pass
    # arms
    sleeves = o.get("sleeves", "short" if outfit in ("tee-trousers", "dress") else "long")
    arm_skin = sk
    for sgn in (-1, 1):
        sx, sy2 = cx + sgn * (sw - 20), 470
        ex, ey = cx + sgn * (sw + 30), 700
        wx, wy = cx + sgn * (sw + 52), 910
        ra, rb = 38 * lf, 30 * lf
        sleeve_end = (ex, ey) if sleeves == "short" else (wx, wy)
        if sleeves == "short":
            sc.cap(sx, sy2, ex, ey - 40, ra, 33 * lf, "cloth", "arm")
            sc.cap(ex, ey - 40, wx, wy, 33 * lf, 24 * lf, arm_skin, "arm")
        else:
            sc.cap(sx, sy2, ex, ey, ra, 33 * lf, "cloth", "arm")
            sc.cap(ex, ey, wx, wy - 12, 33 * lf, 27 * lf, "cloth", "arm")
        sc.ell(wx + sgn * 2, wy + 24, 27 * lf, 36 * lf, o.get("hand", sk), "arm")
    sc.push(512, head_cy, hs)
    sc.items.extend(front_items)
    sc.pop()
    return sc


# ---------- anthropomorphic tails (drawn behind the body) ----------
def tail_cat(sc):
    sc.stroke("M560 930C720 960 800 1100 740 1250C720 1300 690 1330 664 1316", 56, 1, grp=None)
    sc.path("M560 912C730 940 828 1090 764 1262C744 1312 704 1346 664 1330C690 1300 700 1260 716 1200C740 1110 670 1000 560 960Z", "body", "tl")


def tail_fox(sc):
    sc.path("M560 900C760 900 900 1020 840 1210C820 1280 760 1330 700 1316C690 1270 720 1230 724 1170C730 1060 650 980 560 960Z", "body", "tl")
    sc.path("M840 1210C820 1280 760 1330 700 1316C724 1296 760 1262 780 1214C800 1190 830 1190 840 1210Z", "body2", "tl")


# ----------------------------------------------------------------------------------------------
# non-human figures
# ----------------------------------------------------------------------------------------------
def blob_figure(sc, cx, cy, s):
    sc.push(cx, cy, s)
    sc.path("M-330 330C-330 120 -240 -40 -100 -130C-20 -180 60 -170 130 -120C260 -30 340 130 330 330Q0 392 -330 330Z", "body", "bl")
    sc.path("M-250 280C-250 150 -200 40 -110 -30C-60 -60 -20 -50 -30 -10C-80 60 -110 160 -100 300Q-180 320 -250 280Z", "body2", "hl2", op=.55)
    sc.ell(-100, 60, 44, 54, "eye")
    sc.ell(100, 60, 44, 54, "eye")
    sc.circ(-84, 40, 15, "hl")
    sc.circ(116, 40, 15, "hl")
    sc.stroke("M-60 190Q0 230 60 190", 12, .85)
    sc.circ(-220, 210, 26, "body2", op=.7)
    sc.circ(250, 150, 18, "body2", op=.7)
    sc.circ(280, 250, 11, "body2", op=.7)
    sc.pop()


def robot_head(sc, o):
    sc.rect(-160, -150, 320, 270, "body", 56, "hd")
    sc.rect(-130, -90, 260, 130, "eye", 44)
    sc.ell(-62, -26, 36, 26, "accent")
    sc.ell(62, -26, 36, 26, "accent")
    sc.circ(-52, -34, 9, "hl")
    sc.circ(72, -34, 9, "hl")
    sc.rect(-200, -40, 36, 90, "body2", 14, "ear")
    sc.rect(164, -40, 36, 90, "body2", 14, "ear")
    sc.stroke("M0 -150L0 -230", 10, 1)
    sc.circ(0, -240, 24, "accent")
    sc.stroke("M-70 70L70 70", 8, .6)
    for x in (-40, -14, 14, 40):
        sc.stroke("M%s 84L%s 104" % (x, x), 7, .55)


def robot_bust(o=None):
    sc = Scene(1024, 1024)
    sc.cap(512, 600, 512, 720, 46, 52, "body2", "neck")
    sc.path("M180 1024L180 840C180 770 240 730 320 720L704 720C784 730 844 770 844 840L844 1024Z", "body", "tor")
    sc.rect(434, 800, 156, 120, "body2", 24)
    sc.circ(512, 860, 28, "accent")
    sc.stroke("M250 790L250 1024M774 790L774 1024", 6, .4)
    sc.push(512, 400, 1.0)
    robot_head(sc, o)
    sc.pop()
    return sc


def robot_body(o=None):
    sc = Scene(1024, 2048)
    cx = 512
    for sgn in (-1, 1):
        sc.cap(cx + sgn * 80, 1000, cx + sgn * 84, 1450, 62, 50, "body2", "legs")
        sc.cap(cx + sgn * 84, 1450, cx + sgn * 84, 1830, 50, 40, "body", "legs")
        sc.rect(cx + sgn * 84 - 62, 1820, 124, 82, "body2", 28, "feet")
    sc.rect(cx - 200, 430, 400, 560, "body", 70, "tor")
    sc.rect(cx - 130, 520, 260, 220, "body2", 40)
    sc.circ(cx, 630, 44, "accent")
    sc.circ(cx, 630, 20, "hl")
    sc.stroke("M%s 800L%s 800M%s 840L%s 840" % (cx - 100, cx + 100, cx - 100, cx + 100), 8, .55)
    sc.cap(cx, 380, cx, 440, 40, 46, "body2", "neck")
    for sgn in (-1, 1):
        sc.circ(cx + sgn * 232, 480, 62, "body2", "arm")
        sc.cap(cx + sgn * 238, 520, cx + sgn * 260, 800, 44, 38, "body", "arm")
        sc.cap(cx + sgn * 260, 800, cx + sgn * 270, 1000, 38, 32, "body2", "arm")
        sc.circ(cx + sgn * 272, 1040, 44, "accent", "arm")
    sc.push(512, 260, .62)
    robot_head(sc, o)
    sc.pop()
    return sc


def orb_figure(sc, cx, cy, s, rings=True):
    sc.push(cx, cy, s)
    if rings:
        sc.ell(0, 0, 330, 90, "accent", rot=-18, nostroke=True, op=.0)
    sc.circ(0, 0, 250, "body", "orb")
    sc.circ(0, 0, 250, "body2", "orb", op=.0)
    sc.path("M-250 0A250 250 0 0 1 250 0Z", "body2", "orb2", op=.45)
    sc.circ(0, 20, 130, "eye")
    sc.circ(0, 20, 78, "accent")
    sc.circ(26, -8, 24, "hl")
    sc.stroke("M-330 70C-250 150 250 150 330 70", 14, 1)
    sc.stroke("M-330 70C-250 -10 250 -10 330 70", 14, .45)
    sc.circ(-330, 70, 22, "accent")
    sc.circ(330, 70, 22, "accent")
    sc.pop()


def drone_figure(sc, cx, cy, s):
    sc.push(cx, cy, s)
    sc.ell(0, 270, 140, 24, "shade", op=.6)
    for sgn in (-1, 1):
        sc.stroke("M%s -20L%s -150" % (sgn * 150, sgn * 250), 14, 1)
        sc.ell(sgn * 250, -160, 120, 18, "body2", "rot")
        sc.circ(sgn * 250, -150, 12, "accent")
    sc.ell(0, 20, 190, 170, "body", "dr")
    sc.ell(0, 0, 130, 100, "eye")
    sc.circ(0, 0, 60, "accent")
    sc.circ(18, -18, 16, "hl")
    sc.stroke("M-120 150Q0 190 120 150", 9, .5)
    sc.stroke("M-50 190L-70 250M50 190L70 250", 12, 1)
    sc.pop()


def wisp_figure(sc, cx, cy, s):
    """agent: a constellation of nodes around a bright core."""
    sc.push(cx, cy, s)
    pts = []
    rnd = random.Random(7)
    for i in range(9):
        a = i / 9 * 2 * math.pi + .4
        r = 230 + (i % 3) * 38
        pts.append((math.cos(a) * r, math.sin(a) * r))
    for i, (x, y) in enumerate(pts):
        nx_, ny_ = pts[(i + 2) % 9]
        sc.stroke("M0 0L%s %s" % (n(x), n(y)), 6, .45)
        sc.stroke("M%s %sL%s %s" % (n(x), n(y), n(nx_), n(ny_)), 5, .3)
    for i, (x, y) in enumerate(pts):
        sc.circ(x, y, 22 + (i % 3) * 6, "body" if i % 2 else "accent")
    sc.circ(0, 0, 150, "body2", op=.65)
    sc.circ(0, 0, 112, "body")
    sc.circ(0, 0, 62, "accent")
    sc.circ(16, -16, 18, "hl")
    sc.pop()


def glyph_figure(sc, cx, cy, s):
    """agent: a hexagonal lens with a speech notch."""
    sc.push(cx, cy, s)
    pts = [(math.cos(math.radians(60 * i - 30)) * 260, math.sin(math.radians(60 * i - 30)) * 260) for i in range(6)]
    sc.path("M" + "L".join("%s %s" % (n(x), n(y)) for x, y in pts) + "Z", "body", "hx")
    ip = [(x * .72, y * .72) for x, y in pts]
    sc.path("M" + "L".join("%s %s" % (n(x), n(y)) for x, y in ip) + "Z", "body2", "hx2")
    sc.path("M-120 60L-60 60L-30 150L10 60L120 60L120 -60L-120 -60Z", "accent", "sp")
    for x in (-60, 0, 60):
        sc.circ(x, 0, 14, "eye")
    sc.pop()


def cap_dog_body(sc, o, W, H):
    # side view standing dog, facing left; canvas 1536x1024
    sk = "skin" if False else "body"
    sc.path("M1130 470C1230 400 1320 420 1370 520C1400 590 1360 660 1330 640C1330 580 1290 520 1230 540Z", sk, "tl")
    for x in (420, 520, 1000, 1100):
        sc.cap(x, 640, x - 6, 900, 50, 34, "body2" if x in (520, 1100) else sk, "lg")
        sc.ell(x - 22, 920, 52, 28, "body2" if x in (520, 1100) else sk, "lg")
    sc.path("M330 520C330 420 430 380 560 380L1100 380C1230 380 1290 450 1290 560C1290 660 1220 700 1100 700L560 700C420 700 330 650 330 520Z", sk, "bd")
    sc.path("M420 640C520 700 1000 700 1160 650C1130 700 1020 730 760 730C580 730 460 700 420 640Z", "body2", "bl", op=.8)
    sc.cap(380, 470, 330, 330, 92, 72, sk, "nk")
    sc.path("M228 270C228 180 300 150 380 160C460 170 500 240 480 330C470 400 400 430 330 420C250 410 228 340 228 270Z", sk, "hd")
    sc.path("M120 300C130 270 200 270 250 290C290 310 290 380 240 400C180 410 110 360 120 300Z", "body2", "mz")
    sc.ell(132, 312, 28, 22, "eye")
    sc.ell(300, 250, 15, 19, "eye")
    sc.circ(305, 243, 5, "hl")
    sc.path("M380 180C450 150 520 190 510 300C500 360 470 380 440 360C430 300 420 230 380 180Z", "body2", "ear")
    sc.stroke("M150 345Q190 372 232 352", 6, .8)


def dog_body(o=None):
    sc = Scene(1536, 1024)
    cap_dog_body(sc, o, 1536, 1024)
    return sc


def dog_bust(o=None):
    sc = Scene(1024, 1024)
    sc.cap(512, 640, 512, 900, 130, 180, "body", "nk")
    sc.path("M300 1024C300 900 400 840 512 840C624 840 724 900 724 1024Z", "cloth", "col", op=1)
    sc.stroke("M330 880Q512 940 694 880", 18, .5)
    sc.circ(512, 912, 24, "accent")
    sc.push(512, 420, 1.05)
    draw_head(sc, "dog", dict(skin="body"))
    sc.pop()
    return sc


def horse_body(o=None):
    sc = Scene(1536, 1024)
    sk = "body"
    sc.path("M1180 400C1300 410 1370 500 1350 640C1340 720 1300 800 1260 860C1260 760 1270 700 1250 640C1230 560 1170 480 1130 440Z", "hair", "tl")
    for x, sh in ((470, 1), (560, 0), (1020, 1), (1110, 0)):
        sc.cap(x, 640, x - 6, 820, 46, 32, "body2" if sh == 0 else sk, "lg")
        sc.cap(x - 6, 820, x - 8, 940, 30, 24, "body2" if sh == 0 else sk, "lg")
        sc.rect(x - 38, 930, 66, 48, "hair", 14, "lg")
    sc.path("M390 520C390 420 470 380 590 380L1100 380C1220 380 1260 450 1260 540C1260 640 1190 690 1080 690L590 690C460 690 390 640 390 520Z", sk, "bd")
    sc.cap(430, 450, 270, 220, 100, 62, sk, "nk")
    sc.path("M200 220C200 150 250 100 320 110C380 120 400 190 380 250C340 270 280 290 240 300C210 290 200 260 200 220Z", sk, "hd")
    sc.path("M130 280C140 250 190 240 230 260C250 290 230 330 190 330C150 330 120 310 130 280Z", "body2", "mz")
    sc.ell(300, 170, 14, 18, "eye")
    sc.circ(304, 163, 4.5, "hl")
    sc.path("M300 120L330 40L350 130Z", sk, "ea")
    sc.path("M330 100C420 120 440 220 420 300C400 340 380 320 380 280C380 210 360 150 330 100Z", "hair", "mane")
    sc.path("M300 100C340 90 360 120 340 160C320 140 305 125 300 100Z", "hair", "mane")
    sc.ell(150, 300, 8, 11, "eye")
    return sc


def horse_bust(o=None):
    sc = Scene(1024, 1024)
    sc.cap(512, 640, 512, 900, 150, 200, "body", "nk")
    sc.path("M260 1024C260 910 380 850 512 850C644 850 764 910 764 1024Z", "cloth", "col")
    sc.circ(512, 930, 24, "accent")
    sc.push(512, 400, 1.12)
    draw_head(sc, "horse", dict(skin="body"))
    sc.pop()
    return sc


def owl_body(o=None):
    sc = Scene(1024, 1536)
    # branch
    sc.path("M0 1230L1024 1190L1024 1250L0 1290Z", "cloth2", "br")
    sc.cap(240, 1300, 350, 1470, 18, 12, "cloth2", "br")
    sc.path("M300 1210C320 1180 350 1180 364 1214C372 1196 400 1190 410 1218L410 1250L300 1250Z", "cloth2", "twig", op=.0)
    sc.path("M512 360C300 360 230 560 240 800C250 1020 340 1210 512 1210C684 1210 774 1020 784 800C794 560 724 360 512 360Z", "body", "bd")
    sc.path("M512 520C400 520 350 660 360 820C370 1000 430 1150 512 1150C594 1150 654 1000 664 820C674 660 624 520 512 520Z", "body2", "bl")
    for yy in (700, 800, 900, 1000):
        sc.stroke("M430 %sQ470 %s 512 %sQ554 %s 594 %s" % (yy, yy + 36, yy, yy + 36, yy), 7, .35)
    sc.path("M240 640C150 700 140 960 220 1120C260 1150 300 1060 300 900C300 790 290 700 240 640Z", "body2", "wg")
    sc.path("M784 640C874 700 884 960 804 1120C764 1150 724 1060 724 900C724 790 734 700 784 640Z", "body2", "wg")
    sc.ell(430, 1236, 60, 26, "accent", "ft")
    sc.ell(594, 1236, 60, 26, "accent", "ft")
    sc.push(512, 430, .62)
    owl_head(sc)
    sc.pop()
    return sc


def owl_head(sc):
    sc.path("M-230 -120L-250 -280L-110 -190Z", "body", "ear")
    sc.path("M230 -120L250 -280L110 -190Z", "body", "ear")
    sc.ell(0, 0, 250, 220, "body", "hd")
    sc.circ(-100, -10, 105, "body2", "fd")
    sc.circ(100, -10, 105, "body2", "fd")
    sc.circ(-100, -10, 62, "eye")
    sc.circ(100, -10, 62, "eye")
    sc.circ(-100, -10, 34, "accent")
    sc.circ(100, -10, 34, "accent")
    sc.circ(-86, -28, 15, "hl")
    sc.circ(114, -28, 15, "hl")
    sc.path("M-34 40L34 40L0 130Z", "accent", "bk")


def owl_bust(o=None):
    sc = Scene(1024, 1024)
    sc.path("M130 1024C130 780 280 700 512 700C744 700 894 780 894 1024Z", "body", "bd")
    sc.path("M300 1024C300 880 380 820 512 820C644 820 724 880 724 1024Z", "body2", "bl")
    for yy in (880, 940, 1000):
        sc.stroke("M420 %sQ470 %s 512 %sQ554 %s 604 %s" % (yy, yy + 24, yy, yy + 24, yy), 7, .35)
    sc.push(512, 430, .92)
    owl_head(sc)
    sc.pop()
    return sc


def fish_draw(sc, cx, cy, s):
    sc.push(cx, cy, s)
    sc.path("M300 -40C380 -150 470 -200 560 -190C500 -120 480 -60 500 0C480 60 500 120 560 190C470 200 380 150 300 40Z", "body2", "tail")
    sc.path("M-120 -150C-20 -300 160 -290 220 -190C120 -170 20 -150 -20 -120Z", "body2", "fin")
    sc.path("M60 160C120 250 200 290 260 270C230 200 180 150 130 130Z", "body2", "fin")
    sc.path("M-420 0C-420 -130 -250 -190 -40 -190C190 -190 340 -100 380 0C340 100 190 190 -40 190C-250 190 -420 130 -420 0Z", "body", "bd")
    sc.path("M-340 40C-200 120 20 140 220 80C160 150 40 190 -40 190C-210 190 -340 130 -340 40Z", "body2", "bl", op=.8)
    for col in range(5):
        for row in range(3):
            x, y = -40 + col * 70, -90 + row * 64 + (col % 2) * 30
            sc.stroke("M%s %sQ%s %s %s %s" % (x, y, x + 20, y + 28, x, y + 56), 5, .28)
    sc.path("M-150 -160C-130 -60 -130 60 -150 160C-120 180 -90 170 -80 150C-100 50 -100 -50 -80 -150Z", "shade", op=.6)
    sc.ell(-290, -30, 36, 36, "eye")
    sc.circ(-280, -42, 12, "hl")
    sc.stroke("M-418 40Q-380 66 -340 56", 7, .8)
    sc.pop()


def fish_body(o=None):
    sc = Scene(1536, 1024)
    for bx, by, r in ((1180, 250, 22), (1230, 170, 14), (1130, 150, 10)):
        sc.circ(bx, by, r, "body2", op=.6, nostroke=False)
    fish_draw(sc, 690, 520, 1.4)
    return sc


def fish_bust(o=None):
    sc = Scene(1024, 1024)
    fish_draw(sc, 442, 520, 1.0)
    return sc


def blob_body(o=None):
    sc = Scene(1024, 1024)
    blob_figure(sc, 512, 600, 1.15)
    return sc


def blob_bust(o=None):
    sc = Scene(1024, 1024)
    blob_figure(sc, 512, 600, 1.2)
    return sc


def orb_body(o=None):
    sc = Scene(1024, 1024)
    orb_figure(sc, 512, 500, 1.2)
    return sc


def orb_bust(o=None):
    sc = Scene(1024, 1024)
    orb_figure(sc, 512, 500, 1.45)
    return sc


def drone_body(o=None):
    sc = Scene(1024, 1024)
    drone_figure(sc, 512, 520, 1.25)
    return sc


def drone_bust(o=None):
    sc = Scene(1024, 1024)
    drone_figure(sc, 512, 540, 1.5)
    return sc


def wisp_body(o=None):
    sc = Scene(1024, 1024)
    wisp_figure(sc, 512, 512, 1.2)
    return sc


def wisp_bust(o=None):
    sc = Scene(1024, 1024)
    wisp_figure(sc, 512, 512, 1.55)
    return sc


def glyph_body(o=None):
    sc = Scene(1024, 1024)
    glyph_figure(sc, 512, 512, 1.4)
    return sc


def glyph_bust(o=None):
    sc = Scene(1024, 1024)
    glyph_figure(sc, 512, 512, 1.8)
    return sc


# ----------------------------------------------------------------------------------------------
# entries: what the kit offers (morphology classes follow SPEC.md § 0.3)
# ----------------------------------------------------------------------------------------------
def E(id, cls, species, en, fr, bust, body, tags, **kw):
    return dict(id=id, cls=cls, species=species, label=dict(en=en, fr=fr), bust=bust, body=body, tags=tags, **kw)


def hb(**o):
    return lambda: human_bust(dict(o))


def hf(**o):
    return lambda: human_body(dict(o))


ENTRIES = [
    E("human-feminine-slim", "human", "human", "Feminine, slim, long hair", "Féminine, mince, cheveux longs",
      hb(build="slim", outfit="vneck", hair="long", presentation="feminine"), hf(build="slim", outfit="dress", hair="long", presentation="feminine"),
      ["human", "feminine", "slim", "long-hair", "adult"], presentation="feminine", build="slim", age=28),
    E("human-feminine-curvy", "human", "human", "Feminine, curvy, bob", "Féminine, ronde, carré court",
      hb(build="curvy", outfit="jacket", hair="bob", presentation="feminine"), hf(build="curvy", outfit="jacket-trousers", hair="bob", presentation="feminine"),
      ["human", "feminine", "curvy", "bob", "adult"], presentation="feminine", build="curvy", age=35),
    E("human-masculine-lean", "human", "human", "Masculine, lean, short hair", "Masculin, fin, cheveux courts",
      hb(build="lean", outfit="tee", hair="short", presentation="masculine"), hf(build="lean", outfit="tee-trousers", hair="short", presentation="masculine"),
      ["human", "masculine", "lean", "short-hair", "adult"], presentation="masculine", build="lean", age=30),
    E("human-masculine-broad", "human", "human", "Masculine, broad, beard", "Masculin, large, barbe",
      hb(build="broad", outfit="jacket", hair="buzz", beard=True, presentation="masculine"), hf(build="broad", outfit="jacket-trousers", hair="buzz", beard=True, presentation="masculine"),
      ["human", "masculine", "broad", "beard", "adult"], presentation="masculine", build="broad", age=42),
    E("human-androgynous-slim", "human", "human", "Androgynous, slim, curls", "Androgyne, mince, boucles",
      hb(build="slim", outfit="turtle", hair="curly", presentation="androgynous"), hf(build="slim", outfit="tee-trousers", hair="curly", presentation="androgynous", sleeves="long"),
      ["human", "androgynous", "slim", "curly-hair", "adult"], presentation="androgynous", build="slim", age=26),
    E("human-elder", "human", "human", "Elder, silver bun", "Aînée, chignon argenté",
      hb(build="average", outfit="vneck", hair="bun", haircol="hair2", presentation="feminine", elder=True), hf(build="average", outfit="robe", hair="bun", haircol="hair2", presentation="feminine", elder=True),
      ["human", "elder", "silver-hair", "adult"], presentation="feminine", build="average", age=72),
    E("humanoid-elf", "humanoid", "elf (fictional)", "Elf, long ears, tunic", "Elfe, longues oreilles, tunique",
      hb(kind="elf", build="slim", outfit="robe", hair="long", haircol="hair2", presentation="androgynous"), hf(kind="elf", build="slim", outfit="robe", hair="long", haircol="hair2", presentation="androgynous"),
      ["humanoid", "elf", "fantasy", "adult"], presentation="androgynous", build="slim", age=120),
    E("humanoid-alien", "humanoid", "alien (fictional)", "Alien, big eyes, jumpsuit", "Extraterrestre, grands yeux, combinaison",
      hb(kind="alien", build="slim", outfit="suit", hair="none", skin="body", neckskin="body"), hf(kind="alien", build="slim", outfit="suit", hair="none", skin="body", hand="body", sleeves="long"),
      ["humanoid", "alien", "science-fiction", "adult"], presentation="neutral", build="slim", age=40),
    E("humanoid-android", "humanoid", "android (fictional)", "Android, panel lines", "Androïde, lignes de panneaux",
      hb(kind="android", build="lean", outfit="suit", hair="none", skin="body", neckskin="body"), hf(kind="android", build="lean", outfit="suit", hair="none", skin="body", hand="body2", sleeves="long"),
      ["humanoid", "android", "science-fiction", "adult"], presentation="neutral", build="lean", age=30),
    E("animal-feline", "anthropomorphic-animal", "cat-like (fictional)", "Feline person, hoodie", "Personne féline, sweat à capuche",
      hb(kind="cat", build="average", outfit="hoodie", hair="none", skin="body", neckskin="body"), hf(kind="cat", build="average", outfit="tee-trousers", hair="none", skin="body", hand="body", tail=tail_cat, sleeves="long"),
      ["anthropomorphic-animal", "feline", "adult"], presentation="neutral", build="average", age=28),
    E("animal-canine", "anthropomorphic-animal", "fox-like (fictional)", "Canine person, hoodie", "Personne canine, sweat à capuche",
      hb(kind="fox", build="lean", outfit="hoodie", hair="none", skin="body", neckskin="body"), hf(kind="fox", build="lean", outfit="jacket-trousers", hair="none", skin="body", hand="body", tail=tail_fox),
      ["anthropomorphic-animal", "canine", "adult"], presentation="neutral", build="lean", age=32),
    E("quadruped-dog", "quadruped", "dog-like", "Dog, collar", "Chien, collier", dog_bust, dog_body, ["quadruped", "dog", "companion"], body_size=(1536, 1024)),
    E("quadruped-horse", "quadruped", "horse-like", "Horse, scarf", "Cheval, foulard", horse_bust, horse_body, ["quadruped", "horse", "companion"], body_size=(1536, 1024)),
    E("avian-owl", "avian", "owl-like", "Owl on a branch", "Chouette sur une branche", owl_bust, owl_body, ["avian", "owl", "companion"], body_size=(1024, 1536)),
    E("aquatic-fish", "aquatic", "fish-like", "Fish", "Poisson", fish_bust, fish_body, ["aquatic", "fish", "companion"], body_size=(1536, 1024), head_angle="left"),
    E("mechanical-robot", "mechanical", "robot", "Robot, visor", "Robot, visière", robot_bust, robot_body, ["mechanical", "robot", "science-fiction"]),
    E("mechanical-drone", "mechanical", "drone", "Hovering drone", "Drone en vol stationnaire", drone_bust, drone_body, ["mechanical", "drone", "science-fiction"]),
    E("amorphous-blob", "amorphous", "gel creature", "Friendly blob", "Gelée sympathique", blob_bust, blob_body, ["amorphous", "blob", "creature"]),
    E("other-agent-orb", "other", "software agent", "Agent, orb with rings", "Agent, orbe à anneaux", orb_bust, orb_body, ["other", "agent", "abstract"]),
    E("other-agent-constellation", "other", "software agent", "Agent, constellation", "Agent, constellation", wisp_bust, wisp_body, ["other", "agent", "abstract"]),
    E("other-agent-glyph", "other", "software agent", "Agent, hex glyph", "Agent, glyphe hexagonal", glyph_bust, glyph_body, ["other", "agent", "abstract"]),
]
for e in ENTRIES:
    e.setdefault("body_size", (1024, 2048) if e["cls"] in ("human", "humanoid", "anthropomorphic-animal") or e["id"] == "mechanical-robot" else (1024, 1024))
    e.setdefault("presentation", "neutral")
    e.setdefault("build", None)
    e.setdefault("age", None)
    e.setdefault("head_angle", "front")

VIEWS = {
    "head": dict(kind="face", subject="head", framing="bust", file="head", label={"en": "front, head and shoulders", "fr": "face, tête et épaules"}),
    "body": dict(kind="body", subject="body", framing="full", file="body", label={"en": "full body", "fr": "corps entier"}),
}


def build_portrait(entry, view, style, pal):
    sc = entry["bust" if view == "head" else "body"]()
    if view == "body" and (sc.w, sc.h) != tuple(entry["body_size"]):
        entry["body_size"] = (sc.w, sc.h)
    ident = "portrait.%s.%s.%s.%s" % (entry["id"], view, style, pal)
    title = "%s — %s (%s, %s)" % (entry["label"]["en"], VIEWS[view]["label"]["en"], STYLES[style]["label"]["en"], pal)
    desc = "Generic placeholder illustration, %s morphology, %s. CC0, generated by code, no real person." % (entry["cls"], entry["label"]["en"])
    return render(sc, style, pal, backdrop=(view == "head"), title=title, desc=desc, ident=ident), sc.w, sc.h


# ----------------------------------------------------------------------------------------------
# environments (16:9, 1600 x 900)
# ----------------------------------------------------------------------------------------------
W_, H_ = 1600, 900


def lg(i, a, b, x2=0, y2=1):
    return '<linearGradient id="%s" x1="0" y1="0" x2="%s" y2="%s"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>' % (i, x2, y2, a, b)


def lg3(i, stops, x2=0, y2=1):
    return '<linearGradient id="%s" x1="0" y1="0" x2="%s" y2="%s">%s</linearGradient>' % (
        i, x2, y2, "".join('<stop offset="%s" stop-color="%s"/>' % (o, c) for o, c in stops))


def rg(i, inner, outer, cx=.5, cy=.5, r=.5, op_out=0):
    return '<radialGradient id="%s" cx="%s" cy="%s" r="%s"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s" stop-opacity="%s"/></radialGradient>' % (i, cx, cy, r, inner, outer, op_out)


def env_studio():
    return ("<defs>" + lg("w", "#e9edf2", "#c4ccd6") + lg("f", "#aab3c0", "#7f8999") + rg("l", "#ffffff", "#ffffff", .5, .35, .55) + "</defs>"
            '<rect width="1600" height="900" fill="url(#w)"/><rect y="620" width="1600" height="280" fill="url(#f)"/>'
            '<ellipse cx="800" cy="640" rx="760" ry="60" fill="#ffffff" opacity=".25"/><rect width="1600" height="900" fill="url(#l)" opacity=".75"/>'
            '<ellipse cx="800" cy="760" rx="300" ry="34" fill="#1d2430" opacity=".14"/>')


def env_office():
    s = "<defs>" + lg("sky", "#bfe0f5", "#eaf5fb") + lg("fl", "#c9b79c", "#a8957a") + "</defs>"
    s += '<rect width="1600" height="900" fill="#e9e4dc"/><rect x="120" y="90" width="1360" height="520" fill="url(#sky)"/>'
    rnd = random.Random(11)
    x = 120
    while x < 1480:
        w = rnd.randint(60, 130)
        h = rnd.randint(120, 330)
        s += '<rect x="%d" y="%d" width="%d" height="%d" fill="#8fa9bd" opacity="%s"/>' % (x, 610 - h, min(w, 1480 - x), h, "%.2f" % rnd.uniform(.45, .8))
        x += w + rnd.randint(0, 12)
    s += '<rect x="120" y="90" width="1360" height="520" fill="none" stroke="#f6f3ee" stroke-width="22"/><path d="M800 90V610M460 90V610M1140 90V610" stroke="#f6f3ee" stroke-width="12"/>'
    s += '<rect y="610" width="1600" height="290" fill="url(#fl)"/><rect y="600" width="1600" height="22" fill="#d9d2c6"/>'
    s += '<rect x="260" y="640" width="1080" height="34" rx="10" fill="#7b5e44"/><rect x="300" y="674" width="22" height="226" fill="#5d452f"/><rect x="1278" y="674" width="22" height="226" fill="#5d452f"/>'
    s += '<rect x="1020" y="560" width="200" height="82" rx="6" fill="#2d3745"/><rect x="1030" y="570" width="180" height="58" fill="#7fb4d6"/><rect x="1100" y="640" width="40" height="10" fill="#2d3745"/>'
    s += '<path d="M1380 640 q-40 -90 -10 -150 q30 50 22 150Z M1392 640 q40 -80 70 -120 q-20 80 -50 120Z" fill="#4f8a5b"/><rect x="1362" y="630" width="64" height="70" rx="8" fill="#c1553b"/>'
    return s


def env_forest():
    s = "<defs>" + lg3("sky", [(0, "#f6efc9"), (.5, "#cfe8c4"), (1, "#8fc29a")]) + rg("sun", "#fffbe0", "#fffbe0", .72, .22, .35) + "</defs>"
    s += '<rect width="1600" height="900" fill="url(#sky)"/><rect width="1600" height="900" fill="url(#sun)" opacity=".8"/>'
    rnd = random.Random(23)
    for layer, (col, base, hmin, hmax, op) in enumerate((("#7fb288", 640, 220, 380, .55), ("#4f8f62", 720, 260, 460, .8), ("#2f6a47", 820, 300, 560, 1))):
        x = -40
        while x < 1640:
            h = rnd.randint(hmin, hmax)
            w = rnd.randint(70, 120)
            s += '<path d="M%d %d L%d %d L%d %d Z" fill="%s" opacity="%s"/>' % (x, base, x + w // 2, base - h, x + w, base, col, op)
            s += '<path d="M%d %d L%d %d L%d %d Z" fill="%s" opacity="%s"/>' % (x + 8, base - h * .42, x + w // 2, base - h * 1.05, x + w - 8, base - h * .42, col, op)
            x += int(w * rnd.uniform(.55, .85))
    s += '<rect y="800" width="1600" height="100" fill="#2a5a3c"/><path d="M0 830Q400 790 800 836T1600 820V900H0Z" fill="#3f7a50"/>'
    for i in range(5):
        x = 1050 + i * 70
        s += '<path d="M%d 0 L%d 900 L%d 900 L%d 0Z" fill="#fffbe0" opacity=".07"/>' % (x, x - 300, x - 240, x + 40)
    return s


def env_city_night():
    s = "<defs>" + lg3("sky", [(0, "#0d1330"), (.6, "#2a2a63"), (1, "#7a4a8a")]) + lg("st", "#1a1f3d", "#0c0f22") + "</defs>"
    s += '<rect width="1600" height="900" fill="url(#sky)"/>'
    rnd = random.Random(5)
    for _ in range(70):
        s += '<circle cx="%d" cy="%d" r="%s" fill="#fff" opacity="%s"/>' % (rnd.randint(0, 1600), rnd.randint(0, 380), rnd.choice((1, 1.5, 2)), "%.2f" % rnd.uniform(.3, .9))
    s += '<circle cx="1230" cy="150" r="58" fill="#f6f1d8"/><circle cx="1252" cy="136" r="52" fill="#2a2a63" opacity=".0"/>'
    for layer, (col, base, hmin, hmax) in enumerate((("#1c2147", 700, 160, 380), ("#11142f", 740, 200, 520))):
        x = -20
        while x < 1620:
            w = rnd.randint(70, 150)
            h = rnd.randint(hmin, hmax)
            s += '<rect x="%d" y="%d" width="%d" height="%d" fill="%s"/>' % (x, base - h, w, h + 200, col)
            if layer:
                for wy in range(base - h + 24, base - 10, 34):
                    for wx in range(x + 14, x + w - 16, 26):
                        if rnd.random() < .42:
                            s += '<rect x="%d" y="%d" width="12" height="16" fill="%s" opacity=".9"/>' % (wx, wy, rnd.choice(("#ffd36b", "#ffe9a8", "#8fd3ff")))
            x += w + rnd.randint(0, 10)
    s += '<rect y="730" width="1600" height="170" fill="url(#st)"/>'
    for i in range(9):
        x = 100 + i * 190
        s += '<rect x="%d" y="560" width="6" height="190" fill="#0a0c1c"/><circle cx="%d" cy="556" r="16" fill="#ffd36b"/><ellipse cx="%d" cy="790" rx="70" ry="10" fill="#ffd36b" opacity=".18"/>' % (x, x + 3, x + 3)
    s += '<path d="M0 760H1600" stroke="#7a4a8a" stroke-width="3" opacity=".6"/>'
    return s


def env_cosy():
    s = "<defs>" + lg("w", "#f0d9b8", "#e0bf92") + rg("lamp", "#fff0b8", "#fff0b8", .2, .38, .38) + "</defs>"
    s += '<rect width="1600" height="900" fill="url(#w)"/><rect y="690" width="1600" height="210" fill="#8a5a3c"/><rect y="680" width="1600" height="16" fill="#6c4329"/>'
    s += '<rect x="1060" y="110" width="360" height="330" rx="6" fill="#bfe0f2"/><path d="M1240 110V440M1060 275H1420" stroke="#f6ead8" stroke-width="12"/><rect x="1060" y="110" width="360" height="330" fill="none" stroke="#f6ead8" stroke-width="18"/>'
    s += '<rect x="90" y="130" width="460" height="560" fill="#6c4329"/>'
    rnd = random.Random(3)
    for r in range(4):
        y = 150 + r * 135
        s += '<rect x="108" y="%d" width="424" height="12" fill="#523219"/>' % (y + 112)
        x = 112
        while x < 520:
            w = rnd.randint(18, 40)
            h = rnd.randint(70, 108)
            s += '<rect x="%d" y="%d" width="%d" height="%d" fill="%s"/>' % (x, y + 112 - h, w, h, rnd.choice(("#c1553b", "#2f6fa3", "#e0a23c", "#5d7a3a", "#7b4088", "#e6dcc8")))
            x += w + 3
    s += '<ellipse cx="300" cy="840" rx="520" ry="46" fill="#a7442f" opacity=".9"/><ellipse cx="300" cy="840" rx="380" ry="30" fill="#c1553b"/>'
    s += '<rect x="690" y="520" width="14" height="170" fill="#4a3322"/><path d="M640 520 L760 520 L732 430 L668 430Z" fill="#f2d089"/><rect width="1600" height="900" fill="url(#lamp)" opacity=".0"/>'
    s += '<circle cx="697" cy="480" r="260" fill="#fff0b8" opacity=".16"/>'
    s += '<rect x="880" y="560" width="520" height="130" rx="40" fill="#3b5f7a"/><rect x="900" y="500" width="480" height="110" rx="40" fill="#4a7592"/>'
    return s


def env_scifi():
    s = "<defs>" + lg("fl", "#202c44", "#0c1220") + rg("g", "#6fe3ff", "#6fe3ff", .5, .46, .3) + "</defs>"
    s += '<rect width="1600" height="900" fill="#0c1220"/>'
    vx, vy = 800, 430
    s += '<path d="M0 0L%d %dL%d %dL1600 0Z" fill="#17213a"/><path d="M0 900L%d %dL%d %dL1600 900Z" fill="url(#fl)"/>' % (vx - 150, vy - 90, vx + 150, vy - 90, vx - 150, vy + 90, vx + 150, vy + 90)
    s += '<path d="M0 0L%d %dL%d %dL0 900Z" fill="#1d2b4a"/><path d="M1600 0L%d %dL%d %dL1600 900Z" fill="#1d2b4a"/>' % (vx - 150, vy - 90, vx - 150, vy + 90, vx + 150, vy - 90, vx + 150, vy + 90)
    s += '<rect x="%d" y="%d" width="300" height="180" fill="#0a0f1c"/><rect width="1600" height="900" fill="url(#g)" opacity=".35"/>' % (vx - 150, vy - 90)
    for k in range(1, 8):
        t = k / 8
        t2 = t ** 1.6
        x = vx - 150 - (vx - 150) * (1 - t2)
        s += '<path d="M%s %sL%s %s" stroke="#6fe3ff" stroke-width="%s" opacity="%s"/>' % (n(x), n(vy - 90 - (vy - 90) * (1 - t2)), n(x), n(vy + 90 + (900 - vy - 90) * (1 - t2)), n(2 + 6 * (1 - t2)), n(.25 + .5 * t2))
        x2 = vx + 150 + (1600 - vx - 150) * (1 - t2)
        s += '<path d="M%s %sL%s %s" stroke="#6fe3ff" stroke-width="%s" opacity="%s"/>' % (n(x2), n(vy - 90 - (vy - 90) * (1 - t2)), n(x2), n(vy + 90 + (900 - vy - 90) * (1 - t2)), n(2 + 6 * (1 - t2)), n(.25 + .5 * t2))
    s += '<path d="M%d %dL%d 0M%d %dL1600 0" stroke="#ff9d3c" stroke-width="10" opacity=".85"/>' % (vx - 150, vy - 90, 0, vx + 150, vy - 90)
    s += '<path d="M%d %dL0 900M%d %dL1600 900" stroke="#6fe3ff" stroke-width="6" opacity=".6"/>' % (vx - 150, vy + 90, vx + 150, vy + 90)
    s += '<path d="M560 900L700 520M1040 900L900 520" stroke="#6fe3ff" stroke-width="4" opacity=".35" stroke-dasharray="40 30"/>'
    return s


def env_beach():
    s = "<defs>" + lg3("sky", [(0, "#ffb27a"), (.35, "#ffd9a0"), (.62, "#bfe3f0")]) + lg("sea", "#4fb3c9", "#1f7f99") + lg("sand", "#f2dcae", "#e2c58a") + rg("sun", "#fff6d0", "#fff6d0", .5, .5, .5) + "</defs>"
    s += '<rect width="1600" height="900" fill="url(#sky)"/><circle cx="1100" cy="400" r="190" fill="url(#sun)" opacity=".7"/><circle cx="1100" cy="400" r="62" fill="#fff6d0"/>'
    s += '<path d="M0 450Q200 440 400 452T800 450T1200 452T1600 448V620H0Z" fill="url(#sea)"/>'
    for i, y in enumerate((470, 500, 534, 574)):
        s += '<path d="M%d %dQ%d %d %d %d" stroke="#ffffff" stroke-width="%d" fill="none" opacity="%s"/>' % (80 + i * 90, y, 400 + i * 60, y - 12, 760 + i * 70, y, 3 + i, n(.25 + i * .08))
    s += '<path d="M1100 458L1040 458L1100 490L1160 458Z" fill="#fff6d0" opacity=".5"/>'
    s += '<path d="M0 620Q300 580 700 610T1600 590V900H0Z" fill="url(#sand)"/><path d="M0 640Q300 600 700 630T1600 612" stroke="#ffffff" stroke-width="10" fill="none" opacity=".6"/>'
    s += '<path d="M180 900C190 700 240 560 300 470" stroke="#6b4b2a" stroke-width="22" fill="none" stroke-linecap="round"/>'
    for a, b in ((-150, -40), (-120, -110), (-60, -150), (60, -140), (130, -90), (150, -20)):
        s += '<path d="M300 470Q%d %d %d %d" stroke="#3f8a4f" stroke-width="16" fill="none" stroke-linecap="round"/>' % (300 + a * .5, 470 + b - 40, 300 + a * 1.6, 470 + b * .35 + 70)
    s += '<ellipse cx="1280" cy="800" rx="150" ry="22" fill="#c9a96a" opacity=".5"/>'
    return s


def env_abstract():
    s = "<defs>" + lg3("bg", [(0, "#2b1d5a"), (.55, "#5b3fa0"), (1, "#e07a9a")], 1, 1) + rg("a", "#ffd37a", "#ffd37a", .5, .5, .5) + rg("b", "#6fe3ff", "#6fe3ff", .5, .5, .5) + rg("c", "#ffffff", "#ffffff", .5, .5, .5) + "</defs>"
    s += '<rect width="1600" height="900" fill="url(#bg)"/>'
    s += '<circle cx="300" cy="650" r="420" fill="url(#a)" opacity=".55"/><circle cx="1280" cy="240" r="480" fill="url(#b)" opacity=".4"/><circle cx="820" cy="480" r="300" fill="url(#c)" opacity=".18"/>'
    rnd = random.Random(2)
    for _ in range(26):
        s += '<circle cx="%d" cy="%d" r="%d" fill="#fff" opacity="%s"/>' % (rnd.randint(0, 1600), rnd.randint(0, 900), rnd.randint(3, 14), "%.2f" % rnd.uniform(.08, .3))
    s += '<path d="M0 700Q400 560 800 660T1600 600V900H0Z" fill="#1c1240" opacity=".35"/>'
    return s


def env_mountain():
    s = "<defs>" + lg3("sky", [(0, "#ffd0a8"), (.45, "#ffe9c8"), (.75, "#cfe5ee")]) + lg("lake", "#9fc7d6", "#5e93ab") + "</defs>"
    s += '<rect width="1600" height="900" fill="url(#sky)"/><circle cx="420" cy="300" r="70" fill="#fff4d6"/>'
    s += '<path d="M0 560L220 340L360 460L560 250L760 470L940 330L1180 540L1380 380L1600 520V620H0Z" fill="#9aa9c4"/>'
    s += '<path d="M560 250L610 330L560 306L520 340Z M220 340L262 396L222 380L190 410Z M1380 380L1420 430L1380 418L1346 444Z" fill="#f4f7fb"/>'
    s += '<path d="M0 620L180 500L380 600L620 470L860 610L1100 500L1320 620L1600 520V680H0Z" fill="#5f7ca0"/>'
    s += '<rect y="620" width="1600" height="280" fill="url(#lake)"/><path d="M0 700H1600" stroke="#ffffff" stroke-width="2" opacity=".35"/>'
    for i, y in enumerate((650, 690, 740, 800)):
        s += '<path d="M%d %dH%d" stroke="#ffffff" stroke-width="%d" opacity=".3" stroke-linecap="round"/>' % (300 + i * 80, y, 700 + i * 140, 3 + i)
    s += '<path d="M0 820Q300 760 600 820T1200 800T1600 830V900H0Z" fill="#35553f"/>'
    for x in (80, 190, 1380, 1480, 1540):
        s += '<path d="M%d 830L%d 640L%d 830Z" fill="#274433"/>' % (x - 60, x, x + 60)
    return s


def env_cafe():
    s = "<defs>" + lg("w", "#e6d2b4", "#cfae82") + "</defs>"
    s += '<rect width="1600" height="900" fill="url(#w)"/><rect y="660" width="1600" height="240" fill="#6a4630"/>'
    s += '<rect x="80" y="120" width="620" height="480" fill="#bfe0f2"/><path d="M390 120V600M80 360H700" stroke="#f3e6d2" stroke-width="12"/><rect x="80" y="120" width="620" height="480" fill="none" stroke="#f3e6d2" stroke-width="20"/>'
    s += '<path d="M80 600L180 470L260 520L340 430L440 560L540 460L700 600Z" fill="#7f9db0" opacity=".6"/>'
    s += '<rect x="820" y="470" width="700" height="190" rx="14" fill="#3b2a1d"/><rect x="820" y="450" width="700" height="34" rx="10" fill="#a9754d"/>'
    for i in range(6):
        x = 900 + i * 100
        s += '<rect x="%d" y="400" width="46" height="50" rx="8" fill="%s"/>' % (x, ("#f3e6d2", "#c1553b", "#e0a23c")[i % 3])
    for i in range(4):
        x = 880 + i * 200
        s += '<path d="M%d 80V230" stroke="#3b2a1d" stroke-width="5"/><path d="M%d 230L%d 230L%d 290L%d 290Z" fill="#e0a23c"/><circle cx="%d" cy="300" r="90" fill="#ffe7a8" opacity=".18"/>' % (x, x - 40, x + 40, x + 26, x - 26, x)
    s += '<rect x="120" y="700" width="260" height="14" rx="6" fill="#a9754d"/><rect x="236" y="714" width="28" height="186" fill="#3b2a1d"/>'
    s += '<rect x="900" y="150" width="520" height="150" rx="6" fill="#2d3a33"/><path d="M940 190H1200M940 232H1340M940 270H1100" stroke="#f3e6d2" stroke-width="8" stroke-linecap="round" opacity=".8"/>'
    return s


ENVS = [
    ("studio", "Photo studio", "Studio photo", env_studio, ["studio", "neutral", "indoor", "light"]),
    ("office", "Office with a view", "Bureau avec vue", env_office, ["office", "work", "indoor", "daylight"]),
    ("forest", "Forest light", "Forêt, lumière du matin", env_forest, ["forest", "nature", "outdoor", "daylight"]),
    ("city-night", "City at night", "Ville la nuit", env_city_night, ["city", "night", "outdoor", "urban"]),
    ("cosy-living-room", "Cosy living room", "Salon chaleureux", env_cosy, ["interior", "home", "indoor", "warm"]),
    ("scifi-corridor", "Sci-fi corridor", "Couloir de vaisseau", env_scifi, ["science-fiction", "corridor", "indoor", "night"]),
    ("beach-sunset", "Beach at sunset", "Plage au coucher du soleil", env_beach, ["beach", "sunset", "outdoor", "nature"]),
    ("abstract-aurora", "Abstract aurora", "Abstrait, aurore", env_abstract, ["abstract", "gradient", "neutral"]),
    ("mountain-lake", "Mountain lake at dawn", "Lac de montagne à l'aube", env_mountain, ["mountain", "lake", "outdoor", "dawn", "nature"]),
    ("cafe", "Café", "Café", env_cafe, ["cafe", "indoor", "warm", "urban"]),
]


def build_env(env):
    id_, en, fr, fn, tags = env
    ident = "environment.%s" % id_
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" role="img" aria-labelledby="t d">\n'
            '<title id="t">%s</title><desc id="d">Generic placeholder backdrop, 16:9. CC0, generated by code.</desc>\n'
            '<metadata>CC0 1.0 Universal — public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/). Generated by code (cof-placeholder-kit %s); original, no real person. id=%s</metadata>\n%s\n</svg>\n'
            % (W_, H_, W_, H_, esc(en), KIT_VERSION, ident, fn()))


# ----------------------------------------------------------------------------------------------
# voices (descriptions only: no audio is shipped, no TTS runs offline)
# ----------------------------------------------------------------------------------------------
def V(id, en, fr, gender, age, pitch, hz, rate, loud, timbre, expr, register, emotions, tags):
    return {
        "id": id,
        "label": {"en": en, "fr": fr},
        "kit": {"kind": "described", "rendered": False,
                "note": {"en": "Description only: no audio file is shipped. Render it with your own TTS from `sample_text`, then add the audio as a voice sample.",
                         "fr": "Description seule : aucun fichier audio n'est fourni. Rendez-la avec votre propre synthèse vocale à partir de `sample_text`, puis ajoutez l'audio comme échantillon de voix."},
                "sample_text": {"en": "Hello, nice to meet you. Take your time: I'm listening.", "fr": "Bonjour, ravi de vous rencontrer. Prenez votre temps : je vous écoute."},
                "tags": tags, "license": LICENSE["spdx"]},
        "canonical": {"gender_presentation": gender, "age_perceived": age, "accent": "",
                      "pitch": {"range": pitch, "f0_median_hz": hz}, "rate": rate, "loudness": loud, "timbre": timbre, "expressivity": expr},
        "speech_style": {"register": register, "fillers": [], "laugh": "", "pauses": "short"},
        "emotion_range": emotions,
        "samples": [],
    }


VOICES = [
    V("calm-low-masculine", "Calm, low, masculine (40s)", "Calme, grave, masculine (40 ans)", "masculine", "40s", "low", 110, "medium", "medium", ["warm", "round", "steady"], "moderate", "neutral", ["neutral", "joy", "tenderness"], ["adult", "masculine", "calm"]),
    V("bright-mid-feminine", "Bright, medium, feminine (30s)", "Claire, médium, féminine (30 ans)", "feminine", "30s", "medium", 205, "medium-fast", "medium", ["clear", "bright", "smooth"], "expressive", "neutral", ["neutral", "joy", "surprise"], ["adult", "feminine", "bright"]),
    V("soft-androgynous", "Soft, androgynous (20s)", "Douce, androgyne (20 ans)", "androgynous", "20s", "medium", 160, "slow-medium", "soft", ["breathy", "soft", "light"], "moderate", "neutral", ["neutral", "tenderness", "sadness"], ["adult", "androgynous", "soft"]),
    V("warm-elder-feminine", "Warm elder, feminine (70s)", "Aînée chaleureuse, féminine (70 ans)", "feminine", "elderly", "medium", 175, "slow", "soft", ["warm", "husky", "gentle"], "expressive", "neutral", ["neutral", "tenderness", "joy"], ["adult", "elder", "feminine", "warm"]),
    V("gravel-elder-masculine", "Gravelly elder, masculine (70s)", "Aîné rocailleux, masculin (70 ans)", "masculine", "elderly", "very-low", 95, "slow", "medium", ["gravelly", "deep", "dry"], "moderate", "neutral", ["neutral", "anger", "joy"], ["adult", "elder", "masculine", "gravel"]),
    V("neutral-synthetic", "Neutral synthetic (robot)", "Synthétique neutre (robot)", "nonhuman", "ageless", "medium", 140, "medium", "medium", ["metallic", "even", "clean"], "flat", "neutral", ["neutral"], ["mechanical", "robot", "nonhuman"]),
    V("airy-spirit", "Airy, ethereal (spirit, agent)", "Aérienne, éthérée (esprit, agent)", "nonhuman", "ageless", "high", 330, "slow-medium", "soft", ["airy", "shimmering", "layered"], "theatrical", "neutral", ["neutral", "tenderness", "surprise"], ["other", "agent", "nonhuman"]),
    V("growl-creature", "Low growl, creature", "Grondement grave, créature", "nonhuman", "ageless", "very-low", 70, "slow", "loud", ["growly", "rumbling", "rough"], "theatrical", "neutral", ["neutral", "anger", "joy"], ["quadruped", "creature", "nonhuman"]),
]


# ----------------------------------------------------------------------------------------------
# files, index, preview
# ----------------------------------------------------------------------------------------------
def sha(b):
    return hashlib.sha256(b).hexdigest()


def write(path, data):
    full = os.path.join(HERE, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    mode = "wb" if isinstance(data, bytes) else "w"
    with open(full, mode, **({} if mode == "wb" else {"encoding": "utf-8", "newline": "\n"})) as f:
        f.write(data)


WEBP_SIZES = {"head": (512, 512), "env": (1280, 720)}


def webp_size(w, h):
    s = 512 / max(w, h) if w != 1600 else 1280 / 1600
    return round(w * s), round(h * s)


def file_info(rel, w=None, h=None, media="image/svg+xml"):
    full = os.path.join(HERE, rel)
    with open(full, "rb") as f:
        b = f.read()
    d = {"path": rel, "mediaType": media, "bytes": len(b), "sha256": sha(b)}
    if w:
        d["width"], d["height"] = w, h
    return d


def webp_dims(rel):
    with open(os.path.join(HERE, rel), "rb") as f:
        b = f.read(40)
    if b[12:16] == b"VP8X":
        return 1 + int.from_bytes(b[24:27], "little"), 1 + int.from_bytes(b[27:30], "little")
    if b[12:16] == b"VP8L":
        v = int.from_bytes(b[21:25], "little")
        return (v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1
    if b[12:16] == b"VP8 ":
        return int.from_bytes(b[26:28], "little") & 0x3FFF, int.from_bytes(b[28:30], "little") & 0x3FFF
    return None, None


RENDER_STYLE_PAL = "slate"          # WebP renders: every entry and style in the first palette only (keeps the kit small)
RENDER_PALETTES = ("slate",)


def generate(render_webp=False):
    items = []
    todo_webp = []
    for e in ENTRIES:
        for view in ("head", "body"):
            for style in STYLES:
                for pal in PALETTES:
                    svg, w, h = build_portrait(e, view, style, pal)
                    rel = "portraits/%s/%s.%s.%s.svg" % (e["id"], view, style, pal)
                    write(rel, svg)
                    files = [rel]
                    if pal in RENDER_PALETTES:
                        wr = "portraits/%s/%s.%s.%s.webp" % (e["id"], view, style, pal)
                        todo_webp.append((rel, wr, w, h))
                        files.append(wr)
                    items.append(dict(entry=e, view=view, style=style, pal=pal, w=w, h=h, files=files))
    env_items = []
    for env in ENVS:
        rel = "environments/%s.svg" % env[0]
        write(rel, build_env(env))
        wr = "environments/%s.webp" % env[0]
        todo_webp.append((rel, wr, W_, H_))
        env_items.append((env, rel, wr))
    if render_webp:
        render_all(todo_webp)
    # voices
    write("voices.json", json.dumps({
        "kit": "cof-placeholder-kit", "version": KIT_VERSION, "license": LICENSE["spdx"],
        "description": {"en": "Generic voice profiles in COF's voice-profile shape (spec/schemas/voice-profile.schema.json). Descriptions to be rendered by the user's own TTS: no audio is shipped.",
                        "fr": "Profils de voix génériques, dans la forme du profil de voix COF (spec/schemas/voice-profile.schema.json). Descriptions à faire rendre par la synthèse vocale de l'utilisateur : aucun audio n'est fourni."},
        "rendered": False, "voices": VOICES}, indent=2, ensure_ascii=False) + "\n")
    # index
    out_items = []
    missing_webp = 0
    for it in items:
        e = it["entry"]
        v = VIEWS[it["view"]]
        files = []
        svg_rel = it["files"][0]
        files.append(file_info(svg_rel, it["w"], it["h"]))
        for wr in it["files"][1:]:
            if os.path.exists(os.path.join(HERE, wr)):
                wd, ht = webp_dims(wr)
                files.append(file_info(wr, wd, ht, "image/webp"))
            else:
                missing_webp += 1
        ident = "portrait.%s.%s.%s.%s" % (e["id"], it["view"], it["style"], it["pal"])
        tags = sorted(set(e["tags"] + [it["style"], it["pal"], PALETTES[it["pal"]]["skin_tone"] + "-tone" if e["cls"] in ("human", "humanoid", "anthropomorphic-animal") else "no-skin-tone",
                                       "placeholder", "kit", "full-body" if it["view"] == "body" else "head-and-shoulders",
                                       "transparent" if it["view"] == "body" else "backdrop"]))
        out_items.append({
            "id": ident, "category": "appearance", "kind": v["kind"], "label": {l: "%s — %s" % (e["label"][l], v["label"][l]) for l in ("en", "fr")},
            "view": {"subject": v["subject"], "angle": e["head_angle"] if it["view"] == "head" else "front", "framing": v["framing"]},
            "morphology": {"class": e["cls"], "species": e["species"], "presentation": e["presentation"], "build": e["build"]},
            "entry": e["id"], "age_apparent": e["age"],
            "style": {"kit": it["style"], "cof": STYLES[it["style"]]["cof"]}, "palette": it["pal"], "transparent_background": it["view"] == "body",
            "tags": tags, "files": files, "license": LICENSE["spdx"], "provenance": PROVENANCE})
    for env, rel, wr in env_items:
        files = [file_info(rel, W_, H_)]
        if os.path.exists(os.path.join(HERE, wr)):
            wd, ht = webp_dims(wr)
            files.append(file_info(wr, wd, ht, "image/webp"))
        else:
            missing_webp += 1
        out_items.append({
            "id": "environment." + env[0], "category": "appearance", "kind": "environment", "use": "background",
            "label": {"en": env[1], "fr": env[2]}, "view": None, "morphology": None, "style": {"kit": "flat", "cof": "cartoon"},
            "palette": None, "aspect": "16:9", "tags": sorted(set(env[4] + ["placeholder", "kit", "environment"])), "files": files,
            "license": LICENSE["spdx"], "provenance": PROVENANCE})
    entries = [{"id": e["id"], "label": e["label"], "morphology": {"class": e["cls"], "species": e["species"], "presentation": e["presentation"], "build": e["build"]},
                "tags": e["tags"], "age_apparent": e["age"]} for e in ENTRIES]
    index = {
        "kit": "cof-placeholder-kit", "version": KIT_VERSION, "date": KIT_DATE,
        "description": {"en": "Placeholder media kit for COF 1.2.3: generic portraits by morphology and style, backdrops, voice descriptions. Lets a character be complete without any image API.",
                        "fr": "Kit de médias types pour COF 1.2.3 : portraits génériques par morphologie et style, décors, descriptions de voix. Permet un personnage complet sans clé d'API image."},
        "license": LICENSE, "provenance": PROVENANCE,
        "morphology_vocabulary": "SPEC.md § 0.3 (morphology.class)",
        "styles": {k: {"cof": v["cof"], "label": v["label"]} for k, v in STYLES.items()},
        "palettes": {k: {"label": v["label"], "skin_tone": v["skin_tone"], "colors": {c: v[c] for c in ("bg1", "bg2", "skin", "hair", "cloth", "cloth2", "accent", "body", "ink", "paper")}} for k, v in PALETTES.items()},
        "views": {"head": {"kind": "face", "subject": "head", "framing": "bust", "angle": "front", "note": "front, head and shoulders (the thumbnail view), with a backdrop; 1024x1024 SVG, 512x512 WebP"},
                  "body": {"kind": "body", "subject": "body", "framing": "full", "angle": "front", "note": "full body, transparent background (compose it over an environment); 1024x2048 for human-shaped entries, other sizes per file"}},
        "voices": {"file": "voices.json", "rendered": False, "ids": [v["id"] for v in VOICES]},
        "entries": entries,
        "items": out_items,
        "stats": {"items": len(out_items), "files": sum(len(i["files"]) for i in out_items) + 2,
                  "bytes": sum(f["bytes"] for i in out_items for f in i["files"])},
    }
    write("index.json", json.dumps(index, indent=1, ensure_ascii=False) + "\n")
    write("preview.html", build_preview(index))
    return index, missing_webp


def render_all(todo):
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("playwright (Python) is not installed: WebP files are not rendered", file=sys.stderr)
        return
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        pg = br.new_page()
        pg.set_content("<canvas id=c></canvas>")
        js = """async ([svg, w, h]) => {
          const img = new Image();
          await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = 'data:image/svg+xml;base64,' + svg; });
          const c = document.getElementById('c'); c.width = w; c.height = h;
          const x = c.getContext('2d'); x.clearRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
          return c.toDataURL('image/webp', 0.82).split(',')[1];
        }"""
        for svg_rel, webp_rel, w, h in todo:
            with open(os.path.join(HERE, svg_rel), "rb") as f:
                b64 = base64.b64encode(f.read()).decode()
            ww, hh = webp_size(w, h)
            data = pg.evaluate(js, [b64, ww, hh])
            write(webp_rel, base64.b64decode(data))
        br.close()


# ---------- preview page ----------
def build_preview(index):
    data = {
        "palettes": {k: {"label": v["label"]} for k, v in index["palettes"].items()},
        "styles": {k: v["label"] for k, v in index["styles"].items()},
        "entries": index["entries"],
        "items": [{"id": i["id"], "entry": i.get("entry"), "kind": i["kind"], "style": i["style"]["kit"], "palette": i["palette"],
                   "cls": (i["morphology"] or {}).get("class"), "label": i["label"], "tags": i["tags"],
                   "svg": i["files"][0]["path"], "webp": next((f["path"] for f in i["files"] if f["path"].endswith(".webp")), None),
                   "w": i["files"][0].get("width"), "h": i["files"][0].get("height"), "kb": round(sum(f["bytes"] for f in i["files"]) / 1024, 1)}
                  for i in index["items"]],
        "voices": [{"id": v["id"], "label": v["label"], "g": v["canonical"]["gender_presentation"], "age": v["canonical"]["age_perceived"],
                    "pitch": v["canonical"]["pitch"]["range"], "timbre": v["canonical"]["timbre"]} for v in VOICES],
        "classes": sorted({e["morphology"]["class"] for e in index["entries"]}, key=lambda c: ["human", "humanoid", "anthropomorphic-animal", "quadruped", "avian", "aquatic", "mechanical", "amorphous", "other"].index(c)),
    }
    return PREVIEW.replace("/*DATA*/", json.dumps(data, ensure_ascii=False, separators=(",", ":")))


PREVIEW = r"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>COF placeholder media kit</title>
<style>
:root{--bg:#f6f4ef;--card:#fff;--ink:#1f2530;--mut:#5d6575;--line:#ddd8cc;--acc:#c1553b;--chip:#ece7db;--chipon:#1f2530;--chipink:#fff}
:root[data-theme=dark]{--bg:#14171d;--card:#1d222b;--ink:#eceff4;--mut:#9aa3b2;--line:#2c3341;--acc:#ee8a6e;--chip:#2a303c;--chipon:#eceff4;--chipink:#14171d}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#14171d;--card:#1d222b;--ink:#eceff4;--mut:#9aa3b2;--line:#2c3341;--acc:#ee8a6e;--chip:#2a303c;--chipon:#eceff4;--chipink:#14171d}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer{max-width:1180px;margin:0 auto;padding:0 16px}
header{padding-top:20px}h1{font-size:1.5rem;margin:0 0 4px}h2{font-size:1.15rem;margin:28px 0 10px}
p{margin:6px 0;color:var(--mut)}code{background:var(--chip);padding:1px 5px;border-radius:4px;font-size:.88em}
.bar{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0;align-items:center}
.grp{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.grp b{font-size:.78rem;color:var(--mut);text-transform:uppercase;letter-spacing:.04em;margin-right:2px}
button.chip,select{font:inherit;font-size:.86rem;border:1px solid var(--line);background:var(--chip);color:var(--ink);padding:5px 10px;border-radius:999px;cursor:pointer}
button.chip[aria-pressed=true]{background:var(--chipon);color:var(--chipink);border-color:var(--chipon)}
.sp{flex:1}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
.card .im{aspect-ratio:1/1;background:repeating-conic-gradient(var(--chip) 0 25%,transparent 0 50%) 0 0/20px 20px;display:flex;align-items:center;justify-content:center}
.card .im.env{aspect-ratio:16/9}.card .im img{max-width:100%;max-height:100%;display:block}
.card .tx{padding:8px 10px;font-size:.85rem}.card .tx strong{display:block;font-size:.9rem}.card .tx span{color:var(--mut)}
.voices{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
.v{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px;font-size:.88rem}.v strong{display:block}.v span{color:var(--mut)}
footer{padding:28px 16px 40px;color:var(--mut);font-size:.88rem}a{color:var(--acc)}
.cnt{color:var(--mut);font-size:.85rem}
</style>
</head>
<body>
<header>
<p><a id="back" href="../builder/">← Builder</a></p>
<h1 id="h1"></h1>
<p id="lead"></p>
<div class="bar">
 <div class="grp"><b id="lL"></b><button class="chip" id="bEn" aria-pressed="true">EN</button><button class="chip" id="bFr" aria-pressed="false">FR</button></div>
 <div class="grp"><b id="lT"></b><button class="chip" data-th="auto" aria-pressed="true">auto</button><button class="chip" data-th="light" aria-pressed="false">light</button><button class="chip" data-th="dark" aria-pressed="false">dark</button></div>
</div>
</header>
<main>
<h2 id="hP"></h2>
<div class="bar" id="filters"></div>
<div class="cnt" id="cnt"></div>
<div class="grid" id="portraits"></div>
<h2 id="hE"></h2>
<div class="grid" id="envs"></div>
<h2 id="hV"></h2>
<p id="vNote"></p>
<div class="voices" id="voices"></div>
</main>
<footer id="foot"></footer>
<script>
const D=/*DATA*/;
const T={en:{h1:"COF placeholder media kit",lead:"Generic portraits, backdrops and voice descriptions so that a character can be complete without any image API. Procedural vector art, CC0 1.0.",lang:"Language",theme:"Theme",hP:"Portraits",hE:"Environments (16:9)",hV:"Voices",vNote:"Descriptions in COF's voice-profile shape. No audio is shipped: render them with your own text-to-speech.",cls:"Morphology",view:"View",style:"Style",pal:"Palette",head:"Head and shoulders",body:"Full body",all:"All",n:" portraits shown",foot:"Licence: CC0 1.0 (public domain). Generated by kit/gen_kit.py; every asset is original, fictional, no real person. This page needs the kit folder next to it (it links the SVG and WebP files)."},
fr:{h1:"Kit de médias types COF",lead:"Portraits génériques, décors et descriptions de voix pour qu'un personnage soit complet sans clé d'API image. Art vectoriel procédural, CC0 1.0.",lang:"Langue",theme:"Thème",hP:"Portraits",hE:"Décors (16:9)",hV:"Voix",vNote:"Descriptions au format de profil de voix COF. Aucun audio n'est fourni : faites-les rendre par votre propre synthèse vocale.",cls:"Morphologie",view:"Vue",style:"Style",pal:"Palette",head:"Tête et épaules",body:"Corps entier",all:"Tous",n:" portraits affichés",foot:"Licence : CC0 1.0 (domaine public). Généré par kit/gen_kit.py ; tout est original, fictif, sans personne réelle. Cette page doit rester à côté du dossier du kit (elle lie les fichiers SVG et WebP)."}};
let lang="en",F={cls:"all",view:"head",style:"flat",pal:"slate"};
{const ok=x=>x==="en"||x==="fr"?x:null,q=ok((new URLSearchParams(location.search).get("lang")||"").slice(0,2));let b=null,k=null;try{b=ok(String(localStorage.getItem("cof-lang")||"").slice(0,2));k=ok(localStorage.getItem("kitlang"))}catch(e){}
 lang=q||b||k||((navigator.language||"en").startsWith("fr")?"fr":"en")}   /* UX-24: ?lang=, else the language chosen in the builder / player (cof-lang) when it is one of this page's, else this page's own choice */
const CLS={en:{human:"Human",humanoid:"Humanoid","anthropomorphic-animal":"Anthropomorphic animal",quadruped:"Quadruped",avian:"Bird",aquatic:"Aquatic",mechanical:"Robot",amorphous:"Amorphous",other:"Other"},fr:{human:"Humain",humanoid:"Humanoïde","anthropomorphic-animal":"Animal anthropomorphe",quadruped:"Quadrupède",avian:"Oiseau",aquatic:"Aquatique",mechanical:"Robot",amorphous:"Amorphe",other:"Autre"}};
const human=s=>String(s||"").replace(/-/g," ");
const $=id=>document.getElementById(id);
function chips(el,label,key,opts){const g=document.createElement("div");g.className="grp";g.innerHTML="<b>"+label+"</b>";opts.forEach(([v,l])=>{const b=document.createElement("button");b.className="chip";b.textContent=l;b.setAttribute("aria-pressed",F[key]===v);b.onclick=()=>{F[key]=v;draw()};g.appendChild(b)});el.appendChild(g)}
function draw(){
 const t=T[lang];document.documentElement.lang=lang;
 $("h1").textContent=t.h1;$("lead").textContent=t.lead;$("lL").textContent=t.lang;$("lT").textContent=t.theme;$("hP").textContent=t.hP;$("hE").textContent=t.hE;$("hV").textContent=t.hV;$("vNote").textContent=t.vNote;$("foot").textContent=t.foot;
 $("bEn").setAttribute("aria-pressed",lang==="en");$("bFr").setAttribute("aria-pressed",lang==="fr");
 const f=$("filters");f.innerHTML="";
 chips(f,t.cls,"cls",[["all",t.all]].concat(D.classes.map(c=>[c,(CLS[lang]||CLS.en)[c]||human(c)])));
 chips(f,t.view,"view",[["head",t.head],["body",t.body]]);
 chips(f,t.style,"style",Object.keys(D.styles).map(s=>[s,D.styles[s][lang]]));
 chips(f,t.pal,"pal",Object.keys(D.palettes).map(p=>[p,D.palettes[p].label[lang].split(" (")[0]]));
 const P=$("portraits");P.innerHTML="";let k=0;
 D.items.filter(i=>i.kind!=="environment"&&i.style===F.style&&i.palette===F.pal&&(F.cls==="all"||i.cls===F.cls)&&(F.view==="head"?i.kind==="face":i.kind==="body")).forEach(i=>{k++;P.appendChild(card(i,lang))});
 $("cnt").textContent=k+t.n;
 const E=$("envs");E.innerHTML="";D.items.filter(i=>i.kind==="environment").forEach(i=>E.appendChild(card(i,lang,true)));
 const V=$("voices");V.innerHTML="";D.voices.forEach(v=>{const d=document.createElement("div");d.className="v";d.innerHTML="<strong></strong><span></span>";d.firstChild.textContent=v.label[lang];d.lastChild.textContent=[v.g,v.age,v.pitch].map(human).join(" · ")+" · "+v.timbre.map(human).join(", ");V.appendChild(d)});
}
function card(i,l,env){const c=document.createElement("div");c.className="card";const im=document.createElement("div");im.className="im"+(env?" env":"");const g=document.createElement("img");g.loading="lazy";g.alt=i.label[l];g.src=i.svg;im.appendChild(g);c.appendChild(im);const x=document.createElement("div");x.className="tx";const s=document.createElement("strong");s.textContent=i.label[l];const sp=document.createElement("span");sp.textContent=env?"":((CLS[l]||CLS.en)[i.cls]||human(i.cls))+" · "+(i.kind==="face"?T[l].head:T[l].body).toLowerCase();sp.title=i.id;x.appendChild(s);x.appendChild(sp);c.appendChild(x);return c}
$("bEn").onclick=()=>{lang="en";try{localStorage.setItem("kitlang",lang)}catch(e){}draw()};
$("bFr").onclick=()=>{lang="fr";try{localStorage.setItem("kitlang",lang)}catch(e){}draw()};
document.querySelectorAll("[data-th]").forEach(b=>b.onclick=()=>{const v=b.dataset.th;if(v==="auto")document.documentElement.removeAttribute("data-theme");else document.documentElement.setAttribute("data-theme",v);document.querySelectorAll("[data-th]").forEach(x=>x.setAttribute("aria-pressed",x===b))});
draw();
</script>
</body>
</html>
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--render", action="store_true", help="render the WebP files with Playwright (Chromium)")
    a = ap.parse_args()
    index, missing = generate(a.render)
    st = index["stats"]
    print("kit %s: %d items, %d files, %.2f MB%s" % (KIT_VERSION, st["items"], st["files"], st["bytes"] / 1e6,
                                                     "" if not missing else " — %d WebP missing (run with --render)" % missing))


if __name__ == "__main__":
    main()
