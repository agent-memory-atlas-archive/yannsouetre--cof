#!/usr/bin/env node
/* Builder — « Exporter le .cof » of some presets of a file with several characters (fourth independent review of lot 1, B-1; hard rule 1).
   With fewer characters left in the export, multiId() turned false and a preset without a list of its own read EVERY memory and psyche
   node of the file: a 12-year-old preset of the second character was written with the first character's nude memory.
   Now each exported preset's on-screen memory and psyche lists are frozen before the export narrows the characters, and the memories and
   nodes of the characters not exported never enter the file (nor their media).
   Files with two and three characters; every single preset, a tag across characters, and each whole character are exported through the
   real window; each written file is compared with the lists the screen showed and validated with this CLI and the released 1.2.2 CLI
   (COF_REL_CLI).
   Usage: node tests/builder/export_owner_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-exportowner-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const REL_CLI = process.env.COF_REL_CLI && fs.existsSync(path.join(process.env.COF_REL_CLI, "cof_cli")) ? process.env.COF_REL_CLI : "";
let ok = true, nOk = 0, nFail = 0;
const check = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (c) nOk++; else nFail++; ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const READ = `import sys, json, zipfile
z = zipfile.ZipFile(sys.argv[1]); m = json.loads(z.read("manifest.json"))
print(json.dumps({"m": m, "names": z.namelist()}))`;
const readCof = f => JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", READ, f], { encoding: "utf8" }).stdout);
const VAL = (f, dir) => { const r = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "validate", f], { encoding: "utf8", cwd: dir }); return (r.stdout || "") + (r.stderr || ""); };

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async () => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const page = await ctx.newPage(); page.dialogs = []; page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(BASE + "/builder/?nowelcome"); await page.waitForTimeout(600); return page; };
  const dlgOpen = p => p.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { h: (d.querySelector("h3") || {}).textContent || "", b: (d.querySelector(".dbody") || {}).textContent || "" } : null; });
  const waitDlg = async p => { for (let i = 0; i < 80; i++) { const d = await dlgOpen(p); if (d && d.h) return d; await p.waitForTimeout(150); } return null; };
  const press = p => p.evaluate(() => { const b = document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]'); if (!b || b.disabled) return false; b.click(); return true; });
  const settle = async p => { for (let i = 0; i < 60; i++) { await p.waitForTimeout(250); if (await p.evaluate(() => !document.getElementById("busy")?.classList.contains("on") && !_building)) break; } await p.waitForTimeout(400); };
  const blob = p => p.evaluate(async () => { for (const b of window.__dl) { if (!/zip/.test(b.type)) continue; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); } return null; });

  /* A « Iris Vale »: « default » typed 34, its own list: A-Atelier at 25, A-Nuit at 27 (intimate, nude); a psyche node A-Valeur.
     B « Noor Haddad »: « ownb » typed 12, no list of its own: B-Jardin at 10; « kidb » (B) extends A's « default »; a node B-Valeur.
     C « Lena Ruiz » (three characters): « ownc » typed 40, no list: C-Port at 30 with a picture; a node C-Valeur. */
  const setup = (p, three) => p.evaluate(([three, b64]) => {
    setMode("advanced"); go("identity"); const A = S.defaultIdentity && S.identities[S.defaultIdentity] ? S.defaultIdentity : newIdentity(); S.identities[A].name = "Iris Vale"; renderIdentities();
    go("presets"); const P = S.presets; ageTouched("default"); P.default.age_override = 34; delete P.default._ageless; P.default._ageBasis = "declared";
    const B = newIdentity({ name: "Noor Haddad" }); const C = three ? newIdentity({ name: "Lena Ruiz" }) : null;
    const mem = (label, age, iid, extra) => { memNew("moment"); const vid = Object.keys(S.memories).pop(); const m = S.memories[vid]; m.label = label; m.node.gist.fr = "Un souvenir."; m.node.when = { age: { value: age } }; m.node.who = [{ identity: "self", shown: true }]; m.age = age; m.identity = iid; Object.assign(m.node, extra || {}); return vid; };
    const psy = (label, iid) => { const vid = psyNew("value"); const n = S.psyche[vid]; n.label = label; n.node.gist = { fr: "Une valeur." }; n.identity = iid; return vid; };
    const a1 = mem("A-Atelier", 25, A), a2 = mem("A-Nuit", 27, A, { explicit: "intimate" }); S.memories[a2].nudity = true; S.memPresets.default = [a1, a2];
    mem("B-Jardin", 10, B); psy("A-Valeur", A); psy("B-Valeur", B);
    P.kidb = { label: "KidB", slots: {}, extends: "default", identity: B, rules: {} }; P.ownb = { label: "OwnB", slots: {}, identity: B, rules: {}, age_override: 12, _ageBasis: "declared" }; S.identities[B].default_preset = "ownb";
    if (C) { const c1 = mem("C-Port", 30, C); const pth = `elements/memories/${c1}/port.png`; S.memFiles.set(pth, new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/png" })); S.memories[c1].media = [{ id: "mm-" + c1, path: pth, mediaType: "image/png", name: "port.png" }]; psy("C-Valeur", C);
      P.ownc = { label: "OwnC", slots: {}, identity: C, rules: {}, age_override: 40, _ageBasis: "declared" }; S.identities[C].default_preset = "ownc"; }
    renderPresets(); return { A, B, C };
  }, [three, PNG64]);
  const screenOf = (p, pids) => p.evaluate(pids => { const o = {}; for (const pid of pids) o[pid] = { owner: ownerP(pid), mem: memHeld(pid).map(v => S.memories[v].label), psy: psyPresetList(pid).list.map(v => S.psyche[v].label) }; return o; }, pids);
  const listOf = (m, pid, slot) => { let q = pid; const seen = new Set(); while (q && m.presets[q] && !seen.has(q)) { seen.add(q); const s = m.presets[q].slots || {}; if (Array.isArray(s[slot])) return s[slot]; q = m.presets[q].extends; } return []; };

  for (const three of [false, true]) {
    const tag = three ? "3 characters" : "2 characters";
    const cases = [["default"], ["kidb"], ["ownb"], ["kidb", "ownb"], ["default", "ownb"]].concat(three ? [["ownc"], ["default", "ownc"], ["ownb", "ownc"], ["kidb", "ownc"]] : []);
    for (const pids of cases) {
      const p = await newPage(); const ids = await setup(p, three);
      const errsBefore = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
      const screen = await screenOf(p, pids); const owners = [...new Set(Object.values(screen).map(s => s.owner))];
      const pfx = owners.map(o => o === ids.A ? "A-" : o === ids.B ? "B-" : "C-"); const mine = l => pfx.some(x => l.startsWith(x));
      const label = `${tag}, export of [${pids.join(", ")}]`;
      const before = await p.evaluate(() => JSON.stringify([S.memPresets, S.psyPresets, Object.keys(S.memories), Object.keys(S.psyche), S.presets]));
      await p.evaluate(pids => { window.__dl.length = 0; exportPresets(pids, "X"); }, pids);
      const d = await waitDlg(p); check(!!d && errsBefore.length === 0, `${label}: the Checks are clean and « Exporter le .cof ? » opens`); if (d) await press(p); await settle(p);
      const b64 = await blob(p); check(!!b64, `${label}: a file is written ` + JSON.stringify(p.dialogs.slice(-1)));
      check(await p.evaluate(() => JSON.stringify([S.memPresets, S.psyPresets, Object.keys(S.memories), Object.keys(S.psyche), S.presets])) === before, `${label}: the builder's lists, memories, nodes and presets are unchanged after the export`);
      if (!b64) { await p.context().close(); continue; }
      const f = path.join(WORK, "x.cof"); fs.writeFileSync(f, Buffer.from(b64, "base64")); const { m, names } = readCof(f);
      const ML = Object.fromEntries(Object.entries(m.elements?.memories?.variants || {}).map(([k, v]) => [k, v.label])), PL = Object.fromEntries(Object.entries(m.elements?.psyche?.variants || {}).map(([k, v]) => [k, v.label]));
      for (const pid of pids) {
        const wm = listOf(m, pid, "memories").map(v => ML[v]), wp = listOf(m, pid, "psyche").map(v => PL[v]);
        const em = screen[pid].mem.filter(mine), ep = screen[pid].psy.filter(mine);
        check(JSON.stringify(wm) === JSON.stringify(em) && JSON.stringify(wp) === JSON.stringify(ep), `${label}: « ${pid} » lists what its screen listed (exported characters only) — memories ${JSON.stringify(wm)} = ${JSON.stringify(em)}, psyche ${JSON.stringify(wp)} = ${JSON.stringify(ep)}`);
      }
      const strayM = Object.values(ML).filter(l => !mine(l)), strayP = Object.values(PL).filter(l => !mine(l));
      check(!strayM.length && !strayP.length, `${label}: no memory or node of a character not exported in the file ${JSON.stringify([strayM, strayP])}`);
      if (three) { const cIn = pfx.includes("C-"); const media = names.filter(n => /port\.png$/.test(n)); check(cIn ? media.length === 1 : media.length === 0, `${label}: C-Port's picture ${cIn ? "is" : "is not"} in the file ${JSON.stringify(media)}`); }
      for (const [nm, dir] of [["this CLI", path.join(ROOT, "cli")]].concat(REL_CLI ? [["the 1.2.2 CLI", REL_CLI]] : [])) { const v = VAL(f, dir); check(!/ERROR/.test(v) && /^OK/m.test(v), `${label}: cof validate (${nm}) passes ` + v.split("\n").filter(x => /ERROR|NOT CONFORMANT/.test(x)).slice(0, 2).join(" | ")); }
      fs.unlinkSync(f); await p.context().close();
    }
  }
  check(!errors.length, "no page error " + JSON.stringify(errors.slice(0, 3)));
  await browser.close(); server.close();
  console.log(`${nOk} ok, ${nFail} fail`); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
