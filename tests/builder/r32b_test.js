#!/usr/bin/env node
/* Builder (COF 1.2.3, r32-B — the last corrections before the freeze, second part):
   Y4  in the guided mode, a file dropped on the guided screen OUTSIDE the dashed zone never leaves the guided mode: on an image question the
       image joins the question; on a text question the error line says so and nothing is added; a .cof asks « Ouvrir ce .cof ? » first
       (cancel → the guided screen stays). Outside the guided mode nothing changes (the welcome screen still imports the dropped image).
   DUP two images of one variant with the same bytes → a line under « À relire » at step 7 (the twin of cof validate's « same image — keep one »);
       one removed → no line; two different images → no line; adding the same file twice stays allowed.
   BUSY a second activation of a build button while a build runs (the focus is back on the button, so an Enter) started a second build:
       now every build button is disabled during a build, a second call does nothing, and they come back on every exit.
   W1  a leftover of an abandoned empty session (an extra preset, a tag, a Rights-step answer) makes the page « dirty »: 🏠 asks, and after
       « Revenir à l'accueil » (a reload) the next character starts blank — the guided file has ONE preset. A pristine page (after a change of
       language, theme, mode, the ⚙ settings, a creator name, a visit of every step) asks nothing; 🏠 right after a build still goes home at once.
   Y4b cancelling « Photos en vrac ? » (an image without a card, imported in the advanced mode) leaves no empty « import » personality variant.
   Usage: node tests/builder/r32b_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-r32b-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const EX = path.join(ROOT, "spec", "examples");
const fileOf = (p, name, type) => ({ name: name || path.basename(p), type: type || "image/jpeg", b64: fs.readFileSync(p).toString("base64") });
/* a plain PNG square of one colour (no card, no text): what the owner's coloured squares were */
const zlib = require("zlib");
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const png = (rgb, n) => { n = n || 64; const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 2; const row = Buffer.alloc(1 + 3 * n); for (let i = 0; i < n; i++) { row[1 + 3 * i] = rgb[0]; row[2 + 3 * i] = rgb[1]; row[3 + 3 * i] = rgb[2]; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(n).fill(row)))), chunk("IEND", Buffer.alloc(0))]); };
const pngFile = (name, rgb) => ({ name, type: "image/png", b64: png(rgb).toString("base64") });
const RED = pngFile("rouge.png", [200, 30, 30]), BLUE = pngFile("bleu.png", [30, 30, 200]);
const IMG1 = fileOf(path.join(EX, "10-clara-mercier", "elements", "appearance", "a1", "body.front.jpg"), "photo.jpg");
const IMG2 = fileOf(path.join(EX, "03-clara-photos", "elements", "appearance", "f1", "head.front.jpg"), "autre.jpg");
/* a .cof to drop: packed from a copy of an example (cof pack rewrites the folder it packs: never the repo's copy) */
const src = path.join(WORK, "src10"); fs.rmSync(src, { recursive: true, force: true }); fs.cpSync(path.join(EX, "10-clara-mercier"), src, { recursive: true });
const CLARA = path.join(WORK, "clara.cof"); { const r = py(["-m", "cof_cli.cli", "pack", src, "-o", CLARA, "--force"]); if (r.status !== 0) throw new Error(r.stdout + r.stderr); }
const COF = fileOf(CLARA, "clara.cof", "application/vnd.cof.character+zip");

(async () => {
  await new Promise(res => server.listen(0, res)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  async function open(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1440, height: 900 } });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(x => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", x.lang || "fr"); } } catch (e) { }
      window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; }, { lang: o.lang });
    const p = await ctx.newPage(); p.dialogs = []; p.dismiss = false;
    p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => { p.dialogs.push(d.type() + ":" + d.message()); (p.dismiss ? d.dismiss() : d.accept()).catch(() => { }); });
    await p.goto(BASE + "/builder/" + (o.q || "")); await p.waitForTimeout(300); p.ctx = ctx; return p;
  }
  const close = async p => { await p.close(); await p.ctx.close(); };
  const W = p => p.waitForTimeout(90);
  /* a drop of real files (bytes) on an element, as the browser dispatches it */
  const dropOn = async (p, sel, files) => { await p.evaluate(({ sel, files }) => { const el = document.querySelector(sel); if (!el) throw new Error("no element " + sel); const dt = new DataTransfer();
    for (const f of files) dt.items.add(new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.type }));
    el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); }, { sel, files }); await p.waitForTimeout(900); };
  const gState = p => p.evaluate(() => ({ guided: welcomeIsOn() && WSTEPS[_wcStep]?.id === "guide" && !!document.querySelector("#welcome .ghead"), cur: document.querySelector("#welcome .gcur")?.dataset.gcur || "",
    err: (document.querySelector("#welcome .gcur p.gerr:not([hidden])") || {}).textContent || "", imgs: gImgList().map(([, v]) => v.kind + ":" + (v.images || []).length).join(","),
    app: Object.keys(variants("appearance")).length, pers: Object.values(variants("personality")).map(v => v.kind).join(","), assets: S.assets.length, loaded: !!S.loadedManifest,
    dlg: (document.querySelector("#dlg.on h3") || {}).textContent || "" }));
  const pick = async (p, v) => { await p.click(`#welcome .gcur [data-gch="${v}"]`); await W(p); };
  const skip = async p => { await p.click("#welcome .gcur [data-gskip]"); await W(p); };
  const next = async p => { await p.click("#welcome [data-gnext]"); await W(p); };
  /* the guided mode up to « Qui est-il ? Décrivez-le. » (a text question), then up to the images question */
  const toDesc = async p => { await p.fill("#gq_name", "Lou Test"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "human"); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 1 of 1.2.3.1: shape, then the age card */ await pick(p, "fiction"); await next(p); };
  const toImages = async p => { await toDesc(p); await p.fill("#gq_desc", "Lou restaure des tableaux."); await p.click("#welcome [data-gok]"); await W(p); await skip(p); await skip(p); await next(p); };
  const MSG = "Rien n'a été ajouté : déposez le fichier dans la zone en pointillés d'une question qui demande ce type de fichier.";

  /* ---------- Y4: guided mode, an image dropped outside the zone on the images question → it joins the question ---------- */
  { const p = await open({ q: "?guide" }); await toImages(p);
    const s0 = await gState(p);
    await dropOn(p, "#welcome .gmain h3", [IMG1]);
    const s1 = await gState(p);
    check(s0.guided && s0.cur === "imgs" && s1.guided && s1.cur === "imgs" && s1.imgs === "face:1" && !s1.err && !p.dialogs.length, "Y4: an image dropped outside the dashed zone on the images question joins it (« visage · 1 fichier »), the guided screen stays, no dialog " + JSON.stringify({ s0, s1, d: p.dialogs }));
    await dropOn(p, "#welcome .glist", [IMG2]);
    const s2 = await gState(p);
    check(s2.guided && s2.imgs === "face:2" && !p.dialogs.length, "Y4: a second image dropped on the list (outside the zone) joins the same kind « visage · 2 fichiers » " + JSON.stringify(s2));
    /* a drop inside the zone is unchanged */
    await dropOn(p, "#welcome .gcur [data-gdrop]", [IMG1]);
    const s3 = await gState(p);
    check(s3.guided && s3.imgs === "face:3" && !p.dialogs.length, "Y4: a drop inside the zone still adds the image " + JSON.stringify(s3));
    /* a text file dropped outside the zone of the images question: the zone does not take it → the sentence, nothing added */
    await dropOn(p, "#welcome .gmain h3", [{ name: "notes.txt", type: "text/plain", b64: Buffer.from("bonjour").toString("base64") }]);
    const s4 = await gState(p);
    check(s4.guided && s4.imgs === "face:3" && s4.err === MSG && s4.app === s3.app && s4.pers === s3.pers && !p.dialogs.length, "Y4: a text file dropped outside the zone of the images question → « " + MSG + " », nothing added " + JSON.stringify(s4));
    await close(p); }

  /* ---------- Y4: a text question → the sentence, nothing added, the guided screen stays ---------- */
  { const p = await open({ q: "?guide" }); await toDesc(p);
    const s0 = await gState(p);
    await dropOn(p, "#welcome .gmain h3", [IMG1]);
    const s1 = await gState(p);
    check(s0.cur === "desc" && s1.guided && s1.cur === "desc" && s1.err === MSG && s1.app === s0.app && s1.pers === s0.pers && s1.assets === s0.assets && !p.dialogs.length, "Y4: an image dropped on a text question → the error line « " + MSG + " »; nothing added; the guided screen stays " + JSON.stringify({ s0, s1, d: p.dialogs }));
    /* the answer typed afterwards still validates (the sentence does not block anything) */
    await p.fill("#gq_desc", "Lou restaure des tableaux."); await p.click("#welcome [data-gok]"); await W(p);
    const s2 = await gState(p);
    check(s2.guided && s2.cur !== "desc" && !s2.err, "Y4: the next answer clears the sentence " + JSON.stringify(s2));
    await close(p); }

  /* ---------- Y4: the six languages of the sentence ---------- */
  { const p = await open({ q: "?guide" });
    const tr = await p.evaluate(m => ["fr", "en", "de", "es", "ja", "zh"].map(l => [l, l === "fr" ? m : (I18N[l] || {})[m] || ""]), MSG);
    check(tr.every(([, s]) => s && s.length > 20) && new Set(tr.map(x => x[1])).size === 6, "Y4: the sentence exists in six languages " + JSON.stringify(tr));
    await close(p); }

  /* ---------- Y4: a .cof dropped outside the zone in the guided mode: « Ouvrir ce .cof ? » first ---------- */
  { const p = await open({ q: "?guide" }); await toDesc(p);
    await dropOn(p, "#welcome .gmain h3", [COF]);
    const s1 = await gState(p);
    check(s1.guided && s1.dlg === "Ouvrir ce .cof ?" && !s1.loaded, "Y4: a .cof dropped on the guided screen with work in it asks « Ouvrir ce .cof ? » before anything " + JSON.stringify(s1));
    await p.evaluate(() => document.querySelector('#dlg.on .dbtns button[data-v=""]').click()); await p.waitForTimeout(400);
    const s2 = await gState(p);
    check(s2.guided && s2.cur === "desc" && !s2.loaded && !s2.dlg, "Y4: « Annuler » → the guided screen stays, nothing opened " + JSON.stringify(s2));
    await dropOn(p, "#welcome .gmain h3", [COF]);
    await p.evaluate(() => document.querySelector('#dlg.on .dbtns button[data-v="go"]').click()); await p.waitForTimeout(2500);
    const s3 = await p.evaluate(() => ({ welcome: welcomeIsOn(), loaded: !!S.loadedManifest, name: (S.identities[S.defaultIdentity] || {}).name || "", mode: MODE }));
    check(!s3.welcome && s3.loaded && /Clara/.test(s3.name) && s3.mode === "advanced", "Y4: « Ouvrir quand même » → the .cof is opened in the advanced mode, as a .cof dropped on the builder is " + JSON.stringify(s3));
    await close(p); }
  /* nothing entered yet: the .cof opens at once (no work to lose), as on the rest of the builder */
  { const p = await open({ q: "?guide" });
    await dropOn(p, "#welcome .gmain h3", [COF]); await p.waitForTimeout(2000);
    const s = await p.evaluate(() => ({ welcome: welcomeIsOn(), loaded: !!S.loadedManifest, dlg: !!document.querySelector("#dlg.on") }));
    check(!s.welcome && s.loaded && !s.dlg, "Y4: a .cof dropped on an empty guided screen opens at once " + JSON.stringify(s));
    await close(p); }

  /* ---------- Y4: outside the guided mode nothing changes — an image dropped on the welcome screen is still imported ---------- */
  { const p = await open({ q: "?welcome" });
    const w0 = await p.evaluate(() => welcomeIsOn() && WSTEPS[_wcStep]?.id);
    await dropOn(p, "#welcome", [RED]); await p.waitForTimeout(500);
    const s = await p.evaluate(() => ({ welcome: welcomeIsOn(), app: Object.values(variants("appearance")).map(v => v.kind + ":" + (v.images || []).length).join(",") }));
    check(w0 === "start" && !s.welcome && s.app === "reference-set:1", "Y4: the welcome screen (not guided) still imports a dropped image as before (closed, the image in « Photos en vrac ») " + JSON.stringify({ w0, s, d: p.dialogs }));
    await close(p); }

  /* ---------- Y4b: advanced mode, an image without a card dropped on the welcome screen, « Photos en vrac ? » cancelled → no variant left ---------- */
  for (const accept of [false, true]) {
    const p = await open({ q: "?nowelcome" });
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); await p.fill("#identityList [data-i=name]", "Lou"); await W(p);
    const snap = () => p.evaluate(() => ({ pers: JSON.stringify(Object.entries(variants("personality")).map(([k, v]) => [k, v.kind])), app: Object.values(variants("appearance")).map(v => v.kind + ":" + (v.images || []).length).join(","),
      slots: JSON.stringify(Object.values(S.presets).map(x => x.slots.personality || [])), checks: JSON.stringify(runChecks().map(i => i.sev + ":" + i.msg)) }));
    const a = await snap();
    await p.evaluate(() => welcomeGo("start")); await W(p);
    p.dismiss = !accept; await dropOn(p, "#welcome", [RED]); await p.waitForTimeout(500);
    const b = await snap();
    const asked = p.dialogs.some(d => /^confirm:Cette image ne contient pas de fiche de personnage/.test(d));
    if (!accept) check(asked && b.pers === a.pers && b.slots === a.slots && b.app === a.app && b.checks === a.checks, "Y4b: « Photos en vrac ? » cancelled → no new personality variant, presets and checks (step « Contrôles ») unchanged " + JSON.stringify({ a, b, d: p.dialogs }));
    else check(asked && b.pers === a.pers && b.slots === a.slots && b.app === "reference-set:1", "Y4b: accepted → the image in « Photos en vrac », no import variant left (unchanged) " + JSON.stringify({ a, b }));
    await close(p); }

  /* ---------- DUP: two identical images in one variant → « À relire » at step 7 ---------- */
  { const p = await open({ q: "?nowelcome" });
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); await p.fill("#identityList [data-i=name]", "Lou"); await W(p);
    /* the images go through onFiles, the advanced mode's own handler of a variant's files */
    const add = (files, label) => p.evaluate(async ({ files, label }) => { const vid = addVariant("appearance", { kind: "face", label }); const v = variants("appearance")[vid];
      await onFiles("appearance", vid, v, "image", files.map(f => new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.type }))); return vid; }, { files, label });
    const checks = async () => { await p.evaluate(() => go("checks")); for (let i = 0; i < 40 && await p.evaluate(() => typeof _dupBusy !== "undefined" && _dupBusy); i++) await p.waitForTimeout(100); await p.waitForTimeout(200);
      return p.evaluate(() => ({ warn: [...document.querySelectorAll("#issueList .iblk-warn li")].map(x => x.textContent), err: [...document.querySelectorAll("#issueList .iblk-err li")].map(x => x.textContent).filter(x => /même image/.test(x)), all: runChecks().filter(i => i.code === "dup-image").map(i => i.sev + ":" + i.msg) })); };
    const vid = await add([RED, { ...RED, name: "rouge-copie.png" }], "Visage");
    const names = await p.evaluate(v => variants("appearance")[v].images.map(id => archiveName(S.assets.find(a => a.id === id))), vid);
    let c = await checks();
    const want = `appearance.${vid} « Visage » : « ${names[0]} » et « ${names[1]} » sont la même image (octets identiques) — gardez-en une.`;
    check(names.length === 2 && c.warn.some(x => x.includes(want)) && !c.err.length && c.all.length === 1 && /^minor:/.test(c.all[0]), "DUP: two identical images in one variant → under « À relire »: « " + want + " » (a warning, not an error) " + JSON.stringify(c));
    /* the build is not refused by it */
    check(await p.evaluate(() => !runChecks().some(i => i.code === "dup-image" && (i.sev === "error" || i.sev === "illegal"))), "DUP: never blocking");
    /* English */
    const en = await p.evaluate(() => I18N.en["« {a} » et « {b} » sont la même image (octets identiques) — gardez-en une."]);
    const tr = await p.evaluate(() => ["en", "de", "es", "ja", "zh"].map(l => (I18N[l] || {})["« {a} » et « {b} » sont la même image (octets identiques) — gardez-en une."] || ""));
    check(en === "“{a}” and “{b}” are the same image (identical bytes) — keep one." && tr.every(x => x.includes("{a}") && x.includes("{b}")), "DUP: six languages, both names kept " + JSON.stringify(tr));
    /* one removed → no line */
    await p.evaluate(v => removeFile("asset:" + variants("appearance")[v].images[1]), vid); await W(p);
    c = await checks();
    check(await p.evaluate(v => variants("appearance")[v].images.length, vid) === 1 && !c.all.length && !c.warn.some(x => /même image/.test(x)), "DUP: one of the two removed → no line " + JSON.stringify(c.all));
    /* two different images in one variant → no line; the same image in two different variants → no line (one variant only, as asked) */
    const vid2 = await add([RED, BLUE], "Deux");
    c = await checks();
    check(await p.evaluate(v => variants("appearance")[v].images.length, vid2) === 2 && !c.all.length, "DUP: two different images (same size, other bytes) → no line " + JSON.stringify(c.all));
    await close(p); }
  /* the same image added twice through the guided mode stays allowed (two files), and step 7 then says it */
  { const p = await open({ q: "?guide" }); await toImages(p);
    await dropOn(p, "#welcome .gcur [data-gdrop]", [RED]); await dropOn(p, "#welcome .gcur [data-gdrop]", [RED]);
    const s = await gState(p);
    await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); for (let i = 0; i < 40 && await p.evaluate(() => typeof _dupBusy !== "undefined" && _dupBusy); i++) await p.waitForTimeout(100); await p.waitForTimeout(300);
    const txt = await p.evaluate(() => document.querySelector("#welcome .gmain").textContent);
    check(s.imgs === "face:2" && /sont la même image \(octets identiques\)/.test(txt), "DUP: guided, the same image twice → two files kept, and the « Fichier » section's points to review say it " + JSON.stringify(s.imgs));
    await close(p); }

  /* ---------- BUSY: one build at a time ---------- */
  { const nC = p => p.evaluate(() => window.__dl.filter(b => b.type === "application/vnd.cof.character+zip").length);
    const dis = p => p.evaluate(() => ["#btnBuild", "#e_build", "#btnToPlayer"].map(s => s + ":" + document.querySelector(s).disabled).join(" "));
    const waitDlg = async p => { for (let i = 0; i < 50 && !(await p.$("#dlg.on")); i++) await p.waitForTimeout(100); return !!(await p.$("#dlg.on")); };
    const waitIdle = async p => { for (let i = 0; i < 400 && await p.evaluate(() => (typeof _building !== "undefined" && _building) || !!document.querySelector("#busy.on")); i++) await p.waitForTimeout(150); await p.waitForTimeout(200); };
    const adv = async () => { const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); await p.fill("#identityList [data-i=name]", "Lou"); await p.evaluate(() => go("build")); return p; };
    /* advanced: confirmed, then Enter on the focused page and the player button during the build → nothing more */
    const slow = p => p.evaluate(() => { const o = buildBlob; window.buildBlob = async (...a) => { await new Promise(r => setTimeout(r, 1500)); return o(...a); }; });   /* a build that lasts: the second activation lands during it */
    { const p = await adv(); await slow(p);
      await p.click("#btnBuild"); await waitDlg(p);
      const during0 = await dis(p);
      await p.click("#dlg.on .dbtns .primary"); for (let i = 0; i < 50 && await p.$("#dlg.on"); i++) await p.waitForTimeout(100);
      const during = await dis(p), busy = await p.evaluate(() => typeof _building !== "undefined" && _building);
      await p.keyboard.press("Enter"); await p.evaluate(() => { document.getElementById("btnBuild").click(); document.getElementById("btnToPlayer").onclick(); });
      await waitIdle(p); const dlgAfter = await p.evaluate(() => document.querySelector("#dlg.on") ? document.querySelector("#dlg.on h3").textContent : "");
      const after = await dis(p), n = await nC(p), foc = await p.evaluate(() => document.activeElement && document.activeElement.id);
      check(/#btnBuild:true/.test(during0) && busy && /#btnBuild:true #e_build:true #btnToPlayer:true/.test(during) && !dlgAfter && n === 1 && after === "#btnBuild:false #e_build:false #btnToPlayer:false" && foc === "btnBuild", "BUSY advanced: during the build the build buttons are disabled; Enter, a click, « Ouvrir dans le player » do nothing → one download; after, buttons back and the focus on « Construire » " + JSON.stringify({ during0, during, n, after, foc, dlgAfter }));
      await close(p); }
    /* advanced: two activations at once (before the window opens) → one window, one download */
    { const p = await adv();
      await p.evaluate(() => { const b = document.getElementById("btnBuild"); b.click(); b.click(); }); await waitDlg(p); await p.click("#dlg.on .dbtns .primary"); await waitIdle(p);
      const more = !!(await p.$("#dlg.on")); const n = await nC(p);
      check(!more && n === 1 && await dis(p) === "#btnBuild:false #e_build:false #btnToPlayer:false", "BUSY advanced: a double activation → one « Construire le .cof ? », one download " + n);
      await close(p); }
    /* advanced: the user's cancel in « Construire le .cof ? » → buttons back */
    { const p = await adv();
      await p.click("#btnBuild"); await waitDlg(p); await p.evaluate(() => document.querySelector('#dlg.on .dbtns button[data-v="false"]').click()); await waitIdle(p);
      check(await nC(p) === 0 && await dis(p) === "#btnBuild:false #e_build:false #btnToPlayer:false" && !(await p.evaluate(() => typeof _building !== "undefined" && _building)), "BUSY advanced: cancelled → nothing built, the buttons are back");
      await close(p); }
    /* advanced: refused by the checks (no name) → buttons back */
    { const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("build"); });
      await p.click("#btnBuild"); await waitIdle(p);
      check(await nC(p) === 0 && p.dialogs.length === 1 && await dis(p) === "#btnBuild:false #e_build:false #btnToPlayer:false", "BUSY advanced: refused by the checks → the buttons are back " + JSON.stringify(p.dialogs));
      await close(p); }
    /* advanced: an error during the build → « échec », buttons back */
    { const p = await adv(); await p.evaluate(() => { window.buildBlob = async () => { throw new Error("essai"); }; });
      await p.click("#btnBuild"); await waitDlg(p); await p.click("#dlg.on .dbtns .primary"); await waitIdle(p);
      const log = await p.textContent("#buildLog");
      check(await nC(p) === 0 && /échec : essai/.test(log) && await dis(p) === "#btnBuild:false #e_build:false #btnToPlayer:false", "BUSY advanced: an error in the build → « " + log + " », the buttons are back");
      await close(p); }
    /* simple: click, then Enter during the build → one download */
    { const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "easy") setMode("easy"); }); await p.fill("#e_name", "Lou"); await slow(p);
      await p.click("#e_build"); const during = await dis(p); await p.keyboard.press("Enter"); await p.evaluate(() => document.getElementById("e_build").click()); await waitIdle(p);
      check(/#e_build:true/.test(during) && await nC(p) === 1 && await dis(p) === "#btnBuild:false #e_build:false #btnToPlayer:false", "BUSY simple: Enter / a click during the build → one download; the button is back " + during);
      await close(p); }
    /* guided: « Construire le fichier » disabled during the build, a second gBuild() does nothing */
    { const p = await open({ q: "?guide" }); await toDesc(p);
      await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); await W(p);
      await p.click("#welcome [data-gbuild]"); await waitDlg(p); await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(30);
      const d = await p.evaluate(() => ({ b: !!document.querySelector("#welcome [data-gbuild]")?.disabled, busy: typeof _building !== "undefined" && _building }));
      await p.evaluate(() => { gBuild(); }); await waitIdle(p);
      const more = !!(await p.$("#dlg.on")); const n = await nC(p);
      check(d.b && d.busy && !more && n === 1 && !(await p.evaluate(() => typeof _building !== "undefined" && _building)), "BUSY guided: « Construire le fichier » disabled during the build, a second call does nothing → one download " + JSON.stringify({ d, n }));
      await close(p); }
  }

  /* ---------- W1: a leftover of an empty session is « work »: 🏠 asks; a pristine page does not ---------- */
  { const homeAsk = async p => { const nav = p.waitForNavigation({ timeout: 2500 }).then(() => true, () => false); await p.click("#btnWelcome"); const went = await nav; await p.waitForTimeout(300);
      return { went, dlg: went ? "" : await p.evaluate(() => (document.querySelector("#dlg.on h3") || {}).textContent || ""), welcome: await p.evaluate(() => welcomeIsOn()) }; };
    const advStart = async () => { const p = await open({ q: "?welcome" }); await p.evaluate(() => { WC.mode = "advanced"; welcomeStartManual(); }); await W(p); return p; };
    /* the report's scenario: Avancé, one click on « + Ajouter un preset », 🏠 → the question; accepted → a blank page; Guidé → ONE preset in the file */
    { const p = await advStart();
      await p.evaluate(() => go("presets")); await p.click("#btnAddPreset"); await W(p);
      const n0 = await p.evaluate(() => Object.keys(S.presets).length);
      const h = await homeAsk(p);
      check(n0 === 2 && !h.went && h.dlg === "Revenir à l'accueil ?" && !h.welcome, "W1: Avancé, « + Ajouter un preset » on an empty character, 🏠 → « Revenir à l'accueil ? » " + JSON.stringify({ n0, h }));
      const nav = p.waitForNavigation({ timeout: 8000 }).then(() => true, () => false);
      await p.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button[data-v="go"]'); if (b) b.click(); }); const went = await nav; await p.waitForTimeout(600);
      const after = await p.evaluate(() => ({ presets: Object.keys(S.presets), welcome: welcomeIsOn(), dirty: welcomeDirty() }));
      check(went && after.presets.join() === "default" && after.welcome && !after.dirty, "W1: « Revenir à l'accueil » → the welcome screen on a blank page (one preset) " + JSON.stringify(after));
      await p.evaluate(() => openGuided()); await W(p); await toDesc(p);
      await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); await W(p);
      await p.click("#welcome [data-gbuild]"); for (let i = 0; i < 50 && !(await p.$("#dlg.on")); i++) await p.waitForTimeout(100); await p.click("#dlg.on .dbtns .primary");
      for (let i = 0; i < 100 && !(await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))); i++) await p.waitForTimeout(150);
      const m = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); if (!b) return null; const { m } = await readCof(new File([b], "x.cof")); return Object.keys(m.presets || {}); });
      check(m && m.length === 1, "W1: then Guidé → the built file has ONE preset " + JSON.stringify(m));
      await close(p); }
    /* a tag created on an empty character → 🏠 asks */
    { const p = await advStart();
      await p.evaluate(() => go("presets")); await p.click("#btnAddTag"); await p.waitForTimeout(300);
      await p.fill("#te_label", "soir"); await p.click("#tagEditor [data-tsave]"); await W(p);
      const tags = await p.evaluate(() => S.tags.length);
      const h = await homeAsk(p);
      check(tags >= 1 && !h.went && h.dlg === "Revenir à l'accueil ?", "W1: a tag created on an empty character → 🏠 asks " + JSON.stringify({ tags, h }));
      await close(p); }
    /* a Rights-step leftover: a consent date typed → 🏠 asks (hard rule 2: never carried unseen). Audit n° 2 (lot 1 of 1.2.3.1): « Personne
       réelle représentée ? » is no longer a control of its own — « Fictif ? » at step 1 leads and the consent block follows it */
    { const p = await advStart();
      await p.evaluate(() => { S.identities[S.defaultIdentity].fictional = false; go("rights"); }); await p.fill("#c_granted", "2026-10-01"); await W(p);
      const h = await homeAsk(p);
      check(!h.went && h.dlg === "Revenir à l'accueil ?", "W1: Rights step, a consent date typed on an empty character → 🏠 asks " + JSON.stringify(h));
      await close(p); }
    /* a permission changed → 🏠 asks */
    { const p = await advStart();
      await p.evaluate(() => go("rights")); const changed = await p.evaluate(() => { const s = document.querySelector("#permGrid select"); if (!s) return false; s.selectedIndex = (s.selectedIndex + 1) % s.options.length; s.dispatchEvent(new Event("change", { bubbles: true })); return true; }); await W(p);
      const h = await homeAsk(p);
      check(changed && !h.went && h.dlg === "Revenir à l'accueil ?", "W1: a permission changed on an empty character → 🏠 asks " + JSON.stringify(h));
      await close(p); }
    /* an AI coherence result kept on an empty character (it is written into the presets of the file) → 🏠 asks */
    { const p = await advStart();
      await p.evaluate(() => { S.coherence.default = { score: 80, method: "ai-api", issues: [] }; });
      const h = await homeAsk(p);
      check(!h.went && h.dlg === "Revenir à l'accueil ?", "W1: an AI coherence result left on an empty character → 🏠 asks " + JSON.stringify(h));
      await close(p); }
    /* pristine: language, theme, mode, ⚙, creator name, every step visited, the checks run → still blank; 🏠 asks nothing */
    { const p = await advStart();
      let m0; const d0 = await p.evaluate(() => welcomeDirty());
      await p.evaluate(() => { const s = $("#langSel"); s.value = "en"; s.onchange({ target: s }); }); await W(p);
      await p.evaluate(() => { const s = $("#langSel"); s.value = "fr"; s.onchange({ target: s }); }); await W(p);
      await p.click("#btnTheme"); await W(p); await p.click("#btnTheme"); await W(p);
      m0 = await p.evaluate(() => MODE); await p.evaluate(() => setMode(MODE === "easy" ? "advanced" : "easy")); await W(p); await p.evaluate(() => setMode("advanced")); await W(p);
      for (const st of ["identity", "elements", "memories", "psyche", "presets", "rights", "checks", "build"]) { await p.evaluate(s => go(s), st); await W(p); }
      await p.click("#btnRunChecks").catch(() => { }); await W(p);
      await p.evaluate(() => go("rights")); await p.fill("#r_creator", "Yann"); await W(p);
      await p.click("#btnAiSet"); await W(p); const aiOpen = await p.evaluate(() => !!document.querySelector("#dlg.on, dialog[open], .aiset.on, [role=dialog]:not([hidden])")); await p.keyboard.press("Escape"); await W(p);
      const d1 = await p.evaluate(() => welcomeDirty());
      const h = await homeAsk(p);
      check(!d0 && !d1 && !h.went && !h.dlg && h.welcome, "W1: pristine page — after language, theme, mode, visiting every step, the checks, a creator name, ⚙ — 🏠 goes home without a question " + JSON.stringify({ m0, aiOpen, d0, d1, h }));
      await close(p); }
    { const p = await open({ q: "?welcome" }); const d = await p.evaluate(() => welcomeDirty()); const p2 = await open({ q: "?guide" }); const d2 = await p2.evaluate(() => welcomeDirty());
      const p3 = await open({ q: "?simple" }); const d3 = await p3.evaluate(() => welcomeDirty());
      check(!d && !d2 && !d3, "W1: a fresh page is blank (welcome, ?guide, ?simple) " + JSON.stringify([d, d2, d3]));
      await close(p); await close(p2); await close(p3); }
    /* Y1 unchanged: built, nothing edited since → 🏠 goes home at once */
    { const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); await p.fill("#identityList [data-i=name]", "Lou"); await W(p);
      await p.evaluate(() => { go("presets"); document.getElementById("btnAddPreset").click(); }); await W(p);
      await p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }); for (let i = 0; i < 50 && !(await p.$("#dlg.on")); i++) await p.waitForTimeout(100); await p.click("#dlg.on .dbtns .primary");
      for (let i = 0; i < 100 && await p.evaluate(() => (typeof _building !== "undefined" && _building) || !!document.querySelector("#busy.on")); i++) await p.waitForTimeout(150);
      const h = await homeAsk(p);
      check(h.went && !h.dlg, "W1: Y1 unchanged — built (two presets), nothing edited since → 🏠 goes home without the question " + JSON.stringify(h));
      await close(p); }
  }

  check(!errors.length, "no page error " + JSON.stringify(errors.slice(0, 5)));
  await browser.close(); server.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
