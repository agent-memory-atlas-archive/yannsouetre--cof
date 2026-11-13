#!/usr/bin/env node
/* Builder (COF 1.2.3) — the builder reads a Character Card V3 container (.charx) through its card import.
   1. a .charx written by `cof export --format charx` from a COPY of example 10: the card fields and its character_book (5
      memory entries), the icon as the main face (age asked, build blocked until it is given), the background as an
      environment, the notice « written by COF — the original .cof keeps more » (x_cof.json); built and valid with `cof validate`;
   2. a hand-made third-party card (tests/builder/make_charx.py): two emotions → expressions of the icon's face (role
      `expression`, `emotion`), the background → an environment, a remote icon never fetched (its link stays in the card with
      `ccdefault:`), a user_icon and a missing emotion not read, two `../` paths ignored, no COF notice; built and valid;
   3. the simple mode: an icon-only .charx stays in simple mode (card + photo, age box); a .charx with expressions switches to
      the advanced mode and says so;
   4. refusals: no card.json, too many members (bomb), card.json not JSON; 5. the dictionary in en, de, es, zh, ja.
   Usage: node tests/builder/charx_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-charx-")));
const OWN_WORK = !process.argv[3];   // made here: removed when the run ends (it can weigh hundreds of MB); a folder given by the caller is kept
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const zread = (file, name) => py(["-c", "import sys,zipfile;sys.stdout.write(zipfile.ZipFile(sys.argv[1]).read(sys.argv[2]).decode('utf-8'))", file, name]).stdout;
const validate = file => py(["-m", "cof_cli.cli", "validate", file]);

/* fixtures: the COF export from a copy (cof export never touches the repository's example), the hand-made cards */
const src = path.join(WORK, "src10"); fs.rmSync(src, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), src, { recursive: true });
const claraX = path.join(WORK, "clara.charx");
let r = py(["-m", "cof_cli.cli", "export", src, "--format", "charx", "-o", claraX]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
r = py([path.join(ROOT, "tests", "builder", "make_charx.py"), WORK], ROOT); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
const X = n => path.join(WORK, n);

const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const URL = `http://localhost:${server.address().port}/builder/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const remote = []; await ctx.route(/^https?:\/\/(?!localhost)/, rt => { remote.push(rt.request().url()); rt.abort(); });
  const page = await ctx.newPage(); const errors = [], dialogs = [];
  page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
  await page.addInitScript(() => { window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; });
  const fresh = async (lang, mode) => { await page.addInitScript(([l, m]) => { try { localStorage.setItem("cof-lang", l); localStorage.setItem("cof-mode", m); localStorage.removeItem("cof-welcome") } catch (e) {} }, [lang, mode]); await page.goto(URL + "?nowelcome"); await page.waitForTimeout(500); };
  const dlgText = async () => { await page.waitForSelector("#dlg.on", { timeout: 20000 }); return page.evaluate(() => document.querySelector("#dlg h3").textContent + "\n" + document.querySelector("#dlg .dbody").innerText); };
  const dlgOk = async () => { await page.click("#dlg.on .dbtns .primary"); await page.waitForTimeout(200); };
  const state = () => page.evaluate(() => ({ mode: MODE, name: S.identities[S.defaultIdentity]?.name,
    pers: Object.values(variants("personality")).map(v => ({ kind: v.kind, src: v._srcName, raw: v._raw })),
    app: Object.entries(variants("appearance")).map(([k, v]) => ({ vid: k, kind: v.kind, label: v.label, imgs: (v.images || []).map(id => { const a = S.assets.find(x => x.id === id); return { path: a.path, role: a.role, emotion: a.emotion, has: S.files.has(a.path) }; }) })) }));
  const build = async out => { await page.evaluate(() => { window.__dl.length = 0; go("build"); }); await page.click("#btnBuild"); await page.waitForSelector("#dlg.on .dbtns .primary", { timeout: 10000 }); await page.click("#dlg.on .dbtns .primary");
    await page.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 90000 });
    const b64 = await page.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); return JSON.parse(zread(out, "manifest.json")); };
  const setFaceAge = age => page.evaluate(a => { for (const v of Object.values(variants("appearance"))) if (v.kind === "face") { v.age = a; v.age_basis = "apparent"; } }, age);
  const cardOut = (file, man) => { const v = Object.values(man.elements.personality.variants).find(x => x.kind === "card"); return JSON.parse(zread(file, v.card)); };

  /* 1. a .charx written by cof export --format charx (example 10) */
  await fresh("fr", "advanced");
  await page.evaluate(() => welcomeOpen()); await page.setInputFiles("#welcome [data-wcardfile]", claraX);
  let txt = await dlgText();
  check(/^Carte \.charx importée/.test(txt) && /Clara Mercier/.test(txt) && /lorebook : 5 entrée/.test(txt), "COF charx: the notice names the card and its 5 lorebook entries");
  check(/écrit par COF \(cof export --format charx, depuis « src10 »\)/.test(txt) && /ouvrir le \.cof d'origine garde davantage/.test(txt), "COF charx: x_cof.json → « written by COF, the original .cof keeps more »");
  check(/COF exige un âge pour tout visage/.test(txt), "COF charx: the face asks for its age");
  await dlgOk();
  let st = await state();
  check(!(await page.evaluate(() => welcomeIsOn())), "the welcome window closed on import");
  check(st.pers.length === 1 && st.pers[0].kind === "card" && st.pers[0].src === "clara.charx" && st.name === "Clara Mercier", "card imported into one personality variant, the character named");
  check(st.pers[0].raw.data.character_book?.entries?.length === 5 && !("assets" in st.pers[0].raw.data), "character_book kept (5 entries); data.assets dropped (every image was read)");
  const face = st.app.find(a => a.kind === "face"), env = st.app.find(a => a.kind === "environment");
  check(face && face.imgs.length === 1 && face.imgs[0].role === "view" && face.imgs[0].has, "icon → a face variant with one view");
  check(env && env.imgs.length === 1 && env.imgs[0].role === "environment" && env.imgs[0].has, "background → an environment variant");
  let lines = await page.evaluate(() => { go("checks"); document.getElementById("btnRunChecks").click(); return new Promise(r => setTimeout(() => r(document.querySelector("#issueList").innerText), 400)); });
  check(/âge/i.test(lines), "checks: the face without an age is reported");
  await setFaceAge(29);
  let out = path.join(WORK, "clara-from-charx.cof"); let man = await build(out);
  let v = validate(out); check(v.status === 0, "COF charx: the build is valid with cof validate " + (v.status ? v.stdout.slice(-400) : ""));
  let co = cardOut(out, man); check(co.data.character_book?.entries?.length === 5 && co.data.name === "Clara Mercier" && !/embeded:/.test(JSON.stringify(co)), "built card.json: the lorebook travels, no embeded:// reference left");

  /* 2. a hand-made third-party card, in English */
  await fresh("en", "advanced"); dialogs.length = 0;
  await page.evaluate(() => welcomeOpen()); await page.setInputFiles("#welcome [data-wcardfile]", X("maren.charx"));
  txt = await dlgText();
  check(/^\.charx card imported/.test(txt) && /Maren Holt/.test(txt) && /lorebook: 2 entries/.test(txt), "third-party: notice in English, 2 lorebook entries (" + txt.split("\n")[1] + ")");
  check(/2 expression\(s\) → the same face/.test(txt) && /1 background\(s\) → Appearance, environment\(s\)/.test(txt), "third-party: 2 expressions, 1 background");
  check(/1 remote resource\(s\), never downloaded: the link stays in the card/.test(txt) && /2 resource\(s\) not imported/.test(txt) && /2 entry\/entries with a dangerous path ignored/.test(txt), "third-party: remote 1, not imported 2 (user_icon, missing), dangerous paths 2");
  check(!/written by COF/.test(txt), "third-party: no COF notice without x_cof.json");
  await dlgOk(); st = await state();
  const f2 = st.app.find(a => a.kind === "face");
  check(f2 && f2.imgs.length === 3 && f2.imgs.filter(i => i.role === "expression").map(i => i.emotion).join(",") === "joy,sadness" && f2.imgs.every(i => i.has), "emotions → expressions of the icon's face (role expression, emotion joy / sadness)");
  check(f2 && f2.imgs.some(i => /expression\.joy\.png$/.test(i.path)), "expression files named after the emotion (" + (f2 ? f2.imgs.map(i => i.path).join(", ") : "") + ")");
  check(st.app.some(a => a.kind === "environment" && a.label === "the strait at dusk"), "background → an environment labelled with its name");
  check(JSON.stringify(st.pers[0].raw.data.assets) === JSON.stringify([{ type: "icon", uri: "https://example.invalid/cards/maren-alt.png", name: "alt", ext: "png" }, { type: "icon", uri: "ccdefault:", name: "default", ext: "png" }]), "the card keeps only the remote link and ccdefault:");
  check(remote.length === 0, "no remote URI fetched (" + remote.join(", ") + ")");
  check(st.mode === "advanced", "still in advanced mode");
  await setFaceAge(41); out = path.join(WORK, "maren.cof"); man = await build(out);
  v = validate(out); check(v.status === 0, "third-party: the build is valid with cof validate " + (v.status ? v.stdout.slice(-400) : ""));
  const ex = (man.assets || []).filter(a => a.role === "expression");
  check(ex.length === 2 && ex.every(a => a.emotion && a.sha256 && a.path.startsWith("elements/appearance/")), "manifest: two expression assets with their emotion and hash");
  check(!(man.assets || []).some(a => /evil|user/.test(a.path)), "manifest: nothing from ../ nor the user_icon");
  co = cardOut(out, man); check(co.data.character_book?.entries?.length === 2 && co.data.assets?.length === 2, "built card.json: lorebook kept, the two non-embedded asset links kept");

  /* 3. simple mode */
  await fresh("fr", "easy"); dialogs.length = 0;
  await page.setInputFiles("#e_file", X("maren-icon.charx")); txt = await dlgText(); await dlgOk(); st = await state();
  check(st.mode === "easy" && st.pers.length === 1 && st.pers[0].kind === "card" && st.app.length === 1 && st.app[0].kind === "face", "simple mode: an icon-only .charx through the drop zone stays in simple mode (card + face)");
  check(await page.evaluate(() => getComputedStyle(document.getElementById("e_ageBox")).visibility === "visible"), "simple mode: the age box appears for the face");
  check(await page.evaluate(() => document.querySelectorAll("#e_icons .easy-icon.done").length) === 2, "simple mode: personality and appearance ticked");
  await fresh("fr", "easy");
  await page.evaluate(() => welcomeOpen()); await page.setInputFiles("#welcome [data-wcardfile]", X("maren.charx")); txt = await dlgText(); await dlgOk(); st = await state();
  check(st.mode === "advanced" && /Expressions et arrière-plans : passage en mode avancé\./.test(txt), "simple mode: a .charx with expressions switches to advanced mode and says so");

  /* 4. refusals */
  for (const [f, re, what] of [["nocard.charx", /card\.json/, "no card.json"], ["bomb.charx", /bombe possible|too many entries/i, "5 000 members"], ["badjson.charx", /card\.json illisible/, "card.json not JSON"]]) {
    await fresh("fr", "advanced"); dialogs.length = 0;
    await page.evaluate(() => welcomeOpen()); await page.setInputFiles("#welcome [data-wcardfile]", X(f)); await page.waitForTimeout(800); st = await state();
    check(dialogs.some(m => /^Fichier \.charx refusé : /.test(m) && re.test(m)) && st.pers.length === 0 && st.app.length === 0, `refused: ${what} (${dialogs.join(" | ")})`);
  }

  /* 4 bis. review of 13 November, BC-08: a member named many times is read once and imported once per role; the image bytes really read are capped */
  await fresh("fr", "advanced"); dialogs.length = 0;
  await page.evaluate(() => welcomeOpen()); await page.setInputFiles("#welcome [data-wcardfile]", X("amp.charx")); txt = await dlgText(); await dlgOk(); st = await state();
  const nImg = st.app.reduce((n, v) => n + v.imgs.length, 0), nAssets = await page.evaluate(() => S.assets.length);
  check(nImg === 2 && nAssets === 2 && /119 image\(s\) en double, importée\(s\) une fois/.test(txt), `BC-08: one 1 MB member named by the icon and 120 emotions → 2 images (icon, one expression), 119 duplicates said (${nImg} images, ${nAssets} assets)`);
  await fresh("fr", "advanced"); dialogs.length = 0;
  await page.evaluate(() => { CHARX_LIM.imageBytes = 1.5 * 2 ** 20; welcomeOpen(); }); await page.setInputFiles("#welcome [data-wcardfile]", X("twobig.charx")); await page.waitForTimeout(1200); st = await state();
  check(dialogs.some(m => /^Fichier \.charx refusé : images de la carte trop volumineuses au total/.test(m)) && st.app.length === 0, `BC-08: over the total image bytes cap (lowered to 1.5 MB here, 256 MB in use) → refused, said plainly (${dialogs.join(" | ")})`);

  /* 5. dictionary: the same keys, non-empty, in the five languages */
  const html = fs.readFileSync(path.join(ROOT, "builder", "index.html"), "utf8");
  const line = html.split("\n").find(l => l.startsWith("/* welcome window and .charx import (COF 1.2.3) */")) || "";
  const dicts = {}; for (const m of line.matchAll(/Object\.assign\(I18N\.(\w+),(\{.*?\})\);/g)) dicts[m[1]] = JSON.parse(m[2]);
  const keys = Object.keys(dicts.en || {}).sort().join("\n");
  check(["en", "de", "es", "zh", "ja"].every(l => dicts[l] && Object.keys(dicts[l]).sort().join("\n") === keys && Object.values(dicts[l]).every(x => typeof x === "string" && x.trim())) && keys.length > 0, "welcome / charx dictionary: " + Object.keys(dicts.en || {}).length + " keys in en, de, es, zh, ja");
  const used = [...html.matchAll(/t\("([^"\\]*(?:\\.[^"\\]*)*)"\)/g)].map(m => JSON.parse('"' + m[1] + '"')).filter(k => /charx|accueil|Bienvenue/i.test(k));
  const missing = await page.evaluate(ks => ["en", "de", "es", "zh", "ja"].flatMap(l => ks.filter(k => !(k in I18N[l])).map(k => l + ":" + k)), used);
  check(missing.length === 0, "every .charx / welcome string the code uses is translated " + missing.join(" | "));
  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
