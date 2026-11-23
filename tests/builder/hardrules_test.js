#!/usr/bin/env node
/* Builder (COF 1.2.3) — the two hard rules, review of 18 Nov. 2026 (r31). Playwright, Chromium, no network.
   Usage: node tests/builder/hardrules_test.js [repo-root] [work-dir]. Exit code 1 on any failure.
   Fixtures: the folders of tests/fixtures/hardrules/ (zipped as they are into the work dir — never `cof pack`, which writes into
   the folder it is given), from the runtime reproduction of the review on the r29 pages (rev29-R).
   R4 (pair) f01, a named franchise with `original: true`: « Construire » shows the ⚠ licence line saying the character « ne pourra
      être ni joué ni exporté »; the player refuses the built file (the sentence is true); « Ouvrir dans le player » refuses.
   R5 f05 (posture photo marked nude, no face, no age) and the same with a `hair` variant marked nude: step 7 has the error
      « preset « Mineur », sans âge déclaré … élément nu ou intime » (lot 1 of 1.2.3.1; « élément nu … sans âge connu » before), « Construire » and the « part » exports refused (cof validate says the same of the file);
      the preset given an adult age: no such error, the built file validates.
   R7 f12 (`age_override: {"value": "16"}`) and a face whose age has an unknown unit (`{"value": 16, "unit": "ans"}`): each said
      under « À relire » (« âge illisible ignoré (« … ») : indiquez-le. »), never loaded as 0; « Adulte, sans âge précis » refused
      on that preset / variant until an age is typed; then allowed; nothing private written to the file.
   R8 f07 (`"fictional": "false"` with a consent): loaded as a real person (never fictional), step 7 refuses with « « Fictif ? »
      illisible … » until « Fictif ? » is answered; `subject_is_real_person: true` with `fictional` absent loads as real, no line.
   M4b (found by hand on r30) a text file without extension added as an appearance image: refused at once with « Ce fichier n'est
      pas une image. » and its name, nothing added; a real PNG without extension: still accepted (typed by its bytes); a .heic
      whose bytes are not an image: accepted (its extension says image), then « Construire » says in French, naming the file,
      that it cannot be read — never the browser's raw English.
   R10 the builder's export gate (planHardRules: PNG, SOUL, open in the player) decides a real person's consent with COFSELECT's
      personUse, as the player and cof-cli: `granted: "bientôt"`, `expires: "2026-02-30"`, `age_of_subject_at_consent: "16"` refuse;
      `expires: "2027-06"` (a partial date, valid) does not; a valid consent does not. */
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
    const page = await ctx.newPage(); page.on("pageerror", e => errors.push(e.message)); page.__dialogs = []; page.on("dialog", d => { page.__dialogs.push(d.message()); d.accept().catch(() => {}); });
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
      check(c.err.some(m => /preset « Mineur », sans âge déclaré : il applique ou propose un élément nu ou intime \((posture\.ph|appearance\.h1)\)/.test(m)) && c.part === false, `R5 ${what}: step 7 error « preset « Mineur », sans âge déclaré : il applique ou propose un élément nu ou intime … » (lot 1 of 1.2.3.1: no « unknown age » wording), the « part » export refused (${JSON.stringify(c.err)})`);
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
        const L = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => I18N[l]["preset « Mineur », sans âge déclaré : il applique ou propose un élément nu ou intime ({e}) — rien de nu ni d'intime pour un mineur. Pour un adulte, choisissez « Adulte » ou indiquez son âge (18 ans ou plus)."] || ""));
        check(L.length === 5 && L.every(x => x && x.includes("{e}")) && new Set(L).size === 5, "R5: the step-7 line in six languages: " + L.join(" | "));
      }
      await ctx.close();
    }
  }

  /* ==== R7: an unreadable age at load ==== */
  {
    const ctx = await ctxOf(); const p = await open(ctx, FX("f12-age-override-value-string-16"));
    const lines = () => p.evaluate(() => runChecks().filter(i => i.code === "age-unreadable").map(i => i.sev + "|" + i.msg));
    let L = await lines();
    check(L.length === 1 && L[0] === 'major|Preset default : âge illisible ignoré (« 16 ») : indiquez-le.'   /* r32 T2: the value, not the JSON object */, "R7 f12: the unreadable age said under « À relire » (" + JSON.stringify(L) + ")");
    check(await p.evaluate(() => S.presets.default.age_override === undefined), "R7 f12: not loaded (unknown age), never 0");
    await p.evaluate(() => go("presets")); await p.waitForTimeout(300);
    const tick = async key => { p.__dialogs.length = 0; await p.evaluate(k => { const b = document.querySelector(`[data-ageseg="${k}"] [data-agecls="adult"]`); if (!b.disabled) b.click();   /* lot 1 of 1.2.3.1: the control « Adulte » holds the old box's declaration */ }, key); await p.waitForTimeout(400); return p.__dialogs.slice(); };
    let dg = await tick("p:default");
    check(dg.length === 1 && /« Adulte » refusé : l'âge écrit dans le fichier est illisible \(« 16 »\)/   /* r32 T2; review of lot 1, M3: the control's own word */.test(dg[0]) && await p.evaluate(() => !S.presets.default._ageless && S.presets.default.age_override === undefined), "R7 f12: « Adulte, sans âge précis » refused with the reason (" + dg.join() + ")");
    await p.evaluate(() => { S.presets.default.age_override = 25; renderPresets(); }); await p.waitForTimeout(200);
    L = await lines();
    check(!L.length, "R7 f12: an age typed — the line goes");
    await p.evaluate(() => { delete S.presets.default.age_override; renderPresets(); }); await p.waitForTimeout(200);
    await p.evaluate(() => { S.presets.default.age_override = 30; renderPresets(); }); await p.waitForTimeout(200);
    dg = await tick("p:default");
    check(!dg.some(x => /refusé/.test(x)) && await p.evaluate(() => presetAgeState("default").cls === "adult" && presetAgeState("default").lock === "age" && S.presets.default.age_override === 30), "R7 f12: with an age given, no refusal — the typed age decides (« Adulte », locked; lot 1 of 1.2.3.1) (" + dg.join() + ")");
    await ctx.close();
    // a variant whose unit is unknown: never rewritten as 0 years
    const dir = path.join(WORK, "f01-unit"); fs.rmSync(dir, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, "tests", "fixtures", "hardrules", "f01-franchise-original-true"), dir, { recursive: true });
    { const mp = path.join(dir, "manifest.json"), m = JSON.parse(fs.readFileSync(mp, "utf8")); m.elements.appearance.variants.f1.age = { value: 16, unit: "ans" }; m.tags.ip = { original: true, franchise: null, based_on: null }; fs.writeFileSync(mp, JSON.stringify(m, null, 1)); }
    const unit = path.join(WORK, "f01-unit.cof"); { const r = spawnSync("python3", ["-c", ZIP, dir, unit], { encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr); }
    const ctx2 = await ctxOf(); const q = await open(ctx2, unit);
    const v = await q.evaluate(() => ({ age: variants("appearance").f1.age, L: runChecks().filter(i => i.code === "age-unreadable").map(i => i.msg) }));
    check(v.age === undefined && v.L.length === 1 && v.L[0] === 'appearance.f1 : âge illisible ignoré (« 16 ans ») : indiquez-le.'   /* r32 T2: the value and its unit */, "R7 unknown unit: not loaded as 0, said (" + JSON.stringify(v) + ")");
    await q.evaluate(() => go("elements")); await q.waitForTimeout(300);
    const dg2 = await q.evaluate(async () => { const cb = document.querySelector('[data-ageless="v:appearance:f1"]'); if (!cb) return "no box"; return "box"; });
    if (dg2 === "box") {
      q.__dialogs.length = 0; await q.evaluate(() => { const cb = document.querySelector('[data-ageless="v:appearance:f1"]'); cb.checked = true; cb.dispatchEvent(new Event("change", { bubbles: true })); }); await q.waitForTimeout(400);
      check(q.__dialogs.length === 1 && /illisible/.test(q.__dialogs[0]) && await q.evaluate(() => !variants("appearance").f1._ageless), "R7 unknown unit: « Adulte, sans âge précis » refused on the variant (" + q.__dialogs.join() + ")");
    } else {
      const r = await q.evaluate(() => { const cb = document.createElement("input"); cb.type = "checkbox"; cb.dataset.ageless = "v:appearance:f1"; document.body.appendChild(cb); cb.checked = true; cb.dispatchEvent(new Event("change", { bubbles: true })); cb.remove(); return !variants("appearance").f1._ageless; });
      check(r && q.__dialogs.some(x => /illisible/.test(x)), "R7 unknown unit: « Adulte, sans âge précis » refused on the variant (" + q.__dialogs.join() + ")");
    }
    // the rebuilt file: the face without age (never 0), nothing private
    await q.evaluate(() => { S.presets.default.age_override = 30; });
    const man = await q.evaluate(() => JSON.stringify(assemble ? assemble() : null));
    const LL = await q.evaluate(() => ["âge illisible ignoré (« {v} ») : indiquez-le.", "l'âge écrit dans le fichier est illisible (« {v} »)"].map(k => ["en", "de", "es", "zh", "ja"].map(l => I18N[l][k] || "")));
    check(LL.every(r => r.length === 5 && r.every(x => x.includes("{v}")) && new Set(r).size === 5), "R7: the two new texts in six languages: " + LL.map(r => r.join(" | ")).join(" ;; "));
    check(man !== "null" && !/_ageUnreadable/.test(man) && !/"value":0\b/.test(man), "R7: the manifest written has no private field and no age 0");
    await ctx2.close();
  }

  /* ==== R8: a `fictional` that is not a boolean ==== */
  {
    const ctx = await ctxOf(); const p = await open(ctx, FX("f07-fictional-string-false-with-consent"));
    const st = () => p.evaluate(() => { const I = S.identities[S.defaultIdentity]; return { fic: I.fictional, err: runChecks().filter(i => i.code === "fictional-unreadable").map(i => i.sev + "|" + i.msg) }; });
    let r = await st();
    check(r.fic === false && r.err.length === 1 && r.err[0] === 'error|Test Fictional String : « Fictif ? » illisible dans le fichier (« "false" ») : lu comme une personne réelle. Choisissez la réponse à l\'étape Personnage.', "R8 f07: loaded as a real person, step 7 refuses (" + JSON.stringify(r) + ")");
    await p.evaluate(() => go("identity")); await p.waitForTimeout(300);
    const sel = await p.$('[data-i="fictional"]');
    if (sel) { await sel.selectOption("false"); await p.waitForTimeout(200); } else await p.evaluate(() => { delete S.identities[S.defaultIdentity]._fictionalUnreadable; });
    r = await st();
    check(!!sel && r.fic === false && !r.err.length, "R8 f07: « Fictif ? » answered (Non) — the line goes");
    const LL = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => I18N[l]["« Fictif ? » illisible dans le fichier (« {v} ») : lu comme une personne réelle. Choisissez la réponse à l'étape Personnage."] || ""));
    check(LL.every(x => x.includes("{v}")) && new Set(LL).size === 5, "R8: the line in six languages: " + LL.join(" | "));
    await ctx.close();
    const dir = path.join(WORK, "fic-absent-real"); fs.rmSync(dir, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, "tests", "fixtures", "hardrules", "f07c-control-fictional-false-bool-expired-consent"), dir, { recursive: true });
    { const mp = path.join(dir, "manifest.json"), m = JSON.parse(fs.readFileSync(mp, "utf8")); const I = m.identities[m.default_identity]; delete I.fictional; delete I.consent.expires; fs.writeFileSync(mp, JSON.stringify(m, null, 1)); }
    const f2 = path.join(WORK, "fic-absent-real.cof"); { const z = spawnSync("python3", ["-c", ZIP, dir, f2], { encoding: "utf8" }); if (z.status !== 0) throw new Error(z.stderr); }
    const ctx2 = await ctxOf(); const q = await open(ctx2, f2);
    const r2 = await q.evaluate(() => { const I = S.identities[S.defaultIdentity]; return { fic: I.fictional, err: runChecks().filter(i => i.code === "fictional-unreadable").length }; });
    check(r2.fic === false && r2.err === 0, "R8: subject_is_real_person with `fictional` absent — loaded as real, no question (" + JSON.stringify(r2) + ")");
    await ctx2.close();
  }

  /* ==== M4b: a non-image added as an image ==== */
  {
    const ctx = await ctxOf(); const p = await open(ctx, FX("f04b-control-adult-30-allow-sexual"));
    const png = fs.readFileSync(path.join(ROOT, "tests", "fixtures", "hardrules", "f01-franchise-original-true", "elements", "appearance", "f1", "face.png")).toString("base64");
    const r = await p.evaluate(async (b64) => { const s_ = atob(b64), u = new Uint8Array(s_.length); for (let i = 0; i < s_.length; i++) u[i] = s_.charCodeAt(i);
      const vid = addVariant("appearance", { kind: "face", label: "f", age: 30, age_basis: "apparent" }), v = variants("appearance")[vid]; S.presets.default.slots.appearance = [vid];
      const n0 = S.assets.length, out = {};
      const add = async (f) => { const before = S.assets.length; await onFiles("appearance", vid, v, "image", [f]); return S.assets.length > before ? S.assets[S.assets.length - 1] : null; };
      const t = await add(new File(["just some notes, not a picture\n"], "notes", { type: "" })); out.text = t ? [t.path, t.mediaType] : null;
      const pn = await add(new File([u], "photo", { type: "" })); out.png = pn ? [pn.path.split("/").pop(), pn.mediaType] : null;
      const he = await add(new File(["not an image either"], "pic.heic", { type: "" })); out.heic = he ? he.path.split("/").pop() : null;
      out.added = S.assets.length - n0; return out; }, png);
    check(r.text === null && p.__dialogs.some(x => /^Ce fichier n'est pas une image\. — « notes »$/.test(x)), "M4b: a text file without extension is refused at add, said with its name (" + JSON.stringify(r) + " " + JSON.stringify(p.__dialogs) + ")");
    check(r.png && r.png[1] === "image/png" && /\.png$/.test(r.png[0]), "M4b: a real PNG without extension is still accepted, typed by its bytes");
    check(!!r.heic, "M4b: a .heic (image extension) is accepted at add");
    p.__dialogs.length = 0;
    /* r33 R1: the image is now found by the checks BEFORE the build (step 7 error, the build refused in a window naming it); an in-page
       confirmation, if one came, is answered as before */
    await p.evaluate(() => go("build")); await p.click("#btnBuild");
    for (let i = 0; i < 80 && !p.__dialogs.some(x => /ne peut pas être lue/.test(x)); i++) { await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns .primary"); if (b) b.click(); }); await p.waitForTimeout(250); }
    check(p.__dialogs.some(x => /Corrigez d'abord les erreurs de structure \(étape 7\) : L'image « pic\.heic » ne peut pas être lue/.test(x)), "M4b (r33 R1): the .heic that cannot be decoded is refused by the checks before the build, in a window naming it (" + JSON.stringify(p.__dialogs).slice(0, 300) + ")");
    await p.waitForFunction(() => /échec|ne peut pas être lue/.test(document.querySelector("#buildLog").textContent) || [...document.querySelectorAll(".busy,.toast")].some(x => /ne peut pas être lue/.test(x.textContent)), null, { timeout: 30000 }).catch(() => {});
    const log = await p.evaluate(() => document.querySelector("#buildLog").textContent);
    const all = log + " " + p.__dialogs.join(" ");
    check(/L'image « pic\.heic » ne peut pas être lue/.test(all) && !/could not be decoded/.test(all), "M4b: the build that cannot decode the .heic says so in French, naming the file (" + all.slice(0, 300) + ")");
    const LL = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => I18N[l]["L'image « {f} » ne peut pas être lue (fichier abîmé ou format que ce navigateur ne décode pas) : remplacez-la, retirez-la, ou choisissez « conserver » pour la taille et le format des images."] || ""));
    check(LL.every(x => x.includes("{f}")) && new Set(LL).size === 5, "M4b: the build sentence in six languages");
    await ctx.close();
  }

  /* ==== R10: one consent decision for the builder's exports ====
     The gate is fed the assembled manifest: the consent is put in it directly (the form's date fields normalise what a person
     types, so the divergent values can only come from a file — which the form does not carry yet, see the report). */
  {
    const ctx = await ctxOf(); const p = await open(ctx, FX("f02-real-person-memory-image-no-who"));
    const got = await p.evaluate(async () => {
      const base = (await assemble(null)).manifest, keep = assemble, out = {};
      const C = { subject_is_real_person: true, scope: ["conversational-persona"], granted: "2026-01-01", proof: [{ type: "other" }] };
      const cases = { asis: {}, bientot: { granted: "bientôt" }, feb30: { expires: "2026-02-30" }, age16: { age_of_subject_at_consent: "16" }, partial: { expires: "2027-06" } };
      try {
        for (const [k, e] of Object.entries(cases)) {
          const m = JSON.parse(JSON.stringify(base)); m.identities[m.default_identity].consent = Object.assign({}, C, e);
          assemble = async () => ({ manifest: m });
          out[k] = (await planHardRules(false)).filter(x => x.rule === 2).map(x => x.msg).join(" | ");
        }
      } finally { assemble = keep; }
      return out; });
    check(got.asis === "" && got.partial === "", "R10: a valid consent, and a partial `expires` (2027-06) — no refusal (" + JSON.stringify([got.asis, got.partial]) + ")");
    check(/date d'accord manquante/.test(got.bientot), "R10: `granted: \"bientôt\"` — refused, « date d'accord manquante » (" + got.bientot + ")");
    check(/consentement expiré/.test(got.feb30), "R10: `expires: \"2026-02-30\"` (not a date) — refused as expired (" + got.feb30 + ")");
    check(/consentement donné avant 18 ans/.test(got.age16), "R10: `age_of_subject_at_consent: \"16\"` — refused (" + got.age16 + ")");
    await ctx.close();
  }

  check(!errors.length, "no page errors " + JSON.stringify(errors));
  await browser.close(); server.close();
  if (!ok) { console.log("FAILED"); process.exit(1); }
  console.log("builder hard rules: all checks passed");
})().catch(e => { console.error(e); process.exit(1); });
