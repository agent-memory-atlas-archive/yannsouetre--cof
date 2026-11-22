#!/usr/bin/env node
/* P16 + P17 in the builder (lot 1, integration): the builder's Checks give the verdict of `cof validate` on a face without an age.
   SPEC § 2.2: the age is required on every `face`, `body`, `character-sheet`, `reference-set` of a human-shaped character
   (human, humanoid, anthropomorphic-animal), in a preset or not. cof-cli (P16, commit ab1782b) refuses a backstage one; the builder
   checked only the presets. P17: a picture filed in a `description` variant (exempt from the age rule) is a warning, never an error.
   Parity: tests/builder/make_face_age.py writes the cases of cli/tests/test_p16_p17_face_age.py as .cof files with the lines
   `cof validate` gives about the variant; for each, the builder must give an error exactly when the CLI does (said once: the
   per-preset error for a face in a preset, the backstage one otherwise) and a « minor » line exactly when the CLI warns (P17).
   Then: Construire refused on a backstage face without an age; an age typed → no error; the new sentences in the six languages.
   Usage: node tests/builder/face_age_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-faceage-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd, env: Object.assign({}, process.env, { PYTHONPATH: path.join(ROOT, "cli") }) });
const gen = py([path.join(ROOT, "tests", "builder", "make_face_age.py"), path.join(WORK, "cases")], path.join(ROOT, "cli"));
if (gen.status !== 0) { console.log("FAIL make_face_age.py: " + gen.stderr.slice(-800)); process.exit(1); }
const CASES = JSON.parse(gen.stdout);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const BACKSTAGE_FR = /appearance\.zz \(([a-z-]+), en coulisses\) : doit déclarer un âge représenté \(base « apparent » si inconnu\) — requis sur chaque visage, corps, planche ou série de référence d'un personnage de forme humaine, dans un preset ou non\./;
const DESC_FR = /appearance\.zz \(description\) : 1 image — une description est du texte, exemptée de la règle d'âge : une image du personnage se range dans une déclinaison visage, corps, planche ou série de référence, qui porte un âge \(les lecteurs traitent celle-ci comme d'âge inconnu\)\./;

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const open = async (file) => { const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await p.goto(BASE + "builder/?nowelcome&lang=fr"); await p.waitForFunction(() => typeof S === "object" && typeof runChecks === "function", null, { timeout: 30000 });
    await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(800); return p; };
  const issues = p => p.evaluate(() => runChecks().map(i => ({ sev: i.sev, msg: i.msg })));

  for (const c of CASES) {
    const p = await open(c.file); const is = await issues(p);
    const zz = is.filter(i => /appearance\.zz\b/.test(i.msg));
    const errs = zz.filter(i => i.sev === "error"), minor = zz.filter(i => i.sev !== "error" && /\(description\)/.test(i.msg));
    const cliErr = c.cli_errors.length > 0, cliWarn = c.cli_warnings.length > 0;
    const said = errs.map(i => i.msg).join(" | ");
    check(errs.length === (cliErr ? 1 : 0), `${c.name}: cof validate ${cliErr ? "refuses (" + c.cli_errors[0].slice(0, 70) + "…)" : "accepts"} — the builder gives ${errs.length} error(s) on appearance.zz${said ? " (" + said.slice(0, 160) + ")" : ""}`);
    if (cliErr) {
      const backstage = /backstage/.test(c.cli_errors[0]);
      check(backstage ? BACKSTAGE_FR.test(errs[0].msg) && errs[0].msg.match(BACKSTAGE_FR)[1] === c.cli_errors[0].match(/\(([a-z-]+), backstage\)/)[1] : /^Preset \S+ : appearance\.zz \(face\) doit déclarer un âge représenté/.test(errs[0].msg),
        `${c.name}: ${backstage ? "the backstage sentence, with the variant's kind" : "the per-preset sentence (said once, as cof validate)"}`);
    }
    check(minor.length === (cliWarn ? 1 : 0) && (!cliWarn || DESC_FR.test(minor[0].msg)), `${c.name}: cof validate ${cliWarn ? "warns (P17)" : "does not warn"} — the builder: ${minor.length ? "« " + minor[0].sev + " » " + minor[0].msg.slice(0, 120) : "no line"}`);
    if (cliWarn) check(minor[0].sev === "minor", `${c.name}: a warning (« minor »), never an error — the specification does not forbid it`);
    await p.close();
  }

  // Construire is refused on a backstage face without an age; once an age is typed, the error is gone
  { const p = await open(CASES.find(c => c.name === "face-backstage").file);
    await p.evaluate(() => { window.__dl.length = 0; }); await p.evaluate(() => go("build")); await p.waitForTimeout(300);
    await p.click("#btnBuild"); await p.waitForTimeout(1500);
    const built = await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"));
    const conf = await p.$("#dlg.on .dbtns .primary"); if (conf) { await conf.click(); await p.waitForTimeout(1500); }
    const built2 = await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"));
    check(!built && !built2, "Construire: nothing written while the backstage face has no age");
    await p.evaluate(() => { S.elements.appearance.variants.zz.age = 30; });
    const after = (await issues(p)).filter(i => i.sev === "error" && /appearance\.zz\b/.test(i.msg));
    check(after.length === 0, "an age given to the backstage face (30): no error left on it");
    await p.close(); }

  // the two sentences exist in the six languages (fr is the key)
  { const p = await open(CASES[0].file);
    const tr = await p.evaluate(() => ["doit déclarer un âge représenté (base « apparent » si inconnu) — requis sur chaque visage, corps, planche ou série de référence d'un personnage de forme humaine, dans un preset ou non.",
      "{n} image(s) — une description est du texte, exemptée de la règle d'âge : une image du personnage se range dans une déclinaison visage, corps, planche ou série de référence, qui porte un âge (les lecteurs traitent celle-ci comme d'âge inconnu).", "en coulisses"]
      .map(k => ["en", "de", "es", "zh", "ja"].map(l => (I18N[l] || {})[k] || "")));
    check(tr.every(row => row.every(s => s && !/[àâçéèêëîïôûù]{2}|déclinaison|coulisses/.test(s))), "the new sentences exist in en, de, es, zh, ja " + JSON.stringify(tr.map(r => r[0].slice(0, 50))));
    await p.evaluate(() => setLang("en")); const en = (await issues(p)).find(i => i.sev === "error" && /appearance\.zz/.test(i.msg));
    check(!!en && /appearance\.zz \(face, backstage\) : must declare a represented age/.test(en.msg) && !/coulisses|doit/.test(en.msg), "in English: " + (en ? en.msg.slice(0, 160) : "no error"));
    await p.close(); }

  check(errors.length === 0, "no page error" + (errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
