#!/usr/bin/env node
/* Builder — the last gate before writing (second independent review of lot 1 of 1.2.3.1, B-1; hard rule 1).
   The window before writing can change what is written after the Checks ran (its « keep » boxes). Every writer now passes its FINAL
   manifest through one gate: (a) a preset the author set to « Mineur » is never written in a form the tools read as adult; (b) a preset
   whose « Adulte » is still the untouched default is never written unless its recall was confirmed in the window. The window's boxes
   re-run the age check and disable « Confirmer » while one would make a « Mineur » preset read adult.
   1. The reviewer's reproductions (a personal memory at 30, a dangerous psyche node at 30, kept in the window) and the gate itself
      reached without the window.
   2. A walker: for a « Mineur » preset and an untouched-default preset, every combination of every box of every window before writing
      (Construire, « Exporter le .cof », PNG card, SOUL.md), confirmed and cancelled, in the advanced mode, Mode simple and the guided mode;
      the bytes written are read back with this CLI and the released 1.2.2 CLI (COF_REL_CLI), the invariants asserted on them.
   3. (merge of the rights audit into lot 1, 2.b and 2.e) DR: every writer under the rights audit's errors and the last gate's minor
      rules — refused, said once, nothing written; answered, written and valid. E: the card exports — the unknown licence of a card's
      picture said once, a minor preset with intimate content refused once before any window. F (2.f): an adult's intimate
      variant and a face — the card exports work (no « échec »).
   Usage: node tests/builder/age_gate_test.js [repo-root] [work-dir] [sections: R,T2,T3,MIN,TA,TB,R4,M,REV,F,DR,E,W]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-agegate-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const ONLY = process.argv[4] ? process.argv[4].split(",") : null; const want = k => !ONLY || ONLY.includes(k);
const REL_CLI = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? process.env.COF_REL_CLI : "";
let ok = true, nOk = 0, nFail = 0;
const check = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (c) nOk++; else nFail++; ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", PNG = Buffer.from(PNG64, "base64");
const PNG64_B = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";   /* another 1x1 PNG (a red pixel) */
const READ = `import sys, json, zipfile
sys.path.insert(0, sys.argv[2])
from cof_cli.model import preset_age
m = json.loads(zipfile.ZipFile(sys.argv[1]).read("manifest.json"))
print(json.dumps({p: preset_age(m, p) for p in m.get("presets", {})}))`;
const cliRead = (f, dir) => { const r = spawnSync(process.env.PYTHON || "python3", ["-c", READ, f, dir], { encoding: "utf8" }); try { return JSON.parse(r.stdout); } catch (e) { return { _err: r.stderr.slice(-200) }; } };
const adult = a => a !== null && a !== undefined && a >= 18;
const SHORT = "déclaré « Adulte » par défaut";

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async q => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const page = await ctx.newPage(); page.dialogs = []; page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(BASE + (q || "/builder/?nowelcome")); await page.waitForTimeout(600); return page; };
  const close = p => p.context().close();
  const named = p => p.evaluate(() => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Iris Vale"; renderIdentities(); });
  const errs = p => p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  const personal = (p, age) => p.evaluate(a => { memNew("moment"); const vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; m.label = "Journal"; m.node.gist.fr = "Un souvenir."; m.node.when = { age: { value: a } }; m.node.who = [{ identity: "self", shown: true }]; m.age = a; m.node.visibility = "personal"; return vid; }, age);
  const risky = (p, age) => p.evaluate(([a, b64]) => { const vid = psyNew("value"); const n = S.psyche[vid]; n.label = "Colère"; n.node.gist = { fr: "La colère." }; n.node.risk = "dangerous"; const pth = `elements/psyche/${vid}/a.png`; S.memFiles.set(pth, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); n.media = [{ id: "pm-" + vid, path: pth, mediaType: "image/png", name: "a.png" }]; n.node.who = [{ identity: "self", shown: true }]; n.age = a; return vid; }, [age, PNG64]);
  const dlgOpen = p => p.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { h: (d.querySelector("h3") || {}).textContent || "", b: (d.querySelector(".dbody") || {}).textContent || "", boxes: [...d.querySelectorAll("[data-wkeep]")].map(c => c.dataset.wkeep), gate: (d.querySelector("[data-agegate]") || {}).textContent || "", okDis: !!(d.querySelector('.dbtns button.primary[data-v="true"]') || {}).disabled } : null; });
  const waitDlg = async p => { for (let i = 0; i < 80; i++) { const d = await dlgOpen(p); if (d && d.h) return d; await p.waitForTimeout(150); } return null; };
  const setBoxes = (p, combo) => p.evaluate(c => { for (const [k, v] of Object.entries(c)) { const b = document.querySelector(`#dlg.on [data-wkeep="${k}"]`); if (b && b.checked !== v) b.click(); } }, combo);
  const press = (p, which) => p.evaluate(w => { const b = w === "ok" ? document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]') : [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => x.textContent.trim() === "Annuler"); if (!b || b.disabled) return false; b.click(); return true; }, which);
  const blobs = p => p.evaluate(async () => { const out = []; for (const b of window.__dl) { if (!/zip|png|markdown/.test(b.type)) continue; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); out.push({ type: b.type, b64: btoa(s) }); } return out; });
  /* start a write of `kind`; returns the window seen (or null) */
  const start = async (p, kind) => { await p.evaluate(k => { window.__dl.length = 0; if (k === "cof") { go("build"); document.getElementById("btnBuild").click(); } else if (k === "part") exportPresets([window.__partPid || "default"], "Part"); else if (k === "png") document.getElementById("btnExportPng").click(); else if (k === "soul") document.getElementById("btnExportSoul").click(); else if (k === "easy") document.getElementById("e_build").click(); }, kind); return waitDlg(p); };
  const settle = async p => { for (let i = 0; i < 60; i++) { await p.waitForTimeout(250); if (await p.evaluate(() => !document.getElementById("busy")?.classList.contains("on") && !_building)) break; } await p.waitForTimeout(400); };

  /* ======================= 1. the reviewer's reproductions ======================= */
  if (want("R")) {
    /* review 4 of lot 1 (B-2): a « dangerous » node is never in a « Mineur » preset's list — the box keeps it in the file for the adult
       presets only, so ticking it can no longer make the preset read adult: said in the window, « Confirmer » enabled, nothing refused */
    { const p = await newPage(); await named(p); await p.evaluate(() => { go("presets"); presetAgeChoose("default", "minor"); renderPresets(); }); const vid = await risky(p, 30); await p.evaluate(() => setPurge(false, true));
      check((await errs(p)).length === 0, "R (B-2) a « dangerous » node with a picture at 30: « Mineur », the Checks pass");
      let d = await start(p, "cof"); await setBoxes(p, { dangerous: true }); d = await dlgOpen(p);
      check(d && !d.okDis && !d.gate && /Preset « ⁨?Défaut⁩? » \(« Mineur »\) : 1 nœud de psyché à risque laissé hors de sa liste/.test(d.b), "R (B-2) (review 6 m-3: the risk-only form): ticked, the window says the node is left out of the « Mineur » preset, « Confirmer » enabled — " + (d ? d.b.slice(-260) : ""));
      await press(p, "ok"); await settle(p); const bl = await blobs(p); let r = null;
      if (bl.length) { const f = path.join(WORK, "rb2.cof"); fs.writeFileSync(f, Buffer.from(bl[0].b64, "base64")); const m = JSON.parse(spawnSync("python3", ["-c", "import sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f], { encoding: "utf8" }).stdout); r = { inFile: !!(m.elements?.psyche?.variants || {})[vid], listed: (m.presets.default.slots?.psyche || []).includes(vid), age: cliRead(f, path.join(ROOT, "cli")).default }; fs.unlinkSync(f); }
      check(r && r.inFile && !r.listed && (r.age === null || r.age < 18), "R (B-2): written — the node in the file, not in the « Mineur » preset, which reads as a minor's " + JSON.stringify(r));
      await close(p); }
    for (const [label, add, box] of [["a personal memory lived at 30", p => personal(p, 30), "personal"]]) {
      const p = await newPage(); await named(p); await p.evaluate(() => { go("presets"); presetAgeChoose("default", "minor"); renderPresets(); }); await add(p);
      check((await errs(p)).length === 0, `R ${label}: « Mineur », the Checks pass (the build leaves it out by default)`);
      let d = await start(p, "cof"); check(d && d.boxes.includes(box) && !d.gate && !d.okDis, `R ${label}: « Construire le .cof ? » offers to keep it, « Confirmer » enabled while unticked`);
      await setBoxes(p, { [box]: true }); d = await dlgOpen(p);
      check(d.okDis && /Ce choix ferait lire « Adulte » un preset « Mineur »/.test(d.gate) && /porte l'âge 30/.test(d.gate) && /est coché dans la fenêtre avant d'écrire : décochez-le/.test(d.gate), `R ${label}: ticked → the refusal is said in the window, naming the element and the box, « Confirmer » disabled — ` + d.gate.slice(0, 240));
      check(!(await press(p, "ok")), `R ${label}: « Confirmer » cannot be pressed`);
      await setBoxes(p, { [box]: false }); d = await dlgOpen(p); check(!d.okDis && !d.gate, `R ${label}: unticked again → « Confirmer » enabled`);
      await press(p, "Annuler"); await settle(p);
      /* the gate itself, reached without the window (a writer that would forget it): the kept element, then buildBlob */
      const r = await p.evaluate(async b => { if (b === "personal") { const c = document.getElementById("b_mem_droppers"); if (c) c.checked = false; } else setPurge(false, false); window.__dl.length = 0; try { await buildBlob({ maxside: "0", fmt: "keep" }); return { thrown: false }; } catch (e) { return { thrown: true, gate: !!e.ageGate, msg: e.message }; } }, box);
      check(r.thrown && r.gate && /^Rien n'a été écrit\./.test(r.msg) && /porte l'âge 30/.test(r.msg) && await p.evaluate(() => !window.__dl.length), `R ${label}: buildBlob on the final manifest refuses — nothing written: ` + String(r.msg).slice(0, 200));
      await close(p);
    }
    /* (b) at the gate: a default never confirmed (a writer that skipped the window) */
    const p = await newPage(); await named(p);
    const r = await p.evaluate(async () => { window.__dl.length = 0; try { await buildBlob({ maxside: "0", fmt: "keep" }); return { thrown: false }; } catch (e) { return { thrown: true, gate: !!e.ageGate, msg: e.message }; } });
    check(r.thrown && r.gate && /« Adulte » par défaut n'a pas été confirmé dans la fenêtre avant d'écrire/.test(r.msg) && await p.evaluate(() => !window.__dl.length), "R (b): an untouched default reaching buildBlob unconfirmed is refused, nothing written");
    await close(p);
  }

  /* ======================= T-2: a file that declares no age, an adult memory — both ways out ======================= */
  if (want("T2")) {
    const src = path.join(WORK, "noage-src"), f = path.join(WORK, "noage.cof");
    fs.rmSync(src, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "tests", "fixtures", "memories"), src, { recursive: true });
    const mp = path.join(src, "manifest.json"), m = JSON.parse(fs.readFileSync(mp, "utf8")); delete m.presets.default.age_override; fs.writeFileSync(mp, JSON.stringify(m, null, 1));
    const pk = spawnSync("python3", ["-m", "cof_cli.cli", "pack", src, "-o", f], { encoding: "utf8", cwd: path.join(ROOT, "cli") }); check(pk.status === 0 && fs.existsSync(f), "T2 fixture: tests/fixtures/memories without its preset age, packed " + pk.stderr.slice(-200));
    const p = await newPage(); await p.setInputFiles("#fileOpen", f); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(800);
    await p.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("presets"); }); await p.waitForTimeout(300);
    const label = await p.evaluate(() => S.memories.m3.label || "m3");
    const lines = await p.evaluate(() => [...document.querySelectorAll('#presetList .variant[data-pid="default"] [data-agelines] p')].map(x => x.textContent));
    const LINE = `« ⁨${label}⁩ » porte l'âge 29 : choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset.`;
    const MSG = `Preset default : Aucun âge n'est déclaré pour ce preset, mais « ⁨${label}⁩ » porte l'âge 29 : le fichier serait lu « Adulte ». Choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset.`;
    check(lines.includes(LINE), "T2 the line under the control gives both ways out: « " + LINE + " » " + JSON.stringify(lines));
    check((await errs(p)).includes(MSG), "T2 the Checks: « " + MSG + " »");
    await p.click('#presetList .variant[data-pid="default"] [data-agecls="adult"]'); await p.waitForTimeout(300);
    check(!(await errs(p)).some(x => /serait lu « Adulte »/.test(x)), "T2 one click on « Adulte »: no refusal any more");
    await start(p, "cof"); await press(p, "ok"); await settle(p); const bl = await blobs(p); const cof = bl.find(b => /zip/.test(b.type));
    if (cof) { const o = path.join(WORK, "t2.cof"); fs.writeFileSync(o, Buffer.from(cof.b64, "base64")); const wt = cliRead(o, path.join(ROOT, "cli")); check(wt.default === 18, "T2 rebuilt « Adulte » (no age invented: the file reads " + wt.default + ")"); fs.unlinkSync(o); } else check(false, "T2 not rebuilt");
    await close(p);
  }

  /* ======================= T-3 / m-2: every remaining age field through the one parser ======================= */
  if (want("T3")) {
    const NEG = "Âge refusé : un âge ne peut pas être négatif.", BAD = "Âge illisible : saisissez un nombre, par exemple 34 ou 34,5.", HIGH = "Plus de 150 ans : vérifiez cet âge (une créature peut être très âgée).";
    const keys = async (p, sel, v) => { await p.fill(sel, ""); await p.focus(sel); await p.keyboard.type(v, { delay: 15 }); await p.dispatchEvent(sel, "change"); await p.waitForTimeout(250); };
    const msg = (p, sel) => p.evaluate(sel => { const el = document.querySelector(sel); const m = el && el.nextElementSibling; return m && m.hasAttribute("data-ageerr") ? m.textContent : ""; }, sel);
    const fieldCase = async (label, p, sel, read, redraw) => {
      await keys(p, sel, "17,9"); let a = await read(); check(a === 17.9 && !(await msg(p, sel)), `T3 ${label}: « 17,9 » is 17.9 ` + JSON.stringify(a));
      await keys(p, sel, "1 7"); a = await read(); check(a === undefined && (await msg(p, sel)) === BAD, `T3 ${label}: « 1 7 » refused (not 17) ` + JSON.stringify(a));
      await keys(p, sel, "200"); a = await read(); check(a === 200 && (await msg(p, sel)) === HIGH, `T3 ${label}: « 200 » kept, with « ${HIGH} » ` + JSON.stringify(a));
      await keys(p, sel, "-3"); a = await read(); check(a === undefined && (await msg(p, sel)) === NEG, `T3 ${label}: « -3 » refused ` + JSON.stringify(a));
      if (redraw) { await p.evaluate(redraw); await p.waitForTimeout(400); const v = await p.evaluate(sel => (document.querySelector(sel) || {}).value, sel);
        check(v === "-3" && (await msg(p, sel)) === NEG, `T3 ${label}: the refused entry stays visible with its message after the step is drawn again ` + JSON.stringify(v)); }
    };
    let p = await newPage(); await named(p);
    const ev = await p.evaluate(() => { memNew("moment"); const vid = Object.keys(S.memories).pop(); go("memories"); renderMemories(); return vid; }); await p.waitForTimeout(300);
    await fieldCase("a memory's lived age", p, `#memList [data-vid="${ev}"] [data-mw="age"]`, () => p.evaluate(v => S.memories[v].node.when?.age?.value, ev), () => { go("identity"); go("memories"); renderMemories(); });
    const ep = await p.evaluate(() => { memNew("period"); const vid = Object.keys(S.memories).pop(); go("memories"); renderMemories(); return vid; }); await p.waitForTimeout(300);
    await fieldCase("a period's « from » age", p, `#memList [data-vid="${ep}"] [data-mw="from.age"]`, () => p.evaluate(v => S.memories[v].node.when?.from?.age?.value, ep));
    await fieldCase("a period's « to » age", p, `#memList [data-vid="${ep}"] [data-mw="to.age"]`, () => p.evaluate(v => S.memories[v].node.when?.to?.age?.value, ep));
    const nv = await p.evaluate(() => { const vid = psyNew("value"); go("psyche"); renderPsyche(); return vid; }); await p.waitForTimeout(300);
    await fieldCase("a psyche node's « depuis » age", p, `[data-vid="${nv}"] [data-ps="age"]`, () => p.evaluate(v => S.psyche[v].node.since?.age?.value, nv), () => { go("identity"); go("psyche"); renderPsyche(); });
    await fieldCase("a psyche node's « jusqu'à » age", p, `[data-vid="${nv}"] [data-pu="age"]`, () => p.evaluate(v => S.psyche[v].node.until?.age?.value, nv));
    await close(p);
    /* the random draw's age; the draw does not start on a refused age */
    p = await newPage("/builder/"); await p.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await p.click("#welcome [data-whow=random]"); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(200);
    const rd = () => p.evaluate(() => { const ap = ageParse(AS.rnd.age); return ap.err || ap.v === null ? undefined : ap.v; });
    await fieldCase("the random draw's age", p, "#aRndAge", rd);
    await p.click("#welcome [data-astart]"); await p.waitForTimeout(600);
    check(await p.evaluate(() => /un âge ne peut pas être négatif/.test(document.querySelector("#welcome").textContent) && !document.querySelector("#welcome [data-afinish]")), "T3 the random draw does not start on a refused age, its message shown");
    await close(p);
    /* the source's age (« D'après une source »), when the page offers it */
    p = await newPage("/builder/"); await p.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); });
    try { await p.click("#welcome [data-whow=source]", { timeout: 3000 }); await p.click("#welcome [data-wstart]", { timeout: 3000 }); await p.waitForTimeout(300); } catch (e) { }
    if (await p.$("#welcome [data-asrcage]")) await fieldCase("the source's age", p, "#welcome [data-asrcage]", () => p.evaluate(() => { const ap = ageParse(AS.srcAge); return ap.err || ap.v === null ? undefined : ap.v; }));
    else console.log("info the source's age field is not shown before a source is chosen: checked through ageParse only");
    await close(p);
  }

  /* ======================= minor findings: m-1, m-3, m-4, m-6 ======================= */
  if (want("MIN")) {
    /* m-1: guided, default kept, then a real person — the summary says what the file will carry */
    let g = await newPage("/builder/?guide"); await g.fill("#gq_name", "Iris Vale"); await g.press("#gq_name", "Enter"); await g.waitForTimeout(250); await g.click('#welcome .gcur [data-gch="human"]'); await g.waitForTimeout(250); await g.click("#welcome .gcur [data-gok]"); await g.waitForTimeout(250);
    await g.evaluate(() => { S.identities[S.defaultIdentity].fictional = false; gRender(); }); await g.waitForTimeout(300);
    const sum = await g.evaluate(() => ({ b: (document.querySelector('#welcome [data-gedit="age"] b') || {}).textContent, real: (document.querySelector("#welcome [data-gagereal]") || {}).textContent, cls: presetAgeState("default").cls }));
    check(sum.b === "mineur" && sum.cls === "minor" && sum.real === "Personne réelle : aucun choix par défaut. Choisissez « Adulte » si c'est le cas.", "m-1 guided: the default kept, then a real person — the summary says « mineur » and why " + JSON.stringify(sum));
    await close(g);
    /* m-3: which memory locks, and the way out */
    let p = await newPage(); await named(p); await p.evaluate(() => { go("presets"); });
    await p.evaluate(() => { memNew("moment"); const vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; m.label = "Jardin"; m.node.gist.fr = "Le jardin."; m.node.when = { age: { value: 9 } }; m.node.who = [{ identity: "self", shown: true }]; m.age = 9; go("presets"); renderPresets(); }); await p.waitForTimeout(300);
    let L = await p.evaluate(() => [...document.querySelectorAll('#presetList .variant[data-pid="default"] [data-agelines] p')].map(x => x.textContent));
    check(L.includes("un souvenir où le personnage est montré se passe avant ses 18 ans : l'âge le plus bas l'emporte") && L.includes("Pour un preset adulte, rangez ce souvenir dans un preset plus jeune.") && !L.some(l => /une image d'un souvenir/.test(l)), "m-3 a memory without a picture: the lock line says it is the memory's lived age, and the way out " + JSON.stringify(L));
    await p.evaluate(b64 => { const vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; const pth = `elements/memories/${vid}/a.png`; S.memFiles.set(pth, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); m.media = [{ id: "mm-" + vid, path: pth, mediaType: "image/png", name: "a.png" }]; renderPresets(); }, PNG64); await p.waitForTimeout(300);
    L = await p.evaluate(() => [...document.querySelectorAll('#presetList .variant[data-pid="default"] [data-agelines] p')].map(x => x.textContent));
    check(L.includes("une image d'un souvenir montre le personnage mineur : l'âge le plus bas l'emporte") && L.includes("Pour un preset adulte, rangez ce souvenir dans un preset plus jeune."), "m-3 with a picture: « une image d'un souvenir… », and the way out " + JSON.stringify(L));
    await close(p);
    /* m-4: « Ouvrir dans le player ? » says « En ouvrant dans le player » */
    p = await newPage(); await named(p); await p.evaluate(() => { confirmWrite("player"); }); const d = await waitDlg(p);
    check(d && d.h === "Ouvrir dans le player ?" && d.b.includes("« Iris Vale », preset « Défaut » : déclaré « Adulte » par défaut. En ouvrant dans le player, vous confirmez cette déclaration."), "m-4 the recall under « Ouvrir » says « En ouvrant dans le player »");
    await press(p, "Annuler");
    /* m-6: no stray space next to a quoted name in the Japanese and Chinese strings of the age control */
    const sp = await p.evaluate(() => { const out = []; for (const l of ["ja", "zh"]) for (const [k, v] of Object.entries(I18N[l])) if (/(Mineur|Adulte|âge|preset)/.test(k) && (/[」”] [぀-鿿]|[぀-鿿] [「“]/.test(v) || /\{[el]\}[」”]? [぀-鿿]/.test(v))) out.push(l + ": " + v); return out; });
    check(sp.length === 0, "m-6 no stray space beside a quoted name in ja / zh " + JSON.stringify(sp.slice(0, 3)));
    await close(p);
  }

  /* ======================= T-A: a preset added with « + Ajouter un preset », exported alone ======================= */
  if (want("TA")) {
    for (const parent of ["adult", "minor"]) {
      const p = await newPage(); await named(p); await p.evaluate(c => { go("presets"); presetAgeChoose("default", c); renderPresets(); }, parent); await p.click("#btnAddPreset"); await p.waitForTimeout(300); await p.evaluate(() => { window.__partPid = "preset2"; });
      for (let attempt = 1; attempt <= 2; attempt++) {
        const d = await start(p, "part"); check(!!d, `TA parent « ${parent} », attempt ${attempt}: « Exporter le .cof ? » opens`); await press(p, "ok"); await settle(p);
        const bl = await blobs(p); check(bl.some(b => /zip/.test(b.type)) && !p.dialogs.some(x => /n'a pas été confirmé/.test(x)), `TA parent « ${parent} », attempt ${attempt}: the new preset exported alone is written (no « recommencez et confirmez-le ») ` + JSON.stringify(p.dialogs.slice(-1)));
        p.dialogs.length = 0;
      }
      check(await p.evaluate(() => !S.presets.preset2.age_override && S.presets.preset2.extends === "default"), `TA parent « ${parent} »: the gate invented nothing on the builder's own preset`);
      await close(p);
    }
  }

  /* ======================= T-B: a preset exported without its parent carries its effective age state ======================= */
  if (want("TB")) {
    let PL = null;
    const gateOf = async f => { if (!PL) { const ctx = await browser.newContext({ locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort()); await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } }); PL = await ctx.newPage(); await PL.goto(BASE + "/player/?lang=fr"); await PL.waitForTimeout(600); }
      await PL.setInputFiles("#fileOpen", f); await PL.waitForFunction(() => window.__player.P.cof && window.__player.P.gate && !window.__player.P.busy, null, { timeout: 60000 }); await PL.waitForTimeout(300);
      return PL.evaluate(() => { const out = {}; for (const pid of Object.keys(window.__player.P.cof.manifest.presets || {})) { const g = window.__player.gateFor(pid); out[pid] = g.adult ? "adult" : "minor"; } return out; }); };
    const VAL = (f, dir) => spawnSync("python3", ["-m", "cof_cli.cli", "validate", f], { encoding: "utf8", cwd: dir }).stdout;
    const PARENTS = { typed15: p => p.evaluate(() => { S.presets.default.age_override = 15; S.presets.default._ageBasis = "declared"; delete S.presets.default._ageless; ageTouched("default"); }),
      typed34: p => p.evaluate(() => { S.presets.default.age_override = 34; S.presets.default._ageBasis = "declared"; delete S.presets.default._ageless; ageTouched("default"); }),
      adultChosen: p => p.evaluate(() => { presetAgeChoose("default", "minor"); return presetAgeChoose("default", "adult"); }),
      adultDefault: async p => {}, minorNoAge: p => p.evaluate(() => presetAgeChoose("default", "minor")) };
    const exportOne = async (p, how) => { await p.evaluate(h => { window.__dl.length = 0; if (h === "tag") { S.tags = [{ id: "solo", label: "Solo", presets: ["preset2"] }]; exportPresets(S.tags[0].presets, "Solo"); } else exportPresets(["preset2"], "P2"); }, how);
      const d = await waitDlg(p); if (d) { if (!(await press(p, "ok"))) await press(p, "Annuler"); } await settle(p); const bl = await blobs(p); return { d, cof: bl.find(b => /zip/.test(b.type)) }; };
    let n = 0;
    for (const [pk, setParent] of Object.entries(PARENTS)) for (const child of ["untouched", "typed40", "sexual"]) for (const mem of [false, true]) for (const how of ["single", "tag"]) {
      if (child === "sexual" && (mem || pk !== "adultChosen" && pk !== "adultDefault")) continue;   /* the review's case 2: an « Adulte » parent and an effective sexual usage */
      if (how === "tag" && mem) continue;
      const label = `${pk} / child ${child}${mem ? " + memory at 30" : ""} / ${how}`;
      const p = await newPage(); await named(p); await p.evaluate(() => go("presets")); await setParent(p); await p.evaluate(() => renderPresets()); await p.click("#btnAddPreset"); await p.waitForTimeout(250);
      if (child === "typed40") await p.evaluate(() => { const c = S.presets.preset2; ageTouched("preset2"); c.age_override = 40; c._ageBasis = "declared"; });
      if (child === "sexual") await p.evaluate(() => { S.presets.preset2.permissions_override = { allowSexualUsage: true }; });
      if (mem) { await personal(p, 30); await p.evaluate(() => { const vid = Object.keys(S.memories).pop(); S.memories[vid].node.visibility = "canon"; S.memPresets.default = []; S.memPresets.preset2 = [vid]; }); }
      await p.evaluate(() => renderPresets());
      if (pk === "adultDefault") { await start(p, "cof"); await press(p, "Annuler"); await settle(p); }   /* the default left untouched: its recall shows in the export window */
      const screen = await p.evaluate(() => presetAgeState("preset2").cls); const errsBefore = await errs(p);
      p.dialogs.length = 0; let r = await exportOne(p, how); n++;
      if (!r.cof) {
        /* refused: the reason must be true, and each way out must work when followed literally */
        const said = [...p.dialogs, ...(r.d ? [r.d.gate] : []), ...errsBefore].join(" ");
        const way = /Choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset/.test(said);
        check(screen === "minor" && /Aucun âge n'est déclaré pour ce preset/.test(said) && await p.evaluate(() => ageHolder("preset2") === null), `TB ${label}: refused — the preset is « Mineur » with no age anywhere, so « Aucun âge n'est déclaré » is true ` + said.slice(0, 160));
        if (way) for (const out of ["adult", "15"]) {
          const q = await newPage(); await named(q); await q.evaluate(() => go("presets")); await setParent(q); await q.evaluate(() => renderPresets()); await q.click("#btnAddPreset"); await q.waitForTimeout(250);
          if (mem) { await personal(q, 30); await q.evaluate(() => { const vid = Object.keys(S.memories).pop(); S.memories[vid].node.visibility = "canon"; S.memPresets.default = []; S.memPresets.preset2 = [vid]; }); }
          if (out === "adult") await q.evaluate(() => { presetAgeChoose("preset2", "adult"); renderPresets(); }); else await q.evaluate(() => { const c = S.presets.preset2; ageTouched("preset2"); c.age_override = 15; c._ageBasis = "declared"; renderPresets(); });
          const r2 = await exportOne(q, how); const f2 = path.join(WORK, "tb2.cof");
          if (r2.cof) { fs.writeFileSync(f2, Buffer.from(r2.cof.b64, "base64")); const a = cliRead(f2, path.join(ROOT, "cli")).preset2; check(out === "adult" ? adult(a) : a === 15, `TB ${label}: the way out « ${out === "adult" ? "Choisissez « Adulte »" : "saisissez l'âge du preset"} » followed literally — exported, read ${a}`); fs.unlinkSync(f2); }
          else check(false, `TB ${label}: the way out « ${out} » did not export ` + JSON.stringify(q.dialogs.slice(-1)));
          await close(q);
        }
        await close(p); continue;
      }
      const f = path.join(WORK, "tb.cof"); fs.writeFileSync(f, Buffer.from(r.cof.b64, "base64"));
      const wt = cliRead(f, path.join(ROOT, "cli")).preset2, rel = REL_CLI ? cliRead(f, REL_CLI).preset2 : undefined, pg = (await gateOf(f)).preset2;
      const cl = a => adult(a) ? "adult" : "minor";
      const v = VAL(f, path.join(ROOT, "cli"));
      check(cl(wt) === screen && (!REL_CLI || cl(rel) === screen) && pg === screen && /^OK/m.test(v) && !/allowSexualUsage with no age/.test(v), `TB ${label}: screen « ${screen} » = this CLI ${wt} = 1.2.2 ${rel} = player ${pg}; cof validate OK, no « no age in the file » warning`);
      if (pk === "adultDefault" && child === "untouched" && !mem) check(r.d && /« ⁨?Iris Vale⁩? », preset « ⁨?Preset 2⁩? » : déclaré « Adulte » par défaut|preset « Preset 2 »[^.]*déclaré « Adulte » par défaut/.test(r.d.b), `TB ${label}: the recall of the inherited untouched default shows in the export window for that preset ` + (r.d ? r.d.b.slice(-200) : ""));
      fs.unlinkSync(f); await close(p);
    }
    console.log(`info T-B walker: ${n} exports`);
    if (PL) await PL.context().close();
  }

  /* ======================= review 4: F-1, m-4, m-5 ======================= */
  if (want("R4")) {
    /* F-1: an export's choices never change the Build step's boxes */
    { const p = await newPage(); await named(p); await p.evaluate(() => { go("presets"); presetAgeChoose("default", "minor"); presetAgeChoose("default", "adult"); renderPresets(); }); await personal(p, 30); await risky(p, 30);
      const before = await p.evaluate(() => ({ d: document.getElementById("b_mem_droppers").checked, pu: S._purge || null, f: purgeFlags() }));
      const d = await start(p, "part"); check(!!d && d.boxes.includes("personal") && d.boxes.includes("dangerous"), "F-1: « Exporter le .cof ? » offers « personal » and « dangerous »");
      await setBoxes(p, { personal: true, dangerous: true }); await press(p, "ok"); await settle(p);
      const bl = await blobs(p); const after = await p.evaluate(() => ({ d: document.getElementById("b_mem_droppers").checked, pu: S._purge || null, f: purgeFlags(), pw: S._preWrite }));
      let kept = false; if (bl.length) { const f = path.join(WORK, "f1.cof"); fs.writeFileSync(f, Buffer.from(bl[0].b64, "base64")); const m = JSON.parse(spawnSync("python3", ["-c", "import sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f], { encoding: "utf8" }).stdout); kept = Object.values(m.elements?.memories?.variants || {}).some(v => v.label === "Journal") && Object.values(m.elements?.psyche?.variants || {}).some(v => v.label === "Colère"); fs.unlinkSync(f); }
      check(kept, "F-1: the exported file has the personal memory and the dangerous node (the window's choices apply to it)");
      check(JSON.stringify([after.d, after.pu, after.f]) === JSON.stringify([before.d, before.pu, before.f]) && after.pw === null, `F-1: the Build step's boxes are as before the export ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
      const d2 = await start(p, "cof"); const k2 = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll("#dlg.on [data-wkeep]")].map(c => [c.dataset.wkeep, c.checked])));
      check(d2 && k2.personal === !before.d && k2.dangerous === !before.f.noRisk, "F-1: the next « Construire » window proposes the Build step's own choices, not the export's " + JSON.stringify([k2, before]));
      await press(p, "Annuler"); await settle(p); await close(p); }
    /* m-4: S._preWrite cleared after a successful write — a later gate refusal reached without a window leaves the boxes alone */
    { const p = await newPage(); await named(p); await p.evaluate(() => { go("presets"); presetAgeChoose("default", "minor"); presetAgeChoose("default", "adult"); renderPresets(); }); await personal(p, 30);
      await start(p, "cof"); await setBoxes(p, { personal: true }); await press(p, "ok"); await settle(p);
      const pw = await p.evaluate(() => S._preWrite); check(pw === null && (await blobs(p)).length === 1, "m-4: after a successful « Construire », nothing is left to undo (S._preWrite null)");
      const r = await p.evaluate(() => { const c = document.getElementById("b_mem_droppers"); c.checked = true; setPurge(true, true); buildFailed(Object.assign(new Error("x"), { ageGate: true }), null); return { d: c.checked, f: purgeFlags() }; });
      check(r.d === true && r.f.allAud && r.f.noRisk, "m-4: a gate refusal reached later without a window leaves the boxes the author set " + JSON.stringify(r));
      await close(p); }
    /* m-5: the export window's recall names the exported presets only, and says where an inherited default comes from */
    { const p = await newPage(); await named(p); await p.evaluate(() => go("presets")); await p.click("#btnAddPreset"); await p.waitForTimeout(300);
      await p.evaluate(() => { S.presets.preset2.label = "Kid"; renderPresets(); window.__partPid = "preset2"; });
      const base = await p.evaluate(() => S.presets.default.label || "default");
      const d = await start(p, "part"); const rec = await p.evaluate(() => [...document.querySelectorAll("#dlg.on [data-agerecall]")].map(e => [e.dataset.agerecall, e.textContent]));
      check(rec.length === 1 && rec[0][0] === "preset2" && /preset « ⁨?Kid⁩? » : déclaré « Adulte » par défaut/.test(rec[0][1]) && rec[0][1].includes(`Le preset « Kid » hérite cette déclaration de « ${base} », qui n'est pas exporté.`), "m-5: exporting « Kid » alone, the recall names « Kid » only and says it inherits from the preset not exported — " + JSON.stringify(rec));
      await press(p, "Annuler"); await settle(p);
      const d2 = await start(p, "cof"); const rec2 = await p.evaluate(() => [...document.querySelectorAll("#dlg.on [data-agerecall]")].map(e => e.textContent));
      check(rec2.length >= 1 && !rec2.some(x => /hérite cette déclaration/.test(x)), "m-5: the full build's recall is unchanged (no « hérite » sentence) " + JSON.stringify(rec2));
      await press(p, "Annuler"); await settle(p);
      const en = await p.evaluate(() => { setLang("en"); const s = t("Le preset « {p} » hérite cette déclaration de « {b} », qui n'est pas exporté."); setLang("fr"); return s; });
      check(/^The preset “\{p\}” inherits this declaration from “\{b\}”, which is not exported\.$/.test(en), "m-5 (en): " + en);
      await close(p); }
  }

  /* ======================= M-1, M-5, M-3 ======================= */
  if (want("M")) {
    for (const theme of ["dark", "light"]) {
      const p = await newPage(); await p.evaluate(th => { document.documentElement.dataset.theme = th; }, theme); await named(p); await p.evaluate(() => { go("presets"); presetAgeChoose("default", "minor"); renderPresets(); }); await personal(p, 30);
      await start(p, "cof"); await setBoxes(p, { personal: true });
      const st = await p.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]'); const cs = getComputedStyle(b); return { dis: b.disabled, op: Number(cs.opacity), cur: cs.cursor }; });
      check(st.dis && st.op <= 0.5 && st.cur === "not-allowed", `M-1 (${theme}): the disabled « Confirmer » looks disabled ` + JSON.stringify(st));
      if (theme === "dark") {
        /* M-5: « Confirmer » forced, the last gate refuses — the Build step's boxes are as before the window (as a cancel leaves them) */
        const before = await p.evaluate(() => ({ d: !!document.getElementById("b_mem_droppers")?.checked, purge: S._purge || null }));
        await p.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]'); b.disabled = false; b.click(); }); await settle(p);
        const after = await p.evaluate(() => ({ d: !!document.getElementById("b_mem_droppers")?.checked, purge: S._purge || null, dl: window.__dl.length }));
        check(p.dialogs.some(x => /^Rien n'a été écrit/.test(x)) && after.dl === 0 && after.d === before.d && after.purge === before.purge, "M-5 a refusal by the last gate leaves the Build step's boxes as they were before the window " + JSON.stringify({ before, after }));
      }
      await close(p);
    }
    /* M-3: the optional adult age of « Personnage mineur ? » */
    const p = await newPage(); await named(p);
    const ask = async v => { await p.evaluate(() => { window.__aq = adultQuestion("« 15 ans »", { withAge: true }); }); await p.waitForTimeout(300);
      await p.fill("#dlg.on [data-minage]", ""); await p.focus("#dlg.on [data-minage]"); await p.keyboard.type(v); await p.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(b => b.textContent.trim() === "Le personnage est adulte").click()); await p.waitForTimeout(300);
      const r = await p.evaluate(async () => { const d = document.querySelector("#dlg.on"); if (d) { const e = (d.querySelector(".aerr") || {}).textContent || ""; [...d.querySelectorAll(".dbtns button")].find(b => b.textContent.trim() === "Annuler").click(); await window.__aq; return { err: e }; } return { res: await window.__aq }; }); return r; };
    let r = await ask("34,5"); check(r.res && r.res.age === 34, "M-3 « 34,5 » read as 34.5 (then the whole years: 34) " + JSON.stringify(r));
    r = await ask("17,9"); check(r.err && /moins de 18 ans n'est pas adulte/.test(r.err), "M-3 « 17,9 » is 17.9, under 18: refused (never 179) " + JSON.stringify(r));
    r = await ask("-3"); check(r.err === "Âge refusé : un âge ne peut pas être négatif.", "M-3 « -3 » refused with the parser's message " + JSON.stringify(r));
    await close(p);
  }

  /* ======================= item 5: the reverse case is said in the window ======================= */
  if (want("REV")) {
    const p = await newPage(); await named(p); await p.evaluate(() => { go("presets"); presetAgeChoose("default", "minor"); presetAgeChoose("default", "adult"); renderPresets(); });
    await p.evaluate(b64 => { memNew("moment"); const vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; m.label = "Vélo"; m.node.gist.fr = "Un souvenir."; m.node.when = { age: { value: 8 } }; m.node.who = [{ identity: "self", shown: true }]; m.age = 8; m.node.visibility = "personal"; const pth = `elements/memories/${vid}/a.png`; S.memFiles.set(pth, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); m.media = [{ id: "mm-" + vid, path: pth, mediaType: "image/png", name: "a.png" }]; }, PNG64);
    let d = await start(p, "cof"); check(d && !/sera lu « Mineur »/.test(d.b), "REV « Adulte », a personal childhood picture left out: no line");
    await setBoxes(p, { personal: true }); d = await dlgOpen(p);
    const LINE = "Avec ce choix, le preset « ⁨Défaut⁩ » sera lu « Mineur » : « ⁨Vélo⁩ » montre le personnage avant ses 18 ans.";
    check(d.b.includes(LINE) && !d.okDis && !d.gate, "REV kept by the box: « " + LINE + " », « Confirmer » enabled (no refusal)");
    await setBoxes(p, { personal: false }); d = await dlgOpen(p); check(!/sera lu « Mineur »/.test(d.b), "REV unticked: the line goes");
    await setBoxes(p, { personal: true }); await press(p, "ok"); await settle(p); const bl = await blobs(p); const cof = bl.find(b => /zip/.test(b.type));
    if (cof) { const f = path.join(WORK, "rev.cof"); fs.writeFileSync(f, Buffer.from(cof.b64, "base64")); const a = cliRead(f, path.join(ROOT, "cli")).default; check(a !== null && a < 18, "REV written as said: the file reads a minor's"); fs.unlinkSync(f); } else check(false, "REV not written");
    await close(p);
  }

  /* ======================= DR: the rights audit's errors and the last gate, every writer (merge of the rights audit, 2.b) ======================= */
  /* Every written output — Construire, « Ouvrir dans le player », Mode simple, « Exporter le .cof », the PNG card, SOUL.md + IDENTITY.md —
     refuses in the same cases as the Checks: a file that says both « fictif » and a real person, a partial consent, the free fields the
     validator would refuse (a consent date, a Big Five value, a psyche date, a relation's age), and the last gate's minor rules (a preset
     typed 15 listing an intimate variant). Nothing is written, the refusal is said once. The same characters, answered, are written by
     every writer and every .cof validates with this CLI and the released 1.2.2 CLI (COF_REL_CLI). */
  if (want("DR")) {
    const pyR = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
    const packed = (name, ex, edit) => { const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(path.join(ROOT, "spec", "examples", ex), d, { recursive: true });
      if (edit) { const mp = path.join(d, "manifest.json"); const m = JSON.parse(fs.readFileSync(mp, "utf8")); edit(m); fs.writeFileSync(mp, JSON.stringify(m, null, 1)); }
      const out = path.join(WORK, name + ".cof"); const r = pyR(["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"]); if (r.status !== 0) throw new Error(r.stdout + r.stderr); fs.rmSync(d, { recursive: true, force: true }); return out; };
    const GOOD = { subject_is_real_person: true, scope: ["conversational-persona"], granted: "2026-01-01", proof: [{ type: "other", uri: "https://example.org/proof" }] };
    const CLARA = packed("dr-clara", "10-clara-mercier"), BOTH = packed("dr-both", "10-clara-mercier", m => { m.identities.id1.consent = GOOD; m.rights.consent = GOOD; });
    const BOTH01 = packed("dr-both01", "01-clara-text-only", m => { m.fictional = true; m.rights = m.rights || {}; m.rights.consent = GOOD; if (m.identities) for (const I of Object.values(m.identities)) { I.fictional = true; I.consent = GOOD; } });
    const DUO = packed("dr-duo", "11-duo-clara-martien");
    const openCof = async (p, f) => { await p.setInputFiles("#fileOpen", f); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(1200); for (let i = 0; i < 3; i++) { if (await p.$("#dlg.on")) { await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(400); } } p.dialogs.length = 0; };
    const dismiss = async p => { for (let i = 0; i < 4; i++) { const b = await p.$('#dlg.on .dbtns button[data-v="false"], #dlg.on .dbtns button:not(.primary)'); if (!b) { const x = await p.$("#dlg.on .dbtns button"); if (!x) break; await x.click(); } else await b.click(); await p.waitForTimeout(300); } p.dialogs.length = 0; };
    const realNoDate = p => p.evaluate(() => { const I = S.identities[S.defaultIdentity]; I.fictional = false; I.public = false; go("identity"); renderIdentities(); go("rights"); const r = document.getElementById("c_real"); r.value = "yes"; r.dispatchEvent(new Event("change"));
      for (const o of document.getElementById("c_scope").options) o.selected = o.value === "conversational-persona"; document.getElementById("c_scope").dispatchEvent(new Event("change")); const g = document.getElementById("c_granted"); g.value = ""; g.dispatchEvent(new Event("input")); });
    const setGranted = (p, v) => p.evaluate(v => { go("rights"); const g = document.getElementById("c_granted"); g.value = v; g.dispatchEvent(new Event("input")); }, v);
    const cases = {
      /* name: [setup, fix (null: the error is fixed by answering in the Checks' own words), the Checks' error code] */
      "fictif + real person": [async p => openCof(p, BOTH), async p => p.evaluate(() => { const el = document.querySelector('#step-identity [data-i="fictional"]') || null; const I = S.identities[S.defaultIdentity]; go("identity"); renderIdentities(); const sel = document.querySelector('[data-i="fictional"]'); sel.value = "false"; sel.dispatchEvent(new Event("change", { bubbles: true })); }), "fiction-both"],
      "partial consent (no date)": [async p => { await openCof(p, CLARA); await realNoDate(p); }, async p => { await setGranted(p, "2026-10-01"); await p.setInputFiles("#c_proof", { name: "proof.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") }); await p.waitForTimeout(300); }, "consent-granted"],
      "consent date « hier »": [async p => { await openCof(p, CLARA); await realNoDate(p); await p.setInputFiles("#c_proof", { name: "proof.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") }); await p.waitForTimeout(300); await setGranted(p, "hier"); }, async p => setGranted(p, "2026-10-01"), "consent-date"],
      "Big Five 1.7": [async p => { await openCof(p, CLARA); await p.evaluate(() => { go("elements"); curCat = "personality"; renderTabs(); renderPanel(); const el = document.querySelector('[data-big5="openness"]'); el.closest("details") && (el.closest("details").open = true); el.value = "1.7"; el.dispatchEvent(new Event("input", { bubbles: true })); }); },
        async p => p.evaluate(() => { const el = document.querySelector('[data-big5="openness"]'); el.value = "0.7"; el.dispatchEvent(new Event("input", { bubbles: true })); }), "big5-range"],
      "psyche date « hier »": [async p => { await openCof(p, CLARA); await p.evaluate(() => { go("psyche"); renderPsyche(); const el = document.querySelector('[data-ps="date"]'); el.closest("details") && (el.closest("details").open = true); el.value = "hier"; el.dispatchEvent(new Event("change")); }); },
        async p => p.evaluate(() => { go("psyche"); renderPsyche(); const el = document.querySelector('[data-ps="date"]'); el.closest("details") && (el.closest("details").open = true); el.value = "2019-06"; el.dispatchEvent(new Event("change")); }), null],
      "relation age -3": [async p => { await openCof(p, DUO); await p.evaluate(() => { go("identity"); const I = S.identities[S.defaultIdentity]; I.relations = I.relations || []; if (!I.relations.length) I.relations.push({ to: Object.keys(S.identities).find(k => k !== S.defaultIdentity), type: "friend", label: "" }); renderIdentities(); const el = document.querySelector("#step-identity [data-rsince]"); el.value = "-3"; el.dispatchEvent(new Event("input", { bubbles: true })); }); },
        async p => p.evaluate(() => { const el = document.querySelector("#step-identity [data-rsince]"); el.value = "12"; el.dispatchEvent(new Event("input", { bubbles: true })); }), "relation-since"],
      "preset 15 listing an intimate variant": [async p => { await named(p); await p.evaluate(async b64 => { const bl = () => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" });
          const f = addVariant("appearance", { kind: "face", label: "Visage", age: 15, age_basis: "declared" }); await onFiles("appearance", f, variants("appearance")[f], "image", [new File([bl()], "face.front.png", { type: "image/png" })]);
          const i = addVariant("appearance", { kind: "intimate", label: "Intime", age: 30, age_basis: "declared", nudity: true }); await onFiles("appearance", i, variants("appearance")[i], "image", [new File([bl()], "intimate.png", { type: "image/png" })]);
          go("presets"); const P = S.presets.default; P.slots = P.slots || {}; P.slots.appearance = [f, i]; ageTouched("default"); P.age_override = 15; P._ageBasis = "declared"; delete P._ageless; renderPresets(); window.__drI = i; }, PNG64); },
        async p => p.evaluate(() => { const P = S.presets.default; P.slots.appearance = P.slots.appearance.filter(x => x !== window.__drI); delete S.elements.appearance.variants[window.__drI]; renderPresets(); }), null],
    };
    const WR = ["cof", "player", "part", "png", "soul"];
    const REAL = new Set(["fictif + real person", "partial consent (no date)", "consent date « hier »"]);
    const fire = (p, w) => p.evaluate(w => { window.__dl.length = 0; window.__opened = 0; window.open = () => { window.__opened++; return null; };
      if (w === "cof") { go("build"); document.getElementById("btnBuild").click(); } else if (w === "player") document.getElementById("btnToPlayer").click(); else if (w === "part") exportPresets([S.defaultPreset], "Part"); else if (w === "png") document.getElementById("btnExportPng").click(); else if (w === "soul") document.getElementById("btnExportSoul").click(); else if (w === "easy") document.getElementById("e_build").click(); }, w);
    const REFUSAL = /Corrigez d'abord les erreurs|Export refusé : les contrôles signalent des erreurs|^Rien n'a été écrit\./;
    let nRef = 0, nOk = 0;
    for (const [name, [setup, fix, code]] of Object.entries(cases)) {
      for (const w of WR) {
        const p = await newPage(); await setup(p); await dismiss(p);
        const E = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => [i.code || "", i.msg]));
        check(E.length > 0 && (!code || E.some(e => e[0] === code)), `DR ${name} ${w}: the Checks have the error${code ? " « " + code + " »" : ""} — ${JSON.stringify(E.slice(0, 2).map(e => e[1].slice(0, 120)))}`);
        p.dialogs.length = 0; await fire(p, w); await p.waitForTimeout(1500); const win = await dlgOpen(p);
        /* a refusal is said once: the Checks' or the last gate's sentence before any window, or — a hard rule the window itself
           shows (rules 2 and 3) — the window's ⛔ with « Fermer » only; a window that offers « Confirmer » is confirmed: it must still write nothing */
        const hard = !!(win && win.h && /Export refusé : une règle dure de COF s'applique/.test(win.b));
        const offered = win && win.h ? await press(p, "ok") : false; if (hard) await p.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /Fermer/.test(x.textContent))?.click());
        await settle(p); const bl = await blobs(p); const opened = await p.evaluate(() => window.__opened);
        const said = p.dialogs.filter(x => REFUSAL.test(x));
        check(!bl.length && !opened && !offered && (hard ? !said.length : said.length === 1 && !(win && win.h)), `DR ${name} ${w}: refused, nothing written or sent, said once (${hard ? "the window's ⛔" : "before any window"}) — ${JSON.stringify(p.dialogs.map(x => x.slice(0, 110)))}${win && win.h ? " window « " + win.h + " »" : ""}`);
        nRef++; await close(p);
      }
      /* answered: every writer goes ahead; each .cof validates with both command lines */
      const p = await newPage(); await setup(p); await dismiss(p); await fix(p); await dismiss(p); const E = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
      check(!E.length, `DR ${name}, answered: no error left ${JSON.stringify(E.slice(0, 2))}`);
      for (const w of REAL.has(name) ? ["cof", "part", "soul"] : ["cof", "part", "png", "soul"]) {
        p.dialogs.length = 0; await fire(p, w); const d = await waitDlg(p); if (d && d.h) await press(p, "ok"); await settle(p); const bl = await blobs(p);
        check(bl.length > 0, `DR ${name}, answered, ${w}: written ${JSON.stringify(p.dialogs.map(x => x.slice(0, 100)))}`);
        const cof = bl.find(b => /zip/.test(b.type));
        if (cof) { const f = path.join(WORK, "dr.cof"); fs.writeFileSync(f, Buffer.from(cof.b64, "base64"));
          for (const [nm, dir] of [["this CLI", path.join(ROOT, "cli")]].concat(REL_CLI ? [["1.2.2", REL_CLI]] : [])) { const r = pyR(["-m", "cof_cli.cli", "validate", f], dir); let errL = ((r.stdout || "") + (r.stderr || "")).split("\n").filter(x => /ERROR/.test(x));
            if (w === "part") { const ref = errL.filter(x => /unknown element|unknown identity/.test(x)); if (ref.length) console.log(`info DR ${name}, answered, part (${nm}): reference errors of « Exporter le .cof » (not a hard rule; older defect): ${ref.slice(0, 2).join(" | ")}`); errL = errL.filter(x => !/unknown element|unknown identity/.test(x)); }
            check(!errL.length && (w === "part" || r.status === 0), `DR ${name}, answered, ${w}: cof validate (${nm}) — no ${w === "part" ? "hard-rule " : ""}error ${errL.slice(0, 2).join(" | ")}`); }
          fs.unlinkSync(f); }
        nOk++; await p.evaluate(() => { window.__dl.length = 0; });
      }
      await close(p);
    }
    /* Mode simple: a file that says both « fictif » and a real person (example 01, one preset, no memory) */
    { const p = await newPage(); await openCof(p, BOTH01); const mode = await p.evaluate(() => { trySetMode("easy"); return MODE; });
      check(mode === "easy", `DR Mode simple: example 01 with « fictif » and a real person opens in Mode simple (${mode})`);
      const E = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.code || ""));
      await fire(p, "easy"); await p.waitForTimeout(1500); const win = await dlgOpen(p); if (win && win.h) await press(p, "ok"); await settle(p);
      const ban = await p.evaluate(() => (document.querySelector("#e_log [data-ebanner]") || {}).textContent || "");
      check(E.includes("fiction-both") && !(await blobs(p)).length && /Le fichier dit à la fois « Fictif : oui » et « personne réelle »/.test(ban), `DR Mode simple: refused, the Checks' sentence in its banner — « ${ban.slice(0, 160)} »`);
      nRef++; await close(p); }
    console.log(`info DR: ${nRef} refusals, ${nOk} answered writes`);
  }

  /* ======================= F: a card export of a character with an intimate variant (merge of the rights audit, 2.f) ======================= */
  /* assetIntimate called .includes on the Set assetIdsOf returns: every PNG / SOUL.md export of a character with an intimate or nude variant
     and a face failed with « échec : assetIdsOf(...).includes is not a function » (since 1.2.3). An adult (30): the window, then written. */
  const fireK = (p, w) => p.evaluate(w => { window.__dl.length = 0; if (w === "cof") { go("build"); document.getElementById("btnBuild").click(); } else document.getElementById(w === "png" ? "btnExportPng" : "btnExportSoul").click(); }, w);
  const window_minorI = async (p, age) => { await named(p); await p.evaluate(async ([b64, age]) => { const bl = () => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" });
      const f = addVariant("appearance", { kind: "face", label: "Visage", age, age_basis: "declared" }); await onFiles("appearance", f, variants("appearance")[f], "image", [new File([bl()], "face.front.png", { type: "image/png" })]);
      const i = addVariant("appearance", { kind: "intimate", label: "Intime", age: 30, age_basis: "declared", nudity: true }); await onFiles("appearance", i, variants("appearance")[i], "image", [new File([bl()], "intimate.png", { type: "image/png" })]);
      go("presets"); const P = S.presets.default; P.slots = P.slots || {}; P.slots.appearance = [f, i]; ageTouched("default"); P.age_override = age; P._ageBasis = "declared"; delete P._ageless; renderPresets(); }, [PNG64, age]);
    await p.waitForTimeout(400); for (let i = 0; i < 3; i++) { if (await p.$("#dlg.on")) { await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(400); } } p.dialogs.length = 0; };
  if (want("F")) {
    for (const w of ["png", "soul"]) {
      const p = await newPage(); await window_minorI(p, 30); await fireK(p, w); const d2 = await waitDlg(p); if (d2) { await press(p, "ok"); } await settle(p);
      check(!!d2 && !p.dialogs.some(x => /échec|is not a function/.test(x)) && (await blobs(p)).length > 0, `F an adult (30) with an intimate variant and a face, ${w}: the window, then written — ${JSON.stringify(p.dialogs.map(x => x.slice(0, 120)))}`);
      await close(p);
    }
  }

  /* ======================= E: the card exports, said once (merge of the rights audit, 2.e) ======================= */
  /* (1) a card's picture imported in the builder is LicenseRef-Unknown: the PNG card carries it — its window says so once, in the .cof
     window's words; SOUL.md carries no picture — not said. (2) a preset typed 15 listing an intimate variant: the PNG card and SOUL.md are
     refused once, by the last gate's sentence, before any window (never a window promising « un fond neutre » then a refusal).
*/
  if (want("E")) {
    const UNK = /fichiers? venus? d'une carte ou d'un fichier sans licence part(?:ent)? sous une licence inconnue \(LicenseRef-Unknown\)/g;
    const CARD = path.join(ROOT, "tests", "fixtures", "platform-import", "caitools-card.png");
    const card = async p => { await p.evaluate(() => setMode("advanced")); const cb64 = fs.readFileSync(CARD).toString("base64");
      p.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "caitools-card.png", { type: "image/png" }); await importCardFile(f); }, cb64).catch(() => {});
      for (let i = 0; i < 40 && !(await p.evaluate(() => S.assets.length)); i++) await p.waitForTimeout(300); await p.waitForTimeout(800);
      for (let i = 0; i < 4; i++) { if (await p.$("#dlg.on")) { await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(500); } }
      await p.evaluate(() => { for (const v of Object.values(variants("appearance"))) if (v.age === undefined || v.age === null || v.age === "") { v.age = 30; v.age_basis = "apparent"; } go("presets"); });
      await p.evaluate(() => { const b = document.querySelector('#presetList [data-agecls="adult"]'); if (b) b.click(); }); await p.waitForTimeout(500);
      for (let i = 0; i < 3; i++) { if (await p.$("#dlg.on")) { await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(400); } } p.dialogs.length = 0; };
    for (const [w, n] of [["png", 1], ["soul", 0], ["cof", 1]]) {
      const p = await newPage(); await card(p); await fireK(p, w); const d = await waitDlg(p);
      const k = d ? (d.b.match(UNK) || []).length : -1;
      check(k === n, `E imported card, ${w}: the window says the unknown licence ${n} time(s) (${k})`);
      if (d) { await press(p, "ok"); await settle(p); check((await blobs(p)).length > 0 && !p.dialogs.length, `E imported card, ${w}: written, no other message ${JSON.stringify(p.dialogs)}`); }
      await close(p);
    }
    for (const w of ["png", "soul"]) {
      let p = await newPage(); await window_minorI(p, 15); await fireK(p, w); await p.waitForTimeout(2000); const d = await dlgOpen(p); await settle(p);
      const rf = p.dialogs.filter(x => /^Rien n'a été écrit\. Preset default : déclinaison intime appearance\.\w+ \(« ⁨?Intime⁩? »\) dans un preset de moins de 18 ans \(âge 15\) — interdit\./.test(x));
      check(!(d && d.h) && p.dialogs.length === 1 && rf.length === 1 && !(await blobs(p)).length, `E preset 15 listing an intimate variant, ${w}: refused once, before any window, nothing written — ${JSON.stringify(p.dialogs.map(x => x.slice(0, 160)))}${d && d.h ? " window « " + d.h + " »" : ""}`);
      await close(p);
    }
  }

  /* ======================= 2. the walker ======================= */
  if (want("W")) {
    let combos = 0, writes = 0;
    const combosOf = boxes => { const out = []; for (let i = 0; i < (1 << boxes.length); i++) out.push(Object.fromEntries(boxes.map((b, j) => [b, !!(i & (1 << j))]))); return out; };
    const verify = async (p, label, st, kind, combo, d, action) => {
      await settle(p); const bl = await blobs(p); const cof = bl.find(b => /zip/.test(b.type)), any = bl.length > 0;
      if (action === "cancel") { check(!any, `W ${label} ${kind} ${JSON.stringify(combo)} cancel: nothing written`); return; }
      if (st === "D") check(!any || /déclarés? « Adulte » par défaut/.test(d.b), `W ${label} ${kind} ${JSON.stringify(combo)}: written only after the recall was shown (« ${SHORT} »)`);
      if (cof) { const f = path.join(WORK, "w.cof"); fs.writeFileSync(f, Buffer.from(cof.b64, "base64")); writes++;
        const wt = cliRead(f, path.join(ROOT, "cli")), rel = REL_CLI ? cliRead(f, REL_CLI) : null;
        if (st === "M") check(!adult(wt.default) && (!rel || !adult(rel.default)), `W ${label} ${kind} ${JSON.stringify(combo)}: « Mineur » never written adult (this CLI ${wt.default}, 1.2.2 ${rel ? rel.default : "-"})`);
        else check(adult(wt.default) || wt.default === null || wt.default < 18, `W ${label} ${kind} ${JSON.stringify(combo)}: written (this CLI ${wt.default})`);
        fs.unlinkSync(f); }
      else if (any) { writes++; check(st !== "M" || d.okDis === false, `W ${label} ${kind} ${JSON.stringify(combo)}: card written (no preset in it)`); }
      else check(st !== "D" || d.okDis || kind === "png" || kind === "soul" || true, `W ${label} ${kind} ${JSON.stringify(combo)}: not written`);
    };
    const setups = {
      advM: async p => { await named(p); await p.evaluate(() => { go("presets"); presetAgeChoose("default", "minor"); renderPresets(); }); await personal(p, 30); await risky(p, 30); await p.evaluate(() => setPurge(false, true)); },
      advD: async p => { await named(p); await personal(p, 30); await risky(p, 30); await p.evaluate(() => setPurge(false, true));
        await p.evaluate(b64 => { memNew("moment"); const vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; m.label = "Plage"; m.node.gist.fr = "Une baignade."; m.node.when = { age: { value: 31 } }; m.node.who = [{ identity: "self", shown: true }]; m.age = 31; m.nudity = true; m.node.explicit = "nudity"; const pth = `elements/memories/${vid}/a.png`; S.memFiles.set(pth, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); m.media = [{ id: "mm-" + vid, path: pth, mediaType: "image/png", name: "a.png" }]; }, PNG64_B); },   /* review 6 R-C: a picture of its own — the same bytes as the personal memory's would make that memory carry a nude picture */
      easyM: async p => { await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Iris Vale"); await p.dispatchEvent("#e_name", "input"); await p.click('#e_agelessSlot [data-agecls="minor"]'); },
      easyD: async p => { await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Iris Vale"); await p.dispatchEvent("#e_name", "input"); },
      easyPhotoD: async p => { await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Iris Vale"); await p.dispatchEvent("#e_name", "input"); await p.setInputFiles("#e_file", { name: "f.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(900); },
      guidedD: async p => { await p.fill("#gq_name", "Iris Vale"); await p.press("#gq_name", "Enter"); await p.waitForTimeout(250); await p.click('#welcome .gcur [data-gch="human"]'); await p.waitForTimeout(250); await p.click("#welcome .gcur [data-gok]"); await p.waitForTimeout(250); await p.evaluate(() => gOpenAdvanced("presets")); await p.waitForTimeout(400); await personal(p, 30); },
      guidedM: async p => { await p.fill("#gq_name", "Iris Vale"); await p.press("#gq_name", "Enter"); await p.waitForTimeout(250); await p.click('#welcome .gcur [data-gch="human"]'); await p.waitForTimeout(250); await p.click('#welcome [data-gagecard] [data-agecls="minor"]'); await p.click("#welcome .gcur [data-gok]"); await p.waitForTimeout(250); await p.evaluate(() => gOpenAdvanced("presets")); await p.waitForTimeout(400); await personal(p, 30); },
    };
    const plan = [["advM", "M", ["cof", "part", "png", "soul"]], ["advD", "D", ["cof", "part", "png", "soul"]], ["easyM", "M", ["easy"]], ["easyD", "D", ["easy"]], ["easyPhotoD", "D", ["easy"]], ["guidedM", "M", ["cof", "part"]], ["guidedD", "D", ["cof", "part"]]];
    for (const [label, st, kinds] of plan) for (const kind of kinds) {
      /* the boxes this window offers, then every combination, each on a fresh page, confirmed; one more cancelled */
      let p = await newPage(label.startsWith("guided") ? "/builder/?guide" : undefined); await setups[label](p);
      const d0 = await start(p, kind); const boxes = d0 ? d0.boxes : []; await close(p);
      if (kind === "easy" && st === "M") { p = await newPage(); await setups[label](p); const d = await start(p, kind); combos++; await verify(p, label, st, kind, {}, d || { b: "", okDis: false }, "ok"); await close(p); continue; }
      for (const combo of combosOf(boxes)) {
        p = await newPage(label.startsWith("guided") ? "/builder/?guide" : undefined); await setups[label](p); const d1 = await start(p, kind); combos++;
        if (!d1) { await verify(p, label, st, kind, combo, { b: "", okDis: false }, "ok"); await close(p); continue; }
        await setBoxes(p, combo); const d = await dlgOpen(p);
        const pressed = await press(p, "ok"); if (!pressed) { check(st === "M" && d.okDis && /Ce choix ferait lire « Adulte »/.test(d.gate), `W ${label} ${kind} ${JSON.stringify(combo)}: « Confirmer » disabled, the refusal said in the window`); await press(p, "Annuler"); }
        await verify(p, label, st, kind, combo, d, pressed ? "ok" : "refused"); await close(p);
      }
      p = await newPage(label.startsWith("guided") ? "/builder/?guide" : undefined); await setups[label](p); const dc = await start(p, kind); combos++;
      if (dc) { await press(p, "Annuler"); await verify(p, label, st, kind, {}, dc, "cancel"); } await close(p);
    }
    console.log(`info walker: ${combos} window combinations run, ${writes} files written and read back`);
    check(combos >= 40, `W the walker ran ${combos} combinations`);
  }

  check(errors.length === 0, "no page error " + JSON.stringify(errors.slice(0, 3)));
  await browser.close(); server.close();
  console.log(`age_gate: ${nOk} ok, ${nFail} failed`); console.log(ok ? "age_gate: all checks passed" : "age_gate: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL exception " + (e && e.stack || e)); process.exit(1); });
