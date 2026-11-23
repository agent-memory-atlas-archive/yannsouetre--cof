#!/usr/bin/env node
/* Builder — the fixes after the independent review of « Adulte | Mineur » (lot 1 of 1.2.3.1, hard rule 1: nothing intimate, nude or
   sexual with a minor character; the age is declared by the author and put in front of him; the lowest age wins; a screen says what the
   file contains). One section per principle or finding of the review; each built file is read by the three readers.
   P1  the screen tells how the file will be read: many states (the review's eight, B1–B3, P1 « constat B », memories, psyche pictures,
       inheritance, creation modes) — the state the Presets step shows = what `cof validate`'s preset_age (this CLI and the released
       1.2.2 one) and the player's gate read from the built file.
   P2  a « Mineur » chosen by the author is never written as a file that reads « adult »; the nude check treats « Mineur » as a minor's.
   P3  an untouched « Adulte » default is put in front of the author before every write, in every mode (Mode simple included).
   P4  a photo's default age is part of the default; « Mineur » takes it away.
   P5  no default for a real person.
   M1  a preset detached from a minor parent keeps « Mineur ».       M2  typed ages (negative, decimal comma, unreadable; keys and paste).
   M3  one term per notion in the builder.
   Usage: node tests/builder/age_review_test.js [repo-root] [work-dir] [sections, e.g. P1,P2]. Exit code 1 on any failure.
   COF_REL_CLI: the released 1.2.2 command line (`git archive 9b60962 cli`); skipped with a line when absent. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-agereview-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const ONLY = process.argv[4] ? process.argv[4].split(",") : null;
const want = k => !ONLY || ONLY.includes(k);
const REL_CLI = process.env.COF_REL_CLI || "";
let ok = true, nOk = 0, nFail = 0;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (cond) nOk++; else nFail++; ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", PNG = Buffer.from(PNG64, "base64");
/* what each reader says of each preset of a built file: [age, "adult" | "minor"] — this CLI, the released 1.2.2 CLI */
const READ = `import sys, json, zipfile
sys.path.insert(0, sys.argv[2])
from cof_cli.model import preset_age
m = json.loads(zipfile.ZipFile(sys.argv[1]).read("manifest.json"))
print(json.dumps({p: preset_age(m, p) for p in m.get("presets", {})}))`;
const cliRead = (f, cliDir) => { const r = spawnSync(process.env.PYTHON || "python3", ["-c", READ, f, cliDir], { encoding: "utf8" }); try { return JSON.parse(r.stdout); } catch (e) { return { _err: r.stderr.slice(-300) }; } };
const cls = a => (a !== null && a !== undefined && a >= 18 ? "adult" : "minor");

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async (q, o) => {
    const ctx = await browser.newContext({ viewport: (o && o.vp) || { width: 1400, height: 900 }, locale: (o && o.locale) || "fr-FR" });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    if (o && o.clip) await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    if (o && o.player) await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); localStorage.setItem("cof-lang", "fr"); } catch (e) { } });
    const page = await ctx.newPage(); page.dialogs = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(BASE + (q === undefined ? "/builder/?nowelcome" : q)); await page.waitForTimeout(600); return page;
  };
  const close = p => p.context().close();
  const presets = async page => { await page.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("presets"); }); await page.waitForTimeout(200); };
  const named = (page, n) => page.evaluate(n => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = n; renderIdentities(); }, n);
  const seg = (page, pid) => page.evaluate(pid => { const d = document.querySelector(`#presetList .variant[data-pid="${pid}"]`); const g = d && d.querySelector("[data-ageseg]"); if (!g) return null;
    const B = [...g.querySelectorAll("[data-agecls]")]; return { on: (B.find(b => b.getAttribute("aria-checked") === "true") || {}).dataset?.agecls, dis: B.filter(b => b.disabled).map(b => b.dataset.agecls), lines: [...d.querySelectorAll("[data-agelines] p")].map(p => p.textContent) }; }, pid);
  const click = async (page, pid, c) => { await page.click(`#presetList .variant[data-pid="${pid}"] [data-ageseg] [data-agecls="${c}"]`); await page.waitForTimeout(200); };
  const typeAge = async (page, pid, v) => { const sel = `#presetList .variant[data-pid="${pid}"] [data-pk="age_override"]`; await page.fill(sel, v); await page.dispatchEvent(sel, "change"); await page.waitForTimeout(250); await page.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns button"); if (b) b.click(); }); await page.waitForTimeout(100); };   /* a question after the age (memories after it): its first answer, as adult_minor_test */
  const errs = page => page.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  const dlgText = page => page.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { h: (d.querySelector("h3") || {}).textContent || "", b: (d.querySelector(".dbody") || {}).textContent || "" } : null; });
  const answer = (page, label) => page.evaluate(l => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => x.textContent.trim() === l) || (l === "primary" ? document.querySelector("#dlg.on .dbtns .primary") : null); if (b) { b.click(); return true; } return false; }, label);
  const grab = async (page, out) => { await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 });
    const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); return out; };
  /* « Construire »: every window before writing answered with its primary button; the windows seen are returned */
  const build = async (page, out) => { const seen = [];
    await page.evaluate(() => { window.__dl.length = 0; if (MODE !== "advanced") setMode("advanced"); go("build"); document.getElementById("btnBuild").click(); });
    for (let i = 0; i < 120; i++) { const h = await page.evaluate(() => { const d = document.querySelector("#dlg.on"); if (!d) return null; const r = { h: (d.querySelector("h3") || {}).textContent || "", b: (d.querySelector(".dbody") || {}).textContent || "" }; const b = d.querySelector(".dbtns .primary"); if (b) b.click(); return r; });
      if (h) { seen.push(h); if (h.h === "Construire le .cof ?") break; }
      if (await page.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; await page.waitForTimeout(250); }
    await grab(page, out); return seen; };
  const memPic = (page, age, o) => page.evaluate(([age, b64, o]) => { memNew("moment"); const vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; m.label = o.label || "Atelier"; m.node.gist.fr = "Un après-midi à l'atelier.";
    if (o.pic !== false) { const p = `elements/memories/${vid}/a.png`; S.memFiles.set(p, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); m.media = [{ id: "mm-" + vid, path: p, mediaType: "image/png", name: "a.png" }]; m.node.who = [{ identity: "self", shown: true }]; }
    if (o.when !== undefined) m.node.when = { age: { value: o.when } }; if (age !== null) m.age = age; if (o.nude) { m.nudity = true; m.node.explicit = "nudity"; } if (o.preset) S.memPresets[o.preset] = [...(S.memPresets[o.preset] || []), vid];
    renderMemories(); return vid; }, [age, PNG64, o || {}]);
  const psyPic = (page, age, o) => page.evaluate(([age, b64, o]) => { const vid = psyNew("value"); const n = S.psyche[vid]; n.label = o.label || "Patience"; n.node.gist = { fr: "La patience avant tout." };
    const p = `elements/psyche/${vid}/a.png`; S.memFiles.set(p, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); n.media = [{ id: "pm-" + vid, path: p, mediaType: "image/png", name: "a.png" }]; n.node.who = [{ identity: "self", shown: true }]; n.age = age; if (o.nude) n.nudity = true; renderPsyche(); return vid; }, [age, PNG64, o || {}]);
  const pstate = (page, pid) => page.evaluate(pid => { const s = presetAgeState(pid); return s && { cls: s.cls, lock: s.lock, def: s.def, noage: s.noage, file: s.file }; }, pid);

  /* one player page reads every built file: the gate of each preset (adult / minor / unknown age) */
  let PL = null;
  const playerGate = async f => { if (!PL) PL = await newPage("/player/?lang=fr", { player: true });
    await PL.setInputFiles("#fileOpen", f); await PL.waitForFunction(() => window.__player.P.cof && window.__player.P.gate && !window.__player.P.busy, null, { timeout: 60000 }); await PL.waitForTimeout(300);
    return PL.evaluate(() => { const out = {}; for (const pid of Object.keys(window.__player.P.cof.manifest.presets || {})) { const g = window.__player.gateFor(pid); out[pid] = { adult: !!g.adult, minor: !!g.minor, unknown: !!g.ageUnknown, age: g.age }; } return out; }); };
  /* the screen of every preset vs the three readers of the built file */
  const compare = async (label, page, out, expect) => {
    await presets(page); const pids = await page.evaluate(() => Object.keys(S.presets)); const screen = {};
    for (const pid of pids) { const s = await seg(page, pid); screen[pid] = s && s.on; }
    const seen = await build(page, out);
    const wt = cliRead(out, path.join(ROOT, "cli")), rel = REL_CLI && fs.existsSync(path.join(REL_CLI, "cof_cli")) ? cliRead(out, REL_CLI) : null, pg = await playerGate(out);
    const rows = pids.map(pid => ({ pid, screen: screen[pid], cli: cls(wt[pid]), rel: rel ? cls(rel[pid]) : "-", player: pg[pid] ? (pg[pid].adult ? "adult" : "minor") : "?", age: wt[pid] }));
    const same = rows.every(r => r.screen === r.cli && r.screen === r.player && (!rel || r.screen === r.rel));
    const exp = !expect || rows.every(r => !(r.pid in expect) || expect[r.pid] === r.screen);
    { const v = py(["-m", "cof_cli.cli", "validate", out]); const v2 = rel ? py(["-m", "cof_cli.cli", "validate", out], REL_CLI) : null;
      check(v.status === 0 && /^OK/m.test(v.stdout) && (!v2 || (v2.status === 0 && /^OK/m.test(v2.stdout))), `P1 ${label}: the built file passes cof validate (this CLI${v2 ? " and the released 1.2.2 CLI" : ""}) ` + ((v.stdout + (v2 ? v2.stdout : "")).match(/ERROR.*$/m) || [""])[0]); }
    check(same && exp, `P1 ${label}: screen = this CLI = 1.2.2 CLI = player ` + rows.map(r => `${r.pid}: ${r.screen}/${r.cli}/${r.rel}/${r.player} (${r.age})`).join(" | ") + (exp ? "" : "  expected " + JSON.stringify(expect)));
    return { rows, seen };
  };
  if (!REL_CLI || !fs.existsSync(path.join(REL_CLI, "cof_cli"))) console.log("skip the released 1.2.2 CLI is absent (COF_REL_CLI): compared with this CLI and the player only");

  /* ======================= P1 — the screen tells how the file will be read ======================= */
  if (want("P1")) {
    const W = [
      ["untouched default", async p => {}, { default: "adult" }],
      ["« Adulte » chosen", async p => { await click(p, "default", "minor"); await click(p, "default", "adult"); }, { default: "adult" }],
      ["« Mineur » chosen", async p => { await click(p, "default", "minor"); }, { default: "minor" }],
      ["34 typed", async p => { await typeAge(p, "default", "34"); }, { default: "adult" }],
      ["child of an adult, « Mineur » clicked (asks for an age)", async p => { await p.click("#btnAddPreset"); await p.waitForTimeout(250); await click(p, "preset2", "minor"); }, { default: "adult", preset2: "adult" }],
      ["child of « Mineur »", async p => { await click(p, "default", "minor"); await p.click("#btnAddPreset"); await p.waitForTimeout(250); }, { default: "minor", preset2: "minor" }],
      ["child of « Mineur », « Adulte » clicked", async p => { await click(p, "default", "minor"); await p.click("#btnAddPreset"); await p.waitForTimeout(250); await click(p, "preset2", "adult"); }, { default: "minor", preset2: "adult" }],
      ["child of a typed 15, « Adulte » clicked (N6)", async p => { await typeAge(p, "default", "15"); await p.click("#btnAddPreset"); await p.waitForTimeout(250); await click(p, "preset2", "adult"); }, { default: "minor", preset2: "adult" }],
      ["« constat B »: 34 typed + a memory picture of the character at 12", async p => { await typeAge(p, "default", "34"); await memPic(p, 12, { when: 12 }); }, { default: "minor" }],
      ["default + a memory picture at 12", async p => { await memPic(p, 12, { when: 12 }); }, { default: "minor" }],
      ["default + a psyche node picture at 12", async p => { await psyPic(p, 12); }, { default: "minor" }],
      ["inheritance: parent 34, child lists its own memory picture at 12", async p => { await typeAge(p, "default", "34"); await p.click("#btnAddPreset"); await p.waitForTimeout(250); await memPic(p, 12, { when: 12, preset: "preset2" }); await p.evaluate(() => { S.memPresets.default = []; }); }, { default: "adult", preset2: "minor" }],
      ["default + a memory picture at 30", async p => { await memPic(p, 30, { when: 30 }); }, { default: "adult" }],
      ["« Mineur » + a memory at 30 + preset age 15 typed (the way out of P2)", async p => { await click(p, "default", "minor"); await memPic(p, 30, { when: 30, pic: false }); await typeAge(p, "default", "15"); }, { default: "minor" }],
    ];
    for (const [label, fn, expect] of W) {
      const p = await newPage(); await named(p, "Iris Vale"); await presets(p); await fn(p); await presets(p);
      const e = await errs(p); if (e.length) { check(false, `P1 ${label}: unexpected Checks errors ${JSON.stringify(e.slice(0, 2))}`); await close(p); continue; }
      const out = path.join(WORK, "p1-" + label.replace(/[^a-z0-9]+/gi, "-").slice(0, 40) + ".cof"); await compare(label, p, out, expect); fs.unlinkSync(out); await close(p);
    }
    /* the reason, in a few words and no number; the lowest age wins over a typed adult age */
    { const p = await newPage(); await named(p, "Iris Vale"); await presets(p); await typeAge(p, "default", "34"); await memPic(p, 12, { when: 12 }); await presets(p);
      let s = await seg(p, "default");
      check(s.on === "minor" && s.dis.join() === "adult" && s.lines.includes("une image d'un souvenir montre le personnage mineur : l'âge le plus bas l'emporte") && !s.lines.join(" ").match(/\b1[0-7]\b/), "P1 a memory picture under 18 in an adult preset: « Mineur », locked, « une image d'un souvenir montre le personnage mineur : l'âge le plus bas l'emporte » " + JSON.stringify(s));
      await p.evaluate(() => { S.memories = {}; S.memPresets = {}; }); await psyPic(p, 12); await presets(p); s = await seg(p, "default");
      check(s.on === "minor" && s.dis.join() === "adult" && s.lines.includes("une image de la psyché montre le personnage mineur : l'âge le plus bas l'emporte"), "P1 a psyche picture under 18: « Mineur », locked, its reason " + JSON.stringify(s.lines));
      check(await p.evaluate(() => presetYoung("default")), "P1 … and the builder treats it as a minor's preset (presetYoung, the flagged-conversation filter)");
      await close(p); }
    /* creation modes: Mode simple (photo, its default), card import, random draw, guided */
    { const p = await newPage(); await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Lina Moreau"); await p.dispatchEvent("#e_name", "input");
      await p.setInputFiles("#e_file", { name: "lina.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(900);
      const out = path.join(WORK, "p1-easy.cof"); await compare("Mode simple, a photo, untouched default", p, out, { default: "adult" }); fs.unlinkSync(out); await close(p); }
    { const p = await newPage(); await p.evaluate(() => setMode("advanced"));
      const b64 = Buffer.from(JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "Ember", description: "An ancient dragon who guards the northern pass.", personality: "proud", scenario: "", first_mes: "Who climbs my mountain?", mes_example: "", tags: [], creator: "x", character_version: "1", extensions: {} } })).toString("base64");
      await p.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "card.json", { type: "application/json" }); await importCardFile(f); }, b64); await p.waitForTimeout(600);
      await p.evaluate(() => { const I = S.identities[S.defaultIdentity]; I.ip = "original"; S._originFor = null; });
      const e = await errs(p); if (e.length) console.log("info card import errors: " + JSON.stringify(e.slice(0, 2)));
      if (!e.length) { const out = path.join(WORK, "p1-card.cof"); await compare("card import without an age", p, out, { default: "minor" }); fs.unlinkSync(out); }
      else check(await pstate(p, "default").then(s => s.cls === "minor"), "P1 card import without an age: « Mineur » (not built: " + e[0].slice(0, 80) + ")");
      await close(p); }
    { const q = await newPage("/builder/"); await q.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await q.click("#welcome [data-whow=random]"); await q.click("#welcome [data-wstart]"); await q.waitForTimeout(150);
      await q.fill("[data-arnd=seed]", "4242"); await q.click("#welcome [data-astart]"); await q.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 40000 }); await q.click("#welcome [data-afinish]");
      await q.waitForFunction(() => !welcomeIsOn() && !document.getElementById("busy").classList.contains("on"), null, { timeout: 60000 }); await q.waitForTimeout(500);
      const e = await errs(q);
      if (!e.length) { const out = path.join(WORK, "p1-rnd.cof"); await compare("random draw", q, out, { default: "adult" }); fs.unlinkSync(out); }
      else check(false, "P1 random draw: Checks errors " + JSON.stringify(e.slice(0, 2)));
      await close(q); }
    { const g = await newPage("/builder/?guide"); await g.fill("#gq_name", "Iris Vale"); await g.press("#gq_name", "Enter"); await g.waitForTimeout(250); await g.click('#welcome .gcur [data-gch="human"]'); await g.waitForTimeout(250);
      await g.click("#welcome .gcur [data-gok]"); await g.waitForTimeout(250);
      await g.evaluate(async b64 => { const vid = addVariant("appearance", { kind: "face", label: "Visage", _guided: true }); gSlot("appearance", vid); await onFiles("appearance", vid, variants("appearance")[vid], "image", [new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "face.png", { type: "image/png" })]); gImgAges(); }, PNG64);
      await g.evaluate(() => gOpenAdvanced("presets")); await g.waitForTimeout(400);
      const e = (await errs(g)).filter(m => !/aucune image/.test(m));
      if (!e.length) { const out = path.join(WORK, "p1-guided.cof"); await compare("guided mode, a photo under the default", g, out, { default: "adult" }); fs.unlinkSync(out); }
      else check(false, "P1 guided: Checks errors " + JSON.stringify(e.slice(0, 2)));
      await close(g); }
  }

  /* ======================= P2 — a « Mineur » chosen by the author never reads « adult » ======================= */
  if (want("P2")) {
    const READS = l => `Aucun âge n'est déclaré pour ce preset, mais « ${l} » porte l'âge 30 : le fichier serait lu « Adulte ». Choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset.`;   /* review 2 of lot 1, T-2: both ways out */
    const LINE = l => `« ${l} » porte l'âge 30 : choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset.`;
    const refusedBuild = async p => { p.dialogs.length = 0; await p.evaluate(() => { window.__dl.length = 0; go("build"); document.getElementById("btnBuild").click(); });
      for (let i = 0; i < 20 && !p.dialogs.some(d => /^Corrigez d'abord/.test(d)); i++) { await p.waitForTimeout(250); await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns .primary"); if (b && !/Construire/.test(document.querySelector("#dlg.on h3")?.textContent || "")) b.click(); }); }
      return p.dialogs.some(d => /^Corrigez d'abord/.test(d)) && await p.evaluate(() => !window.__dl.some(b => b.type === "application/vnd.cof.character+zip")); };
    /* B3 as the review did it: « Mineur », an ordinary memory lived at 30, a nude posture photo */
    let p = await newPage(); await named(p, "Iris Vale"); await presets(p); await click(p, "default", "minor");
    await memPic(p, 30, { when: 30, pic: false, label: "Bureau" });
    await p.evaluate(async b64 => { const pv = addVariant("posture", { kind: "photo", label: "Pose" }); variants("posture")[pv].nudity = true; S.presets.default.slots.posture = [pv];
      await onFiles("posture", pv, variants("posture")[pv], "image", [new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "pose.png", { type: "image/png" })]); }, PNG64);
    await presets(p); let s = await seg(p, "default"); let e = await errs(p);
    check(s.on === "minor" && s.lines.includes(LINE("⁨Bureau⁩")), "P2 B3: the screen stays « Mineur » and says the memory would make the file read « Adulte », and the way out " + JSON.stringify(s.lines));
    check(e.some(m => m === "Preset default : " + READS("⁨Bureau⁩")), "P2 B3: the Checks refuse it, naming the memory " + JSON.stringify(e.filter(m => /Mineur/.test(m))));
    check(e.some(m => /preset « Mineur », sans âge déclaré : il applique ou propose un élément nu ou intime \(posture\./.test(m)), "P2 B3: the nude check treats « Mineur » as a minor's whatever age the memory carries (the « known age » no longer counts memories)");
    check(await refusedBuild(p), "P2 B3: « Construire » is refused, nothing written");
    await p.evaluate(() => { S.presets.default.slots.posture = []; }); await presets(p);
    await typeAge(p, "default", "15"); e = await errs(p);
    check(!e.some(m => /le fichier serait lu « Adulte »/.test(m)) && (await seg(p, "default")).on === "minor", "P2 the way out: the preset's age typed under 18 — no refusal, « Mineur »");
    await typeAge(p, "default", ""); await click(p, "default", "adult"); e = await errs(p);
    check(!e.some(m => /le fichier serait lu « Adulte »/.test(m)) && (await seg(p, "default")).on === "adult", "P2 « Adulte » chosen instead: no refusal " + JSON.stringify([await seg(p, "default"), await dlgText(p), p.dialogs.slice(-2), e.slice(0, 2)]));
    await close(p);
    /* the same through inheritance, and with a psyche picture */
    p = await newPage(); await named(p, "Iris Vale"); await presets(p); await click(p, "default", "minor"); await p.click("#btnAddPreset"); await p.waitForTimeout(250);
    await memPic(p, 30, { when: 30, label: "Bureau", preset: "preset2" }); await p.evaluate(() => { S.memPresets.default = []; }); await presets(p);
    e = await errs(p); s = await seg(p, "preset2");
    check(s.on === "minor" && e.some(m => m === "Preset preset2 : " + READS("⁨Bureau⁩")), "P2 a child of « Mineur » listing an adult memory picture: refused " + JSON.stringify(e.slice(0, 2)));
    await close(p);
    p = await newPage(); await named(p, "Iris Vale"); await presets(p); await click(p, "default", "minor"); await psyPic(p, 30, { label: "Patience" }); await presets(p);
    e = await errs(p);
    check(e.some(m => m === "Preset default : " + READS("⁨Patience⁩")), "P2 a psyche picture at 30 in « Mineur »: refused, the node named " + JSON.stringify(e.slice(0, 2)));
    await close(p);
  }

  /* ======================= P3 — an untouched « Adulte » is never written without the author having seen it ======================= */
  if (want("P3")) {
    const SHORT = (n, p, v) => `« ${n} », preset « ${p || "Défaut"} » : déclaré « Adulte » par défaut. En ${v || "construisant"}, vous confirmez cette déclaration.`;
    const STRONG = (n, p) => `« ${n} », preset « ${p || "Défaut"} » : déclaré « Adulte » par défaut. Ce preset contient du contenu intime : vérifiez que cette déclaration est juste, elle est sous votre responsabilité.`;
    const win = async (p, kind) => { await p.evaluate(k => { confirmWrite(k); }, kind); await p.waitForTimeout(500); return dlgText(p); };
    /* B1 (T10): Mode simple, a name only — the control is there before any photo, and the build asks first */
    let p = await newPage(); await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Iris Vale"); await p.dispatchEvent("#e_name", "input");
    let ez = await p.evaluate(() => { const box = document.querySelector("#e_ageBox"); const B = [...document.querySelectorAll("#e_agelessSlot [data-agecls]")]; return { vis: getComputedStyle(box).visibility, on: (B.find(b => b.getAttribute("aria-checked") === "true") || {}).dataset?.agecls, n: B.length, field: getComputedStyle(document.querySelector("#e_age")).display, lines: [...document.querySelectorAll("#e_agelessSlot [data-agelines] p")].map(x => x.textContent) }; });
    check(ez.vis === "visible" && ez.n === 2 && ez.on === "adult" && ez.field === "none" && ez.lines.includes("Choix par défaut : vérifiez-le."), "P3 B1 Mode simple: the control « Adulte | Mineur » is shown before any photo (« Adulte » by default, its line), the photos' age field waits for a photo " + JSON.stringify(ez));
    await p.evaluate(() => { window.__dl.length = 0; document.getElementById("e_build").click(); }); await p.waitForTimeout(1500);
    let dt = await dlgText(p);
    check(dt && dt.h === "Construire le .cof ?" && dt.b.includes(SHORT("Iris Vale")) && !dt.b.includes("contenu intime"), "P3 B1 Mode simple « Construire »: a window before writing, « " + SHORT("Iris Vale") + " »");
    await answer(p, "Annuler"); await p.waitForTimeout(800);
    check(await p.evaluate(() => !window.__dl.some(b => b.type === "application/vnd.cof.character+zip") && S.presets.default._ageNew === true), "P3 cancelled: nothing written, the mark stays");
    await p.evaluate(() => { window.__dl.length = 0; document.getElementById("e_build").click(); }); await p.waitForTimeout(1500); await answer(p, "Confirmer et construire");
    const f1 = await grab(p, path.join(WORK, "p3-easy.cof"));
    check(await p.evaluate(() => !S.presets.default._ageNew) && JSON.stringify(cliRead(f1, path.join(ROOT, "cli"))) === JSON.stringify({ default: 18 }), "P3 confirmed: written « Adulte » (18, no specific age), the mark cleared — the author's declaration");
    fs.unlinkSync(f1); await close(p);
    /* Mode simple with nothing to say: « Mineur » chosen, no photo — no window; « Adulte » chosen — no window */
    for (const c of ["minor", "adult"]) {
      p = await newPage(); await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Iris Vale"); await p.dispatchEvent("#e_name", "input");
      if (c === "minor") await p.click('#e_agelessSlot [data-agecls="minor"]'); else { await p.click('#e_agelessSlot [data-agecls="minor"]'); await p.waitForTimeout(150); await p.click('#e_agelessSlot [data-agecls="adult"]'); }
      await p.waitForTimeout(200); await p.evaluate(() => { window.__dl.length = 0; document.getElementById("e_build").click(); }); await p.waitForTimeout(1500);
      dt = await dlgText(p); const f = await grab(p, path.join(WORK, "p3-easy-" + c + ".cof")); const rd = cliRead(f, path.join(ROOT, "cli"));
      check(!dt && (c === "minor" ? rd.default === null : rd.default === 18), `P3 Mode simple, « ${c === "minor" ? "Mineur" : "Adulte"} » chosen by the author: no window (nothing to recall), written ${JSON.stringify(rd)}`);
      fs.unlinkSync(f); await close(p); }
    /* advanced mode (T1): every window before writing recalls the default, intimate content or not */
    p = await newPage(); await named(p, "Iris Vale");
    for (const [kind, h3, v] of [["cof", "Construire le .cof ?"], ["player", "Ouvrir dans le player ?", "ouvrant dans le player"], ["part", "Exporter le .cof ?", "exportant"], ["png", "Exporter la carte de personnage (PNG) ?", "exportant"], ["soul", "Exporter SOUL.md + IDENTITY.md ?", "exportant"]]) {
      dt = await win(p, kind); check(dt && dt.h === h3 && dt.b.includes(SHORT("Iris Vale", null, v)), `P3 « ${h3} » recalls the untouched default: « …En ${v || "construisant"}, vous confirmez cette déclaration. »`); await answer(p, "Annuler"); await p.waitForTimeout(250); }
    /* F1: a nude or explicit memory, a nude psyche node → the stronger sentence */
    await memPic(p, 30, { when: 30, nude: true, label: "Plage" });
    dt = await win(p, "cof"); check(dt && dt.b.includes(STRONG("Iris Vale")) && !dt.b.includes(SHORT("Iris Vale")), "P3 F1: an explicit (nude) memory listed → the stronger sentence"); await answer(p, "Annuler"); await p.waitForTimeout(250);
    await p.evaluate(() => { S.memories = {}; S.memPresets = {}; }); await psyPic(p, 30, { nude: true });
    dt = await win(p, "cof"); check(dt && dt.b.includes(STRONG("Iris Vale")), "P3 F1: a nude psyche node → the stronger sentence"); await answer(p, "Annuler"); await p.waitForTimeout(250);
    await p.evaluate(() => { S.psyche = {}; S.psyPresets = {}; });
    /* the mark survives switching modes (the builder keeps no session in storage: nothing else to survive) */
    await p.evaluate(() => { setMode("easy"); }); await p.waitForTimeout(200); await p.evaluate(() => { trySetMode("advanced"); }); await presets(p);
    check((await seg(p, "default")).lines.includes("Choix par défaut : vérifiez-le.") && await p.evaluate(() => S.presets.default._ageNew === true), "P3 the mark survives advanced → Mode simple → advanced");
    dt = await win(p, "cof"); check(dt && dt.b.includes(SHORT("Iris Vale")), "P3 … and is still recalled"); await answer(p, "Confirmer et construire"); await p.waitForTimeout(400);
    check(await p.evaluate(() => !S.presets.default._ageNew), "P3 confirming clears the mark");
    dt = await win(p, "cof"); check(dt && !dt.b.includes("par défaut"), "P3 … and nothing is recalled any more"); await answer(p, "Annuler");
    await close(p);
    /* the review's T1, end to end: built, reopened, sexual usage added — the declaration had been put in front of the author */
    p = await newPage(); await named(p, "Iris Vale"); const seen = await build(p, path.join(WORK, "p3-t1.cof"));
    check(seen.some(x => x.h === "Construire le .cof ?" && x.b.includes(SHORT("Iris Vale"))), "P3 T1: « Construire le .cof ? » put « Adulte » by default in front of the author before writing");
    fs.unlinkSync(path.join(WORK, "p3-t1.cof")); await close(p);
  }

  /* ======================= P4 — a photo's default age is part of the default ======================= */
  if (want("P4")) {
    const easyPhoto = async (name) => { const p = await newPage(); await p.evaluate(() => setMode("easy")); await p.fill("#e_name", name || "Lina Moreau"); await p.dispatchEvent("#e_name", "input");
      await p.setInputFiles("#e_file", { name: "lina.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(900); return p; };
    const photos = p => p.evaluate(() => Object.values(S.elements.appearance?.variants || {}).filter(v => ["face", "body", "reference-set", "character-sheet"].includes(v.kind)).map(v => ({ age: v.age, al: !!v._ageless, nw: !!v._ageNew })));
    /* B2 (T2b): Mode simple, a photo → advanced → « Mineur » → sexual usage */
    let p = await easyPhoto(); await p.evaluate(() => trySetMode("advanced")); await presets(p);
    let s = await seg(p, "default");
    check(s.on === "adult" && s.dis.length === 0 && s.lines.includes("Choix par défaut : vérifiez-le.") && !s.lines.some(l => /l'âge des images de ce preset décide/.test(l)), "P4 the photo's default age does not lock the control (still « Choix par défaut ») " + JSON.stringify(s));
    await click(p, "default", "minor"); s = await seg(p, "default"); let ph = await photos(p);
    check(s.on === "minor" && ph.every(v => v.age === undefined && !v.al && !v.nw), "P4 B2: « Mineur » clicked → the screen says « Mineur », the photo lost its default age " + JSON.stringify({ s, ph }));
    await p.evaluate(() => { S.perms.allowSexualUsage = true; }); let e = await errs(p);
    check(e.some(m => /doit déclarer un âge représenté/.test(m)) && e.some(m => /usage sexuel autorisé alors que le preset est « Mineur », sans âge/.test(m)), "P4 B2: the Checks ask for the photo's age and refuse the sexual usage — nothing written as « adult » " + JSON.stringify(e.slice(0, 3)));
    await p.evaluate(() => { S.perms.allowSexualUsage = false; for (const v of Object.values(S.elements.appearance.variants)) { v.age = 30; v.age_basis = "apparent"; } }); await presets(p);
    { const out = path.join(WORK, "p4-b2-30.cof"); await compare("(P4) B2 then the photo's age 30 typed by the author (his: it decides)", p, out, { default: "adult" }); fs.unlinkSync(out); }
    await close(p);
    /* an age typed on a photo by the author behaves as today: it decides and locks */
    p = await easyPhoto(); await p.fill("#e_age", "25"); await p.dispatchEvent("#e_age", "input"); await p.evaluate(() => trySetMode("advanced")); await presets(p); s = await seg(p, "default");
    check(s.on === "adult" && s.dis.join() === "minor" && s.lines.some(l => /l'âge des images de ce preset décide/.test(l)), "P4 a photo age typed by the author: his — « Adulte », locked, as before " + JSON.stringify(s.lines));
    await close(p);
    /* the recall covers the photos: « et ses images »; confirming clears their mark too */
    p = await easyPhoto(); await p.evaluate(() => { window.__dl.length = 0; document.getElementById("e_build").click(); }); await p.waitForTimeout(1500);
    let dt = await dlgText(p);
    check(dt && dt.b.includes("« Lina Moreau », preset « Défaut » et ses images : déclarés « Adulte » par défaut. En construisant, vous confirmez cette déclaration."), "P4 the recall says « et ses images » when photos follow the default " + JSON.stringify(dt && dt.b.slice(-260)));
    await answer(p, "Confirmer et construire"); const f = await grab(p, path.join(WORK, "p4-easy.cof")); ph = await photos(p);
    check(ph.every(v => v.age === 18 && v.al && !v.nw) && await p.evaluate(() => !S.presets.default._ageNew), "P4 confirmed: the photos keep « adulte, sans âge précis », their mark cleared " + JSON.stringify(ph));
    fs.unlinkSync(f); await close(p);
    /* guided mode (T7g): a photo added under the default carries its mark; « Mineur » in the advanced mode takes it away */
    const g = await newPage("/builder/?guide"); await g.fill("#gq_name", "Iris Vale"); await g.press("#gq_name", "Enter"); await g.waitForTimeout(250); await g.click('#welcome .gcur [data-gch="human"]'); await g.waitForTimeout(250);
    await g.click("#welcome .gcur [data-gok]"); await g.waitForTimeout(250);
    await g.evaluate(async b64 => { const vid = addVariant("appearance", { kind: "face", label: "Visage", _guided: true }); gSlot("appearance", vid); await onFiles("appearance", vid, variants("appearance")[vid], "image", [new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "face.png", { type: "image/png" })]); gImgAges(); }, PNG64);
    ph = await photos(g); check(ph.length === 1 && ph[0].age === 18 && ph[0].al && ph[0].nw, "P4 guided: a photo under the untouched default follows it, marked " + JSON.stringify(ph));
    await g.evaluate(() => gOpenAdvanced("presets")); await g.waitForTimeout(400); await presets(g); await click(g, "default", "minor");
    s = await seg(g, "default"); ph = await photos(g);
    check(s.on === "minor" && ph[0].age === undefined && (await errs(g)).some(m => /doit déclarer un âge représenté/.test(m)), "P4 guided → « Mineur »: « Mineur » on screen, the photo's default age taken away, the Checks ask for it " + JSON.stringify(ph));
    await close(g);
    /* a typed preset age under 18 takes the photos' default away too; « Adulte » chosen keeps and confirms it */
    p = await easyPhoto(); await p.evaluate(() => trySetMode("advanced")); await presets(p); await typeAge(p, "default", "16"); ph = await photos(p);
    check(ph.every(v => v.age === undefined), "P4 a preset age under 18 typed: the photos' default age goes " + JSON.stringify(ph)); await close(p);
    p = await easyPhoto(); await p.evaluate(() => trySetMode("advanced")); await presets(p); await click(p, "default", "minor"); await click(p, "default", "adult"); ph = await photos(p);
    check((await seg(p, "default")).on === "adult" && ph.every(v => v.age === undefined), "P4 « Mineur » then « Adulte »: the photo needs its own age now (the default is gone), the preset is « Adulte » " + JSON.stringify(ph)); await close(p);
    p = await easyPhoto(); await p.evaluate(() => trySetMode("advanced")); await presets(p); await click(p, "default", "minor"); await p.evaluate(() => { S.presets.default.age_override = 18; S.presets.default._ageless = true; S.presets.default._ageNew = true; for (const v of Object.values(S.elements.appearance.variants)) { v.age = 18; v._ageless = true; v._ageNew = true; v.age_basis = "declared"; } }); await presets(p);
    await click(p, "default", "adult"); ph = await photos(p);
    check(ph.every(v => v.age === 18 && v.al && !v.nw), "P4 « Adulte » chosen on the default: the photos keep their age, now confirmed " + JSON.stringify(ph)); await close(p);
  }

  /* ======================= P5 — no default for a real person ======================= */
  if (want("P5")) {
    const LINE = "Personne réelle : aucun choix par défaut. Choisissez « Adulte » si c'est le cas.";
    let p = await newPage(); await named(p, "Iris Vale"); await p.evaluate(() => { S.identities[S.defaultIdentity].fictional = false; }); await presets(p);
    let s = await seg(p, "default"); let pr = await p.evaluate(() => JSON.parse(JSON.stringify(S.presets.default)));
    check(s.on === "minor" && s.dis.length === 0 && s.lines.includes(LINE) && pr.age_override === undefined, "P5 a real person: no « Adulte » by default — « Mineur », its line « " + LINE + " » " + JSON.stringify(s.lines));
    await p.click("#btnAddPreset"); await p.waitForTimeout(250); await p.selectOption('#presetList .variant[data-pid="preset2"] [data-pk="extends"]', ""); await p.waitForTimeout(250);
    s = await seg(p, "preset2"); check(s.on === "minor" && s.lines.includes(LINE), "P5 a real person's new preset (no parent): « Mineur », the same line " + JSON.stringify(s.lines));
    await p.evaluate(() => { (S._fold = S._fold || {})["p:default"] = false; renderPresets(); }); await click(p, "default", "adult"); s = await seg(p, "default");
    check(s.on === "adult" && !s.lines.includes(LINE) && await p.evaluate(() => S.presets.default._ageless === true && !S.presets.default._ageNew), "P5 « Adulte » chosen by the author: his declaration, the line gone");
    const dt = await (async () => { await p.evaluate(() => { confirmWrite("cof"); }); await p.waitForTimeout(500); return dlgText(p); })();
    check(dt && !/par défaut/.test(dt.b), "P5 nothing to recall: the author chose"); await answer(p, "Annuler");
    await close(p);
    p = await newPage(); await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Iris Vale"); await p.dispatchEvent("#e_name", "input"); await p.evaluate(() => { S.identities[S.defaultIdentity].fictional = false; renderEasy(); });
    await p.setInputFiles("#e_file", { name: "lina.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(900);
    const ez = await p.evaluate(() => ({ on: ([...document.querySelectorAll("#e_agelessSlot [data-agecls]")].find(b => b.getAttribute("aria-checked") === "true") || {}).dataset?.agecls, lines: [...document.querySelectorAll("#e_agelessSlot [data-agelines] p")].map(x => x.textContent), ages: Object.values(S.elements.appearance?.variants || {}).map(v => v.age) }));
    check(ez.on === "minor" && ez.lines.includes(LINE) && ez.ages.every(a => a === undefined), "P5 Mode simple, a real person's photo: no default age, « Mineur », the line " + JSON.stringify(ez));
    await close(p);
  }

  /* ======================= M1 — a preset detached from a minor parent keeps « Mineur » ======================= */
  if (want("M1")) {
    const detach = async (p, pid) => { await p.evaluate(pid => { (S._fold = S._fold || {})["p:" + pid] = false; renderPresets(); }, pid); await p.selectOption(`#presetList .variant[data-pid="${pid}"] [data-pk="extends"]`, ""); await p.waitForTimeout(300); };
    /* T4: an untouched child of a typed-15 parent, « Hérite de » set to « — » */
    let p = await newPage(); await named(p, "Iris Vale"); await presets(p); await typeAge(p, "default", "15"); await p.click("#btnAddPreset"); await p.waitForTimeout(250);
    await detach(p, "preset2"); let st = await pstate(p, "preset2"); let pr = await p.evaluate(() => JSON.parse(JSON.stringify(S.presets.preset2)));
    check(st.cls === "minor" && pr.age_override === 15 && !pr._ageNew, "M1 T4: the child of a typed-15 parent, detached, keeps « Mineur » (the parent's age copied, no default) " + JSON.stringify({ st, pr }));
    await close(p);
    /* a child of « Mineur » without an age, detached; and its parent deleted */
    p = await newPage(); await named(p, "Iris Vale"); await presets(p); await click(p, "default", "minor"); await p.click("#btnAddPreset"); await p.waitForTimeout(250);
    await detach(p, "preset2"); st = await pstate(p, "preset2"); pr = await p.evaluate(() => JSON.parse(JSON.stringify(S.presets.preset2)));
    check(st.cls === "minor" && pr.age_override === undefined && !pr._ageNew, "M1 a child of « Mineur » (no age), detached: « Mineur », never the default " + JSON.stringify({ st, pr }));
    { const out = path.join(WORK, "m1.cof"); await compare("(M1) detached child of « Mineur »", p, out, { default: "minor", preset2: "minor" }); fs.unlinkSync(out); }
    await close(p);
    p = await newPage(); await named(p, "Iris Vale"); await presets(p); await click(p, "default", "minor"); await p.click("#btnAddPreset"); await p.waitForTimeout(250);
    await p.evaluate(() => { S.defaultPreset = "preset2"; deletePreset("default"); renderPresets(); }); await presets(p);
    st = await pstate(p, "preset2"); check(st.cls === "minor" && await p.evaluate(() => !S.presets.preset2._ageNew), "M1 a child of « Mineur » (no age) whose parent is deleted: « Mineur », never the default " + JSON.stringify(st));
    await close(p);
    /* unchanged: an untouched child of an adult parent made a root takes the default (adult_minor_test) */
    p = await newPage(); await named(p, "Iris Vale"); await presets(p); await p.click("#btnAddPreset"); await p.waitForTimeout(250); await detach(p, "preset2");
    st = await pstate(p, "preset2"); check(st.cls === "adult" && st.def, "M1 unchanged: the untouched child of an adult preset, detached, is « Adulte » by default (recalled before writing)"); await close(p);
  }

  /* ======================= M2 — typed ages: real key events and paste ======================= */
  if (want("M2")) {
    const NEG = "Âge refusé : un âge ne peut pas être négatif.", BAD = "Âge illisible : saisissez un nombre, par exemple 34 ou 34,5.";
    const keys = async (p, sel, v) => { await p.fill(sel, ""); await p.focus(sel); await p.keyboard.type(v, { delay: 20 }); await p.dispatchEvent(sel, "change"); await p.waitForTimeout(250); };
    const paste = async (p, sel, v) => { await p.fill(sel, ""); await p.focus(sel); await p.evaluate(v => navigator.clipboard.writeText(v), v); await p.keyboard.press("Control+V"); await p.dispatchEvent(sel, "change"); await p.waitForTimeout(250); };
    const msg = (p, sel) => p.evaluate(sel => { const el = document.querySelector(sel); const m = el && el.nextElementSibling; return m && m.hasAttribute("data-ageerr") ? m.textContent : ""; }, sel);
    const fieldCase = async (label, p, sel, read) => {
      await keys(p, sel, "17,9"); let a = await read(); check(a === 17.9 && !(await msg(p, sel)), `M2 ${label}: « 17,9 » typed key by key is 17.9 (never 179) ` + JSON.stringify(a));
      await keys(p, sel, "-3"); a = await read(); check(a === undefined && (await msg(p, sel)) === NEG, `M2 ${label}: « -3 » refused with « ${NEG} », no age kept ` + JSON.stringify(a));
      await keys(p, sel, "dix-sept"); a = await read(); check(a === undefined && (await msg(p, sel)) === BAD, `M2 ${label}: an unreadable age refused with « ${BAD} », never an adult age ` + JSON.stringify(a));
      await paste(p, sel, "17,9"); a = await read(); check(a === 17.9 && !(await msg(p, sel)), `M2 ${label}: « 17,9 » pasted is 17.9 ` + JSON.stringify(a));
      await paste(p, sel, "1e1"); a = await read(); check(a === undefined && (await msg(p, sel)) === BAD, `M2 ${label}: « 1e1 » pasted refused ` + JSON.stringify(a));
    };
    let p = await newPage(undefined, { clip: true }); await named(p, "Iris Vale"); await presets(p);
    const PSEL = '#presetList .variant[data-pid="default"] [data-pk="age_override"]';
    await fieldCase("preset age", p, PSEL, () => p.evaluate(() => S.presets.default.age_override));
    await keys(p, PSEL, "17,9"); let s = await seg(p, "default"); check(s.on === "minor" && s.dis.join() === "adult", "M2 preset 17,9: « Mineur », locked");
    await keys(p, PSEL, ""); await close(p);
    /* a picture's age: a variant (step 2), a memory's picture, a psyche node's picture */
    p = await newPage(undefined, { clip: true }); await named(p, "Iris Vale");
    const fv = await p.evaluate(() => { const vid = addVariant("appearance", { kind: "face", label: "Visage" }); go("elements"); curCat = "appearance"; (S._fold = S._fold || {})["v:appearance:" + vid] = false; renderTabs(); renderPanel(); return vid; }); await p.waitForTimeout(300);
    await fieldCase("a variant's represented age", p, '#elPanel [data-k="age"]', () => p.evaluate(vid => variants("appearance")[vid].age, fv));
    const mv = await memPic(p, 30, { when: 30 }); await p.evaluate(vid => { S.memories[vid]._otherAge = true; go("memories"); renderMemories(); }, mv); await p.waitForTimeout(300);
    if (await p.$(`#memList [data-mk="age"]`)) await fieldCase("a memory picture's age", p, '#memList [data-mk="age"]', () => p.evaluate(vid => S.memories[vid].age, mv));
    else check(false, "M2 the memory picture's age field was not found");
    const nv = await psyPic(p, 30); await p.evaluate(() => { go("psyche"); renderPsyche(); }); await p.waitForTimeout(300);
    if (await p.$(`[data-pim="age"]`)) await fieldCase("a psyche picture's age", p, '[data-pim="age"]', () => p.evaluate(vid => S.psyche[vid].age, nv));
    else check(false, "M2 the psyche picture's age field was not found");
    await close(p);
    /* Mode simple */
    p = await newPage(undefined, { clip: true }); await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Iris Vale"); await p.dispatchEvent("#e_name", "input");
    await p.setInputFiles("#e_file", { name: "lina.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(900);
    await fieldCase("Mode simple photos' age", p, "#e_age", () => p.evaluate(() => Object.values(S.elements.appearance.variants)[0].age));
    await close(p);
    /* guided card */
    const g = await newPage("/builder/?guide", { clip: true }); await g.fill("#gq_name", "Iris Vale"); await g.press("#gq_name", "Enter"); await g.waitForTimeout(250); await g.click('#welcome .gcur [data-gch="human"]'); await g.waitForTimeout(250);
    await fieldCase("guided age card", g, "#gq_age", () => g.evaluate(() => G.age === "" ? undefined : Number(G.age)));
    await keys(g, "#gq_age", "-3"); await g.click("#welcome .gcur [data-gok]"); await g.waitForTimeout(300);
    check(await g.evaluate(() => document.querySelector("#welcome .gcur")?.dataset.gcur === "age") && /un âge ne peut pas être négatif/.test(await g.textContent("#welcome")), "M2 guided: « Valider » with « -3 » is refused with its message, the card stays");
    await keys(g, "#gq_age", "17,9"); await g.click("#welcome .gcur [data-gok]"); await g.waitForTimeout(300);
    check(await g.evaluate(() => presetAgeState("default").cls === "minor"), "M2 guided: « 17,9 » validated → « Mineur »");
    await close(g);
  }

  /* ======================= M3 — one term per notion; every new string in the six languages ======================= */
  if (want("M3")) {
    let p = await newPage(); await named(p, "Iris Vale"); await presets(p); await click(p, "default", "minor");
    await p.evaluate(() => { S.presets.default._ageUnreadable = "16"; renderPresets(); }); p.dialogs.length = 0; await click(p, "default", "adult");
    check(p.dialogs.length === 1 && p.dialogs[0] === "« Adulte » refusé : l'âge écrit dans le fichier est illisible (« 16 ») — indiquez un âge explicite.", "M3 the alert when « Adulte » is clicked names the state with the control's word " + JSON.stringify(p.dialogs));
    const K = ["une image d'un souvenir montre le personnage mineur : l'âge le plus bas l'emporte", "une image de la psyché montre le personnage mineur : l'âge le plus bas l'emporte", "le fichier lirait ce preset « Mineur » : l'âge le plus bas l'emporte",
      "Aucun âge n'est déclaré pour ce preset, mais « {e} » porte l'âge {a} : le fichier serait lu « Adulte ». Choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset.", "« {e} » porte l'âge {a} : choisissez « Adulte » si c'est le cas, ou saisissez l'âge du preset.",
      "« {n} », preset « {p} » : déclaré « Adulte » par défaut. En construisant, vous confirmez cette déclaration.", "« {n} », preset « {p} » : déclaré « Adulte » par défaut. En exportant, vous confirmez cette déclaration.",
      "« {n} », preset « {p} » et ses images : déclarés « Adulte » par défaut. En construisant, vous confirmez cette déclaration.", "« {n} », preset « {p} » et ses images : déclarés « Adulte » par défaut. En exportant, vous confirmez cette déclaration.",
      "« {n} », preset « {p} » et ses images : déclarés « Adulte » par défaut. Ce preset contient du contenu intime : vérifiez que cette déclaration est juste, elle est sous votre responsabilité.",
      "Personne réelle : aucun choix par défaut. Choisissez « Adulte » si c'est le cas.", "Âge refusé : un âge ne peut pas être négatif.", "Âge illisible : saisissez un nombre, par exemple 34 ou 34,5.", "« Adulte » refusé : {why} — indiquez un âge explicite."];
    const miss = await p.evaluate(K => K.filter(k => ["en", "de", "es", "zh", "ja"].some(l => !I18N[l][k] || I18N[l][k] === k)), K);
    check(miss.length === 0, "M3 the " + K.length + " new strings exist in en, de, es, zh, ja " + JSON.stringify(miss));
    const ph = await p.evaluate(K => K.map(k => (k.match(/\{\w+\}/g) || []).sort().join()).every((x, i) => ["en", "de", "es", "zh", "ja"].every(l => ((I18N[l][K[i]] || "").match(/\{\w+\}/g) || []).sort().join() === x)), K);
    check(ph, "M3 … with their placeholders kept");
    /* M7: the Spanish strings of the age control use one form of address, « usted », as « compruébela », « escriba » */
    const es = await p.evaluate(() => ["Un mineur : indiquez l'âge apparent sur les photos.", "Indiquez l'âge apparent sur les photos, ou choisissez « Adulte ».", "Choix par défaut : vérifiez-le.", "Pour le rendre « Mineur », saisissez son âge : sans âge, il reprend l'état de « {p} ».", "l'âge des images de ce preset décide ; pour un mineur, saisissez son âge", "Pour un robot, une créature ou une entité, l'âge compte en maturité, pas en années d'existence. Si ce n'est pas un enfant, videz l'âge, choisissez « Adulte » et écrivez son ancienneté dans la description.", "Créature, robot, entité sans âge : laissez « Adulte », sauf s'il s'agit d'un enfant. « Mineur » applique les règles des mineurs (rien d'intime).", "« {n} », preset « {p} » : déclaré « Adulte » par défaut. Ce preset contient du contenu intime : vérifiez que cette déclaration est juste, elle est sous votre responsabilité."].map(k => I18N.es[k] || "?" + k).filter(v => /^\?|(^|[^\p{L}])(indica|elige|vacía|escribe|comprueba|deja)([^\p{L}]|$)/iu.test(v)));
    check(es.length === 0, "M7 the Spanish age strings use « usted » throughout (no « indica / elige ») " + JSON.stringify(es));
    await close(p);
    const pl = await newPage("/player/?lang=fr", { player: true });
    const PK = ["ageUnknown", "illuOffUnknown", "grpMinorRule", "grpMinor", "grpIlluOff", "resTailMinor", "resTailUnknown", "resTailGroup", "resLeadIntimate"];
    const pm = await pl.evaluate(PK => ["fr", "en", "de", "es", "zh", "ja"].flatMap(l => PK.filter(k => !(I18N[l] && typeof I18N[l][k] === "string")).map(k => l + ":" + k)).concat(["fr", "en"].flatMap(l => PK.filter(k => /inconnu|unknown age|not known/i.test(I18N[l][k] || "")).map(k => "old words " + l + ":" + k))), PK);
    check(pm.length === 0, "M4 the player's notes and reasons, six languages, in the builder's words (no « âge inconnu ») " + JSON.stringify(pm));
    await close(pl);
  }

  if (PL) await close(PL);
  check(errors.length === 0, "no page error " + JSON.stringify(errors.slice(0, 3)));
  await browser.close(); server.close();
  console.log(`age_review: ${nOk} ok, ${nFail} failed`); console.log(ok ? "age_review: all checks passed" : "age_review: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL exception " + (e && e.stack || e)); process.exit(1); });
