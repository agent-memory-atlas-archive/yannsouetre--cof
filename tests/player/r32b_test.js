#!/usr/bin/env node
/* COF 1.2.3 player — r32-B. Playwright, Chromium, no network.
 *
 *   node tests/player/r32b_test.js [repo-root] [work-dir]
 *
 *   N10  « Exemple : Clara Mercier » on a page opened from a folder (file://): plain words (six languages), never the raw
 *        « Ouverture impossible : Failed to fetch »; served over http the example still opens.
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { chromium } = require("playwright");

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-r32b-")));
fs.mkdirSync(WORK, { recursive: true });
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
let good = true; const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); good = good && !!c; };

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".cof": "application/vnd.cof.character+zip", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(d); });
});
const WANT = {
  fr: "Ouverte depuis un dossier (file://), la page ne peut pas charger l'exemple Clara : ouvrez un fichier .cof avec « Ouvrir un .cof ».",
  en: "Opened from a folder (file://), the page cannot load the Clara example: open a .cof file with « Open a .cof »."
};

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (url, lang) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-FR" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(l => { try { sessionStorage.setItem("cof-player-demo", "1"); if (l) localStorage.setItem("cof-lang", l); } catch (e) { } }, lang || "fr");
    const page = await ctx.newPage(); page.dialogs = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", d => { page.dialogs.push(d.message()); d.dismiss().catch(() => { }); });
    await page.goto(url); await page.waitForTimeout(500); page.ctx = ctx; return page;
  };
  const shut = async p => { await p.close(); await p.ctx.close(); };
  const FILE = "file://" + path.join(ROOT, "player", "index.html");

  for (const lang of ["fr", "en"]) {
    const p = await newPage(FILE, lang);
    const has = !!(await p.$("#landExample"));
    if (has) { await p.click("#landExample"); await p.waitForTimeout(800); }
    check(has && p.dialogs.length === 1 && p.dialogs[0] === WANT[lang] && !/Failed to fetch/.test(p.dialogs.join(" ")), `N10 (${lang}): « Exemple » from a folder → « ${WANT[lang]} » ` + JSON.stringify(p.dialogs));
    await shut(p);
  }
  { const p = await newPage(FILE, "fr");
    const tr = await p.evaluate(() => ["fr", "en", "de", "es", "ja", "zh"].map(l => { const k = (typeof I18N === "object" && I18N[l]) ? I18N[l].exampleFile : null; return k || ""; }));
    check(tr.every(x => x.length > 20 && /file:\/\//.test(x)) && new Set(tr).size === 6, "N10: the sentence in six languages " + JSON.stringify(tr));
    await shut(p); }
  /* served over http: the example still opens */
  { const p = await newPage(URL_, "fr");
    await p.click("#landExample"); await p.waitForTimeout(2500);
    const name = await p.evaluate(() => document.body.innerText.includes("Clara"));
    check(!p.dialogs.length && name && !(await p.$("#landExample")), "N10: over http « Exemple » still opens Clara " + JSON.stringify(p.dialogs));
    await shut(p); }

  check(!errors.length, "no page error " + JSON.stringify(errors.slice(0, 5)));
  await browser.close(); server.close();
  process.exit(good ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
