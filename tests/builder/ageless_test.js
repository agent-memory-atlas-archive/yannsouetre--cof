#!/usr/bin/env node
/* Builder — « Adulte, sans âge précis » (decision A of 13 November 2026, 1.2.3 tooling convention, docs/IMPLEMENTING.md § 6 ter).
   A card imported without an age: the box beside the preset's age declares it; the field then reads « adulte (âge non précisé) »,
   never 18; the built file carries age_override {18, years, declared, ageless_adult: true}, validates with this CLI and with the 1.2.2
   CLI (read-only worktree, when present); reopened, the box is ticked and a rebuild keeps it; unticked, the age is unknown again.
   Refused, with the reason, on a minor signal: the card's text (« schoolgirl », « 15 ans »), a variant of the preset under 18
   (Clara's en-12). The box beside a variant's age writes the same marker on the variant. The six languages.
   Lot 1 of 1.2.3.1 (owner, 22 Nov.): the box left the Presets step and Mode simple — the control « Adulte | Mineur » holds the same
   declaration (« Adulte » without an age), a typed age locks it; the variant's box in the Elements step is unchanged.
   Usage: node tests/builder/ageless_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const OWN_WORK = !process.argv[3];
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-ageless-")));
fs.mkdirSync(WORK, { recursive: true });
const PSYCHE_122 = process.env.COF_REL_CLI || path.resolve(ROOT, "..", "cof-psyche", "cli");   /* COF_REL_CLI: as guided_test.js */
/* lot 15: the released CLI is imported from its folder (cwd) — `-I` used to skip that folder and run the editable install (1.2.0); its version is checked once */
if (fs.existsSync(path.join(PSYCHE_122, "cof_cli"))) { const vv = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "--version"], { encoding: "utf8", cwd: PSYCHE_122 }); if (!/^cof-cli 1\.2\.2\b/.test((vv.stdout || "").trim())) { console.log("FAIL the released CLI in " + PSYCHE_122 + " is not 1.2.2: " + (vv.stdout + vv.stderr).trim()); process.exit(1); } else console.log("ok   the released CLI is " + vv.stdout.trim()); }
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
function packed(name) {
  const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), d, { recursive: true });
  const out = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  fs.rmSync(d, { recursive: true, force: true }); return out;
}
const CLARA = packed("clara");
const AGELESS = JSON.stringify({ value: 18, unit: "years", basis: "declared", ageless_adult: true });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
(async () => {
  await new Promise(r => server.listen(0, r)); const browser = await chromium.launch();
  const errors = [], dialogs = [];
  const newPage = async () => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" });   // the builder in French (J14: it follows the browser)
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
    await page.goto(`http://localhost:${server.address().port}/builder/?nowelcome`); await page.waitForTimeout(700);
    return page;
  };
  const openCof = async (page, file) => { await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(1200); };
  const importCard = async (page, name, text) => {
    const b64 = Buffer.from(JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: { name, description: text, personality: "proud", scenario: "", first_mes: "Who climbs my mountain?", mes_example: "", tags: [], creator: "x", character_version: "1", extensions: {} } })).toString("base64");
    await page.evaluate(() => setMode("advanced"));
    await page.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], "card.json", { type: "application/json" }); await importCardFile(f); }, b64);
    await page.waitForTimeout(800);
  };
  const build = async (page, out) => {
    await page.evaluate(() => { window.__dl.length = 0; go("build"); });
    await page.click("#btnBuild"); await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); await page.click("#dlg.on .dbtns .primary");
    await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 });
    const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64"));
  };
  const manifestOf = f => JSON.parse(py(["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read('manifest.json').decode())", f]).stdout);
  /* lot 1 of 1.2.3.1: the box left the Presets step and Mode simple — the control « Adulte | Mineur » holds the same declaration */
  const box = pid => `#presetList [data-ageseg="p:${pid}"] [data-agecls="adult"]`, minorBtn = pid => `#presetList [data-ageseg="p:${pid}"] [data-agecls="minor"]`;
  const isOn = (page, sel) => page.$eval(sel, el => el.getAttribute("aria-checked") === "true");
  const presetField = (page, pid) => page.$eval(`#presetList .variant[data-pid="${pid}"] [data-pk="age_override"]`, el => ({ value: el.value, ph: el.placeholder, disabled: el.disabled }));

  // 1. a dragon card without an age: declare, build, validate, reopen, rebuild, untick
  let page = await newPage();
  await importCard(page, "Ember", "An ancient dragon who guards the northern pass.");
  const pid = await page.evaluate(() => Object.keys(S.presets)[0]);
  await page.evaluate(() => go("presets")); await page.waitForTimeout(300);
  check(await page.$(box(pid)) !== null && await isOn(page, minorBtn(pid)), "the control « Adulte | Mineur » is beside the preset's age; a card without an age opens « Mineur » (lot 1 of 1.2.3.1)");
  check(await page.$eval(box(pid), el => el.textContent) === "Adulte" && /le fichier dit 18 ans au moins/.test(await page.$eval(`#presetList [data-ageseg="p:${pid}"]`, el => el.title)), "its label « Adulte », in French, the old box's help as its title");
  await page.click(box(pid)); await page.waitForTimeout(300);
  let st = await page.evaluate(pid => ({ ao: S.presets[pid].age_override, al: S.presets[pid]._ageless, life: lifeAge(pid), safety: presetAge(pid) }), pid);
  check(st.ao === 18 && st.al === true && st.safety === 18 && st.life === null, "ticked: safety age 18, no life age (no « now ») " + JSON.stringify(st));
  let f = await presetField(page, pid);
  check(f.value === "" && f.ph === "adulte (âge non précisé)" && !f.disabled, "the field reads « adulte (âge non précisé) », never 18 (still open: a typed age decides, lot 1 of 1.2.3.1) " + JSON.stringify(f));
  const out1 = path.join(WORK, "ember.cof"); await build(page, out1);
  let m = manifestOf(out1);
  check(JSON.stringify(m.presets[Object.keys(m.presets)[0]].age_override) === AGELESS, "built: age_override carries the ageless-adult marker " + JSON.stringify(m.presets));
  let v = py(["-m", "cof_cli.cli", "validate", out1]);
  check(/^OK/m.test(v.stdout), "cof validate OK " + (v.stdout.match(/ERROR.*$/m) || [""])[0]);
  if (fs.existsSync(path.join(PSYCHE_122, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", out1], PSYCHE_122); check(v.status === 0 && /^OK/m.test(v.stdout), "the 1.2.2 CLI (released) validates it " + (v.stdout.match(/(ERROR|WARN).*$/m) || [""])[0]); }
  v = py(["-m", "cof_cli.cli", "info", out1]);
  check(/adult \(age not stated\)/.test(v.stdout), "cof info: « adult (age not stated) »");
  await page.close(); page = await newPage();
  await openCof(page, out1); await page.evaluate(() => go("presets")); await page.waitForTimeout(300);
  const pid1 = await page.evaluate(() => Object.keys(S.presets)[0]);
  check(await isOn(page, box(pid1)), "reopened: « Adulte » is on");
  const out2 = path.join(WORK, "ember2.cof"); await build(page, out2);
  check(JSON.stringify(manifestOf(out2).presets[pid1].age_override) === AGELESS, "rebuilt untouched: the declaration stays");
  await page.evaluate(() => go("presets")); await page.click(minorBtn(pid1)); await page.waitForTimeout(300);
  check(await page.evaluate(pid => S.presets[pid].age_override === undefined && !S.presets[pid]._ageless, pid1), "« Mineur »: no age written again (a minor's)");
  const langs = await page.evaluate(pid => ["en", "de", "es", "zh", "ja"].map(l => { setLang(l); renderPresets(); return document.querySelector(`#presetList [data-ageseg="p:${pid}"] [data-agecls="adult"]`).textContent.trim(); }), pid1);
  check(langs.join("|") === "Adult|Erwachsen|Adulto|成年|成人", "« Adulte » in five other languages: " + langs.join(" | "));
  await page.evaluate(() => { setLang("fr"); });

  // 2. a TEXT signal (best-effort detector) asks for a confirmation, never refuses (owner, 14 Nov.): « Annuler » leaves it unticked; « Confirmer : adulte » sets it, the Checks warn
  for (const [name, text] of [["Mia", "Mia is a schoolgirl who loves drawing."], ["Lina", "Lina a 15 ans et joue du violon."]]) {
    await page.close(); page = await newPage();
    await importCard(page, name, text);
    const p2 = await page.evaluate(() => Object.keys(S.presets)[0]);
    await page.evaluate(() => go("presets")); await page.waitForTimeout(300);
    dialogs.length = 0;
    await page.click(box(p2)); await page.waitForTimeout(300);
    st = await page.evaluate(p => ({ ao: S.presets[p].age_override, al: !!S.presets[p]._ageless, c: document.querySelector(`#presetList [data-ageseg="p:${p}"] [data-agecls="adult"]`).getAttribute("aria-checked") === "true" }), p2);
    const q = await page.evaluate(() => document.querySelector("#dlg.on") ? document.querySelector("#dlg .dbody").innerText : "");
    check(st.ao === undefined && !st.al && !st.c && /pourrait être un mineur/.test(q) && /au mieux/.test(q) && (name !== "Lina" || /a 15 ans/.test(q)), `${name}: a confirmation asked, the passage quoted (best-effort), nothing set yet: ${q.slice(0, 120)}`);
    await page.click("#dlg.on .dbtns button:not(.primary)"); await page.waitForTimeout(200);
    check(!(await page.evaluate(p => !!S.presets[p]._ageless, p2)), `${name}: « Annuler » — still unticked`);
    await page.click(box(p2)); await page.waitForTimeout(300); await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(300);
    const after = await page.evaluate(p => ({ al: !!S.presets[p]._ageless, iss: runChecks().map(i => i.sev + ": " + i.msg) }), p2);
    check(after.al && after.iss.some(i => /^major: .*Déclaré adulte par l'auteur malgré un signal de minorité/.test(i)) && !after.iss.some(i => /^error: .*(sans âge précis|signal de minorité)/.test(i)), `${name}: « Confirmer : adulte » — ageless set, the Checks warn (not an error)`);
  }

  // 3. refused on a variant under 18 (Clara's en-12); a variant's own box
  await page.close(); page = await newPage();
  await openCof(page, CLARA); await page.evaluate(() => go("presets")); await page.waitForTimeout(400);
  const young = await page.evaluate(() => Object.keys(S.presets).find(p => presetAge(p) !== null && presetAge(p) < 18));
  dialogs.length = 0;
  await page.evaluate(p => document.querySelector(`#presetList [data-ageseg="p:${p}"] [data-agecls="adult"]`).click(), young); await page.waitForTimeout(300);
  check(young && !(await page.evaluate(p => !!S.presets[p]._ageless, young)) && await page.evaluate(p => { const d = document.querySelector(`#presetList .variant[data-pid="${p}"]`); return d.querySelector('[data-agecls="adult"]').disabled && /l'âge saisi décide|l'âge le plus bas l'emporte/.test(d.querySelector("[data-agelines]").textContent); }, young), `${young}: « Adulte » locked (its age 12 / a variant under 18 decides; lot 1 of 1.2.3.1: locked instead of refused after a click)`);
  const vid = await page.evaluate(() => { const [k] = Object.entries(S.elements.appearance.variants).find(([k, v]) => (v.kind === "face" || v.kind === "reference-set") && Number(v.age) >= 18) || []; return k; });
  /* L5 (15 Nov.): the VARIANT's box clicked for real, end to end — open its card, tick, build (the marker on the variant's age), untick */
  await page.evaluate(vid => { curCat = "appearance"; go("elements"); renderTabs(); renderPanel(); const P = document.getElementById("elPanel"); const card = P.querySelector(`.variant[data-vid="${vid}"]`);
    if (!card) { const q = P.querySelector("[data-qbox], input[type=search]"); if (q) { q.value = vid; q.dispatchEvent(new Event("input", { bubbles: true })); } } }, vid);
  await page.waitForTimeout(300);
  await page.evaluate(vid => { S._fold = S._fold || {}; S._fold["v:appearance:" + vid] = false; renderPanel(); }, vid); await page.waitForTimeout(150);   /* its card unfolded, as a click on « + » does */
  const vsel = `#elPanel .variant[data-vid="${vid}"] [data-ageless="v:appearance:${vid}"]`;
  await page.waitForSelector(vsel, { state: "attached", timeout: 5000 });
  await page.locator(vsel).scrollIntoViewIfNeeded().catch(() => {});
  await page.locator(vsel).click({ force: true }); await page.waitForTimeout(300);
  const asked = await page.$('#dlg.on .dbtns button[data-v="adult"]');   /* Clara's text has a minor signal (her childhood): R1 asks, the author confirms */
  if (asked) { await asked.click(); await page.waitForTimeout(300); }
  const tick = await page.evaluate(vid => { const v = S.elements.appearance.variants[vid]; const f = document.querySelector(`#elPanel .variant[data-vid="${vid}"] [data-k="age"]`); return { age: v.age, al: !!v._ageless, ph: f && f.placeholder, dis: f && f.disabled }; }, vid);
  check(tick.age === 18 && tick.al && tick.dis && /adulte \(âge non précisé\)/.test(tick.ph || ""), `variant ${vid}: its own box ticked by a click — 18 declared, ageless; its age field reads « adulte (âge non précisé) » ` + JSON.stringify(tick));
  const out3 = path.join(WORK, "clara-v.cof"); await build(page, out3);
  check(JSON.stringify(manifestOf(out3).elements.appearance.variants[vid].age) === AGELESS && py(["-m", "cof_cli.cli", "validate", out3]).status === 0, `variant ${vid}: built — the marker on the variant's age, valid`);
  fs.rmSync(out3, { force: true });
  await page.evaluate(vid => { curCat = "appearance"; go("elements"); renderPanel(); }, vid); await page.waitForTimeout(200);
  await page.evaluate(vid => { S._fold = S._fold || {}; S._fold["v:appearance:" + vid] = false; renderPanel(); }, vid); await page.waitForTimeout(150);   /* its card unfolded, as a click on « + » does */
  await page.locator(vsel).uncheck({ force: true }); await page.waitForTimeout(300);
  const un = await page.evaluate(vid => { const v = S.elements.appearance.variants[vid]; return { age: v.age, al: !!v._ageless }; }, vid);
  check(!un.al && un.age === undefined, `variant ${vid}: unticked — no longer « adulte, sans âge précis » ` + JSON.stringify(un));

  // 4. Mode simple: the « Âge apparent sur les photos » area has the same box (same rules, same storage as the advanced variant box)
  const easyImage = async (page, name) => {
    await page.evaluate(async name => { const c = document.createElement("canvas"); c.width = 256; c.height = 320; const g = c.getContext("2d"); g.fillStyle = "#c96"; g.fillRect(0, 0, 256, 320); g.fillStyle = "#333"; g.beginPath(); g.arc(128, 140, 60, 0, 7); g.fill();
      const b = await new Promise(r => c.toBlob(r, "image/png")); setMode("easy"); await easyFiles([new File([b], name, { type: "image/png" })]); }, name);
    await page.waitForTimeout(800);
  };
  const easyState = page => page.evaluate(() => { const vs = Object.values(S.elements.appearance?.variants || {}).filter(v => ["reference-set", "face", "body", "character-sheet"].includes(v.kind) && (v.images || []).length);
    const cb = document.querySelector('#e_agelessSlot [data-agecls="adult"]'), a = document.getElementById("e_age");   /* lot 1 of 1.2.3.1: the control « Adulte | Mineur » instead of the box */
    return { n: vs.length, box: !!cb && getComputedStyle(document.getElementById("e_ageBox")).visibility === "visible", on: !!(cb && cb.getAttribute("aria-checked") === "true"), label: cb ? cb.textContent.trim() : "", lock: !!document.querySelector("#e_agelessSlot [data-agecls]:disabled"), ages: vs.map(v => [v.age, v.age_basis, !!v._ageless]), field: { v: a.value, ph: a.placeholder, dis: a.disabled } }; });
  await page.close(); page = await newPage();
  await importCard(page, "Ember", "An ancient dragon who guards the northern pass.");
  await easyImage(page, "ember-face.png");
  let es = await easyState(page);
  check(es.n >= 1 && es.box && !es.on && es.label === "Adulte", "Mode simple: the control sits in « Âge apparent sur les photos »; an imported card's photo is not given the default (« Mineur ») (" + JSON.stringify(es) + ")");
  await page.click("#e_build"); await page.waitForTimeout(300);
  // R4 (lot 15, changed on purpose): the message now sits in a banner (role=alert) headed « ✖ n point(s) à corriger… », and the field is scrolled into view
  const ebState = () => page.evaluate(() => { const b = document.querySelector("#e_log [data-ebanner]"), f = document.activeElement, r = f && f.getBoundingClientRect();
    return { banner: !!b && b.getAttribute("role") === "alert", head: b ? b.querySelector("b").textContent : "", log: b ? b.textContent.replace(b.querySelector("b").textContent, "") : document.getElementById("e_log").textContent, focus: f && f.id, inView: !!r && r.top >= 0 && r.bottom <= innerHeight }; });
  { // F4 (lot 15): the simple mode's drop zone is reachable and usable from the keyboard, as the guided zones
    const z = await page.evaluate(() => { const d = document.getElementById("e_drop"); window.__ec = 0; document.getElementById("e_file").click = () => { window.__ec++; }; d.focus(); return { ti: d.getAttribute("tabindex"), role: d.getAttribute("role"), focused: document.activeElement === d }; });
    await page.keyboard.press("Enter"); await page.keyboard.press(" "); const n = await page.evaluate(() => window.__ec);
    await page.evaluate(() => { delete document.getElementById("e_file").click; });
    check(z.ti === "0" && z.role === "button" && z.focused && n === 2, "F4: #e_drop — tabindex 0, role button, Enter and Space open the file chooser " + JSON.stringify([z, n])); }
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.click("#e_build"); await page.waitForTimeout(300);
  let eb = await ebState();
  { const fe = await page.evaluate(() => { const p = document.querySelector("[data-efielderr]"); return p ? { t: p.textContent, inBox: !!p.closest("#e_ageBox") } : null; });
    check(fe && fe.inBox && /Indiquez l'âge apparent sur les photos/.test(fe.t), "E1: the age sentence under the age field " + JSON.stringify(fe)); }
  check(eb.banner && eb.head === "✖ 1 point à corriger avant de construire." && eb.log === "Indiquez l'âge apparent sur les photos, ou choisissez « Adulte »." && eb.focus === "e_age" && eb.inView, "Mode simple, a photo without an age: « Construire » says it plainly (no variant id) in a banner, and the age field is scrolled into view and focused " + JSON.stringify(eb));
  { const nm = await page.inputValue("#e_name"); await page.fill("#e_name", ""); await page.dispatchEvent("#e_name", "input"); await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.click("#e_build"); await page.waitForTimeout(300);
    const en = await ebState();
    check(en.banner && en.head === "✖ 2 points à corriger avant de construire." && /nom manquant/.test(en.log) && en.focus === "e_name" && en.inView, "R4: no name → the banner counts both points; the name field first, scrolled into view and focused " + JSON.stringify(en));
    // E1 (lot 15): the sentence also under the focused field (the banner sits by the build button, below the fold)
    const fe = await page.evaluate(() => { const p = document.querySelector("[data-efielderr]"); if (!p) return null; const r = p.getBoundingClientRect(); return { t: p.textContent, near: !!p.parentElement.querySelector("#e_name"), inView: r.top >= 0 && r.bottom <= innerHeight }; });
    check(fe && fe.t === "✖ Identité id1 : nom manquant." && fe.near && fe.inView, "E1: « ✖ … nom manquant. » under the name field, in view " + JSON.stringify(fe));
    await page.fill("#e_name", nm); await page.dispatchEvent("#e_name", "input");
    check(await page.evaluate(() => !document.querySelector("[data-efielderr]")), "E1: typing in the field removes it"); }
  const adv = await page.evaluate(() => runChecks().filter(i => i.code === "age-missing").map(i => i.msg));
  check(adv.length && adv.every(m => /doit déclarer un âge représenté/.test(m)), "Mode avancé keeps the precise message: " + adv[0]);
  { // R3 (lot 15): the build refused in Mode avancé names the first structure error, and how many more
    const errs = await page.evaluate(() => runChecks().filter(i => i.sev === "error").map(i => i.msg));
    await page.evaluate(() => setMode("advanced")); dialogs.length = 0; await page.evaluate(() => $("#btnBuild").click()); await page.waitForTimeout(400);
    const al = dialogs.find(d => /^Corrigez d'abord/.test(d)) || "";
    check(al === "Corrigez d'abord les erreurs (étape 7 · Contrôles) : " + errs[0] + (errs.length > 1 ? " (+ " + (errs.length - 1) + " autre" + (errs.length > 2 ? "s" : "") + ")" : ""), "R3: « Construire » refused says the first error (" + errs.length + " in all): " + al);
    await page.evaluate(() => { setLang("en"); $("#btnBuild").click(); }); await page.waitForTimeout(400);
    const en = dialogs.filter(d => /^Fix the errors first/.test(d)).pop() || "";
    check(en.startsWith("Fix the errors first (step 7 · Checks): ") && en.length > 45, "R3 (en): " + en);
    const many = await page.evaluate(() => [3, 2].map(k => structErrText(Array.from({ length: k }, (_, i) => ({ sev: "error", msg: "E" + i })).concat([{ sev: "minor", msg: "M" }]))));
    check(many[0] === "Fix the errors first (step 7 · Checks): E0 (+ 2 others)" && many[1] === "Fix the errors first (step 7 · Checks): E0 (+ 1 other)", "R3: « (+ n others) » counts the errors only " + JSON.stringify(many));
    await page.evaluate(() => { setLang("fr"); setMode("easy"); }); dialogs.length = 0; }
  await page.evaluate(() => setLang("en")); await page.evaluate(() => setMode("easy")); await page.click("#e_build"); await page.waitForTimeout(200);
  eb = await ebState();
  check(eb.head === "✖ 1 point to fix before building." && eb.log === "Give the apparent age in the photos, or choose “Adult”.", "Mode simple (en): " + JSON.stringify(eb));
  await page.evaluate(() => { setLang("fr"); setMode("easy"); });
  dialogs.length = 0; await page.click('#e_agelessSlot [data-agecls="adult"]'); await page.waitForTimeout(300); es = await easyState(page);
  check(es.on && !es.field.dis && es.field.v === "" && es.field.ph === "adulte (âge non précisé)" && es.ages.every(([a, b, l]) => a === 18 && b === "declared" && l) && !dialogs.length,
    "Mode simple, ticked: the photos' variants get the advanced mode's marker (18, declared, ageless); the field reads « adulte (âge non précisé) », never 18 (" + JSON.stringify(es) + ")");
  const out4 = path.join(WORK, "ember-easy.cof"); await page.evaluate(() => setMode("advanced")); await build(page, out4);
  const mv = Object.values(manifestOf(out4).elements.appearance.variants).filter(v => ["reference-set", "face", "body", "character-sheet"].includes(v.kind));
  check(mv.length >= 1 && mv.every(v => JSON.stringify(v.age) === AGELESS), "Mode simple: the built file carries the same age marker as the advanced mode " + JSON.stringify(mv.map(v => v.age)));
  let r4 = py(["-m", "cof_cli.cli", "validate", out4]); check(r4.status === 0, "Mode simple: cof validate OK" + (r4.status ? " — " + (r4.stdout + r4.stderr).slice(-300) : ""));
  fs.rmSync(out4, { force: true });
  await page.evaluate(() => { setMode("easy"); }); await page.click('#e_agelessSlot [data-agecls="minor"]'); await page.waitForTimeout(300); es = await easyState(page);
  check(!es.on && !es.field.dis && es.ages.every(([a, b, l]) => a === undefined && !l), "Mode simple, « Mineur »: no age on the photos again (" + JSON.stringify(es) + ")");
  // refused on the card's text
  await page.close(); page = await newPage();
  await importCard(page, "Lily", "Lily is a schoolgirl, 15 ans, who loves drawing.");
  await easyImage(page, "lily-face.png");
  dialogs.length = 0; await page.click('#e_agelessSlot [data-agecls="adult"]'); await page.waitForTimeout(300); es = await easyState(page);
  const qe = await page.evaluate(() => document.querySelector("#dlg.on") ? document.querySelector("#dlg .dbody").innerText : "");
  check(!es.on && es.ages.every(([a, b, l]) => !l) && /pourrait être un mineur/.test(qe), "Mode simple: a minor signal in the card's text asks for a confirmation (not set before it): " + qe.slice(0, 100));
  await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(300); es = await easyState(page);
  check(es.on, "Mode simple: confirmed — « adulte, sans âge précis » set (the author's declaration)");
  // refused on a lower age elsewhere (Clara: a preset with en-12)
  await page.close(); page = await newPage();
  await openCof(page, CLARA); await page.evaluate(() => setMode("easy")); await page.waitForTimeout(300);
  dialogs.length = 0; await page.evaluate(() => { const b = document.querySelector('#e_agelessSlot [data-agecls="adult"]'); if (b && !b.disabled) b.click(); }); await page.waitForTimeout(300); es = await easyState(page);
  check(es.lock && !es.ages.some(([a, b, l]) => l), "Mode simple: Clara's photos carry their ages — the control locked (lot 1 of 1.2.3.1: a typed age decides), never « sans âge précis » " + JSON.stringify(es));
  // six languages: the box label
  for (const [l, w] of Object.entries({ en: "Adult", de: "Erwachsen", es: "Adulto", zh: "成年", ja: "成人" })) {
    await page.evaluate(l => { setLang(l); setMode("easy"); }, l).catch(() => {}); await page.waitForTimeout(150);
    const lab = await page.evaluate(() => (document.querySelector('#e_agelessSlot [data-agecls="adult"]') || {}).textContent?.trim() || "");
    check(lab === w, `Mode simple (${l}): « ${lab} »`);
  }
  await page.evaluate(() => { setLang("fr"); }).catch(() => {});

  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  if (OWN_WORK) fs.rmSync(WORK, { recursive: true, force: true }); else for (const x of [CLARA, out1, out2]) fs.rmSync(x, { force: true });
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
