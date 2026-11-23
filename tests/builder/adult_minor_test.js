#!/usr/bin/env node
/* Builder — every preset is « Adulte » or « Mineur » (lot 1 of 1.2.3.1, owner's decisions of 22 Nov. 2026, 22:10 and 22:28; hard rule 1).
   No change of the format: « Adulte » without an age = « Adulte, sans âge précis » (age_override 18, declared, ageless_adult);
   « Mineur » without an age = nothing written (a preset without a declared adult age is a minor's everywhere).
   1. Advanced mode, step Presets: the control « Adulte | Mineur » (radio group, equal widths, keyboard) on the row under « Hérite de |
      Style attendu »; « Adulte » by default on a new preset (untouched mark), « Mineur » with its line, a typed age decides and locks,
      emptied the author chooses; « + Ajouter un preset » shows its parent's state « hérité de … », no parent → the default; « Mineur » on a
      child of an adult preset asks for an age; the lowest age wins (an image under 18 → « Mineur », locked); a text that suggests a minor
      keeps the default away and the minor-signal question guards « Adulte ».
   2. Never on a loaded file: a file without an age opens « Mineur » with its line and is written back without an age; an imported card
      without an age stays « Mineur ».
   3. The recall before writing: « Adulte » by default + intimate content (sexual usage, a nude variant) → one sentence per preset in
      « Construire le .cof ? »; none without intimate content; confirming clears the mark. An intimate variant in a « Mineur » preset is an
      error; a typed age under 18 always wins.
   4. Each state built, validated with this CLI and with the released 1.2.2 CLI (COF_REL_CLI or ../cof-psyche/cli; skipped with a line when
      absent), reopened in the same state.
   5. Guided mode: the shape first (« humain » / « non humain », then « Quelle forme a-t-il ? »), then ONE card « Adulte ou mineur ? »;
      « Adulte » by default and kept as the default by « Valider »; the second line only for a shape that is not human; locks; human and
      non-human write the same age data; editing the shape keeps the age and the reverse; the minor-signal question → « Mineur »; every
      exit leaves « Adulte » or « Mineur ».
   6. Mode simple: the control instead of the box (default « Adulte » on a new character's photos, a typed age decides, « Mineur » asks
      for the photos' age at the build); a non-human character's help line.
   7. Creation paths: new builder, « + Ajouter un preset », card import, random draw (D4 kept), « Importer un personnage » (merge).
   8. The player is unchanged: a « Mineur, sans âge » file and an « Adulte, sans âge » file, its notes and « Illustrer ».
   Usage: node tests/builder/adult_minor_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-adultminor-")));
fs.mkdirSync(WORK, { recursive: true });
const REL_CLI = process.env.COF_REL_CLI || path.join(ROOT, "..", "cof-psyche", "cli");
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const AGELESS = JSON.stringify({ value: 18, unit: "years", basis: "declared", ageless_adult: true });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const SENT = n => `« ${n} », preset « Défaut » : déclaré « Adulte » par défaut. Ce preset contient du contenu intime : vérifiez que cette déclaration est juste, elle est sous votre responsabilité.`;
(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async (q, o) => {
    const ctx = await browser.newContext({ viewport: (o && o.vp) || { width: 1400, height: 900 }, locale: (o && o.locale) || "fr-FR" });
    await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    if (o && o.player) await ctx.addInitScript(() => { try { sessionStorage.setItem("cof-player-demo", "1"); } catch (e) { } });
    const page = await ctx.newPage(); page.dialogs = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(BASE + (q === undefined ? "/builder/?nowelcome" : q)); await page.waitForTimeout(700); return page;
  };
  const close = p => p.context().close();
  const openCof = async (page, file) => { await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(1000); };
  const presets = async page => { await page.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("presets"); }); await page.waitForTimeout(250); };
  const seg = (page, pid) => page.evaluate(pid => { const d = document.querySelector(`#presetList .variant[data-pid="${pid}"]`); const g = d && d.querySelector("[data-ageseg]"); if (!g) return null;
    const B = [...g.querySelectorAll("[data-agecls]")]; return { role: g.getAttribute("role"), on: (B.find(b => b.getAttribute("aria-checked") === "true") || {}).dataset?.agecls, dis: B.filter(b => b.disabled).map(b => b.dataset.agecls), w: B.map(b => Math.round(b.getBoundingClientRect().width)),
      lines: [...d.querySelectorAll("[data-agelines] p")].map(p => p.textContent), rowOf: [...d.querySelectorAll(".row")].findIndex(r => r.contains(g)), rowHerite: [...d.querySelectorAll(".row")].findIndex(r => r.querySelector('[data-pk="extends"]')), ageRow: [...d.querySelectorAll(".row")].findIndex(r => r.querySelector('[data-pk="age_override"]')) }; }, pid);
  const click = async (page, pid, cls) => { await page.click(`#presetList .variant[data-pid="${pid}"] [data-ageseg] [data-agecls="${cls}"]`); await page.waitForTimeout(250); };
  const typeAge = async (page, pid, v) => { await page.fill(`#presetList .variant[data-pid="${pid}"] [data-pk="age_override"]`, v); await page.dispatchEvent(`#presetList .variant[data-pid="${pid}"] [data-pk="age_override"]`, "change"); await page.waitForTimeout(250); await page.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns button"); if (b) b.click(); }); };
  const P = (page, pid) => page.evaluate(pid => JSON.parse(JSON.stringify(S.presets[pid] || null)), pid);
  const dlgText = page => page.evaluate(() => { const d = document.querySelector("#dlg.on"); return d ? { h: (d.querySelector("h3") || {}).textContent || "", b: (d.querySelector(".dbody") || {}).textContent || "" } : null; });
  const answer = (page, label) => page.evaluate(l => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => x.textContent.trim() === l) || (l === "primary" ? document.querySelector("#dlg.on .dbtns .primary") : null); if (b) { b.click(); return true; } return false; }, label);
  const build = async (page, out) => {   /* « Construire le .cof ? » confirmed; any intermediate question answered with its primary button */
    await page.evaluate(() => { window.__dl.length = 0; if (MODE !== "advanced") setMode("advanced"); go("build"); document.getElementById("btnBuild").click(); });
    for (let i = 0; i < 120; i++) { const h = await page.evaluate(() => { const d = document.querySelector("#dlg.on"); if (!d) return ""; const b = d.querySelector(".dbtns .primary"); const h3 = (d.querySelector("h3") || {}).textContent || ""; if (b) b.click(); return h3; }); if (h === "Construire le .cof ?") break; await page.waitForTimeout(250); }
    await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 });
    const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64"));
  };
  const manifestOf = f => JSON.parse(py(["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f]).stdout);
  const validate = (f, what) => { let v = py(["-m", "cof_cli.cli", "validate", f]); check(v.status === 0 && /^OK/m.test(v.stdout), what + ": cof validate (this CLI) OK " + (v.stdout.match(/ERROR.*$/m) || [""])[0]);
    if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", f], REL_CLI); check(v.status === 0 && /^OK/m.test(v.stdout), what + ": the released 1.2.2 CLI validates it " + (v.stdout.match(/ERROR.*$/m) || [""])[0]); }
    else console.log("skip " + what + ": the released 1.2.2 CLI is absent (COF_REL_CLI)"); };
  const named = async (page, n) => { await page.evaluate(n => { setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = n; renderIdentities(); }, n); };
  const addFace = (page, age) => page.evaluate(age => { const vid = addVariant("appearance", { kind: "face", label: "Visage" }); const v = variants("appearance")[vid]; if (age !== null) { v.age = age; v.age_basis = "apparent"; } for (const p of Object.values(S.presets)) { p.slots.appearance = [...new Set([vid].concat(p.slots.appearance || []))]; } return vid; }, age);

  /* ---------- 1. advanced mode ---------- */
  let p = await newPage();
  await named(p, "Iris Vale"); await presets(p);
  let s = await seg(p, "default"); let pr = await P(p, "default");
  check(s && s.role === "radiogroup" && s.on === "adult" && s.dis.length === 0 && pr.age_override === 18 && pr._ageless === true && pr._ageNew === true, "a new preset: « Adulte » by default (ageless adult, untouched mark) " + JSON.stringify({ s, pr }));
  check(s.rowHerite === 0 && s.ageRow === 1 && s.rowOf === 1, "rows: « Hérite de | Style attendu », then « Âge dans ce preset | Adulte / Mineur » " + JSON.stringify([s.rowHerite, s.ageRow, s.rowOf]));
  check(s.w[0] === s.w[1] && s.w[0] > 40, "the two positions have the same width " + JSON.stringify(s.w));
  check(s.lines.includes("Choix par défaut : vérifiez-le.") && !(await p.$('#presetList [data-ageless^="p:"]')), "its line « Choix par défaut : vérifiez-le. »; the box « Adulte, sans âge précis » left this step");
  check(await p.$eval('#presetList .variant[data-pid="default"] [data-ageseg]', g => /le fichier dit 18 ans au moins/.test(g.title)), "the box's help text is the control's title");
  await click(p, "default", "minor"); s = await seg(p, "default"); pr = await P(p, "default");
  check(s.on === "minor" && pr.age_override === undefined && !pr._ageless && !pr._ageNew && s.lines.includes("Sans âge dans le fichier : ce preset est traité comme celui d'un mineur."), "« Mineur » chosen: no age written, its line " + JSON.stringify(s.lines));
  check(await p.evaluate(() => presetYoung("default")), "« Mineur, sans âge » is a minor's for the builder (presetYoung)");
  await p.focus('#presetList .variant[data-pid="default"] [data-agecls="minor"]'); await p.keyboard.press("ArrowLeft"); await p.waitForTimeout(250);
  s = await seg(p, "default"); pr = await P(p, "default");
  check(s.on === "adult" && pr._ageless === true && !pr._ageNew && await p.evaluate(() => document.activeElement && document.activeElement.dataset.agecls === "adult"), "keyboard: ← moves and chooses « Adulte » (the author's own: no default mark), focus kept");
  await typeAge(p, "default", "34"); s = await seg(p, "default"); pr = await P(p, "default");
  check(s.on === "adult" && s.dis.join() === "minor" && s.lines.includes("l'âge saisi décide") && pr.age_override === 34 && !pr._ageless, "34 typed: « Adulte », « Mineur » disabled, « l'âge saisi décide » " + JSON.stringify(s));
  await typeAge(p, "default", "12"); s = await seg(p, "default");
  check(s.on === "minor" && s.dis.join() === "adult", "an age under 18 typed: « Mineur », « Adulte » disabled (the typed age wins)");
  await p.evaluate(() => document.querySelector('#presetList .variant[data-pid="default"] [data-agecls="adult"]').click()); await p.waitForTimeout(200);
  check((await P(p, "default")).age_override === 12, "a click on the disabled « Adulte » changes nothing");
  await typeAge(p, "default", ""); s = await seg(p, "default");
  check(s.on === "minor" && s.dis.length === 0, "the age emptied: the author chooses (no age = « Mineur »)");
  await click(p, "default", "adult");
  // « + Ajouter un preset »: the parent's state, « hérité de »
  await p.click("#btnAddPreset"); await p.waitForTimeout(300);
  s = await seg(p, "preset2"); pr = await P(p, "preset2");
  check(s.on === "adult" && s.lines.some(l => /^hérité de « .Défaut. »$/.test(l)) && pr.age_override === undefined, "« + Ajouter un preset »: its parent's state, « hérité de « Défaut » », nothing of its own " + JSON.stringify(s.lines));
  await click(p, "preset2", "minor"); s = await seg(p, "preset2");
  check(s.on === "adult" && s.lines.some(l => /^Pour le rendre « Mineur », saisissez son âge/.test(l)) && await p.evaluate(() => document.activeElement && document.activeElement.dataset.pk === "age_override"), "« Mineur » on a child of an adult preset: it asks for an age (the focus on the field) " + JSON.stringify(s.lines));
  await p.selectOption('#presetList .variant[data-pid="preset2"] [data-pk="extends"]', ""); await p.waitForTimeout(300);
  s = await seg(p, "preset2"); pr = await P(p, "preset2");
  check(s.on === "minor" && pr.age_override === undefined, "a touched preset made a root: no default comes back (« Mineur », no age)");
  await p.click("#btnAddPreset"); await p.waitForTimeout(300);
  await p.selectOption('#presetList .variant[data-pid="preset3"] [data-pk="extends"]', ""); await p.waitForTimeout(300);
  s = await seg(p, "preset3"); pr = await P(p, "preset3");
  check(s.on === "adult" && pr._ageless === true && pr._ageNew === true, "an untouched new preset made a root: « Adulte » by default");
  // the lowest age wins
  await addFace(p, 15); await presets(p);
  s = await seg(p, "preset3");
  check(s.on === "minor" && s.dis.join() === "adult" && s.lines.includes("une image de ce preset montre un mineur : l'âge le plus bas l'emporte") && (await P(p, "preset3")).age_override === undefined, "an image of the preset under 18: « Mineur », locked, the reason in words (no number), the default dropped " + JSON.stringify(s.lines));
  check(!s.lines.join(" ").match(/\b1[0-7]\b/), "the lock's line shows no age");
  await close(p);

  /* minor-signal: the default is not applied, « Adulte » asks */
  p = await newPage(); await p.evaluate(() => { setMode("advanced"); const I = S.identities[S.defaultIdentity] || S.identities[newIdentity()]; I.name = "Mia"; I.summary = "Une lycéenne de seconde, 15 ans."; renderIdentities(); }); await presets(p);
  s = await seg(p, "default"); pr = await P(p, "default");
  check(s.on === "minor" && pr.age_override === undefined && s.lines.some(l => /^Un texte du personnage évoque un mineur \(.+\) : pas de choix « Adulte » par défaut\.$/.test(l)), "a text that suggests a minor: no default, « Mineur » and the line says why " + JSON.stringify(s.lines));
  await p.click('#presetList .variant[data-pid="default"] [data-agecls="adult"]'); await p.waitForTimeout(400);
  let dt = await dlgText(p);
  check(dt && /mineur/i.test(dt.h + dt.b), "« Adulte » then: the minor-signal question (adultQuestion) " + JSON.stringify(dt && dt.h));
  await p.evaluate(() => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => !x.classList.contains("primary")); if (b) b.click(); }); await p.waitForTimeout(300);
  check((await seg(p, "default")).on === "minor" && (await P(p, "default")).age_override === undefined, "the question cancelled: still « Mineur »");
  await close(p);

  /* ---------- 3. recall before writing; hard rule ---------- */
  p = await newPage(); await named(p, "Iris Vale");
  await p.evaluate(() => { S.perms.allowSexualUsage = true; });
  await p.evaluate(() => { confirmWrite("cof"); }); await p.waitForTimeout(500);
  dt = await dlgText(p);
  check(dt && dt.h === "Construire le .cof ?" && dt.b.includes(SENT("Iris Vale")), "« Adulte » by default + sexual usage: « Construire le .cof ? » recalls it (« " + SENT("Iris Vale").slice(0, 70) + "… »)");
  await answer(p, "Annuler"); await p.waitForTimeout(300);
  check((await P(p, "default"))._ageNew === true, "cancelled: the mark stays");
  for (const [kind, h3] of [["player", "Ouvrir dans le player ?"], ["png", "Exporter la carte de personnage (PNG) ?"], ["soul", "Exporter SOUL.md + IDENTITY.md ?"]]) {
    await p.evaluate(k => { confirmWrite(k); }, kind); await p.waitForTimeout(500); dt = await dlgText(p);
    check(dt && dt.h === h3 && dt.b.includes(SENT("Iris Vale")), `« ${h3} » recalls it too`); await answer(p, "Annuler"); await p.waitForTimeout(300); }
  await p.evaluate(() => { S.perms.allowSexualUsage = false; }); await p.evaluate(() => { confirmWrite("cof"); }); await p.waitForTimeout(500); dt = await dlgText(p);
  check(dt && !dt.b.includes(SENT("Iris Vale")) && dt.b.includes("« Iris Vale », preset « Défaut » : déclaré « Adulte » par défaut. En construisant, vous confirmez cette déclaration."), "no intimate content: not the strong sentence, the short one (review of lot 1, P3: every untouched default is recalled)"); await answer(p, "Annuler"); await p.waitForTimeout(300);
  await p.evaluate(() => { const vid = addVariant("appearance", { kind: "body", label: "Nu" }); const v = variants("appearance")[vid]; v.nudity = true; v.age = 30; v.age_basis = "declared"; S.presets.default.slots.appearance = [vid]; S.presets.default.age_override = 18; S.presets.default._ageless = true; S.presets.default._ageNew = true; });
  await p.evaluate(() => { confirmWrite("cof"); }); await p.waitForTimeout(500); dt = await dlgText(p);
  check(dt && dt.b.includes(SENT("Iris Vale")) === false, "a nude variant with its own adult age: the images decide (no default left), no sentence");
  await answer(p, "Annuler"); await p.waitForTimeout(300);
  await p.evaluate(() => { S.perms.allowSexualUsage = true; for (const v of Object.values(S.elements.appearance.variants)) delete v.nudity; S.presets.default.slots.appearance = []; S.presets.default.age_override = 18; S.presets.default._ageless = true; S.presets.default._ageNew = true; });
  await p.evaluate(() => { confirmWrite("cof"); }); await p.waitForTimeout(500);
  await answer(p, "Confirmer et construire"); await p.waitForTimeout(400);
  pr = await P(p, "default");
  check(pr._ageless === true && !pr._ageNew, "confirmed: the author's declaration (the mark cleared, « Adulte » kept)");
  await p.evaluate(() => { confirmWrite("cof"); }); await p.waitForTimeout(500); dt = await dlgText(p);
  check(dt && !dt.b.includes("déclaré « Adulte » par défaut"), "after the confirmation: no sentence any more"); await answer(p, "Annuler"); await p.waitForTimeout(300);
  // hard rule: « Mineur » + intimate variant → error; a typed age under 18 wins
  await presets(p); await click(p, "default", "minor");
  let errs;
  /* « Mineur » without an age + sexual usage (file level, then the preset's override): an error, as under 18, and the build is refused */
  const SEXU = /^Preset default : usage sexuel autorisé alors que le preset est « Mineur », sans âge — mettez-le à « false » \(étape 6\) ou en surcharge du preset\.$/;
  await p.evaluate(() => { S.perms.allowSexualUsage = true; });
  errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  check(errs.some(m => SEXU.test(m)), "« Mineur » without an age + sexual usage (file level): an error " + JSON.stringify(errs.filter(m => /usage sexuel/.test(m))));
  p.dialogs.length = 0; await p.evaluate(() => { window.__dl.length = 0; go("build"); document.getElementById("btnBuild").click(); });
  for (let i = 0; i < 20 && !p.dialogs.some(d => /^Corrigez d'abord/.test(d)); i++) { await p.waitForTimeout(250); await p.evaluate(() => { const b = document.querySelector("#dlg.on .dbtns .primary"); if (b && !/Construire/.test(document.querySelector("#dlg.on h3")?.textContent || "")) b.click(); }); }
  check(p.dialogs.some(d => /^Corrigez d'abord/.test(d)) && await p.evaluate(() => !window.__dl.some(b => b.type === "application/vnd.cof.character+zip")), "… and « Construire » refused, nothing written");
  await p.evaluate(() => { S.perms.allowSexualUsage = false; S.presets.default.permissions_override = { allowSexualUsage: true }; });
  errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  check(errs.some(m => SEXU.test(m)), "… and through the preset's own override");
  await p.evaluate(() => { delete S.presets.default.permissions_override; S.presets.default.age_override = 15; S.perms.allowSexualUsage = true; });
  errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  check(errs.some(m => /usage sexuel autorisé alors que l'âge du preset est 15/.test(m)) && !errs.some(m => SEXU.test(m)), "« Mineur » with an age under 18 + sexual usage: the existing error, unchanged");
  await p.evaluate(() => { delete S.presets.default.age_override; S.presets.default.age_override = 18; S.presets.default._ageless = true; });
  errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  check(!errs.some(m => /usage sexuel autorisé/.test(m)), "« Adulte » (no specific age) + sexual usage: no error");
  await p.evaluate(() => { S.perms.allowSexualUsage = false; delete S.presets.default.age_override; delete S.presets.default._ageless; });
  await p.evaluate(() => { S.perms.allowSexualUsage = false; const vid = addVariant("appearance", { kind: "intimate", label: "Intime" }); S.presets.default.slots.appearance = [vid]; });
  errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  check(errs.some(m => /preset « Mineur », sans âge déclaré : il applique ou propose un élément nu ou intime/.test(m)), "an intimate variant in a « Mineur, sans âge » preset: an error, in the new words " + JSON.stringify(errs.filter(m => /Mineur/.test(m)).slice(0, 1)));
  check(!errs.some(m => /âge inconnu|sans âge connu/.test(m)), "no Checks line about an « unknown age »");
  await presets(p); await typeAge(p, "default", "16");
  errs = await p.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
  check(errs.some(m => /intime/.test(m) && /16/.test(m)), "an age under 18 typed + an intimate variant: refused (the typed age wins)");
  await close(p);

  /* ---------- 4. each state built, validated, reopened ---------- */
  const states = [["adult-default", null], ["adult-34", "34"], ["minor-noage", "minor"]];
  const built = {};
  for (const [name, how] of states) {
    p = await newPage(); await named(p, "Iris Vale"); await presets(p);
    if (how === "minor") await click(p, "default", "minor"); else if (how) await typeAge(p, "default", how);
    const out = path.join(WORK, name + ".cof"); await build(p, out); built[name] = out;
    const ao = manifestOf(out).presets.default.age_override;
    check(name === "adult-default" ? JSON.stringify(ao) === AGELESS : name === "adult-34" ? ao && ao.value === 34 : ao === undefined, `${name}: written ${JSON.stringify(ao)}`);
    validate(out, name); await close(p);
    p = await newPage(); await openCof(p, out); await presets(p); s = await seg(p, "default"); pr = await P(p, "default");
    check(name === "minor-noage" ? s.on === "minor" && s.lines.includes("Sans âge dans le fichier : ce preset est traité comme celui d'un mineur.") && pr.age_override === undefined : s.on === "adult" && !pr._ageNew, `${name}: reopened in the same state, no default applied to the loaded file ` + JSON.stringify(s.lines));
    if (name === "minor-noage") { const out2 = path.join(WORK, name + "-2.cof"); await build(p, out2); check(manifestOf(out2).presets.default.age_override === undefined, "a loaded file without an age is written back without one"); }
    await close(p);
  }
  /* an imported card without an age stays « Mineur » */
  p = await newPage(); await p.evaluate(() => setMode("advanced"));
  { const b64 = Buffer.from(JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "Ember", description: "An ancient dragon who guards the northern pass.", personality: "proud", scenario: "", first_mes: "Who climbs my mountain?", mes_example: "", tags: [], creator: "x", character_version: "1", extensions: {} } })).toString("base64");
    await p.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "card.json", { type: "application/json" }); await importCardFile(f); }, b64); await p.waitForTimeout(600); }
  await presets(p); s = await seg(p, "default"); pr = await P(p, "default");
  check(s.on === "minor" && pr.age_override === undefined && !pr._ageNew, "card import without an age: « Mineur » (a declaration is never invented) " + JSON.stringify(s.lines));
  await close(p);

  /* « Importer un personnage » (merge): the merged presets keep what their file declares */
  p = await newPage(); await openCof(p, built["adult-34"]);
  await p.setInputFiles("#fileMerge", built["minor-noage"]); await p.waitForFunction(() => Object.keys(S.presets).length >= 2, null, { timeout: 60000 }); await p.waitForTimeout(800);
  const merged = await p.evaluate(() => Object.keys(S.presets).map(pid => [pid, presetAgeState(pid).cls, S.presets[pid].age_override, !!S.presets[pid]._ageNew]));
  check(merged.length === 2 && merged.some(x => x[1] === "adult" && x[2] === 34) && merged.some(x => x[1] === "minor" && x[2] === undefined) && merged.every(x => !x[3]), "merge: the presets keep what their files declare (« Adulte » 34, « Mineur » no age), no default " + JSON.stringify(merged));
  await close(p);

  /* random draw: the draw's own declaration and its D4 sentence, unchanged */
  { const q = await newPage("/builder/"); await q.evaluate(() => { if (!welcomeIsOn()) welcomeOpen(0); welcomeGo("create"); }); await q.click("#welcome [data-whow=random]"); await q.click("#welcome [data-wstart]"); await q.waitForTimeout(150);
    await q.fill("[data-arnd=seed]", "4242"); await q.click("#welcome [data-astart]"); await q.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 40000 }); await q.click("#welcome [data-afinish]");
    await q.waitForFunction(() => !welcomeIsOn() && !document.getElementById("busy").classList.contains("on"), null, { timeout: 60000 }); await q.waitForTimeout(500);
    const st = await q.evaluate(() => { const pid = S.defaultPreset; return { cls: presetAgeState(pid).cls, al: !!S.presets[pid]._ageless, nw: !!S.presets[pid]._ageNew, d4: rndDefaultAdultOn() }; });
    check(st.cls === "adult" && st.al && !st.nw && st.d4, "random draw: « Adulte » (the draw's declaration, its D4 recall), not the builder's default " + JSON.stringify(st));
    await close(q); }

  /* ---------- 5. guided mode ---------- */
  const g = await newPage("/builder/?guide");
  const W = q => q.waitForTimeout(250);
  const cur = q => q.evaluate(() => document.querySelector("#welcome .gcur")?.dataset.gcur || null);
  const gseg = q => q.evaluate(() => { const B = [...document.querySelectorAll("#welcome [data-gagecard] [data-agecls]")]; return { on: (B.find(b => b.getAttribute("aria-checked") === "true") || {}).dataset?.agecls, dis: B.filter(b => b.disabled).map(b => b.dataset.agecls), h2: !!document.querySelector("#welcome [data-gagecard] [data-gh2]"), nh: !!document.querySelector("#welcome [data-gagecard] [data-gnh]"), skip: !!document.querySelector("#welcome .gcur [data-gskip]") }; });
  await g.fill("#gq_name", "Iris Vale"); await g.press("#gq_name", "Enter"); await W(g);
  check(await cur(g) === "aud" && JSON.stringify(await g.$$eval("#welcome .gcur [data-gch]", B => B.map(b => b.textContent))) === JSON.stringify(["humain", "non humain"]), "guided: « Ce personnage est… » offers « humain » and « non humain » only");
  await g.click('#welcome .gcur [data-gch="human"]'); await W(g);
  check(await cur(g) === "age" && await g.$eval("#welcome .gcur .gl", l => l.textContent) === "Adulte ou mineur ?", "then ONE card « Adulte ou mineur ? »");
  let gs = await gseg(g);
  check(gs.on === "adult" && gs.dis.length === 0 && gs.h2 && !gs.nh && !gs.skip, "« Adulte » by default, the line « Vaut pour le preset de départ… », no non-human line for a human, no « Passer » " + JSON.stringify(gs));
  check(/Âge \(facultatif\)/.test(await g.$eval("#welcome .gcur", e => e.textContent)), "the optional age field « Âge (facultatif) » next to it");
  await g.fill("#gq_age", "30"); await g.dispatchEvent("#gq_age", "input"); gs = await gseg(g);
  check(gs.on === "adult" && gs.dis.join() === "minor", "30 typed: « Adulte », « Mineur » locked");
  await g.fill("#gq_age", "9"); await g.dispatchEvent("#gq_age", "input"); gs = await gseg(g);
  check(gs.on === "minor" && gs.dis.join() === "adult", "an age under 18 typed: « Mineur », locked");
  await g.fill("#gq_age", ""); await g.dispatchEvent("#gq_age", "input"); gs = await gseg(g);
  check(gs.on === "adult" && gs.dis.length === 0, "emptied: free again");
  await g.click("#welcome .gcur [data-gok]"); await W(g);
  pr = await P(g, "default");
  check(pr._ageless === true && pr._ageNew === true && await g.$eval('#welcome [data-gedit="age"] b', b => b.textContent) === "adulte, sans âge précis", "« Valider » on the default: « adulte, sans âge précis », still the default (recalled before writing)");
  await g.evaluate(() => { S.perms.allowSexualUsage = true; confirmWrite("cof"); }); await g.waitForTimeout(500); dt = await dlgText(g);
  check(dt && dt.b.includes(SENT("Iris Vale")), "guided: the default « Adulte » + sexual usage is recalled in « Construire le .cof ? »"); await answer(g, "Annuler"); await g.evaluate(() => { S.perms.allowSexualUsage = false; }); await W(g);
  const humanData = JSON.stringify((({ age_override, _ageless, _ageBasis }) => ({ age_override, _ageless, _ageBasis }))(pr));
  // the shape edited: the age kept
  await g.click('#welcome [data-gedit="aud"]'); await W(g); await g.click('#welcome .gcur [data-gch="nonhuman"]'); await W(g);
  check(await cur(g) === "morph", "« non humain » → « Quelle forme a-t-il ? »");
  await g.selectOption("#gq_morph", "mechanical"); await W(g);
  pr = await P(g, "default");
  check(JSON.stringify((({ age_override, _ageless, _ageBasis }) => ({ age_override, _ageless, _ageBasis }))(pr)) === humanData && await g.evaluate(() => S.identities[S.defaultIdentity].morph) === "mechanical", "the shape changed: the age answer unchanged, the morphology « mechanical »");
  await g.click('#welcome [data-gedit="age"]'); await W(g); gs = await gseg(g);
  check(gs.nh && gs.h2 && /Créature, robot, entité sans âge : laissez « Adulte », sauf s'il s'agit d'un enfant\. « Mineur » applique les règles des mineurs \(rien d'intime\)\./.test(await g.$eval("#welcome [data-gnh]", e => e.textContent)), "a shape that is not human: the second line");
  await g.click('#welcome [data-gagecard] [data-agecls="minor"]'); await W(g); await g.click("#welcome .gcur [data-gok]"); await W(g);
  pr = await P(g, "default");
  check(pr.age_override === undefined && !pr._ageless && await g.$eval('#welcome [data-gedit="age"] b', b => b.textContent) === "mineur" && await g.evaluate(() => S.identities[S.defaultIdentity].morph) === "mechanical", "« Mineur » validated: nothing written, folded « mineur », the shape unchanged");
  await g.click('#welcome [data-gedit="aud"]'); await W(g); await g.click('#welcome .gcur [data-gch="human"]'); await W(g);
  check((await P(g, "default")).age_override === undefined && await g.evaluate(() => presetAgeState("default").cls) === "minor", "the shape back to human: the age answer unchanged (« Mineur »)");
  await g.click('#welcome [data-gedit="age"]'); await W(g); await g.fill("#gq_age", "34"); await g.dispatchEvent("#gq_age", "input"); await g.click("#welcome .gcur [data-gok]"); await W(g);
  check((await P(g, "default")).age_override === 34 && await g.$eval('#welcome [data-gedit="age"] b', b => b.textContent) === "adulte, 34 ans", "34 validated: « adulte, 34 ans »");
  // the minor-signal question → the card goes to « Mineur »
  await g.click('#welcome [data-gedit="age"]'); await W(g); await g.fill("#gq_age", ""); await g.dispatchEvent("#gq_age", "input"); await g.click('#welcome [data-gagecard] [data-agecls="adult"]'); await W(g);
  await g.evaluate(() => { S.identities[S.defaultIdentity].summary = "Une lycéenne de seconde."; });
  await g.click("#welcome .gcur [data-gok]"); await g.waitForTimeout(500);
  dt = await dlgText(g);
  check(dt && /mineur/i.test(dt.h + dt.b), "« Adulte » with a text that suggests a minor: the minor-signal question");
  await g.evaluate(() => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /mineur/i.test(x.textContent)); if (b) b.click(); }); await g.waitForTimeout(500);
  gs = await gseg(g);
  check(await cur(g) === "age" && gs.on === "minor" && (await P(g, "default")).age_override === undefined, "answered « mineur »: the card on « Mineur », nothing written " + JSON.stringify(gs));
  await g.evaluate(() => { S.identities[S.defaultIdentity].summary = ""; });
  await g.screenshot({ path: path.join(WORK, "guided.png") });
  // exits: leaving for the advanced mode keeps the answer
  await g.evaluate(() => gOpenAdvanced("presets")); await g.waitForTimeout(400); await presets(g);
  s = await seg(g, "default"); check(s.on === "minor", "leaving for the advanced mode: the preset is « Mineur » as answered");
  await close(g);
  // human and non-human: the same data for the same answer; an exit before the card → the default « Adulte »
  for (const shape of ["human", "nonhuman"]) {
    const q = await newPage("/builder/?guide"); await q.fill("#gq_name", "Iris Vale"); await q.press("#gq_name", "Enter"); await W(q); await q.click(`#welcome .gcur [data-gch="${shape}"]`); await W(q);
    if (shape === "nonhuman") { await q.selectOption("#gq_morph", "amorphous"); await W(q); }
    const before = await q.evaluate(() => presetAgeState("default").cls);
    await q.fill("#gq_age", "41"); await q.dispatchEvent("#gq_age", "input"); await q.click("#welcome .gcur [data-gok]"); await W(q);
    const d = await P(q, "default"); check(before === "adult" && d.age_override === 41 && d._ageBasis === "declared" && !d._ageless, `${shape}: before the card « Adulte » (the default); 41 → age_override 41, declared (the same data for both shapes)`);
    await close(q); }

  /* ---------- 6. Mode simple ---------- */
  p = await newPage(); await p.evaluate(() => setMode("easy")); await p.fill("#e_name", "Lina Moreau");
  await p.setInputFiles("#e_file", { name: "lina.png", mimeType: "image/png", buffer: PNG }); await p.waitForTimeout(800);
  const es = () => p.evaluate(() => { const B = [...document.querySelectorAll("#e_agelessSlot [data-agecls]")]; return { on: (B.find(b => b.getAttribute("aria-checked") === "true") || {}).dataset?.agecls, dis: B.filter(b => b.disabled).map(b => b.dataset.agecls), lines: [...document.querySelectorAll("#e_agelessSlot [data-agelines] p")].map(x => x.textContent), box: !!document.getElementById("e_ageless"), vs: Object.values(S.elements.appearance?.variants || {}).map(v => [v.age, !!v._ageless, !!v._ageNew]) }; });
  let e = await es();
  check(e.on === "adult" && !e.box && e.vs.every(v => v[0] === 18 && v[1] && v[2]) && e.lines.includes("Choix par défaut : vérifiez-le."), "Mode simple: the control instead of the box, « Adulte » by default on the new photos " + JSON.stringify(e));
  await p.fill("#e_age", "29"); await p.dispatchEvent("#e_age", "input"); e = await es();
  check(e.on === "adult" && e.dis.join() === "minor" && e.vs.every(v => v[0] === 29 && !v[1]), "29 typed: « Adulte », locked");
  await p.fill("#e_age", ""); await p.dispatchEvent("#e_age", "input"); await p.click('#e_agelessSlot [data-agecls="minor"]'); await p.waitForTimeout(300); e = await es();
  check(e.on === "minor" && e.vs.every(v => v[0] === undefined) && e.lines.includes("Un mineur : indiquez l'âge apparent sur les photos.") && await p.evaluate(() => presetAgeState(S.defaultPreset).cls) === "minor", "« Mineur »: no age on the photos nor on the preset, its line " + JSON.stringify(e.lines));
  await p.click("#e_build"); await p.waitForTimeout(800);
  check(/Indiquez l'âge apparent sur les photos, ou choisissez « Adulte »\./.test(await p.textContent("#e_log")), "the build asks for the photos' age, or « Adulte » (a face without an age is still refused)");
  await p.click('#e_agelessSlot [data-agecls="adult"]'); await p.waitForTimeout(300); e = await es();
  check(e.on === "adult" && e.vs.every(v => v[0] === 18 && v[1] && !v[2]), "« Adulte » chosen: the old box's storage (18, declared, ageless), the author's own");
  await p.evaluate(() => { S.identities[S.defaultIdentity].morph = "mechanical"; }); await p.fill("#e_age", "3"); await p.dispatchEvent("#e_age", "input"); e = await es();
  check(e.on === "minor" && e.lines.some(l => /^Pour un robot, une créature ou une entité, l'âge compte en maturité/.test(l)), "a non-human character with an age under 18: the help line");
  await close(p);

  /* ---------- 8. the player is unchanged ---------- */
  { const pl = await newPage("/player/", { player: true }); const res = {};
    for (const [k, f] of [["minor", built["minor-noage"]], ["adult", built["adult-default"]]]) {
      await pl.setInputFiles("#fileOpen", f); await pl.waitForFunction(() => window.__player.P.cof && window.__player.P.gate && !window.__player.P.busy, null, { timeout: 60000 }); await pl.waitForTimeout(500);
      res[k] = await pl.evaluate(() => ({ unknown: !!window.__player.P.gate.ageUnknown, adult: !!window.__player.P.gate.adult, minor: !!window.__player.P.gate.minor, notes: (window.__player.P.gate.notes || []).map(x => x.text), illu: (document.querySelector("#illuOff") || {}).textContent || "", dis: !!(document.querySelector("#btnIllustrate") || {}).disabled })); }
    check(res.minor.unknown && !res.minor.adult && res.minor.notes.some(x => /Sans âge dans le fichier : ce preset est traité comme un mineur/.test(x)) && res.minor.dis, "player, « Mineur, sans âge »: the unknown-age gate and note as in 1.2.3, Illustrate off " + JSON.stringify(res.minor).slice(0, 300));
    check(res.adult.adult && !res.adult.unknown && !res.adult.notes.some(x => /Sans âge dans le fichier/.test(x)), "player, « Adulte, sans âge »: the adult gate, no unknown-age note " + JSON.stringify(res.adult).slice(0, 300));
    console.log("info player Illustrer — minor: « " + res.minor.illu.trim() + " » (disabled " + res.minor.dis + "); adult: « " + res.adult.illu.trim() + " » (disabled " + res.adult.dis + ")");
    await close(pl); }

  /* ---------- the six languages ---------- */
  p = await newPage();
  const L = await p.evaluate(() => { const K = ["Ce preset est…", "Adulte", "Mineur", "l'âge saisi décide", "hérité de « {p} »", "Choix par défaut : vérifiez-le.", "Sans âge dans le fichier : ce preset est traité comme celui d'un mineur.", "Adulte ou mineur ?", "Âge (facultatif)", "Vaut pour le preset de départ : un autre preset pourra avoir un autre âge.", "Créature, robot, entité sans âge : laissez « Adulte », sauf s'il s'agit d'un enfant. « Mineur » applique les règles des mineurs (rien d'intime).", "« {n} », preset « {p} » : déclaré « Adulte » par défaut. Ce preset contient du contenu intime : vérifiez que cette déclaration est juste, elle est sous votre responsabilité."];
    return K.filter(k => ["en", "de", "es", "zh", "ja"].some(l => !I18N[l][k] || I18N[l][k] === k)); });
  check(L.length === 0, "the new strings exist in en, de, es, zh, ja " + JSON.stringify(L));
  const unk = await p.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => I18N[l]["Sans âge dans le fichier : ce preset est traité comme celui d'un mineur."]));
  check(unk[0] === "No age in the file: this preset is treated as a minor's.", "English: « No age in the file: this preset is treated as a minor's. »");
  await close(p);

  check(errors.length === 0, "no page error " + JSON.stringify(errors.slice(0, 3)));
  await browser.close(); server.close();
  console.log(ok ? "adult_minor: all checks passed" : "adult_minor: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.log("FAIL exception " + (e && e.stack || e)); process.exit(1); });
