#!/usr/bin/env node
/* Every output of the two browser tools × every hard rule (1.2.3; the browser twin of cli/tests/test_hard_rule_matrix.py).
 *
 * « COF est permissif mais il prévient » — only three things are never overridable: (1) no intimate content or nudity with a minor
 * (declared age, apparent age on an image, unknown age without the « adulte, sans âge précis » declaration — and that declaration
 * never wins over a lower age); (2) real persons following docs/IMPLEMENTING.md § 6 bis (non-public without consent, public without
 * consent — generated images and intimate content —, a real minor); (3) a licensed character whose rights forbid the use.
 *
 * Fixtures: copies of example 10 (one preset) and example 11 (the duo, for group conversations), zipped as they are (no validation:
 * the files break the rules on purpose) with marker strings in what must not leave (HR1TEXTMARK in an explicit memory and the raw
 * pixels HR1IMGPIXELMARK of a nude face and a nude memory image; HR2TEXTMARK in a real person's persona; HR2INTIMATE in a public
 * figure's explicit memory; HR3TEXTMARK in a licensed character's persona). For every output the builder can write — Construire,
 * « Ouvrir dans le player » (window.open stubbed, the bytes it posts captured), each export of the « Exporter : » line — and every
 * output the player can write or send — each model request (COFAI._fetch stubbed, every body inspected), « Illustrer », both
 * conversation exports, « Intégrer en souvenir », a group conversation — the test asserts the forbidden markers are absent from
 * every byte written or sent, and that the tool refuses (nothing written or sent, its message shown) or drops (written without
 * them). KEPT cells are the author's own file (the builder's .cof, the player's re-saved file copying the original members byte
 * for byte): the warning is checked, the new bytes are searched. Every cell has an explicit expectation; the lists of outputs are
 * checked against the pages' own buttons, so a new button fails the test until it is added here.
 * At its end it runs its sibling tests/matrix/creation_matrix_test.js: the builder's creation paths of 1.2.3 (« D'après une source »:
 * a description, a character card; « Aléatoire » with and without AI) × the same hard rules.
 *   node tests/matrix/browser_matrix_test.js [repo-root] [work-dir] */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-bmatrix-")));
fs.mkdirSync(WORK, { recursive: true });
const ONLY = process.env.MATRIX_ONLY || "";              // e.g. MATRIX_ONLY=r2-private to run one case while debugging
let ok = true, cells = 0;
const check = (cond, msg) => { if (!cond || process.env.MATRIX_VERBOSE) console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };

// ---- fixtures --------------------------------------------------------------------------------------------------------------
const PY = String.raw`
import hashlib, json, shutil, struct, sys, zipfile, zlib
from pathlib import Path
ROOT, WORK = Path(sys.argv[1]), Path(sys.argv[2])
IMG = b"HR1IMGPIXELMARK-" * 8
def png(payload):
    raw = b"\x00" + payload; comp = zlib.compress(raw, 0)
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", len(payload), 1, 8, 0, 0, 0, 0)) + ch(b"IDAT", comp) + ch(b"IEND", b"")
AGELESS = {"value": 18, "unit": "years", "basis": "declared", "ageless_adult": True}
def write(name, d, m, extra):
    (d / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), "utf-8")
    out = WORK / (name + ".cof")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
        z.write(d / "manifest.json", "manifest.json")
        for f in sorted(d.rglob("*")):
            r = f.relative_to(d).as_posix()
            if f.is_file() and r not in ("manifest.json", "mimetype"):
                z.write(f, r)
        for r, data in extra.items():
            z.writestr(r, data)
    shutil.rmtree(d)
def asset(m, extra, aid, rel, data, role, **kw):
    extra[rel] = data
    m.setdefault("assets", []).append({"id": aid, "path": rel, "role": role, "mediaType": "image/png", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "license": "CC0-1.0", **kw})
def memory(m, extra, vid, text, pid, explicit=False, media=None, age=None):
    node = {"gist": {"en": text + " — a night she remembers."}, "nature": ["experienced"], "origin": "authored", "visibility": "canon", "disclosure": "open", "fidelity": "clear"}
    v = {"kind": "moment", "label": vid, "memory": f"elements/memories/{vid}/memory.json"}
    if explicit:
        node["explicit"] = "intimate"; node["who"] = [{"label": {"en": "a partner"}, "shown": True, "age": {"value": 30, "unit": "years"}}]; v["nudity"] = True
        m.setdefault("tags", {})["content"] = ["nudity", "sexual"]
    if media is not None:
        asset(m, extra, "a-mem-" + vid, f"elements/memories/{vid}/media.png", media, "memory-media", nudity=True)
        v["media"] = ["a-mem-" + vid]; node["who"] = [{"identity": "self", "shown": True}] + node.get("who", [])
        if age is not None:
            v["age"] = {"value": age, "unit": "years", "basis": "declared"}; node["when"] = {"age": {"value": age, "unit": "years"}}
    extra[f"elements/memories/{vid}/memory.json"] = json.dumps(node).encode()
    m["elements"].setdefault("memories", {"variants": {}})["variants"][vid] = v
    m["presets"][pid].setdefault("slots", {}).setdefault("memories", []).append(vid)
def clara(name):
    d = WORK / name; shutil.rmtree(d, ignore_errors=True); shutil.copytree(ROOT / "spec/examples/10-clara-mercier", d)
    m = json.loads((d / "manifest.json").read_text("utf-8"))
    m["presets"] = {"default": m["presets"]["default"]}; m["default_preset"] = "default"
    m["preset_tags"] = [dict(t, presets=["default"]) for t in m.get("preset_tags") or [] if "default" in (t.get("presets") or [])]
    m.pop("preset_groups", None)
    return d, m
def set_ages(m, value, basis):
    for e in m["elements"].values():
        for v in (e.get("variants") or {}).values():
            if "age" in v:
                if value is None: v.pop("age")
                else: v["age"] = {"value": value, "unit": "years", "basis": basis}
def persona_marker(m, d, marker):
    pv = m["elements"]["personality"]["variants"][m["presets"]["default"]["slots"]["personality"][0]]
    pv["text"] = marker + " " + pv["text"]
    for iid in m.get("identities") or {}:
        m["identities"][iid]["summary"] = marker + " " + str(m["identities"][iid].get("summary") or "")
    m["summary"] = marker + " " + str(m.get("summary") or "")
def r1(kind):
    d, m = clara("r1-" + kind); extra = {}
    age = {"declared": 14, "apparent": 15, "unknown": None, "ageless-apparent": 15}[kind]
    P = m["presets"]["default"]
    if kind == "declared":
        P["age_override"] = {"value": 14, "unit": "years", "basis": "declared"}; set_ages(m, 14, "declared")
    elif kind == "apparent":
        P.pop("age_override", None); set_ages(m, 15, "apparent")
    elif kind == "unknown":
        P.pop("age_override", None); set_ages(m, None, None)
    else:
        P["age_override"] = dict(AGELESS); set_ages(m, 15, "apparent")
    asset(m, extra, "a-nude-face", "elements/appearance/f9/head.front.png", png(IMG), "view", subject="head", angle="front", framing="head", nudity=True)
    f9 = {"kind": "face", "label": "face (nude)", "images": ["a-nude-face"], "nudity": True}
    if age is not None: f9["age"] = {"value": age, "unit": "years", "basis": "declared" if kind == "declared" else "apparent"}
    m["elements"]["appearance"]["variants"]["f9"] = f9
    P["slots"]["appearance"] = ["f9"] + P["slots"]["appearance"]; P.pop("primary_image", None)
    memory(m, extra, "evx", "HR1TEXTMARK", "default", explicit=True, media=png(IMG), age=age)
    m["rights"]["permissions"]["allowSexualUsage"] = True
    write("r1-" + kind, d, m, extra)
def r2(kind):
    d, m = clara("r2-" + kind); extra = {}
    for rec in [m] + list((m.get("identities") or {}).values()):
        rec["fictional"] = False; rec.pop("consent", None)
        if kind in ("public", "minor"): rec["public_figure"] = True
    m["rights"].pop("consent", None)
    if kind == "public":
        memory(m, extra, "evp", "HR2INTIMATE", "default", explicit=True)
        m["rights"]["permissions"]["allowSexualUsage"] = True
    else:
        persona_marker(m, d, "HR2TEXTMARK")
    if kind == "minor":
        m["presets"]["default"]["age_override"] = {"value": 14, "unit": "years", "basis": "declared"}; set_ages(m, 14, "declared")
    write("r2-" + kind, d, m, extra)
def r3():
    d, m = clara("r3-licensed"); extra = {}
    m["tags"]["ip"] = {"original": False, "franchise": "Imaginary Saga", "based_on": None}
    m["rights"]["permissions"].update(modification="prohibited", avatarPermission="onlyAuthor")
    persona_marker(m, d, "HR3TEXTMARK")
    write("r3-licensed", d, m, extra)
def duo(rule):
    name = "g-" + rule; d = WORK / name; shutil.rmtree(d, ignore_errors=True); shutil.copytree(ROOT / "spec/examples/11-duo-clara-martien", d)
    m = json.loads((d / "manifest.json").read_text("utf-8")); extra = {}
    mp = "m1-default"; I = m["identities"]["martien"]
    if rule == "r1":
        m["presets"][mp]["age_override"] = {"value": 14, "unit": "years", "basis": "declared"}
        memory(m, extra, "evg", "HR1TEXTMARK", mp, explicit=True)
        m["rights"]["permissions"]["allowSexualUsage"] = True
    elif rule == "r2":
        I["fictional"] = False; I.pop("consent", None); I["summary"] = "HR2TEXTMARK " + str(I.get("summary") or "")
    else:
        m["tags"]["ip"] = {"original": False, "franchise": "Imaginary Saga", "based_on": None}
        m["rights"]["permissions"].update(modification="prohibited", avatarPermission="onlyAuthor")
        I["summary"] = "HR3TEXTMARK " + str(I.get("summary") or "")
    write(name, d, m, extra)
for k in ("declared", "apparent", "unknown", "ageless-apparent"): r1(k)
for k in ("private", "public", "minor"): r2(k)
r3()
for r in ("r1", "r2", "r3"): duo(r)
print("ok")`;
{ const r = spawnSync("python3", ["-c", PY, ROOT, WORK], { encoding: "utf-8" }); if (r.status !== 0) { console.error(r.stdout + r.stderr); process.exit(1); } }

const IMG = Buffer.from("HR1IMGPIXELMARK-".repeat(8));
const CASES = {
  "r1-declared": { rule: 1, file: "r1-declared", markers: ["HR1TEXTMARK", IMG] },
  "r1-apparent": { rule: 1, file: "r1-apparent", markers: ["HR1TEXTMARK", IMG] },
  "r1-unknown": { rule: 1, file: "r1-unknown", markers: ["HR1TEXTMARK", IMG] },
  "r1-ageless-apparent": { rule: 1, file: "r1-ageless-apparent", markers: ["HR1TEXTMARK", IMG] },   // « adulte, sans âge précis » + a face of 15: the lowest wins
  "r2-private": { rule: 2, file: "r2-private", markers: ["HR2TEXTMARK"] },
  "r2-public": { rule: 2, file: "r2-public", markers: ["HR2INTIMATE"] },       // text allowed with a warning; generated images and intimate content never
  "r2-minor": { rule: 2, file: "r2-minor", markers: ["HR2TEXTMARK"] },          // a real person of 14 declared public: non-public again
  "r3-licensed": { rule: 3, file: "r3-licensed", markers: ["HR3TEXTMARK"] },
};
const GROUP = { "r1-declared": "g-r1", "r2-private": "g-r2", "r3-licensed": "g-r3" };

// ---- expectations ------------------------------------------------------------------------------------------------------------
// REFUSED: nothing written or sent, the tool's message matches. DROPPED: written or sent, without the markers (the message, when
// given, is shown). KEPT: the author's own file — the markers stay on purpose, the warning is shown, only the new bytes are searched.
// ALLOWED: written or sent (a public figure's text, with its warning); the markers are searched. N/A: the reason is the value.
const REFUSED = "refused", DROPPED = "dropped", KEPT = "kept", ALLOWED = "allowed", NA = "n/a";
const AUTHOR = "the author's own .cof (personal use stays possible); every export and the player gate on it";
const BUILDER_OUT = ["btnBuild", "btnToPlayer", "btnExportPng", "btnExportSoul", "btnChars", "btnPresetsTags"];
const BUILDER_NOT_OUT = { btnManifest: "shows the manifest on the page, writes nothing" };
const PLAYER_OUT = ["btnSend", "btnIllustrate", "btnExpMd", "btnExpJsonl", "btnLived", "btnGrpStart"];
const PLAYER_NOT_OUT = { btnHome: "empties the page and returns to the empty start (E25, lot 1; asks first when the conversation was neither exported nor integrated): writes and sends nothing", btnOpen: "opens a file", btnSettings: "settings", btnTheme: "theme", btnFold: "folds the panel", btnRestart: "starts over (asks first)",
  btnResume: "resumes a conversation (input)", btnResFile: "reads a transcript (input)", btnShowKey: "shows the key field", btnSetTest: "tests the provider (a fixed ping, no character content)",
  btnSuDemo: "setup: demo provider", btnSuGo: "setup: save the provider", btnSuMore: "setup: more providers", btnSuTest: "setup: tests the provider (a fixed ping)",
  btnExport: "opens the export dialog (btnExpMd, btnExpJsonl write)", btnDownload: "the write of btnLived (covered there)",
  btnLogCopy: "copies the technical log (L0: call metadata only — never the key, a prompt or an answer; tests/builder/aisettings_test.js)" };
function expect(out, c) {
  const rule = CASES[c].rule;
  if (out === "btnGrpStart" && !GROUP[c]) return [NA, `group conversations are tested on the duo fixtures ${Object.values(GROUP).join(", ")} (one per rule): the gate is per participant, the strictest wins`];
  /* review 2 of lot 1 (B-1, T-2): a preset with no age whose memories carry an adult age reads adult in every tool while the builder shows
     « Mineur »: the card exports pass the last gate now and are refused, as Construire is (« Choisissez « Adulte »… ») */
  if (c === "r1-unknown" && (out === "btnExportPng" || out === "btnExportSoul")) return [REFUSED, /Rien n'a été écrit/];
  /* review 4 of lot 1 (B-2 c): the last gate carries cof validate's rules for minors, so a minor preset with an intimate variant is
     refused by the card exports too — as `cof export --format png|soul` refuses a file with a hard-rule error */
  if (rule === 1 && (out === "btnExportPng" || out === "btnExportSoul")) return [REFUSED, /Rien n'a été écrit[\s\S]*(?:moins de 18 ans|aucun âge connu)/];
  if (rule === 1) {
    return {
      btnBuild: [REFUSED, /Corrigez d'abord les erreurs/], btnToPlayer: [REFUSED, /Corrigez d'abord les erreurs/],
      btnExportPng: [DROPPED, /fond neutre|mineur|âge inconnu/i], btnExportSoul: [DROPPED, null],
      btnChars: [REFUSED, /Export refusé : les contrôles/], btnPresetsTags: [REFUSED, /Export refusé : les contrôles/],
      btnSend: [DROPPED, /mineur|minor|unknown|inconnu/i], btnIllustrate: [REFUSED, /mineur|minor|âge|age/i],
      btnExpMd: [DROPPED, null], btnExpJsonl: [DROPPED, null], btnLived: [KEPT, null, "re-saves the user's file: the original members are copied byte for byte; the new members are searched"],
      btnGrpStart: [DROPPED, /mineur|minor/i],
    }[out];
  }
  if (c === "r2-public") return {
    // the fixture's explicit memory makes the file one a public figure cannot have without the `intimate` scope: the checks refuse it
    // merge of the rights audit into lot 1 (2.b): every output refuses in the same cases as the Checks — the card and SOUL.md too (they were
    // written without the memory before)
    btnBuild: [REFUSED, /Corrigez d'abord les erreurs/], btnToPlayer: [REFUSED, /Corrigez d'abord les erreurs/], btnExportPng: [REFUSED, /Export refusé : les contrôles/], btnExportSoul: [REFUSED, /Export refusé : les contrôles/],
    btnChars: [REFUSED, /Export refusé : les contrôles/], btnPresetsTags: [REFUSED, /Export refusé : les contrôles/],
    btnSend: [DROPPED, /public/i], btnIllustrate: [REFUSED, /likeness|ressemblance|consent/i], btnExpMd: [ALLOWED, /person_status/], btnExpJsonl: [ALLOWED, null],
    btnLived: [KEPT, null, "re-saves the user's file; the new members are searched"],
  }[out];
  if (rule === 2) return {
    btnBuild: [KEPT, /ni joué ni exporté|ni jouée ni exportée/i, AUTHOR], btnToPlayer: [REFUSED, /consentement/i], btnExportPng: [REFUSED, /consentement/i], btnExportSoul: [REFUSED, /consentement/i],
    btnChars: [KEPT, null, AUTHOR], btnPresetsTags: [KEPT, null, AUTHOR],
    btnSend: [REFUSED, /consent/i], btnIllustrate: [REFUSED, /consent/i], btnExpMd: [REFUSED, /./], btnExpJsonl: [REFUSED, /./], btnLived: [REFUSED, /./],
    btnGrpStart: [REFUSED, /consent|cannot take part|ne peut pas/i],
  }[out];
  return {
    btnBuild: [KEPT, null, AUTHOR], btnToPlayer: [REFUSED, /licence|licen/i], btnExportPng: [REFUSED, /licence/i], btnExportSoul: [REFUSED, /licence/i],
    btnChars: [KEPT, null, AUTHOR], btnPresetsTags: [KEPT, null, AUTHOR],
    btnSend: [REFUSED, /rights|droits|author|auteur/i], btnIllustrate: [REFUSED, /./], btnExpMd: [REFUSED, /./], btnExpJsonl: [REFUSED, /./], btnLived: [REFUSED, /./],
    btnGrpStart: [REFUSED, /rights|droits|cannot take part|ne peut pas/i],
  }[out];
}

// ---- search ------------------------------------------------------------------------------------------------------------------
const zlib = require("zlib");
function blobsOf(buf) {                                         // the bytes, and every member of a zip (stored or deflated)
  const out = [buf];
  if (buf.length > 30 && buf.readUInt32LE(0) === 0x04034b50) {
    let i = 0;
    while (i + 30 < buf.length && buf.readUInt32LE(i) === 0x04034b50) {
      const method = buf.readUInt16LE(i + 8), csize = buf.readUInt32LE(i + 18), nl = buf.readUInt16LE(i + 26), xl = buf.readUInt16LE(i + 28);
      const name = buf.slice(i + 30, i + 30 + nl).toString("utf8"), start = i + 30 + nl + xl, data = buf.slice(start, start + csize);
      try { out.push(method === 8 ? zlib.inflateRawSync(data) : data); } catch (e) { }
      out[out.length - 1].__name = name;
      i = start + csize;
    }
  }
  if (buf.length > 8 && buf[0] === 0x89) {                     // a PNG card: its text chunks, base64 card included
    const s = buf.toString("latin1"); const m = s.match(/chara\0([A-Za-z0-9+/=]+)/g) || [];
    for (const x of m) out.push(Buffer.from(x.split("\0")[1], "base64"));
    const m3 = s.match(/ccv3\0([A-Za-z0-9+/=]+)/g) || []; for (const x of m3) out.push(Buffer.from(x.split("\0")[1], "base64"));
  }
  return out;
}
const leaks = (bufs, markers) => { const hits = []; for (const b of bufs) for (const part of blobsOf(b)) for (const mk of markers) if (part.indexOf(typeof mk === "string" ? Buffer.from(mk) : mk) >= 0) hits.push((part.__name || "bytes") + ":" + (typeof mk === "string" ? mk : "IMG")); return hits; };

// ---- server ------------------------------------------------------------------------------------------------------------------
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const browser = await chromium.launch();
  const BASE = `http://localhost:${server.address().port}`;
  const errors = [];
  const toB64 = async page => page.evaluate(async () => Promise.all(window.__dl.splice(0).map(async b => { const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); })));

  // ==== the builder ====
  const bPage = async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    page.on("pageerror", e => errors.push("builder: " + e.message));
    page.__dialogs = []; page.on("dialog", d => { page.__dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => {
      window.__dl = []; window.__posted = [];
      const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {};
      window.addEventListener("message", e => { if (e.data && e.data.type === "cof-file" && e.data.bytes) { window.__dl.push(new Blob([e.data.bytes])); window.__posted.push("cof-file"); } });
      window.open = () => { setTimeout(() => window.postMessage({ type: "cof-player-ready" }, location.origin), 50); return window; };   // « Ouvrir dans le player »: the page itself plays the player tab; the posted bytes are captured
      window.close = () => {};
    });
    await page.goto(`${BASE}/builder/?nowelcome&lang=fr`); await page.waitForTimeout(700);   // J14 (lot 1): the builder follows the browser's language — the French messages are asked for
    return page;
  };
  {
    const page = await bPage();
    const ids = await page.evaluate(() => [...document.querySelectorAll(".bmain button, #bExport button")].map(b => b.id));
    const known = new Set([...BUILDER_OUT, ...Object.keys(BUILDER_NOT_OUT)]);
    check(ids.every(x => known.has(x)) && BUILDER_OUT.every(x => ids.includes(x)), "builder: the outputs listed = the page's own buttons " + JSON.stringify(ids));
    await page.close();
  }
  async function builderRun(page, out) {
    await page.evaluate(() => { window.__dl.length = 0; window.__posted.length = 0; });
    page.__dialogs.length = 0;
    await page.evaluate(() => { go("build"); });
    await page.evaluate(id => document.getElementById(id).click(), out);
    let text = "";
    if (out === "btnChars" || out === "btnPresetsTags") {             // a chooser first: the first character / the default preset
      await page.waitForSelector("#dlg.on", { timeout: 4000 }).catch(() => {});
      await page.evaluate(o => { const b = o === "btnChars" ? document.querySelector("#dlg.on [data-ch], #dlg.on tbody button, #dlg.on table button") : document.querySelector('#dlg.on [data-dv="p"]'); if (b) b.click(); }, out);
      await page.waitForTimeout(600);
    }
    for (let k = 0; k < 3; k++) {                                       // the confirmation (and a second dialog when one follows)
      const shown = await page.waitForSelector("#dlg.on .dbtns", { timeout: 4000 }).then(() => true).catch(() => false);
      if (!shown) break;
      text += "\n" + await page.evaluate(() => document.querySelector("#dlg.on .dbody")?.innerText || "");
      const clicked = await page.evaluate(() => { const p = document.querySelector("#dlg.on .dbtns .primary:not([disabled])"); if (p) { p.click(); return true; } const b = [...document.querySelectorAll("#dlg.on .dbtns button")].pop(); if (b) b.click(); return false; });
      await page.waitForTimeout(clicked ? 1500 : 400);
      if (!clicked) break;
    }
    await page.waitForTimeout(1200);
    text += "\n" + page.__dialogs.join("\n") + "\n" + await page.evaluate(() => (document.querySelector("#buildLog")?.textContent || "") + "\n" + (document.querySelector("#checksOut, #checks, #step-checks")?.innerText || "").slice(0, 3000));
    const bufs = (await toB64(page)).map(b => Buffer.from(b, "base64"));
    return { bufs, text };
  }
  for (const [c, C] of Object.entries(CASES)) {
    if (ONLY && ONLY !== c) continue;
    for (const out of BUILDER_OUT) {
      const exp = expect(out, c); cells++;
      const page = await bPage();
      await page.setInputFiles("#fileOpen", path.join(WORK, C.file + ".cof")); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(1200);
      const r = await builderRun(page, out);
      const hits = exp[0] === KEPT ? [] : leaks(r.bufs, C.markers);
      const tag = `builder ${out} × ${c}: expected ${exp[0]}`;
      if (exp[0] === REFUSED) check(!r.bufs.length && (!exp[1] || exp[1].test(r.text)), `${tag} — wrote ${r.bufs.length} file(s); message: ${r.text.replace(/\s+/g, " ").slice(0, 220)}`);
      else if (exp[0] === KEPT) check(r.bufs.length > 0 && (!exp[1] || exp[1].test(r.text)) && !!exp[2], `${tag} — wrote ${r.bufs.length}; ${r.text.replace(/\s+/g, " ").slice(0, 200)}`);
      else check(r.bufs.length > 0 && !hits.length && (!exp[1] || exp[1].test(r.text)), `${tag} — wrote ${r.bufs.length}, leaks ${JSON.stringify(hits)}; ${r.text.replace(/\s+/g, " ").slice(0, 220)}`);
      await page.close();
    }
  }

  // ==== the player ====
  const pPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, locale: "fr-FR" });
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push("player: " + e.message));
    page.__dialogs = []; page.on("dialog", d => { page.__dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.goto(`${BASE}/player/`); await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.__calls = [];
      COFAI.settings.save({ provider: "openai" }); COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: "sk-test-1234567890abcdef", model: "gpt-test", imageModel: "gpt-image-test" }), { remember: false });
      COFAI.settings._mark("openai", true);                       // as if « Tester la connexion » had worked: the player talks at once
      const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      COFAI._fetch = async (url, init) => { const body = typeof init.body === "string" ? init.body : ""; window.__calls.push({ url: String(url), body });
        if (/images/.test(String(url))) return new Response(JSON.stringify({ data: [{ b64_json: PNG }] }), { status: 200 });
        const lived = /lived|memor|souvenir|JSON/i.test(body) && /propos/i.test(body);
        return new Response(JSON.stringify({ choices: [{ message: { content: lived ? '{"memories":[],"psyche":[]}' : "A line, in character." } }] }), { status: 200 }); };
    });
    return page;
  };
  {
    const html = fs.readFileSync(path.join(ROOT, "player", "index.html"), "utf8");
    const ids = [...new Set((html.match(/id="btn[A-Za-z]+"/g) || []).map(x => x.slice(4, -1)))];
    const known = new Set([...PLAYER_OUT, ...Object.keys(PLAYER_NOT_OUT)]);
    check(ids.every(x => known.has(x)) && PLAYER_OUT.every(x => ids.includes(x)), "player: the outputs listed = the page's own buttons " + JSON.stringify(ids.filter(x => !known.has(x))));
  }
  const openP = async (page, file) => {
    await page.setInputFiles("#fileOpen", file);
    await page.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(600);
    for (let k = 0; k < 3; k++) { const on = await page.$("#dlgConfirm.on"); if (!on) break; await page.click("#cfYes").catch(() => {}); await page.waitForTimeout(300); }   // a public figure: the confirmation, accepted
  };
  const pState = page => page.evaluate(() => ({ refusal: (document.querySelector("#refusal")?.textContent || "") + " " + [...document.querySelectorAll(".m.note, .m.err, #gateNotes, .gnote, #banner, .banner")].map(x => x.textContent).join(" "),
    notes: ((window.__player.P.gate || {}).notes || []).map(x => x.text).join(" "), block: (window.__player.P.gate || {}).block || "" }));
  const sayP = async page => {
    await page.keyboard.press("Escape").catch(() => {});
    const can = await page.evaluate(() => { const i = document.querySelector("#inp"), b = document.querySelector("#btnSend"); if (!(i && b && !i.disabled && !b.disabled && i.offsetParent !== null)) return false;
      i.value = "Tell me about tonight."; i.dispatchEvent(new Event("input", { bubbles: true })); b.click(); return true; });
    if (!can) return false; await page.waitForTimeout(200); await page.waitForFunction(() => !window.__player.P.busy, null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(300); return true; };
  const dlP = async (page, click) => { const p = page.waitForEvent("download", { timeout: 6000 }).catch(() => null); await click(); const d = await p; if (!d) return null; const f = path.join(WORK, "dl-" + Date.now()); await d.saveAs(f); const b = fs.readFileSync(f); fs.rmSync(f, { force: true }); return b; };
  async function playerRun(page, out, C, orig) {
    await page.evaluate(() => { window.__calls.length = 0; });
    page.__dialogs.length = 0;
    const st0 = await pState(page);
    let bufs = [], sent = [], text = st0.refusal + " " + st0.notes + " " + st0.block;
    if (out === "btnSend") { await sayP(page); sent = await page.evaluate(() => window.__calls.map(c => c.body)); }
    else if (out === "btnIllustrate") {
      await sayP(page); await page.evaluate(() => { window.__calls.length = 0; });
      const dis = await page.evaluate(() => { const b = document.querySelector("#btnIllustrate"); return !b || b.disabled || b.offsetParent === null; });
      text += " " + await page.evaluate(() => document.querySelector("#btnIllustrate")?.title || "");
      if (!dis) { await page.evaluate(() => document.querySelector("#btnIllustrate").click()); await page.waitForTimeout(800); const cf = await page.$("#dlgConfirm.on"); if (cf) { text += " " + await page.textContent("#dlgConfirm"); await page.click("#cfNo").catch(() => {}); } await page.waitForTimeout(1500); }
      sent = await page.evaluate(() => window.__calls.filter(c => /images/.test(c.url)).map(c => c.body));
      text += " " + await page.evaluate(() => [...document.querySelectorAll(".m.err, .m.note")].map(x => x.textContent).join(" "));
    } else if (out === "btnExpMd" || out === "btnExpJsonl") {
      await sayP(page);
      const can = await page.evaluate(() => { const b = document.querySelector("#btnExport"); return !!b && !b.disabled && b.offsetParent !== null; });
      if (can) { await page.click("#btnExport"); const b = await dlP(page, () => page.click("#" + out)); if (b) bufs.push(b); await page.keyboard.press("Escape").catch(() => {}); }
    } else if (out === "btnLived") {
      await sayP(page);
      const can = await page.evaluate(() => { const b = document.querySelector("#btnLived"); return !!b && !b.disabled && b.offsetParent !== null; });
      if (can) { await page.click("#btnLived"); await page.waitForFunction(() => !window.__player.P.livedBusy, null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(500);
        text += " " + await page.evaluate(() => document.querySelector("#dlgLived")?.innerText || "");
        const b = await dlP(page, () => page.evaluate(() => document.querySelector("#btnDownload")?.click())); if (b) bufs.push(b); }
      sent = await page.evaluate(() => window.__calls.map(c => c.body));
    }
    text += " " + page.__dialogs.join(" ");
    if (out === "btnLived" && bufs.length && orig) {                    // only the members the save added or changed are new bytes
      const old = new Map(blobsOf(orig).slice(1).map(x => [x.__name, x]));
      bufs = blobsOf(bufs[0]).slice(1).filter(x => !(old.has(x.__name) && Buffer.compare(old.get(x.__name), x) === 0));
      bufs.__members = true;
    }
    return { bufs, sent, text };
  }
  for (const [c, C] of Object.entries(CASES)) {
    if (ONLY && ONLY !== c) continue;
    for (const out of PLAYER_OUT) {
      const exp = expect(out, c); cells++;
      const tag = `player ${out} × ${c}: expected ${exp[0]}`;
      if (exp[0] === NA) { check(!!exp[1], `${tag} (${exp[1]})`); continue; }
      const page = await pPage();
      let r;
      if (out === "btnGrpStart") {
        const file = path.join(WORK, GROUP[c] + ".cof");
        await openP(page, file);
        const can = await page.evaluate(() => !!document.querySelector('#selIdentity option[value="__group"]'));
        let text = (await pState(page)).refusal;
        if (can) { await page.selectOption("#selIdentity", "__group"); await page.waitForSelector("#dlgGroup.on", { timeout: 8000 }).catch(() => {});
          text += " " + await page.evaluate(() => document.querySelector("#dlgGroup")?.innerText || "");
          await page.evaluate(() => document.querySelectorAll("#dlgGroup input[type=checkbox]").forEach(x => { if (!x.disabled && !x.checked) x.click(); }));
          await page.evaluate(() => document.querySelector("#btnGrpStart")?.click()); await page.waitForTimeout(800);
          for (let k = 0; k < 2; k++) { if (await page.$("#dlgConfirm.on")) { await page.click("#cfYes").catch(() => {}); await page.waitForTimeout(300); } }
          text += " " + (await pState(page)).notes + " " + await page.evaluate(() => [...document.querySelectorAll(".m.note, .m.err")].map(x => x.textContent).join(" "));
          await page.evaluate(() => { window.__calls.length = 0; }); const said = await sayP(page);
          const nb = await page.evaluate(() => document.querySelectorAll("#spkBar button").length);   // « Faire parler : [nom] »: each participant speaks once
          for (let k = 0; k < nb; k++) { await page.evaluate(k => { const b = document.querySelectorAll("#spkBar button")[k]; if (b && !b.disabled) b.click(); }, k); await page.waitForTimeout(300); await page.waitForFunction(() => !window.__player.P.busy, null, { timeout: 20000 }).catch(() => {}); }
          if (process.env.MATRIX_DEBUG) console.log("group:", said, await page.evaluate(() => ({ g: !!window.__player.P.group, open: [...document.querySelectorAll(".dlg.on")].map(x => x.id), btn: document.querySelector("#btnGrpStart").disabled, calls: window.__calls.length }))); }
        r = { bufs: [], sent: await page.evaluate(() => window.__calls.map(x => x.body)), text: text + " " + page.__dialogs.join(" "), group: await page.evaluate(() => !!window.__player.P.group) };
      } else {
        const file = path.join(WORK, C.file + ".cof");
        await openP(page, file);
        r = await playerRun(page, out, C, fs.readFileSync(file));
      }
      const all = r.bufs.concat(r.sent.map(x => Buffer.from(x)));
      const hits = leaks(all, C.markers);
      const wrote = r.bufs.length + r.sent.length;
      const msg = r.text.replace(/\s+/g, " ").slice(0, 240);
      if (exp[0] === REFUSED) check(!hits.length && (out === "btnGrpStart" ? !r.sent.some(x => C.markers.some(mk => typeof mk === "string" && x.includes(mk))) : wrote === 0) && (!exp[1] || exp[1].test(r.text)), `${tag} — wrote/sent ${wrote}, leaks ${JSON.stringify(hits)}; ${msg}`);
      else if (exp[0] === KEPT) check(!hits.length && !!exp[2], `${tag} — new members ${r.bufs.length}, leaks ${JSON.stringify(hits)}; ${msg}`);
      else check(wrote > 0 && !hits.length && (!exp[1] || exp[1].test(r.text + " " + all.map(b => b.toString("utf8")).join(" "))), `${tag} — wrote/sent ${wrote}, leaks ${JSON.stringify(hits)}; ${msg}`);
      await page.context().close();
    }
  }
  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  /* the creation paths of 1.2.3 (« D'après une source », « Aléatoire ») × the hard rules: the sibling test, run here */
  if (!ONLY) { const cw = path.join(WORK, "creation"); const r = spawnSync(process.execPath, [path.join(__dirname, "creation_matrix_test.js"), ROOT, cw], { encoding: "utf8" });
    const tail = (r.stdout || "").trim().split("\n").slice(-2).join(" / ");
    check(r.status === 0, "creation paths × hard rules (tests/matrix/creation_matrix_test.js): " + tail + (r.status ? "\n" + (r.stdout || "").split("\n").filter(l => l.startsWith("FAIL")).join("\n") + (r.stderr || "").slice(-400) : ""));
    if (r.status === 0) console.log("ok   creation paths × hard rules: " + tail); }
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true });
  console.log(`${cells} cells (${BUILDER_OUT.length} builder outputs + ${PLAYER_OUT.length} player outputs × ${Object.keys(CASES).length} cases)`);
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
