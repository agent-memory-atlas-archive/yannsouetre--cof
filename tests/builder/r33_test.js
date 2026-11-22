#!/usr/bin/env node
/* Builder (COF 1.2.3, r33 — the last lot before the freeze; the owner's « anomalie majeure »: a build that fails says nothing).
   R1  an image the build has to re-encode and that this browser cannot decode (a text file named .jpg, a truncated JPEG, a HEIC-like blob,
       a zero-byte file) is said BEFORE the build — an error line at step 7 and in the guided « 8. Fichier » summary (the sentence of the build's
       own failure), so « Aucune erreur : le fichier peut être construit. » is no longer shown; the build is refused by the checks, as for any
       error. With « conserver » for the size and the format the bytes are kept: no line, the file builds. A valid JPEG named images.jfif
       (type image/jpeg, image/pjpeg or EMPTY) is no problem. A build that still fails (the file on disk changed after it was chosen: his
       likely case) says so in a window, in every mode (advanced, simple, guided, « Ouvrir dans le player », export of a part, PNG card,
       SOUL.md), the buttons come back. Untouched rebuilds of the examples are byte-identical (timestamps aside) to the r32 page's.
   R2  a merged file whose licence mark comes from one character: the sentence of step 7 (ipMergeLines) is also in « Construire le .cof ? »,
       « Ouvrir dans le player ? », « Exporter le .cof ? » (only for the characters written).
   Usage: node tests/builder/r33_test.js [repo-root] [work-dir]. Exit code 1 on any failure. ONLY=R1|bytes|R2|R3 runs one part.
   OLD=<path of an unmodified builder/index.html> compares the untouched rebuilds with that page; without OLD this part is skipped, and the test says so. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-r33-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli"), env: Object.assign({}, process.env, { PYTHONPATH: path.join(ROOT, "cli") }) });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
/* the old page (for the byte comparison) is served under /old-builder/ next to the current tree */
const OLD = process.env.OLD || "";
const server = http.createServer((q, s) => { const u = decodeURIComponent(q.url.split("?")[0].split("#")[0]);
  if (u === "/old-builder/" || u === "/old-builder/index.html") { try { s.writeHead(200, { "content-type": mime[".html"] }); return s.end(fs.readFileSync(OLD)); } catch (e) { s.writeHead(404); return s.end(); } }
  let f = path.join(ROOT, u); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const EX = path.join(ROOT, "spec", "examples");
const JPG = fs.readFileSync(path.join(EX, "10-clara-mercier", "elements", "appearance", "a1", "body.front.jpg"));
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(12), Buffer.alloc(400, 7)]);
const F = (name, type, buf) => ({ name, type, b64: buf.toString("base64") });
const BAD = {
  text: F("texte.jpg", "image/jpeg", Buffer.from("ceci n'est pas une image\n".repeat(20))),
  trunc: F("coupee.jpg", "image/jpeg", JPG.subarray(0, 600)),
  heic: F("photo.jpg", "image/jpeg", HEIC),
  zero: F("vide.jpg", "image/jpeg", Buffer.alloc(0)),
};
const JFIF = { jpeg: F("images.jfif", "image/jpeg", JPG), pjpeg: F("images.jfif", "image/pjpeg", JPG), empty: F("images.jfif", "", JPG) };
const SENT = n => `L'image « ${n} » ne peut pas être lue (fichier abîmé ou format que ce navigateur ne décode pas) : remplacez-la, retirez-la, ou choisissez « conserver » pour la taille et le format des images.`;

(async () => {
  await new Promise(res => server.listen(0, res)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  async function open(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1440, height: 900 } });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(x => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", x.lang || "fr"); } } catch (e) { }
      window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; }, { lang: o.lang });
    const p = await ctx.newPage(); p.dialogs = []; p.errs = [];
    p.on("pageerror", e => { p.errs.push(e.message); errors.push(e.message); }); p.on("dialog", d => { p.dialogs.push(d.type() + ":" + d.message()); d.accept().catch(() => { }); });
    await p.goto(BASE + (o.page || "/builder/") + (o.q || "")); await p.waitForTimeout(300); p.ctx = ctx; return p;
  }
  const close = async p => { await p.close(); await p.ctx.close(); };
  const W = p => p.waitForTimeout(80);
  const nCof = p => p.evaluate(() => window.__dl.filter(b => b.type === "application/vnd.cof.character+zip").length);
  /* every in-page confirmation answered with its primary button; returns when a .cof was handed over or nothing is going on any more */
  const run = async (p, click, o) => { o = o || {}; const n0 = await nCof(p); const d0 = p.dialogs.length; const titles = []; await Promise.resolve(click()).catch(e => titles.push({ h: "click failed", body: String(e).slice(0, 200) })); await p.waitForTimeout(300);
    let idle = 0;
    for (let i = 0; i < 160; i++) {
      if (await nCof(p) > n0 && !(await p.evaluate(() => document.querySelector("#busy.on")))) break;
      const t = await p.evaluate(() => { const d = document.querySelector("#dlg.on"); if (!d) return null; const r = { h: d.querySelector("h3").textContent, body: d.querySelector(".dbody").textContent }; const b = d.querySelector(".dbtns .primary"); if (b) b.click(); return r; });
      if (t) { titles.push(t); idle = 0; } else { const busy = await p.evaluate(() => !!document.querySelector("#busy.on") || (typeof _building !== "undefined" && _building)); idle = busy ? 0 : idle + 1; if (idle > 6) break; }
      await p.waitForTimeout(250); }
    await p.waitForTimeout(300); return { built: (await nCof(p)) > n0, alerts: p.dialogs.slice(d0), titles }; };
  const probeIdle = async p => { for (let i = 0; i < 60; i++) { const b = await p.evaluate(() => (typeof _probeRun !== "undefined" && (_probeRun || _probeQ.length)) || (typeof _dupBusy !== "undefined" && _dupBusy)); if (!b) break; await p.waitForTimeout(100); } await p.waitForTimeout(250); };
  const lockFree = p => p.evaluate(() => !_building && ["#btnBuild", "#e_build", "#btnToPlayer"].every(s => { const b = document.querySelector(s); return !b || !b.disabled; }));
  /* the advanced mode: a character « bip » (adult, fictional) with one face image given through the variant's own handler */
  const advanced = async (p, file, o) => { o = o || {};
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); await p.fill("#identityList [data-i=name]", "bip"); await W(p);
    await p.evaluate(async ({ f }) => { const id = S.identities[S.defaultIdentity]; const v0 = Object.values(S.elements.personality?.variants || {})[0];
      const vid = addVariant("appearance", { kind: "face", label: "Visage" }); const v = variants("appearance")[vid];
      await onFiles("appearance", vid, v, "image", [new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.type })]);
      for (const a of S.assets) if (v.images.includes(a.id)) { a.age = 30; } v.age = 30; renderPanel && renderPanel(); }, { f: file });
    await W(p); };
  const checksOf = async p => { await p.evaluate(() => go("checks")); await probeIdle(p);
    return p.evaluate(() => ({ head: (document.querySelector("#issueList [data-checkshead]") || {}).textContent || "", err: [...document.querySelectorAll("#issueList .iblk-err li")].map(x => x.textContent), codes: runChecks().filter(i => i.sev === "error").map(i => i.code + ":" + i.msg) })); };

  if (!process.env.ONLY || process.env.ONLY === "R1") {
  /* ---------- R1-0: what the browser decodes (the probe and the build agree) ---------- */
  { const p = await open({ q: "?nowelcome" });
    for (const [k, f] of Object.entries(Object.assign({}, BAD, JFIF))) {
      const r = await p.evaluate(async ({ f }) => { const b = new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.type });
        try { await processImage(b, { path: "elements/appearance/a1/head.front.jpg", subject: "head", _name: f.name }, { maxside: "1024", fmt: "jpeg" }); return "ok"; } catch (e) { return e.message; } }, { f });
      const bad = k in BAD; check(bad ? r === SENT(f.name) : r === "ok", `R1-0 build of « ${f.name} » (${JSON.stringify(f.type)}, ${k}): ${bad ? "the sentence" : "re-encoded"} — ${r.slice(0, 70)}`);
    }
    await close(p); }

  /* ---------- R1 advanced: said at step 7, refused by the checks, « conserver » keeps the bytes ---------- */
  for (const k of Object.keys(BAD)) {
    const f = BAD[k]; const p = await open({ q: "?nowelcome" }); await advanced(p, f);
    const c = await checksOf(p);
    check(c.codes.some(x => x === "img-unreadable:" + SENT(f.name)) && c.err.some(x => x.includes(SENT(f.name))) && !/Aucune erreur/.test(c.head), `R1 advanced (${k}): step 7 has the error line « ${SENT(f.name).slice(0, 50)}… », no « Aucune erreur » ` + JSON.stringify({ head: c.head, codes: c.codes }));
    const r = await run(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    check(!r.built && r.alerts.some(a => a.includes(SENT(f.name))) && await lockFree(p), `R1 advanced (${k}): « Construire et télécharger » → refused in a window naming the image, buttons back ` + JSON.stringify(r.alerts));
    if (k === "text") {
      await p.evaluate(() => { go("build"); document.getElementById("b_maxside").value = "0"; document.getElementById("b_imgfmt").value = "keep"; });
      const c2 = await checksOf(p);
      check(!c2.codes.some(x => /^img-unreadable/.test(x)), "R1 advanced: « conserver » for size and format → no line (the bytes are kept) " + JSON.stringify(c2.codes));
      const r2 = await run(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
      const kept = r2.built && await p.evaluate(async b64 => { const want = atob(b64); const blob = window.__dl.filter(b => b.type === "application/vnd.cof.character+zip").pop(); const z = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < z.length; i++) s += String.fromCharCode(z[i]); return s.includes(want); }, f.b64);
      check(kept, "R1 advanced: with « conserver » the file builds and holds the image's bytes as given");
    }
    await close(p); }

  /* a valid JPEG named images.jfif, whatever type the system gives it: no line, it builds, re-encoded as .jpg */
  for (const k of Object.keys(JFIF)) {
    const p = await open({ q: "?nowelcome" }); await advanced(p, JFIF[k]);
    const c = await checksOf(p);
    const r = await run(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    const jpg = r.built && await p.evaluate(() => S._lastBuilt && JSON.stringify(Object.keys(S._lastBuilt)).length > 0 && S.assets.some(a => /\.jpg$/.test(archiveName(a))));
    check(!c.codes.length && r.built && !r.alerts.length && jpg, `R1 advanced: a valid JPEG « images.jfif » typed ${JSON.stringify(JFIF[k].type)} → no error, built, no window ` + JSON.stringify({ codes: c.codes, alerts: r.alerts }));
    await close(p); }

  /* ---------- R1 simple mode ---------- */
  const simple = async (p, f) => { await p.evaluate(() => { if (MODE !== "easy") setMode("easy"); }); await p.fill("#e_name", "bip"); await W(p);
    await p.evaluate(({ f }) => { const i = document.getElementById("e_file"); const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.type })); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); }, { f });
    await p.waitForTimeout(500); await p.evaluate(() => { const a = document.getElementById("e_ageless"); if (a && !a.checked) a.click(); }); await W(p); };
  { const p = await open({ q: "?nowelcome" }); await simple(p, BAD.text);
    const r = await run(p, () => p.evaluate(() => document.getElementById("e_build").click()));
    const banner = await p.evaluate(() => (document.querySelector("#e_log [data-ebanner]") || {}).textContent || "");
    check(!r.built && banner.includes(SENT("texte.jpg")) && await lockFree(p), "R1 simple: « Construire » → the banner of the simple mode names the image with the sentence (before any build) " + JSON.stringify({ banner: banner.slice(0, 120), alerts: r.alerts }));
    await close(p); }
  { const p = await open({ q: "?nowelcome" }); await simple(p, JFIF.empty);
    const r = await run(p, () => p.evaluate(() => document.getElementById("e_build").click()));
    check(r.built && !r.alerts.length, "R1 simple: a valid images.jfif with an empty type builds " + JSON.stringify(r.alerts));
    await close(p); }

  /* ---------- R1 guided mode ---------- */
  const guidedImg = async (p, fileOrPath) => { await p.fill("#gq_name", "bip"); await p.press("#gq_name", "Enter"); await W(p);
    await p.click('#welcome .gcur [data-gch="human"]'); await W(p); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 1 of 1.2.3.1: shape, then the age card */ await p.click('#welcome .gcur [data-gch="fiction"]'); await W(p);
    const imgSec = await p.evaluate(() => GSECTIONS.findIndex(s_ => s_.qs && s_.qs.some(q => q.kind === "images")));
    await p.evaluate(i => { G.sec = i; G.reached.add(i); gRender(); }, imgSec); await W(p);
    if (typeof fileOrPath === "string") await (await p.$("#welcome [data-gimgfile]")).setInputFiles(fileOrPath);
    else await p.evaluate(({ f }) => { const i = document.querySelector("#welcome [data-gimgfile]"); const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.type })); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); }, { f: fileOrPath });
    await p.waitForTimeout(600);
    const n = await p.evaluate(() => S.assets.filter(a => a.role === "view").length);
    await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); await probeIdle(p);
    return n; };
  const gSummary = p => p.evaluate(() => ({ ok: (document.querySelector("#welcome .gchecks .gok") || {}).textContent || "", err: [...document.querySelectorAll("#welcome .gchecks .glist.err li")].map(x => x.textContent), dis: !!document.querySelector("#welcome [data-gbuild][disabled]") }));
  { const p = await open({ q: "?guide" }); const n = await guidedImg(p, BAD.text);
    const s = await gSummary(p);
    check(n === 1 && !s.ok && s.err.some(x => x.includes(SENT("texte.jpg"))) && s.dis, "R1 guided: « 8. Fichier » lists the error (the sentence), no « Aucune erreur », « Construire le fichier » disabled " + JSON.stringify(s));
    await close(p); }
  { const p = await open({ q: "?guide" }); const n = await guidedImg(p, JFIF.empty);
    const s = await gSummary(p); const r = await run(p, () => p.click("#welcome [data-gbuild]"));
    check(n === 1 && /Aucune erreur/.test(s.ok) && r.built && !r.alerts.length, "R1 guided: a valid images.jfif with an empty type → « Aucune erreur », built " + JSON.stringify({ s, alerts: r.alerts }));
    await close(p); }

  /* ---------- R1: the file on disk changed after it was chosen (his likely case): the build fails, and says so in a window, in every mode ---------- */
  const disk = path.join(WORK, "images.jfif");
  const stale = () => fs.writeFileSync(disk, Buffer.concat([JPG, Buffer.from([0])]));
  { fs.writeFileSync(disk, JPG); const p = await open({ q: "?guide" }); const n = await guidedImg(p, disk);
    const s = await gSummary(p); stale();
    const r = await run(p, () => p.click("#welcome [data-gbuild]"));
    check(n === 1 && /Aucune erreur/.test(s.ok) && !r.built && r.titles.some(t => t.h === "Construire le .cof ?") && r.alerts.some(a => a.includes("échec : " + SENT("images.jfif"))) && await lockFree(p), "R1 guided: the image changed on disk after it was chosen → « Confirmer et construire » → a window « échec : L'image « images.jfif » ne peut pas être lue … », buttons back " + JSON.stringify({ s: s.ok, alerts: r.alerts }));
    await close(p); }
  const advDisk = async p => { fs.writeFileSync(disk, JPG); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); await p.fill("#identityList [data-i=name]", "bip"); await W(p);
    await p.evaluate(() => { const i = document.createElement("input"); i.type = "file"; i.id = "__fi"; document.body.appendChild(i); }); await p.setInputFiles("#__fi", disk);
    await p.evaluate(async () => { const vid = addVariant("appearance", { kind: "face", label: "Visage" }); const v = variants("appearance")[vid]; await onFiles("appearance", vid, v, "image", [document.getElementById("__fi").files[0]]); for (const a of S.assets) if (v.images.includes(a.id)) a.age = 30; v.age = 30; });
    const c = await checksOf(p); stale(); return c; };
  { const p = await open({ q: "?nowelcome" }); const c = await advDisk(p);
    const r = await run(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    check(!c.codes.length && !r.built && r.alerts.some(a => a.includes("échec : " + SENT("images.jfif"))) && await lockFree(p), "R1 advanced: changed on disk → « Construire et télécharger » → the window « échec : … » " + JSON.stringify(r.alerts));
    const r2 = await run(p, () => p.evaluate(() => { document.getElementById("btnToPlayer").click(); }));
    check(!r2.built && r2.alerts.some(a => a.includes("échec : " + SENT("images.jfif"))) && await lockFree(p), "R1 « Ouvrir dans le player »: the window « échec : … » " + JSON.stringify(r2.alerts));
    const r3 = await run(p, () => p.evaluate(() => { exportPresets(Object.keys(S.presets), "bip"); }));
    check(!r3.built && r3.alerts.some(a => a.includes("échec : " + SENT("images.jfif"))), "R1 « Exporter un personnage (.cof) »: the window « échec : … » " + JSON.stringify(r3.alerts));
    const r4 = await run(p, () => p.evaluate(() => { document.getElementById("btnExportPng").click(); }));
    check(r4.alerts.some(a => a.startsWith("alert:échec : ") && a.includes("images.jfif")) && !p.errs.some(e => /decod/i.test(e)), "R1 « Exporter la carte de personnage (PNG) »: the face cannot be read → the window « échec : … » (no silent error) " + JSON.stringify({ alerts: r4.alerts, errs: p.errs }));
    await close(p); }
  { fs.writeFileSync(disk, JPG); const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "easy") setMode("easy"); }); await p.fill("#e_name", "bip"); await W(p);
    await p.setInputFiles("#e_file", disk); await p.waitForTimeout(500); await p.evaluate(() => { const a = document.getElementById("e_ageless"); if (a && !a.checked) a.click(); }); await W(p);
    await p.evaluate(() => runChecks()); await probeIdle(p); stale();
    const r = await run(p, () => p.evaluate(() => document.getElementById("e_build").click()));
    const log = await p.evaluate(() => document.getElementById("e_log").textContent);
    check(!r.built && r.alerts.some(a => a.includes("échec : " + SENT("images.jfif"))) && log.includes(SENT("images.jfif")) && await lockFree(p), "R1 simple: changed on disk → a window « échec : … » (and the log line) " + JSON.stringify({ alerts: r.alerts, log: log.slice(0, 80) }));
    await close(p); }
  try { fs.unlinkSync(disk); } catch (e) { }

  }
  /* ---------- R1: untouched rebuilds of the examples (and a new character with one re-encoded image) are byte-identical to the r32 page's,
     timestamps aside (manifest: provenance.modified, completeness.computed_at) ---------- */
  if (process.env.ONLY && process.env.ONLY !== "bytes") { } else if (!OLD) console.log("info R1 bytes: skipped — set OLD=<path of an unmodified builder/index.html> to compare the untouched rebuilds");
  else if (!fs.existsSync(OLD)) check(false, "R1 bytes: the unmodified page is missing (" + OLD + ")");
  else {
    const cofs = [];
    for (const d of fs.readdirSync(EX).filter(x => fs.statSync(path.join(EX, x)).isDirectory()).sort()) {
      const cp = path.join(WORK, "ex-" + d); fs.rmSync(cp, { recursive: true, force: true }); fs.cpSync(path.join(EX, d), cp, { recursive: true });
      const out = path.join(WORK, d + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", cp, "-o", out, "--force"]); fs.rmSync(cp, { recursive: true, force: true });
      if (r.status === 0) cofs.push(out); else check(false, "R1 bytes: cof pack " + d + " " + (r.stdout + r.stderr).slice(0, 200)); }
    for (const f of fs.readdirSync(path.join(ROOT, "viewer", "samples")).filter(x => /\.cof$/.test(x))) cofs.push(path.join(ROOT, "viewer", "samples", f));
    const buildOf = async (page, f) => { const p = await open({ page, q: "?nowelcome" });
      await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); window.__prev = S.loadedManifest; });
      if (f) { await p.setInputFiles("#fileOpen", f); await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(400); }
      else await advanced(p, JFIF.empty);
      const r = await run(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
      const b64 = r.built ? await p.evaluate(async () => { const blob = window.__dl.filter(b => b.type === "application/vnd.cof.character+zip").pop(); const z = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < z.length; i += 0x8000) s += String.fromCharCode.apply(null, z.subarray(i, i + 0x8000)); return btoa(s); }) : "";
      await close(p); return b64; };
    const CMP = `import sys,zipfile,json
def norm(m,new):
    if new:
        import re; m=re.sub(r'"(a-[a-z0-9-]*?)-[a-z0-9]{4}"',r'"\\1-X"',m.decode("utf8"))   # a new asset's random id suffix
    m=json.loads(m)
    def strip(o):
        if isinstance(o,dict):
            for k in ("modified","computed_at","creation_date","modification_date"): o.pop(k,None)
            for v in o.values(): strip(v)
        elif isinstance(o,list):
            for v in o: strip(v)
    strip(m)
    if new:
        for k in ("id","created"): m.pop(k,None); m.get("provenance",{}).pop(k,None)
    return m
a,b,new=zipfile.ZipFile(sys.argv[1]),zipfile.ZipFile(sys.argv[2]),sys.argv[3]=="1"
na,nb=a.namelist(),b.namelist()
if na!=nb: print("names differ",sorted(set(na)^set(nb))[:5]); sys.exit(1)
for n in na:
    x,y=a.read(n),b.read(n)
    if n=="manifest.json":
        if norm(x,new)!=norm(y,new):
            import difflib; print("manifest differs",[l for l in difflib.unified_diff(json.dumps(norm(x,new),indent=1).splitlines(),json.dumps(norm(y,new),indent=1).splitlines(),lineterm="",n=0)][:12]); sys.exit(1)
    elif new and n.endswith(".json"): continue
    elif n.endswith("card.json") and norm(x,False)==norm(y,False): continue
    elif x!=y:
        import difflib; print("differs",n,[l for l in difflib.unified_diff(x.decode("utf8","replace").splitlines(),y.decode("utf8","replace").splitlines(),lineterm="",n=0)][:8]); sys.exit(1)
print("same",len(na))`;
    const cmpPy = path.join(WORK, "cmp.py"); fs.writeFileSync(cmpPy, CMP);
    for (const f of [...cofs, null]) {
      if (process.env.BYTES && !(f ? path.basename(f) : "new").includes(process.env.BYTES)) continue;
      const nw = await buildOf(process.env.OLDOLD ? "/old-builder/" : "/builder/", f), od = await buildOf("/old-builder/", f);
      const fa = path.join(WORK, "new.cof"), fb = path.join(WORK, "old.cof"); fs.writeFileSync(fa, Buffer.from(nw, "base64")); fs.writeFileSync(fb, Buffer.from(od, "base64"));
      const r = spawnSync("python3", [cmpPy, fa, fb, f ? "0" : "1"], { encoding: "utf8", cwd: WORK });
      check(nw && od && r.status === 0, `R1 bytes: ${f ? path.basename(f) : "a new character with images.jfif (re-encoded)"} rebuilt untouched — same entries and bytes as the r32 page (timestamps aside): ${(r.stdout + r.stderr).trim()}`);
      fs.rmSync(fa, { force: true }); fs.rmSync(fb, { force: true }); }
    for (const f of cofs) if (f.startsWith(WORK)) fs.rmSync(f, { force: true });
  }

  /* ---------- R2: a merged file's licence consequence, also in the windows that write a .cof (only for the characters written) ---------- */
  if (!process.env.ONLY || process.env.ONLY === "R2") {
    const p = await open({ q: "?nowelcome" });
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); window.__prev = S.loadedManifest; });
    await p.setInputFiles("#fileOpen", path.join(ROOT, "viewer", "samples", "clara-martien.cof"));
    await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(400);
    const ids = await p.evaluate(() => { const k = Object.keys(S.identities); const I = S.identities[k[1]]; I.franchise = "Zorbland Chronicles"; I.ip = "licensed"; S.perms.modification = "allowModification"; for (const x of Object.values(S.identities)) if (x.perms) x.perms.modification = "allowModification"; return k; });
    const T = await p.evaluate(() => runChecks().filter(i => i.code === "ip-merged").map(i => i.msg));
    const dlg = (kind, only) => p.evaluate(async ({ kind, only }) => { S._planOnly = only ? new Set(only) : null; const pr = confirmWrite(kind); let r = null;
      for (let i = 0; i < 100 && !r; i++) { await new Promise(z => setTimeout(z, 50)); const d = document.querySelector("#dlg.on"); if (d) { r = { h: d.querySelector("h3").textContent, b: d.querySelector(".dbody").textContent }; const c = d.querySelector('.dbtns button[data-v="false"]') || [...d.querySelectorAll(".dbtns button")].find(x => !x.classList.contains("primary")); if (c) c.click(); } }
      await pr; S._planOnly = null; return r; }, { kind, only });
    check(T.length === 1 && /^Fusion : la mention de licence \(Zorbland Chronicles\) vient de « /.test(T[0]), "R2: step 7 has the merge line " + JSON.stringify(T));
    /* D13 = B (owner, 22 Nov.): in the windows, the licence consequence is now the rights paragraph (« « … » est déclaré original, mais
       « … » est déclaré personnage d'une franchise / sous droits tiers. Le fichier sera donc déclaré « non original »… »), in place of the merge line it repeats; the
       card exports (PNG, SOUL.md) carry the file's mark, so they say it too; the names typed by the user are isolated (U+2068 … U+2069, M3) */
    const nm1 = await p.evaluate(k => S.identities[k].name, ids[1]);
    const RL = `mais « \u2068${nm1}\u2069 » est déclaré personnage d'une franchise / sous droits tiers. Le fichier sera donc déclaré « non original ».`;
    for (const [kind, h3, only, want] of [["cof", "Construire le .cof ?", null, true], ["player", "Ouvrir dans le player ?", null, true], ["part", "Exporter le .cof ?", ids, true], ["part", "Exporter le .cof ?", [ids[1]], false], ["part", "Exporter le .cof ?", [ids[0]], false], ["png", "Exporter la carte de personnage (PNG) ?", null, true], ["soul", "Exporter SOUL.md + IDENTITY.md ?", null, true]]) {
      const r = await dlg(kind, only);
      check(r && r.h === h3 && r.b.includes(RL) === want && !r.b.includes(T[0]), `R2: « ${h3} »${only ? " (characters written: " + only.join(", ") + ")" : ""} ${want ? "says" : "does not say"} the rights line (and never the merge line twice)` + (r ? "" : " [no dialog]")); }
    await close(p); }

  console.log(errors.length ? "page errors: " + JSON.stringify(errors.slice(0, 5)) : "no page error");
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
