#!/usr/bin/env node
/* Builder (COF 1.2.3, r32 — the owner's hand test of r30/r31). One file for the small corrections of r32:
   Y1  🏠 right after a build: no « Toutes les modifications en cours seront perdues » when nothing was edited since (advanced, simple,
       guided); after an edit — typed, chosen, or a click that changes the character without an input event — the confirmation is back.
   Usage: node tests/builder/r32_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-r32-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(res => server.listen(0, res)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  async function open(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1440, height: 900 } });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(x => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", x.lang || "fr"); } } catch (e) { }
      window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; }, { lang: o.lang });
    const p = await ctx.newPage(); p.dialogs = [];
    p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => { p.dialogs.push(d.type() + ":" + d.message()); d.accept().catch(() => { }); });
    await p.goto(BASE + "/builder/" + (o.q || "")); await p.waitForTimeout(300); p.ctx = ctx; return p;
  }
  const close = async p => { await p.close(); await p.ctx.close(); };
  const W = p => p.waitForTimeout(80);
  const nCof = p => p.evaluate(() => window.__dl.filter(b => b.type === "application/vnd.cof.character+zip").length);
  /* a build from any button: every confirmation of the builder answered with its primary button, until a new .cof is handed over */
  const build = async (p, click) => { const n0 = await nCof(p); await click(); await p.waitForTimeout(300);
    for (let i = 0; i < 120; i++) { if (await nCof(p) > n0 && !(await p.evaluate(() => document.querySelector("#busy.on")))) break; const b = await p.$("#dlg.on .dbtns .primary"); if (b) await b.click(); await p.waitForTimeout(250); }
    await p.waitForTimeout(300); return (await nCof(p)) > n0; };
  const dlgTitle = p => p.evaluate(() => (document.querySelector("#dlg.on h3") || {}).textContent || "");
  /* 🏠 → either the welcome screen at once (a reload with ?welcome) or the confirmation */
  const home = async (p, sel) => { const u0 = p.url(); const nav = p.waitForNavigation({ timeout: 2500 }).then(() => true, () => false); await p.click(sel); const went = await nav; await p.waitForTimeout(300);
    return { went, dlg: went ? "" : await dlgTitle(p), welcome: await p.evaluate(() => welcomeIsOn()), name: await p.evaluate(() => (S.identities[S.defaultIdentity] || {}).name || ""), u0 }; };
  const cancelDlg = p => p.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button[data-v=""]'); if (b) b.click(); });

  /* ---------- Y1: advanced mode ---------- */
  { let p = await open({ q: "?nowelcome" });
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
    await p.fill("#identityList [data-i=name]", "Lou"); await W(p);
    const built = await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    const h = await home(p, "#btnWelcome");
    check(built && h.went && !h.dlg && h.welcome && !h.name, "Y1 advanced: built, nothing edited → 🏠 goes home without « modifications perdues », the work reset as « Revenir à l'accueil » does " + JSON.stringify(h));
    await close(p);
    p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
    await p.fill("#identityList [data-i=name]", "Lou"); await W(p);
    await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    await p.evaluate(() => { go("identity"); }); await p.fill("#identityList [data-i=summary]", "Une restauratrice."); await W(p);
    let h2 = await home(p, "#btnWelcome");
    check(!h2.went && h2.dlg === "Revenir à l'accueil ?", "Y1 advanced: built, then a field typed → the confirmation is back (" + h2.dlg + ")");
    await cancelDlg(p); await W(p);
    /* a click-only edit (no input event): the fingerprint sees it */
    await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    const silent = await p.evaluate(() => { const a = builtUnchanged(); S.identities[S.defaultIdentity].summary = "Changée sans événement."; return { a, b: builtUnchanged() }; });
    h2 = await home(p, "#btnWelcome");
    check(silent.a && !silent.b && !h2.went && h2.dlg === "Revenir à l'accueil ?", "Y1 advanced: built, then the character changed without any input event (a click) → the confirmation is back " + JSON.stringify(silent));
    await cancelDlg(p); await W(p);
    await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    const addP = await p.evaluate(() => { go("presets"); const n = Object.keys(S.presets).length; document.getElementById("btnAddPreset").click(); return Object.keys(S.presets).length - n; });
    h2 = await home(p, "#btnWelcome");
    check(addP === 1 && !h2.went && h2.dlg === "Revenir à l'accueil ?", "Y1 advanced: built, then « + Ajouter un preset » (a click, no input event) → the confirmation is back");
    await close(p); }

  /* ---------- Y1: simple mode ---------- */
  { const p = await open({ q: "?nowelcome" });
    await p.evaluate(() => { if (MODE !== "easy") setMode("easy"); });
    await p.fill("#e_name", "Lou"); await W(p);
    const built = await build(p, () => p.click("#e_build"));
    const h = await home(p, "#btnWelcome");
    check(built && h.went && !h.dlg && h.welcome && !h.name, "Y1 simple: built, nothing edited → 🏠 goes home without the confirmation " + JSON.stringify(h));
    await close(p);
    const q = await open({ q: "?nowelcome" }); await q.evaluate(() => { if (MODE !== "easy") setMode("easy"); });
    await q.fill("#e_name", "Lou"); await W(q); await build(q, () => q.click("#e_build"));
    await q.fill("#e_name", "Lou Bis"); await W(q);
    const h2 = await home(q, "#btnWelcome");
    check(!h2.went && h2.dlg === "Revenir à l'accueil ?", "Y1 simple: built, then the name changed → the confirmation is back");
    await close(q); }

  /* ---------- Y1: guided mode ---------- */
  const guidedToEnd = async p => { await p.fill("#gq_name", "Batboule"); await p.press("#gq_name", "Enter"); await W(p);
    await p.click('#welcome .gcur [data-gch="human"]'); await W(p); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 1 of 1.2.3.1: shape, then the age card */ await p.click('#welcome .gcur [data-gch="fiction"]'); await W(p);
    await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); await W(p); };
  { const p = await open({ q: "?guide" }); await guidedToEnd(p);
    const built = await build(p, () => p.click("#welcome [data-gbuild]"));
    const end = await p.evaluate(() => !!document.querySelector("#welcome [data-gend]"));
    const h = await home(p, "#welcome [data-ghome]");
    check(built && end && h.went && !h.dlg && h.welcome && !h.name, "Y1 guided: « ✓ Votre personnage est construit », 🏠 Accueil → home without « modifications perdues » " + JSON.stringify(h));
    await close(p); }
  { const p = await open({ q: "?guide" }); await guidedToEnd(p);
    await build(p, () => p.click("#welcome [data-gbuild]"));
    /* an answer changed after the build: reopen a section's question through the state, as « modifier » does */
    await p.evaluate(() => { G.sec = 0; gRender(); }); await W(p);
    await p.evaluate(() => { const s = document.querySelector('#welcome .gsum[data-gedit="name"]'); if (s) s.click(); }); await W(p);
    await p.fill("#gq_name", "Batboule II"); await p.press("#gq_name", "Enter"); await W(p);
    const h = await home(p, "#welcome [data-ghome]");
    check(!h.went && h.dlg === "Revenir à l'accueil ?", "Y1 guided: built, then an answer changed → the confirmation is back (" + h.dlg + ")");
    await close(p); }
  { const p = await open({ q: "?guide" }); await guidedToEnd(p);
    await build(p, () => p.click("#welcome [data-gbuild]"));
    await p.evaluate(() => { const v = Object.values(S.elements.personality?.variants || {})[0]; S.memories = Object.assign(S.memories || {}, { m_r32: { text: "x" } }); });
    const h = await home(p, "#welcome [data-ghome]");
    check(!h.went && h.dlg === "Revenir à l'accueil ?", "Y1 guided: built, then the character changed by a click (no input event) → the confirmation is back");
    await close(p); }

  { /* guided: a file removed after the build (✕ — purgeVariant, no input event, no gAfter) */
    const IMG = path.join(ROOT, "spec", "examples", "10-clara-mercier", "elements", "appearance", "a1", "body.front.jpg");
    const p = await open({ q: "?guide" }); await p.fill("#gq_name", "Batboule"); await p.press("#gq_name", "Enter"); await W(p);
    await p.click('#welcome .gcur [data-gch="human"]'); await W(p); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 1 of 1.2.3.1: shape, then the age card */ await p.click('#welcome .gcur [data-gch="fiction"]'); await W(p);
    const imgSec = await p.evaluate(() => GSECTIONS.findIndex(s_ => s_.qs && s_.qs.some(q => q.kind === "images")));
    await p.evaluate(i => { G.sec = i; G.reached.add(i); gRender(); }, imgSec); await W(p);
    const fi = await p.$("#welcome [data-gimgfile]"); if (fi) { await fi.setInputFiles(IMG); await p.waitForTimeout(800); }
    const nImg = () => p.evaluate(() => Object.values((S.elements.appearance || {}).variants || {}).filter(v => (v.images || []).length).length);
    const n1 = await nImg();
    await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); await W(p);
    const built = await build(p, () => p.click("#welcome [data-gbuild]"));
    await p.evaluate(i => { G.sec = i; gRender(); }, imgSec); await W(p);
    const del = await p.evaluate(() => { const b = document.querySelector("#welcome [data-gimgdel]"); if (b) b.click(); return !!b; }); await W(p);
    const n2 = await nImg();
    const h = await home(p, "#welcome [data-ghome]");
    check(imgSec >= 0 && n1 === 1 && built && del && n2 === 0 && !h.went && h.dlg === "Revenir à l'accueil ?", "Y1 guided: an image added, built, then removed with ✕ → the confirmation is back " + JSON.stringify({ imgSec, n1, built, del, n2, dlg: h.dlg }));
    await close(p); }

  /* ---------- Y2: no drag highlight outlives its drag (the guided zone's stopped drop; the psyche illustration's drop; a drag that ends
     elsewhere or leaves the window, for every kind of zone) ---------- */
  const probe = (p, sel, how) => p.evaluate(([sel, how]) => { const z = [...document.querySelectorAll(sel)].find(x => x.offsetParent !== null) || document.querySelector(sel); if (!z) return { absent: sel };
    const dt = new DataTransfer(); const ev = (t, el, o) => el.dispatchEvent(new DragEvent(t, Object.assign({ bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: 300, clientY: 300 }, o || {})));
    ev("dragenter", z); ev("dragover", z); const had = z.classList.contains("over");
    if (how === "drop") ev("drop", z); else if (how === "elsewhere") ev("drop", document.body); else if (how === "dragend") ev("dragend", document.body); else if (how === "leave") ev("dragleave", document.documentElement, { clientX: 0, clientY: 0, relatedTarget: null });
    const left = [...document.querySelectorAll(".over")].filter(x => !x.matches(".badge.size")).map(x => x.id || x.className); return { had, left }; }, [sel, how]);
  const y2 = (r, m) => check(r && !r.absent && r.had && r.left.length === 0, "Y2 " + m + " " + JSON.stringify(r));
  { const p = await open({ q: "" });   /* the welcome screen's « Déposez un fichier .cof ici » */
    y2(await probe(p, "#welcome [data-wdrop]", "leave"), "welcome .cof zone, the drag leaves the window: no « over » left");
    y2(await probe(p, "#welcome [data-wdrop]", "dragend"), "welcome .cof zone, the drag ends: no « over » left");
    await close(p); }
  { const p = await open({ q: "?guide" }); await p.fill("#gq_name", "Batboule"); await p.press("#gq_name", "Enter"); await W(p);
    await p.click('#welcome .gcur [data-gch="human"]'); await W(p); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 1 of 1.2.3.1: shape, then the age card */ await p.click('#welcome .gcur [data-gch="fiction"]'); await W(p);
    await p.evaluate(() => { const i = GSECTIONS.findIndex(s_ => s_.qs && s_.qs.some(q => q.kind === "images")); G.sec = i; G.reached.add(i); gRender(); }); await W(p);
    y2(await probe(p, "#welcome [data-gdrop]", "drop"), "guided image zone, a drop on it (it stops the propagation): neither the zone nor #welcome keeps « over » (the dashed outline)");
    y2(await probe(p, "#welcome [data-gdrop]", "leave"), "guided image zone, the drag leaves the window: no « over » left");
    await close(p); }
  { const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "easy") setMode("easy"); });
    y2(await probe(p, "#e_drop", "elsewhere"), "simple mode zone, the drag ends in a drop elsewhere: no « over » left");
    y2(await probe(p, "#e_drop", "dragend"), "simple mode zone, dragend: no « over » left");
    await close(p); }
  { const src = path.join(WORK, "clara-src"); fs.rmSync(src, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), src, { recursive: true });
    const clara = path.join(WORK, "clara.cof"); const r = py(["-m", "cof_cli.cli", "pack", src, "-o", clara]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
    const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
    await p.evaluate(() => { window.__prev = S.loadedManifest; }); await p.setInputFiles("#fileOpen", clara);
    await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(500);
    for (let i = 0; i < 5 && await p.$("#dlg.on"); i++) { await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns .primary") || document.querySelector("#dlg.on .dx"); if (b) b.click(); }); await W(p); }
    await p.evaluate(() => { go("psyche"); gotoVariant("psyche", "contra1"); }); await p.waitForSelector('#psyList .variant[data-vid="contra1"] [data-psyimg] .drop');
    y2(await probe(p, '#psyList .variant[data-vid="contra1"] [data-psyimg] .drop', "drop"), "psyche illustration zone, a drop on it: its « over » goes (it stayed: the drop never removed it)");
    await p.evaluate(() => { go("elements"); }); await W(p);
    const elDrop = await p.evaluate(() => { const v = Object.keys(S.elements.appearance.variants)[0]; gotoVariant("appearance", v); return !!document.querySelector("#elPanel .drop"); }); await W(p);
    if (elDrop) y2(await probe(p, "#elPanel .drop", "dragend"), "element (appearance) zone, the drag ends: no « over » left"); else check(false, "Y2: no element drop zone found");
    await p.evaluate(() => { go("memories"); }); await W(p);
    const memDrop = await p.evaluate(() => { const v = Object.keys(S.memories || {})[0]; if (!v) return false; (S._fold = S._fold || {})["m:memories:" + v] = false; memReveal(v); renderMemories(); return !!document.querySelector("#step-memories .drop"); }); await W(p);
    if (memDrop) y2(await probe(p, "#step-memories .drop", "leave"), "memory media zone (« Souvenirs »), the drag leaves the window: no « over » left"); else check(false, "Y2: no memory drop zone found");
    await close(p); }

  /* ---------- N4: « Ouvrir dans le player » asks first; the tab is opened by the confirmation's own click ---------- */
  { const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
    await p.fill("#identityList [data-i=name]", "Lou"); await W(p);
    await p.evaluate(() => { window.__wo = []; window.__woRet = "tab"; window.open = (u, n) => { window.__wo.push({ u, dlg: (document.querySelector("#dlg.on h3") || {}).textContent || "", act: !!(navigator.userActivation && navigator.userActivation.isActive) });
      return window.__woRet === "tab" ? { closed: false, close() { window.__wo.push("close"); this.closed = true; }, postMessage() { window.__wo.push("post"); } } : null; }; go("build"); });
    await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on");
    const atQ = await p.evaluate(() => ({ h: document.querySelector("#dlg.on h3").textContent, wo: window.__wo.length }));
    check(atQ.h === "Ouvrir dans le player ?" && atQ.wo === 0, "N4: the question « Ouvrir dans le player ? » comes first — no tab opened before it " + JSON.stringify(atQ));
    await p.click('#dlg.on .dbtns button[data-v="false"]'); await p.waitForTimeout(400);
    check(await p.evaluate(() => window.__wo.length === 0), "N4: « Annuler » → no tab at all");
    const b0 = await nCof(p);
    await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on"); await p.click('#dlg.on .dbtns button.primary[data-v="true"]'); await p.waitForTimeout(1500);
    const go1 = await p.evaluate(() => window.__wo.slice());
    check(go1.length >= 1 && go1[0].u === "../player/#from-builder" && go1[0].dlg === "Ouvrir dans le player ?" && go1[0].act && !go1.includes("close"), "N4: « Ouvrir » opens the player's tab in its own click (the dialog still up, a user gesture) and the build goes on " + JSON.stringify(go1));
    check(await nCof(p) === b0, "N4: the built file goes to the tab, not to the downloads");
    /* the pop-up blocker said no: the old message, and no build */
    await p.evaluate(() => { window.__wo = []; window.__woRet = null; }); const d0 = p.dialogs.length; const t0 = await p.evaluate(() => S._builtAt || 0);
    await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on"); await p.click('#dlg.on .dbtns button.primary[data-v="true"]'); await p.waitForTimeout(800);
    const bl = { alert: p.dialogs.slice(d0).join(" | "), built: await p.evaluate(t0 => (S._builtAt || 0) !== t0, t0), dlg: await p.evaluate(() => !!document.querySelector("#dlg.on")), busy: await p.evaluate(() => !!document.querySelector("#busy.on")) };
    check(/a bloqué l'ouverture d'un onglet/.test(bl.alert) && !bl.built && !bl.dlg && !bl.busy, "N4: a blocked pop-up → « Le navigateur a bloqué l'ouverture d'un onglet… », nothing built " + JSON.stringify(bl));
    /* the build fails after the tab is open: the tab is closed */
    await p.evaluate(() => { window.__wo = []; window.__woRet = "tab"; window.__bb = buildBlob; buildBlob = async () => { throw new Error("r32 test failure"); }; });
    await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on"); await p.click('#dlg.on .dbtns button.primary[data-v="true"]'); await p.waitForTimeout(800);
    const fl = await p.evaluate(() => { buildBlob = window.__bb; return window.__wo.slice(); });
    check(fl.length === 2 && fl[0].u && fl[1] === "close", "N4: the build fails after the tab was opened → the tab is closed " + JSON.stringify(fl));
    /* Y1 with N4: built to the downloads, then changed by a click, then « Ouvrir dans le player »: the player's copy is not kept, the
       confirmation is still due */
    await p.evaluate(() => { window.__wo = []; window.__woRet = "tab"; }); await p.reload(); await p.waitForTimeout(300);
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); window.open = () => ({ closed: false, close() { }, postMessage() { } }); });
    await p.fill("#identityList [data-i=name]", "Lou"); await W(p);
    await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    await p.evaluate(() => { S.identities[S.defaultIdentity].summary = "Changée sans événement."; });
    await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on"); await p.click('#dlg.on .dbtns button.primary[data-v="true"]'); await p.waitForTimeout(1200);
    const hp = await home(p, "#btnWelcome");
    check(!hp.went && hp.dlg === "Revenir à l'accueil ?", "Y1: built to the downloads, changed by a click, then handed to the player → 🏠 still asks (the player's copy is not a kept file)");
    await close(p); }

  /* ---------- PH: step 7 names real members only (a voice sample renamed at open; its transcript's derived name is not a member) ---------- */
  { const MK = `
import json, os, sys, zipfile
src, dst, mode = sys.argv[1], sys.argv[2], sys.argv[3]
m = json.load(open(os.path.join(src, "manifest.json"), encoding="utf-8"))
ren = {"elements/voice/v1/samples/clara-mercier.mp3": "elements/voice/v1/samples/clara mercier.mp3"}
if mode == "both": ren["elements/voice/v1/samples/clara-mercier.txt"] = "elements/voice/v1/samples/clara mercier.txt"
def fix(o):
    if isinstance(o, dict): return {k: fix(v) for k, v in o.items()}
    if isinstance(o, list): return [fix(v) for v in o]
    return ren.get(o, o) if isinstance(o, str) else o
m = fix(m)
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel == "mimetype": continue
            data = open(os.path.join(d, f), "rb").read()
            if rel == "manifest.json": data = json.dumps(m, ensure_ascii=False, indent=2).encode("utf-8")
            elif rel.endswith("profile.json"): data = json.dumps(fix(json.loads(data)), ensure_ascii=False, indent=2).encode("utf-8")
            z.writestr(ren.get(rel, rel), data, compress_type=zipfile.ZIP_DEFLATED)
print("\\n".join(i.filename for i in zipfile.ZipFile(dst).infolist()))
`;
    for (const mode of ["sample", "both"]) {
      const f = path.join(WORK, "ph-" + mode + ".cof"); const r = py(["-c", MK, path.join(ROOT, "spec", "examples", "10-clara-mercier"), f, mode], WORK); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
      const members = new Set(r.stdout.trim().split("\n"));
      const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
      await p.evaluate(() => { window.__prev = S.loadedManifest; }); await p.setInputFiles("#fileOpen", f);
      await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(400);
      const L = await p.evaluate(() => runChecks().filter(i => /Chemin non conforme au format/.test(i.msg)).map(i => i.msg));
      const olds = L.map(x => (x.match(/\(« ([^»]+) »\)/) || [])[1]);
      const want = mode === "sample" ? ["elements/voice/v1/samples/clara mercier.mp3"] : ["elements/voice/v1/samples/clara mercier.mp3", "elements/voice/v1/samples/clara mercier.txt"];
      check(olds.length === want.length && olds.every(o => members.has(o)) && want.every(w => olds.includes(w)), `PH (${mode === "sample" ? "the sample renamed, its transcript conformant" : "both non-conformant"}): step 7 names real members only — ${JSON.stringify(olds)}`);
      const built = await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
      const out = path.join(WORK, "ph-" + mode + "-out.cof");
      const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
      fs.writeFileSync(out, Buffer.from(b64, "base64"));
      const chk = py(["-c", "import json,sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read('manifest.json'));a=[x for x in m['assets'] if '/voice/v1/' in x.get('path','')][0];n=set(z.namelist());print(json.dumps([a['path'],a.get('transcript'),a['path'] in n,a.get('transcript') in n,'_transcriptSrc' in json.dumps(m)]))", out], WORK);
      const cj = JSON.parse(chk.stdout || "[]");
      check(built && cj[0] === "elements/voice/v1/samples/clara-mercier.mp3" && cj[1] === "elements/voice/v1/samples/clara-mercier.txt" && cj[2] && cj[3] && !cj[4], `PH (${mode}): the rebuilt file holds the sample and its transcript under conforming names, no private field ` + chk.stdout.trim());
      await close(p);
    } }

  /* ---------- C1: a consent kept on the identity (identities.<id>.consent, no rights.consent) survives an untouched rebuild ---------- */
  { const ZIPF = `
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel != "mimetype": z.write(os.path.join(d, f), rel, compress_type=zipfile.ZIP_DEFLATED)
`;
    const REL = process.env.COF_REL_CLI || path.join(ROOT, "..", "cof-psyche", "cli");
    const validate = (f, cwd) => { const r = py(["-m", "cof_cli.cli", "validate", f], cwd); return { rc: r.status, real: ((r.stdout + r.stderr).match(/^.*(real|consent|réel).*$/gim) || []).map(x => x.trim()).filter(x => !/\bbytes\b|sha256|\d+ ms/.test(x)).sort().join(" | ") }; };
    for (const name of ["f02-real-person-memory-image-no-who", "f02b-control-real-person-memory-image-who-self-shown"]) {
      const f = path.join(WORK, name + ".cof"); const z = py(["-c", ZIPF, path.join(ROOT, "tests", "fixtures", "hardrules", name), f], WORK); if (z.status !== 0) throw new Error(z.stdout + z.stderr);
      const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
      await p.evaluate(() => { window.__prev = S.loadedManifest; }); await p.setInputFiles("#fileOpen", f);
      await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(400);
      const form = await p.evaluate(() => ({ real: $("#c_real").value, scope: [...$("#c_scope").selectedOptions].map(o => o.value), granted: $("#c_granted").value, lost: runChecks().filter(i => i.code === "consent-not-kept").length }));
      check(form.real === "yes" && form.scope.join() === "conversational-persona" && form.granted === "2026-01-01" && form.lost === 0, `C1 ${name.split("-")[0]}: the consent written on the identity fills the Rights form ` + JSON.stringify(form));
      const built = await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
      const out = path.join(WORK, name + "-rebuilt.cof");
      if (built) { const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }); fs.writeFileSync(out, Buffer.from(b64, "base64")); }
      const cj = built ? JSON.parse(py(["-c", "import json,sys,zipfile;m=json.loads(zipfile.ZipFile(sys.argv[1]).read('manifest.json'));c=m['identities']['p'].get('consent') or {};print(json.dumps({'real':c.get('subject_is_real_person'),'scope':c.get('scope'),'granted':c.get('granted'),'proof':[x.get('uri') for x in c.get('proof',[])],'fic':m['identities']['p'].get('fictional')}))", out], WORK).stdout || "{}") : {};
      check(built && cj.real === true && JSON.stringify(cj.scope) === '["conversational-persona"]' && cj.granted === "2026-01-01" && cj.proof[0] === "https://example.invalid/consent-test" && cj.fic === false, `C1 ${name.split("-")[0]}: rebuilt untouched → the same consent on the identity ` + JSON.stringify(cj));
      if (built) {
        const v0 = validate(f), v1 = validate(out); check(v0.rc === v1.rc && v0.real === v1.real, `C1 ${name.split("-")[0]}: same verdict from cof validate (1.2.3) before / after (rc ${v0.rc} / ${v1.rc})` + (v0.real !== v1.real ? " « " + v0.real + " » vs « " + v1.real + " »" : ""));
        if (fs.existsSync(path.join(REL, "cof_cli"))) { const r0 = validate(f, REL), r1 = validate(out, REL); check(r0.rc === r1.rc, `C1 ${name.split("-")[0]}: same verdict from the released cof validate 1.2.2 (rc ${r0.rc} / ${r1.rc})`); }
        /* the player's gate on both files */
        const pctx = await browser.newContext({ locale: "fr-FR" }); await pctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } });
        const pg = await pctx.newPage(); pg.on("dialog", d => d.dismiss().catch(() => { })); await pg.goto(BASE + "/player/");
        const gate = async ff => { await pg.evaluate(() => { window.__player.P.cof = null; }); await pg.setInputFiles("#fileOpen", ff); await pg.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 30000 }); await pg.waitForTimeout(200); return pg.evaluate(() => { const g = window.__player.P.gate; return JSON.stringify({ block: g.block, status: g.status, real: g.real, likeness: g.likeness, illustrate: g.illustrate }); }); };
        const g0 = await gate(f), g1 = await gate(out);
        check(g0 === g1 && /"status":"private"/.test(g1), `C1 ${name.split("-")[0]}: the player's gate says the same on both files ` + g1);
        await pctx.close();
      }
      await close(p);
    }
    /* two real persons, each with its own consent: the single form holds one; the other is said under « À relire », never dropped in silence */
    { const f = path.join(WORK, "c1-two.cof"); const src = path.join(ROOT, "tests", "fixtures", "hardrules", "f02b-control-real-person-memory-image-who-self-shown");
      const r = py(["-c", ZIPF.replace("z.write(os.path.join(d, f), rel, compress_type=zipfile.ZIP_DEFLATED)", "z.writestr(rel, (lambda b: b if rel != 'manifest.json' else __import__('json').dumps((lambda m: (m['identities'].__setitem__('q', dict(m['identities']['p'], name='Seconde Personne')), m)[1])(__import__('json').loads(b))).encode())(open(os.path.join(d, f), 'rb').read()), compress_type=zipfile.ZIP_DEFLATED)"), src, f], WORK); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
      const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
      await p.evaluate(() => { window.__prev = S.loadedManifest; }); await p.setInputFiles("#fileOpen", f);
      await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(400);
      const L = await p.evaluate(() => runChecks().filter(i => i.code === "consent-not-kept").map(i => i.sev + "|" + i.msg));
      /* final check (F-1; this test asserted the old behaviour): since 07d666b every character's consent is written back — no line says it is lost */
      check(L.length === 0, "C1: a second character's own consent is kept at the rebuild — no « … n'est pas repris à la reconstruction » line " + JSON.stringify(L));
      await close(p); }
  }

  /* ---------- Y3: after a build to the downloads, step 7 says only what is true now (the owner's roboplouf.cof: a member written 3 times,
     a cited transcript absent); another file opened shows nothing of the previous one ---------- */
  { const MK = `
import json, os, sys, zipfile, warnings
warnings.simplefilter("ignore")
src, dst = sys.argv[1], sys.argv[2]
m = json.load(open(os.path.join(src, "manifest.json"), encoding="utf-8"))
mp3 = "elements/voice/v1/samples/clara-mercier.mp3"
a = [x for x in m["assets"] if x.get("path") == mp3][0]
a["transcript"] = "elements/voice/v1/samples/absent-roboplouf.txt"
for k in (2, 3): m["assets"].append(dict(a, id=a["id"] + "-dup%d" % k))
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel in ("mimetype", "elements/voice/v1/samples/clara-mercier.txt"): continue
            data = open(os.path.join(d, f), "rb").read()
            if rel == "manifest.json": data = json.dumps(m, ensure_ascii=False, indent=2).encode("utf-8")
            if rel.endswith("v1/profile.json"):
                pj = json.loads(data); [s_.__setitem__("transcript", a["transcript"]) for s_ in pj.get("samples", []) if s_.get("path") == mp3]; data = json.dumps(pj).encode("utf-8")
            for _ in range(3 if rel == mp3 else 1): z.writestr(rel, data, compress_type=zipfile.ZIP_STORED if rel.endswith(".mp3") else zipfile.ZIP_DEFLATED)
`;
    const A = path.join(WORK, "y3-roboplouf.cof"); let r = py(["-c", MK, path.join(ROOT, "spec", "examples", "10-clara-mercier"), A], WORK); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
    const srcB = path.join(WORK, "y3-clean-src"); fs.rmSync(srcB, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "spec", "examples", "01-clara-text-only"), srcB, { recursive: true });
    const B = path.join(WORK, "y3-clean.cof"); r = py(["-m", "cof_cli.cli", "pack", srcB, "-o", B]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
    const openF = async (p, f) => { await p.evaluate(() => { window.__prev = S.loadedManifest; }); await p.setInputFiles("#fileOpen", f); await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(400); };
    const lines = p => p.evaluate(() => { go("checks"); document.getElementById("btnRunChecks").click(); return [...document.querySelectorAll("#issueList li, #issueList .issue, #issueList div")].map(x => x.textContent).join("\n"); });
    const has = (txt) => ({ dup: /y figure 3 fois/.test(txt), absent: /absent-roboplouf\.txt », absent de l'archive/.test(txt), merged: /désignaient le même fichier/.test(txt), notr: /échantillon sans transcription/.test(txt) });
    const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
    await openF(p, A); await p.waitForTimeout(300);
    let h0 = has(await lines(p)); await p.waitForTimeout(400);
    check(h0.dup && h0.absent, "Y3: the opened archive's faults listed at step 7 (member 3 times, cited transcript absent) " + JSON.stringify(h0));
    const st1 = await p.evaluate(() => document.querySelector("#checksStatus, [data-checksstatus]")?.textContent || "");
    const built = await build(p, () => p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }));
    const h1 = has(await lines(p)); await p.waitForTimeout(400);
    check(built && !h1.dup && !h1.absent && !h1.merged && h1.notr, "Y3: after the build, « Lancer les contrôles » says only what is true now (no member-3-times, no absent file, no merge; « sans transcription » stays) " + JSON.stringify(h1));
    await lines(p); await p.waitForTimeout(400); await lines(p); await p.waitForTimeout(400);
    const relance = await p.evaluate(() => { const t_ = document.getElementById("step-checks").innerText; return (t_.match(/Contrôles relancés à/g) || []).length; });
    check(relance <= 1, "Y3: « Contrôles relancés à … » never accumulates (" + relance + ")");
    const out = path.join(WORK, "y3-rebuilt.cof");
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64"));
    const v1 = py(["-m", "cof_cli.cli", "validate", out]); const REL = process.env.COF_REL_CLI || path.join(ROOT, "..", "cof-psyche", "cli"); const v0 = fs.existsSync(path.join(REL, "cof_cli")) ? py(["-m", "cof_cli.cli", "validate", out], REL) : { status: 0 };
    check(v1.status === 0 && v0.status === 0, `Y3: the built file is valid for both judges (1.2.3 rc ${v1.status}, released 1.2.2 rc ${v0.status})`);
    await openF(p, out); const h2 = has(await lines(p)); await p.waitForTimeout(300);
    check(!h2.dup && !h2.absent && !h2.merged, "Y3: the built file reopened: none of those lines " + JSON.stringify(h2));
    await openF(p, A); await openF(p, B); const h3 = has(await lines(p)); const z3 = await p.evaluate(() => (S._zipDups || []).length);
    check(!h3.dup && !h3.absent && !h3.merged && !h3.notr && z3 === 0, "Y3: file A (faulty) then file B (clean) → no line of A " + JSON.stringify(Object.assign(h3, { z3 })));
    await close(p); }

  /* ---------- D3: a real person's voice without the consent scope voice-synthesis — a warning at step 7, the twin of cof validate's ---------- */
  { const MK = `
import json, os, sys, zipfile
src, dst, mode = sys.argv[1], sys.argv[2], sys.argv[3]
m = json.load(open(os.path.join(src, "manifest.json"), encoding="utf-8"))
if mode != "fictional":
    m["fictional"] = False
    sc = ["conversational-persona", "likeness-image"] + (["voice-synthesis"] if mode == "scope" else [])
    c = {"subject_is_real_person": True, "scope": sc, "granted": "2026-01-01", "proof": [{"type": "other", "uri": "https://example.invalid/consent-test"}]}
    m.setdefault("rights", {})["consent"] = c
    for i in (m.get("identities") or {}).values(): i["fictional"] = False; i["consent"] = c
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel == "mimetype": continue
            data = json.dumps(m, ensure_ascii=False, indent=2).encode("utf-8") if rel == "manifest.json" else open(os.path.join(d, f), "rb").read()
            z.writestr(rel, data, compress_type=zipfile.ZIP_DEFLATED)
`;
    const WANT = `
import json, sys, zipfile
from cof_cli.model import resolve_variant
m = json.loads(zipfile.ZipFile(sys.argv[1]).read("manifest.json"))
print(json.dumps(sorted("voice." + v for v in ((m.get("elements") or {}).get("voice") or {}).get("variants", {}) if (resolve_variant(m, "voice", v) or {}).get("kind") in ("samples", "embedding"))))
`;
    for (const mode of ["noscope", "scope", "fictional"]) {
      const f = path.join(WORK, "d3-" + mode + ".cof"); const r = py(["-c", MK, path.join(ROOT, "spec", "examples", "10-clara-mercier"), f, mode], WORK); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
      const p = await open({ q: "?nowelcome" }); await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); });
      await p.evaluate(() => { window.__prev = S.loadedManifest; }); await p.setInputFiles("#fileOpen", f);
      await p.waitForFunction(() => S.loadedManifest !== window.__prev && !document.getElementById("busy").classList.contains("on"), null, { timeout: 120000 }); await p.waitForTimeout(400);
      const L = await p.evaluate(() => runChecks().filter(i => i.code === "voice-consent-scope").map(i => i.sev + "|" + i.msg));
      const cli = py(["-m", "cof_cli.cli", "validate", f]); const cliWarn = /need\(s\) consent scope 'voice-synthesis'/.test(cli.stdout + cli.stderr);
      if (mode === "noscope") {
        const want = JSON.parse(py(["-c", WANT, f]).stdout || "[]");
        const cliList = ((cli.stdout + cli.stderr).match(/real \S+ person — (.+?) need\(s\) consent scope 'voice-synthesis'/) || [])[1] || "";
        const got = L.length === 1 ? L[0].split("|")[1].split(" : ")[0] : "";
        check(want.length > 3 && L.length === 1 && got === cliList && got.split(", ").length === 3 && got.endsWith("…") && L.every(x => x.startsWith("major|") && /voix d'une personne réelle sans la portée de consentement « synthèse vocale »/.test(x)) && cliWarn, `D3: real person, consent without voice-synthesis → one warning (« À relire ») naming the voices of kind samples / embedding as cof validate does (« ${got} » / CLI « ${cliList} »)`);
        /* the scope ticked in the form → the lines go */
        await p.evaluate(() => { for (const o of $("#c_scope").options) if (o.value === "voice-synthesis") o.selected = true; });
        const L2 = await p.evaluate(() => runChecks().filter(i => i.code === "voice-consent-scope").length);
        check(L2 === 0, "D3: « voice-synthesis » ticked at the Rights step → no line");
        const ok_ = await p.evaluate(() => !runChecks().some(i => i.sev === "error" && /voix|voice/i.test(i.msg)));
        check(ok_, "D3: a warning only, never a blocking error");
      } else check(L.length === 0 && !cliWarn, `D3: ${mode === "scope" ? "consent with voice-synthesis" : "a fictional character"} → no line (and no CLI warning)`);
      await close(p);
    } }

  /* ---------- D4: the random draw's pre-ticked « Adulte, sans âge précis » — said in « Construire le .cof ? » while it is the tool's default ---------- */
  { const SENT = "Ce personnage est déclaré adulte, sans âge précis, par le tirage aléatoire : en construisant, vous confirmez cette déclaration.";
    const SENTX = "Ce personnage est déclaré adulte, sans âge précis, par le tirage aléatoire : en exportant, vous confirmez cette déclaration.";   /* r33 R3: the exports' wording */
    const draw = async more => { const q = await open({ q: "" }); await q.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await q.click("#welcome [data-whow=random]"); await q.click("#welcome [data-wstart]"); await q.waitForTimeout(150);
      await q.fill("[data-arnd=seed]", "4242"); if (more) await more(q); await q.click("#welcome [data-astart]"); await q.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 40000 }); await q.click("#welcome [data-afinish]"); await q.waitForFunction(() => !welcomeIsOn() && !document.getElementById("busy").classList.contains("on"), null, { timeout: 60000 }); await q.waitForTimeout(500); return q; };
    const confirmText = async q => { await q.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("build"); document.getElementById("btnBuild").click(); });
      /* read the open dialog and answer an intermediate one in ONE step: read then click in two steps could click « Construire » of the confirmation that appeared in between (seen under load: the build went through and no dialog was left to read) */
      for (let i = 0; i < 160; i++) { const h = await q.evaluate(() => { const d = document.querySelector("#dlg.on"); if (!d) return ""; const h3 = (d.querySelector("h3") || {}).textContent || ""; if (h3 !== "Construire le .cof ?") { const b = d.querySelector(".dbtns .primary"); if (b) b.click(); } return h3; }); if (h === "Construire le .cof ?") break; await q.waitForTimeout(250); }
      const r = await q.evaluate(() => ({ h: (document.querySelector("#dlg.on h3") || {}).textContent || "", b: (document.querySelector("#dlg.on .dbody") || {}).textContent || "" })); if (r.h !== "Construire le .cof ?") r.diag = JSON.stringify({ native: (q.dialogs || []).slice(-2), errs: await q.evaluate(() => { try { return runChecks().filter(i => i.sev === "error").map(i => i.msg).slice(0, 3); } catch (e) { return ["runChecks threw " + e.message]; } }), busy: await q.evaluate(() => document.getElementById("busy").classList.contains("on")), dis: await q.evaluate(() => document.getElementById("btnBuild").disabled), welcome: await q.evaluate(() => welcomeIsOn()) }).slice(0, 700); await q.evaluate(() => { const c = document.querySelector('#dlg.on .dbtns button[data-v="false"]'); if (c) c.click(); }); await q.waitForTimeout(150); return r; };
    let q = await draw(); let r = await confirmText(q);
    check(r.h === "Construire le .cof ?" && r.b.includes(SENT), "D4: drawn with « Adulte, sans âge précis » left ticked → the confirmation says the draw declared it adult (« " + (r.b.includes(SENT) ? SENT.slice(0, 60) + "… »" : r.b.slice(0, 120)) + ")" + (r.diag ? " [dialog shown: « " + r.h + " » " + r.diag + "]" : ""));
    /* r32-F M8: the other confirmations that build a .cof say it too (« Ouvrir dans le player ? », « Exporter le .cof ? »);
       r33 R3 (owner's decision): PNG and SOUL.md say it too, and the three exports (« Exporter le .cof ? », PNG, SOUL.md) with « en exportant » */
    const SENTP = "Ce personnage est déclaré adulte, sans âge précis, par le tirage aléatoire : en ouvrant dans le player, vous confirmez cette déclaration.";   /* review 2 of lot 1, m-4: the verb of « Ouvrir » */
    for (const [kind, h3, want] of [["player", "Ouvrir dans le player ?", SENTP], ["part", "Exporter le .cof ?", SENTX], ["png", "Exporter la carte de personnage (PNG) ?", SENTX], ["soul", "Exporter SOUL.md + IDENTITY.md ?", SENTX]]) {
      await q.evaluate(k => { confirmWrite(k); }, kind);
      let got = null; for (let i = 0; i < 80 && !got; i++) { got = await q.evaluate(t3 => { const d = document.querySelector("#dlg.on"); if (!d) return null; const h = (d.querySelector("h3") || {}).textContent || ""; if (h !== t3) return null; const b = (d.querySelector(".dbody") || {}).textContent || ""; const c = [...d.querySelectorAll(".dbtns button")].find(x => !x.classList.contains("primary")); if (c) c.click(); return { h, b }; }, h3); if (!got) await q.waitForTimeout(250); }
      check(!!got && got.b.includes(want) && !got.b.includes(want === SENT ? SENTX : SENT), `D4 (r32-F M8, r33 R3): « ${h3} » says the draw's adult declaration « …${want === SENT ? "en construisant" : "en exportant"}… »` + (got ? "" : " [dialog not seen]"));
      await q.waitForTimeout(300); }
    /* the age then changed in the advanced mode → no sentence */
    await q.evaluate(() => { setMode("advanced"); go("presets"); }); await q.waitForTimeout(200);
    const edited = await q.evaluate(() => { const cb = document.querySelector('[data-ageless] input, .agelessbox input'); const ai = document.querySelector('[data-pk="age_override"]'); if (cb && cb.checked) { cb.click(); } if (ai) { ai.value = "35"; ai.dispatchEvent(new Event("input", { bubbles: true })); ai.dispatchEvent(new Event("change", { bubbles: true })); } return !!ai; });
    r = await confirmText(q); check(edited && r.h === "Construire le .cof ?" && !r.b.includes(SENT), "D4: drawn, then the age set in the advanced mode → no sentence" + (r.h === "Construire le .cof ?" ? "" : " [dialog shown: « " + r.h + " » " + (r.diag || "") + "]"));
    await close(q);
    q = await draw(async x => { await x.uncheck("[data-arndadult]"); await x.check("[data-arndadult]"); }); r = await confirmText(q);
    check(r.h === "Construire le .cof ?" && !r.b.includes(SENT), "D4: the box unticked then ticked in the draw (a gesture) → no sentence" + (r.h === "Construire le .cof ?" ? "" : " [dialog shown: « " + r.h + " » " + (r.diag || "") + "]"));
    await close(q);
    q = await draw(async x => { await x.fill("[data-arnd=age]", "40"); }); r = await confirmText(q);
    check(r.h === "Construire le .cof ?" && !r.b.includes(SENT), "D4: an age typed in the draw → no sentence" + (r.h === "Construire le .cof ?" ? "" : " [dialog shown: « " + r.h + " » " + (r.diag || "") + "]"));
    await close(q);
    const six = await (async () => { const z = await open({ q: "?nowelcome" }); const v = await z.evaluate(s_ => ["en", "de", "es", "zh", "ja"].map(l => I18N[l][s_] || ""), SENT); await close(z); return v; })();
    check(six.every(x => x && x !== SENT) && new Set(six).size === 5, "D4: the sentence in six languages");
    /* r33 R3: the exports' sentence in six languages, each its language's « construire » sentence with only the verb changed */
    const sixX = await (async () => { const z = await open({ q: "?nowelcome" }); const v = await z.evaluate(s_ => ["en", "de", "es", "zh", "ja"].map(l => I18N[l][s_] || ""), SENTX); await close(z); return v; })();
    const verb = [["by building", "by exporting"], ["Mit dem Bauen", "Mit dem Exportieren"], ["al construir", "al exportar"], ["构建即", "导出即"], ["構築すると", "書き出すと"]];
    check(sixX.every((x, i) => x && x !== SENTX && six[i].replace(verb[i][0], verb[i][1]) === x), "D4 (r33 R3): « en exportant » in six languages, the construire sentence with only its verb changed " + JSON.stringify(sixX)); }

  check(!errors.length, "no page error" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL " + (e.stack || e)); process.exit(1); });
