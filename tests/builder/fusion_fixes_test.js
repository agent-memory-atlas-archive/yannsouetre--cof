#!/usr/bin/env node
/* Builder — the corrections after the merge of the rights audit into lot 1 (« a screen says what the file contains »).
   W2 (item 2): « Le fichier contiendra : » names memories and a psyche only when the file holds them — a new character with nothing,
       memories only, psyche only, both — in Mode simple (its window before writing), in Construire (advanced mode) and in
       « Exporter le .cof » of a preset; the file written holds what the sentence names.
   Usage: node tests/builder/fusion_fixes_test.js [repo-root] [work-dir] [sections: W2]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-fusionfix-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const ONLY = process.argv[4] ? process.argv[4].split(",") : null; const want = k => !ONLY || ONLY.includes(k);
let ok = true, nOk = 0, nFail = 0;
const check = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (c) nOk++; else nFail++; ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const READ = `import sys, zipfile
z = zipfile.ZipFile(sys.argv[1]); print(z.read("manifest.json").decode("utf-8"))`;
const readM = f => JSON.parse(spawnSync(process.env.PYTHON || "python3", ["-c", READ, f], { encoding: "utf8" }).stdout);

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async (q, lang) => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await ctx.addInitScript(l => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", l); } } catch (e) {} window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; }, lang || "fr");
    const page = await ctx.newPage(); page.dialogs = []; page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.goto(BASE + "/builder/" + q); await page.waitForTimeout(700); return page; };
  const waitDlg = async p => { for (let i = 0; i < 80; i++) { const d = await p.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { h: (d.querySelector("h3") || {}).textContent || "", contains: ((d.querySelector("[data-wcontains]") || {}).textContent || "").replace(/\s+/g, " ").trim(), body: (d.querySelector(".dbody") || {}).innerText || "" } : null; }); if (d && d.h) return d; await p.waitForTimeout(150); } return null; };
  const confirm = p => p.evaluate(() => document.querySelector('#dlg.on .dbtns button.primary[data-v="true"]')?.click());
  const settle = async p => { for (let i = 0; i < 80; i++) { await p.waitForTimeout(200); if (await p.evaluate(() => !_building && !document.querySelector("#dlg.on") && window.__dl.some(b => /zip/.test(b.type)))) break; } await p.waitForTimeout(300); };
  const saveBlob = async (p, f) => { const b64 = await p.evaluate(async () => { const b = window.__dl.filter(b => /zip/.test(b.type)).pop(); if (!b) return ""; const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }); if (!b64) return null; fs.writeFileSync(f, Buffer.from(b64, "base64")); return f; };
  /* a new character « Inès Valmont » (adult by default), with or without one memory and one psyche node */
  const fill = (p, m, y) => p.evaluate(([m, y]) => { if (m) { memNew("moment"); const v = Object.keys(S.memories)[0]; S.memories[v].label = "Le lac"; S.memories[v].node.gist = { fr: "Un été au bord du lac." }; }
    if (y) { const v = psyNew("habit"); S.psyche[v].label = "Patiente"; S.psyche[v].node.gist = { fr: "Elle prend son temps." }; } }, [m, y]);

  if (want("W2")) {
    const MEM = /souvenirs/, PSY = /psyché/;
    for (const [m, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const what = m && y ? "both" : m ? "memories only" : y ? "psyche only" : "nothing";
      for (const writer of ["simple", "cof", "part"]) {
        const p = await newPage(writer === "simple" ? "?simple" : "?simple");
        await p.fill("#e_name", "Inès Valmont"); await fill(p, m, y);
        if (writer === "simple") await p.click("#e_build");
        else { await p.evaluate(() => setMode("advanced")); await p.waitForTimeout(300); if (writer === "cof") await p.evaluate(() => { go("build"); document.getElementById("btnBuild").click(); }); else await p.evaluate(() => { window.__dl.length = 0; exportPresets(["default"], "X"); }); }
        let d = await waitDlg(p);
        if (d && !/Le fichier contiendra/.test(d.contains)) { await confirm(p); d = await waitDlg(p); }   /* a recall before the window, if any */
        const c = d ? d.contains : "";
        check(/^Le fichier contiendra :/.test(c) && MEM.test(c) === !!m && PSY.test(c) === !!y, `W2 ${writer}, ${what}: « Le fichier contiendra » names ${what === "nothing" ? "neither memories nor a psyche" : what} — ${c}`);
        await confirm(p); await settle(p);
        const f = await saveBlob(p, path.join(WORK, `w2-${writer}-${m}${y}.cof`));
        const man = f ? readM(f) : null;
        const vs = c => Object.keys((((man || {}).elements || {})[c] || {}).variants || {});
        check(man && (vs("memories").length > 0) === !!m && (vs("psyche").length > 0) === !!y, `W2 ${writer}, ${what}: the file written holds what the sentence names ` + JSON.stringify(man ? [vs("memories"), vs("psyche")] : null));
        await p.context().close();
      }
    }
    /* the six languages carry the three new sentences of each kind */
    const p = await newPage("?nowelcome", "en");
    const miss = await p.evaluate(() => { const K = ["Le .cof complet : le personnage, ses éléments et leurs fichiers, ses souvenirs, ses presets et ses droits.", "Le .cof complet : le personnage, ses éléments et leurs fichiers, sa psyché, ses presets et ses droits.", "Le .cof complet : le personnage, ses éléments et leurs fichiers, ses presets et ses droits.", "Un .cof avec les presets choisis, les éléments qu'ils utilisent, leurs fichiers, les souvenirs et les droits du personnage.", "Un .cof avec les presets choisis, les éléments qu'ils utilisent, leurs fichiers, la psyché et les droits du personnage.", "Un .cof avec les presets choisis, les éléments qu'ils utilisent, leurs fichiers et les droits du personnage."];
      const out = []; for (const l of ["en", "de", "es", "zh", "ja"]) for (const k of K) if (!(I18N[l] || {})[k]) out.push(l + ": " + k); return out; });
    check(!miss.length, "W2: the new sentences in five other languages " + JSON.stringify(miss));
    await p.context().close();
  }

  check(!errors.length, "no page error " + errors.slice(0, 3).join(" | "));
  await browser.close(); server.close();
  console.log(`${nOk} ok, ${nFail} failed`); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
