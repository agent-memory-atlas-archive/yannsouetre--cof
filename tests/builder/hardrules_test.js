#!/usr/bin/env node
/* Builder (COF 1.2.3) — the two hard rules, review of 18 Nov. 2026 (r31). Playwright, Chromium, no network.
   Usage: node tests/builder/hardrules_test.js [repo-root] [work-dir]. Exit code 1 on any failure.
   Fixtures: the folders of tests/fixtures/hardrules/ (zipped as they are into the work dir — never `cof pack`, which writes into
   the folder it is given), from the runtime reproduction of the review on the r29 pages (rev29-R).
   R4 (pair) f01, a named franchise with `original: true`: « Construire » shows the ⚠ licence line saying the character « ne pourra
      être ni joué ni exporté »; the player refuses the built file (the sentence is true); « Ouvrir dans le player » refuses.
   R5 f05 (posture photo marked nude, no face, no age) and the same with a `hair` variant marked nude: step 7 has the error
      « élément nu … sans âge connu », « Construire » and the « part » exports refused (cof validate says the same of the file);
      the preset given an adult age: no such error, the built file validates. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-builder-hardrules-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args) => spawnSync("python3", ["-m", "cof_cli.cli", ...args], { encoding: "utf8", cwd: path.join(ROOT, "cli") });
const ZIP = `
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), "application/vnd.cof.character+zip", compress_type=zipfile.ZIP_STORED)
    for d, _, fs in sorted(os.walk(src)):
        for f in sorted(fs):
            rel = os.path.relpath(os.path.join(d, f), src).replace(os.sep, "/")
            if rel != "mimetype":
                z.write(os.path.join(d, f), rel, compress_type=zipfile.ZIP_DEFLATED)
`;
const FX = name => {
  const out = path.join(WORK, name + ".cof");
  if (!fs.existsSync(out)) { const r = spawnSync("python3", ["-c", ZIP, path.join(ROOT, "tests", "fixtures", "hardrules", name), out], { encoding: "utf8" }); if (r.status !== 0) throw new Error(name + ": " + r.stdout + r.stderr); }
  return out;
};
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const ctxOf = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem("cof-lang", "fr"); localStorage.setItem("cof-mode", "advanced"); sessionStorage.setItem("cof-player-demo", "1"); } catch (e) {} });
    return ctx;
  };
  const open = async (ctx, file) => {
    const page = await ctx.newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
    await page.goto(BASE + "/builder/?nowelcome"); await page.waitForTimeout(500);
    await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(800);
    await page.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); }); return page;
  };
  const dlg = p => p.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { body: d.querySelector(".dbody").innerText, btns: [...d.querySelectorAll(".dbtns button")].map(b => b.textContent) } : null; });

  /* ==== R4, the pair: the builder says « ne pourra être ni joué » → the player refuses ==== */
  {
    const ctx = await ctxOf(); const p = await open(ctx, FX("f01-franchise-original-true"));
    await p.evaluate(() => go("build"));
    // « Construire » (the path a page opened from a folder takes for « Ouvrir dans le player » too): the ⚠ line, then the file
    await p.click("#btnBuild"); await p.waitForSelector("#dlg.on .dbtns", { timeout: 20000 });
    const d = await dlg(p);
    check(d && /Zorbland Chronicles/.test(d.body) && /ne pourra être ni joué ni exporté/.test(d.body), "R4 builder « Construire »: the ⚠ licence line names the work and says the character « ne pourra être ni joué ni exporté »");
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.click("#dlg.on .dbtns .primary")]);
    const built = path.join(WORK, "f01-built.cof"); await dl.saveAs(built);
    const pl = await ctx.newPage(); pl.on("pageerror", e => errors.push("player: " + e.message));
    await pl.goto(BASE + "/player/"); await pl.setInputFiles("#fileOpen", built);
    await pl.waitForFunction(() => window.__player && window.__player.P.cof && window.__player.P.gate, null, { timeout: 60000 }); await pl.waitForTimeout(500);
    const g = await pl.evaluate(() => ({ block: window.__player.P.gate.block || "", ip: window.__player.P.cof.manifest.tags.ip }));
    check(/personnage sous droits de tiers \(Zorbland Chronicles\)/.test(g.block), "R4 pair: the player refuses the file the builder built — the builder's sentence is true (" + JSON.stringify(g) + ")");
    await pl.close();
    // « Ouvrir dans le player » from a served page: refused before anything is built (planHardRules, rule 3) — unchanged
    await p.evaluate(() => { window.open = () => ({ close() {}, postMessage() {} }); });
    await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on .dbtns", { timeout: 20000 });
    const d2 = await dlg(p);
    check(d2 && /Personnage sous licence \(« Zorbland Chronicles »\)/.test(d2.body) && d2.btns.join() === "Fermer", "R4 builder « Ouvrir dans le player » (served page): refused, only « Fermer »");
    await ctx.close();
  }

  /* ==== R5: a nude element in a preset of unknown age ==== */
  {
    const hairDir = path.join(WORK, "f05-hair"); fs.rmSync(hairDir, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, "tests", "fixtures", "hardrules", "f05-posture-photo-nudity-unknown-age"), hairDir, { recursive: true });
    { const mp = path.join(hairDir, "manifest.json"), m = JSON.parse(fs.readFileSync(mp, "utf8")); const v = m.elements.posture.variants.ph; delete m.elements.posture;
      m.elements.appearance = { variants: { h1: { kind: "hair", label: "Cheveux", nudity: true, images: v.images, identity: v.identity } } };
      m.presets.default.slots = { personality: m.presets.default.slots.personality, appearance: ["h1"] }; fs.writeFileSync(mp, JSON.stringify(m, null, 1)); }
    const hair = path.join(WORK, "f05-hair.cof");
    { const r = spawnSync("python3", ["-c", ZIP, hairDir, hair], { encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr); }
    for (const [file, what] of [[FX("f05-posture-photo-nudity-unknown-age"), "posture/photo"], [hair, "hair"]]) {
      const v = py(["validate", file]);
      check(v.status !== 0 && /no known age/.test(v.stdout + v.stderr), `R5 ${what}: cof validate refuses the file (« no known age »)`);
      const ctx = await ctxOf(); const p = await open(ctx, file);
      const c = await p.evaluate(() => { const is = runChecks(); return { err: is.filter(i => i.sev === "error").map(i => i.msg), part: partChecksOk() }; });
      check(c.err.some(m => /élément nu ou intime \((posture\.ph|appearance\.h1)\) sans âge connu/.test(m)) && c.part === false, `R5 ${what}: step 7 error « élément nu ou intime … sans âge connu », the « part » export refused (${JSON.stringify(c.err)})`);
      let got = false; p.on("download", () => { got = true; });
      await p.evaluate(() => go("build")); await p.click("#btnBuild"); await p.waitForTimeout(1500);
      check(!got && await p.evaluate(() => !document.querySelector("#dlg.on [data-wcontains]")), `R5 ${what}: « Construire » refused, nothing written`);
      // a declared adult age: no such error, the file is built and validates
      await p.evaluate(() => { S.presets.default.age_override = 25; S.presets.default._ageBasis = "declared"; });
      const c2 = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
      check(!c2.length, `R5 ${what}: with a declared age of 25, no error (${JSON.stringify(c2)})`);
      await p.evaluate(() => go("build")); await p.click("#btnBuild"); await p.waitForSelector("#dlg.on .dbtns", { timeout: 20000 });
      const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.click("#dlg.on .dbtns .primary")]);
      const out = path.join(WORK, "f05-built-" + what.replace("/", "-") + ".cof"); await dl.saveAs(out);
      const v2 = py(["validate", out]);
      check(v2.status === 0, `R5 ${what}: the built file (age 25) validates with cof validate` + (v2.status ? " — " + v2.stdout.slice(-600) : ""));
      if (what === "hair") {
        const L = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => I18N[l]["applique ou propose un élément nu ou intime ({e}) sans âge connu : indiquez l'âge d'une représentation du corps ou l'âge du preset (18 ans ou plus)."] || ""));
        check(L.length === 5 && L.every(x => x && x.includes("{e}")) && new Set(L).size === 5, "R5: the step-7 line in six languages: " + L.join(" | "));
      }
      await ctx.close();
    }
  }

  check(!errors.length, "no page errors " + JSON.stringify(errors));
  await browser.close(); server.close();
  if (!ok) { console.log("FAILED"); process.exit(1); }
  console.log("builder hard rules: all checks passed");
})().catch(e => { console.error(e); process.exit(1); });
