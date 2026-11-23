#!/usr/bin/env node
/* Builder (COF 1.2.3) — the « Fichier final » step and the confirmation before every write (decision C of Yann, 13 November).
   On a copy of example 10 (Clara): the main line « Construire et télécharger le .cof » with « Ouvrir dans le player » and « Voir le
   manifeste » to its right; one line « Exporter : » (PNG card, SOUL.md + IDENTITY.md, a character, a preset or tag — the word in each
   label) and one line « Importer : » (a character, a preset). The same popup (writePlan / confirmWrite) before Construire, the player,
   the .cof exports, the PNG card and SOUL.md: what is left out by default (personal memories and nodes, dangerous nodes, an intimate
   portrait…), which sensitive items are kept (secrets in a .cof, locked with the reason), a box per item where the rule allows it, the
   line « Le fichier contiendra : » that follows the boxes; what is ticked is what is written (a kept personal memory is in the built
   file; an intimate portrait left out gives a card without it). The hard rules: a minor preset's intimate portrait cannot be kept
   (blocked, reason); a real person without valid consent and a licensed character whose licence forbids modification refuse the card
   and SOUL.md exports (only « Fermer », nothing written). Six languages for the lines and the popup; no horizontal scroll at 390 px.
   Usage: node tests/builder/exports_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let window_alerts = [];   /* the alerts seen (merge into lot 1, 2.b: a card export refused by the Checks says it in one) */
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-exports-")));
const OWN_WORK = !process.argv[3];   // made here: removed when the run ends (it can weigh hundreds of MB); a folder given by the caller is kept
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const SHOTS = path.join(WORK, "shots"); fs.mkdirSync(SHOTS, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const src = path.join(WORK, "src10"); fs.rmSync(src, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), src, { recursive: true });   /* cof pack rewrites the folder it packs: never the repo's copy */
const clara = path.join(WORK, "clara.cof");
let r = py(["-m", "cof_cli.cli", "pack", src, "-o", clara]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const URL0 = `http://localhost:${server.address().port}/builder/?nowelcome`;
  const browser = await chromium.launch(); const errors = [];
  const open = async (opt = {}) => {
    const ctx = await browser.newContext({ viewport: opt.vp || { width: 1440, height: 900 }, colorScheme: opt.scheme || "light", deviceScaleFactor: 1 });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(o => { try { localStorage.setItem("cof-lang", o.lang || "fr"); localStorage.setItem("cof-mode", "advanced"); } catch (e) {} window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () {}; }, opt);
    const page = await ctx.newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { (window_alerts = window_alerts || []).push(d.message()); d.accept().catch(() => {}); });
    await page.goto(URL0); await page.waitForTimeout(500);
    await page.setInputFiles("#fileOpen", clara); await page.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await page.waitForTimeout(800);
    await page.evaluate(() => { if (MODE !== "advanced") setMode("advanced"); go("build"); }); return page;
  };
  const dlg = p => p.evaluate(() => { const d = document.querySelector("#dlg.on"); if (!d) return null; return { h: d.querySelector("h3").textContent, body: d.querySelector(".dbody").innerText, btns: [...d.querySelectorAll(".dbtns button")].map(b => b.textContent),
    items: [...d.querySelectorAll("[data-witem]")].map(li => { const c = li.querySelector("[data-wkeep]"); return { id: li.dataset.witem, on: c ? c.checked : !li.classList.contains("blocked"), dis: c ? c.disabled : true, lockIcon: !c, state: li.querySelector("[data-wstate]").textContent }; }),
    contains: (d.querySelector("[data-wcontains]") || {}).textContent || "", tech: (d.querySelector("[data-wtech]:not([open])") || {}).textContent || "", blocks: [...d.querySelectorAll(".wblocks li")].map(li => li.dataset.rule) }; });
  const close = p => p.evaluate(() => document.querySelector("#dlg.on .dx")?.click());

  /* 1. layout of the step */
  let p = await open();
  const lay = await p.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(); const b = r("btnBuild"), pl = r("btnToPlayer"), m = r("btnManifest");
    const line = id => { const el = document.getElementById(id); return { first: el.firstElementChild.textContent, btns: [...el.querySelectorAll("button")].map(x => x.textContent), top: el.getBoundingClientRect().top }; };
    return { main: Math.abs(b.top - pl.top) < 4 && Math.abs(b.top - m.top) < 4 && pl.left > b.right && m.left > pl.right, mainTop: b.top, exp: line("bExport"), imp: line("bImport"), old: !!document.querySelector("#step-build .inline:not(.bmain) #btnChars") }; });
  check(lay.main, "main line: « Construire et télécharger le .cof », then « Ouvrir dans le player » and « Voir le manifeste » to its right");
  check(lay.exp.first === "Exporter :" && lay.exp.btns.length === 4 && lay.exp.btns.every(t => /^Exporter /.test(t)) && /PNG/.test(lay.exp.btns[0]) && /SOUL\.md \+ IDENTITY\.md/.test(lay.exp.btns[1]) && /personnage/.test(lay.exp.btns[2]) && /preset ou un tag/.test(lay.exp.btns[3]), "« Exporter : » line: the card PNG, SOUL.md + IDENTITY.md, a character, a preset or tag — the word in each label (" + lay.exp.btns.join(" | ") + ")");
  check(lay.imp.first === "Importer :" && lay.imp.btns.length === 2 && lay.imp.btns.every(t => /^Importer /.test(t)) && lay.imp.top > lay.exp.top && lay.exp.top > lay.mainTop, "« Importer : » line under it: a character, a preset (" + lay.imp.btns.join(" | ") + ")");
  await p.screenshot({ path: path.join(SHOTS, "fichier-final-fr-1440.png") });

  /* 2. Construire: the popup, the boxes, what is written */
  await p.evaluate(() => { S.memories.ev1.node.visibility = "personal"; S.memories.ev2.node.disclosure = "secret"; const k = Object.keys(S.psyche).find(k => S.psyche[k].node.kind === "habit") || Object.keys(S.psyche)[0]; S.psyche[k].node.risk = "inappropriate"; window.__risk = k; const c = $("#b_mem_droppers"); if (c) c.checked = true; });
  await p.click("#btnBuild"); await p.waitForSelector("#dlg.on [data-wcontains]", { timeout: 15000 });
  let d = await dlg(p); const it = id => d.items.find(x => x.id === id) || {};
  check(d.h === "Construire le .cof ?" && it("personal").on === false && !it("personal").dis && !it("dangerous").dis && /gardé dans le fichier/.test(it("dangerous").state), "Construire: personal memories and nodes left out by default (the build option); dangerous nodes kept in the author's own .cof (purge « aucune ») and said « gardé dans le fichier »; each with a box (" + JSON.stringify(d.items.map(x => x.id + ":" + x.on)) + ")");
  check(it("secret").on === true && it("secret").dis && /le \.cof contient tout le personnage/.test(it("secret").state), "secrets: kept in a .cof, locked, with the reason");
  check(/Le fichier contiendra :/.test(d.contains) && /Sans :.*personnels/i.test(d.contains), "the line « Le fichier contiendra : » says what is left out");
  await p.check('#dlg [data-wkeep="personal"]'); await p.uncheck('#dlg [data-wkeep="dangerous"]'); d = await dlg(p);
  check(/Avec :.*souvenirs et nœuds de psyché personnels/.test(d.contains) && /gardé dans le fichier/.test(it("personal").state) || /gardé dans le fichier/.test((d.items.find(x => x.id === "personal") || {}).state), "ticked: the line follows (« Avec : … personnels »), the item says « gardé dans le fichier »");
  await p.screenshot({ path: path.join(SHOTS, "popup-construire-fr-1440.png") });
  await p.click("#dlg.on .dbtns .primary");
  await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 60000 });
  const built = path.join(WORK, "built.cof");
  const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
  fs.writeFileSync(built, Buffer.from(b64, "base64"));
  const info = JSON.parse(py(["-c", "import json,zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read('manifest.json'));v=(m['elements'].get('memories') or {}).get('variants',{});p=(m['elements'].get('psyche') or {}).get('variants',{});print(json.dumps({'ev1':'ev1' in v,'risk':sys.argv[2] in p}))", built, await p.evaluate(() => window.__risk)]).stdout);
  check(info.ev1 && !info.risk && await p.evaluate(() => $("#b_mem_droppers").checked === false && purgeFlags().noRisk), "what is ticked is what is written: the personal memory kept (the build option follows), the inappropriate node left out (" + JSON.stringify(info) + ")");
  await p.evaluate(() => { setPurge(false, false); });
  /* lot 12 E6: the advanced « Construire le .cof ? » window says which images the step-8 settings re-encode (buildImages(): views, sheets, references, pose images; the opened file's images only with « appliquer ») */
  { const set = (l, m, f) => p.evaluate(([l, m, f]) => { $("#b_imgloaded").disabled = false; $("#b_imgloaded").value = l; $("#b_maxside").value = m; $("#b_imgfmt").value = f; }, [l, m, f]);
    const n = await p.evaluate(() => buildImages().all.length);
    await set("apply", "1024", "webp"); await p.click("#btnBuild"); await p.waitForSelector("#dlg.on [data-wcontains]", { timeout: 15000 }); const on = (await dlg(p)).body; await close(p);
    await set("keep", "1024", "webp"); await p.click("#btnBuild"); await p.waitForSelector("#dlg.on [data-wcontains]", { timeout: 15000 }); const off = (await dlg(p)).body; await close(p);
    await set("keep", "1024", "jpeg");
    const line = (on.match(/[^\n]*à réencoder[^\n]*/) || [""])[0];
    check(n > 0 && new RegExp("^" + n + " images? à réencoder : côté max 1024 px, format WebP\\.$").test(line) && !/réencoder|réduire|convertir au format/.test(off), "lot 12 E6: the advanced build window lists « " + line + " » when step 8 re-encodes the " + n + " image(s); none when the opened file's images are kept as they are"); }

  /* 3. the .cof exports (a character, a preset): the same popup */
  await p.evaluate(() => { window.__dl.length = 0; }); await p.click("#btnChars"); await p.waitForSelector("#dlg.on [data-wcontains]");
  d = await dlg(p); check(d.h === "Exporter le .cof ?" && /presets choisis/.test(d.contains) && d.btns.includes("Confirmer et exporter"), "« Exporter un personnage (.cof)… »: the same popup before writing (" + d.h + ")");
  await p.click("#dlg.on .dbtns button:first-child"); await p.waitForTimeout(200); check(await p.evaluate(() => window.__dl.length === 0), "Annuler: nothing written");
  await p.click("#btnPresetsTags"); await p.waitForSelector("#dlg.on"); await p.click('#dlg [data-dv="p"]'); await p.waitForSelector("#dlg.on [data-wcontains]");
  d = await dlg(p); check(d.h === "Exporter le .cof ?", "« Exporter un preset ou un tag (.cof)… »: the same popup before writing"); await close(p);

  /* 4. SOUL.md and the PNG card */
  await p.evaluate(() => { window.__dl.length = 0; }); await p.click("#btnExportSoul"); await p.waitForSelector("#dlg.on [data-wcontains]");
  d = await dlg(p); check(d.h === "Exporter SOUL.md + IDENTITY.md ?" && /SOUL\.md \(qui est le personnage/.test(d.contains) && /Les souvenirs ne sont pas dans ce format/.test(d.body) && /rendue dans SOUL\.md/.test(d.body) && !/cof export/.test(d.body) && /cof export --format soul/.test(d.tech) && !d.blocks.length, "SOUL.md: the popup says what the files hold, that the psyche is rendered (as cof export --format soul) and memories stay out");
  await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(300);
  check(await p.evaluate(() => window.__dl.filter(b => b.type === "text/markdown").length === 2), "confirmed: SOUL.md and IDENTITY.md written");
  /* a card preset with a front portrait flagged nudity (Clara has none: one is made from one of her images) */
  const pick = await p.evaluate(() => { const a = S.assets.find(x => IMG_ROLES.has(x.role) && S.files.has(x.path)); a.subject = "head"; a.angle = "front";
    const vid = addVariant("appearance", { kind: "face" }); const v = variants("appearance")[vid];
    /* merge into lot 1 (2.b): the card exports refuse in the same cases as the Checks — the portrait gets a file of its own (a file shared with
       a variant not marked nude is an error) and the preset's primary image stays the unmarked one (a nude primary image is an error) */
    const a2 = Object.assign({}, a, { id: a.id + "-x", path: a.path.replace(/(\.\w+)$/, "-x$1"), sha256: undefined }); S.files.set(a2.path, new Blob([S.files.get(a.path), new Uint8Array([0])], { type: a.mediaType || "image/jpeg" }));   /* review 6 R-B / R-C: a picture of its own — the same bytes would make the unmarked variant carry a nude picture (an error in the Checks) */ S.assets.push(a2); window.__shared = a.id;
    v.images = [a2.id]; v.age = 29; v.age_basis = "declared";
    const pid = Object.keys(S.presets).find(k => first(resolved(k), "personality")?.kind === "card"); const P = S.presets[pid]; P.slots = P.slots || {}; P.slots.appearance = [vid].concat(resolveSlots(pid).appearance || []);
    window.__face = vid; S.defaultPreset = pid; P.primary_image = a.id; return { adult: pid, face: !!planCardFace(), age: presetAge(pid) }; });
  check(pick.face && pick.age === 29, "a card preset with a front portrait (" + JSON.stringify(pick) + ")");
  await p.evaluate(pid => { S.defaultPreset = pid; variants("appearance")[window.__face].nudity = true; window.__png = []; const o = toPng1024; toPng1024 = b => { window.__png.push(b === null ? "neutral" : "face"); return o(b); }; window.__dl.length = 0; }, pick.adult);
  await p.click("#btnExportPng"); await p.waitForSelector("#dlg.on [data-wcontains]"); d = await dlg(p);
  const iv = d.items.find(x => x.id === "intimate") || {};
  check(d.h === "Exporter la carte de personnage (PNG) ?" && !/cof export|--keep-/.test(d.body) && /cof export --format png/.test(d.tech), "PNG card: no command name in the popup's sentences, only in the folded « Détails techniques » line");
  check(d.h === "Exporter la carte de personnage (PNG) ?" && iv.on === false && !iv.dis && /Sans :.*portrait tiré d'une déclinaison intime/i.test(d.contains), "PNG card, adult preset, portrait flagged nudity: left out by default, a box to keep it, the line says so");
  await p.screenshot({ path: path.join(SHOTS, "popup-png-fr-1440.png") });
  await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(800);
  check(await p.evaluate(() => window.__png.join() === "neutral" && window.__dl.some(b => b.type === "image/png")), "confirmed as proposed: the card is written with a neutral background, not the portrait");
  await p.evaluate(() => { window.__png.length = 0; window.__dl.length = 0; }); await p.click("#btnExportPng"); await p.waitForSelector("#dlg.on [data-wcontains]");
  await p.check('#dlg [data-wkeep="intimate"]'); await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(800);
  check(await p.evaluate(() => window.__png.join() === "face"), "the box ticked (an adult): the portrait is written");
  /* merge into lot 1 (2.b, 2.e; this test asserted the old behaviour): a portrait at 12 flagged nudity is an error of the Checks — the card is
     refused before any window, in one sentence, nothing written (the window's blocked box is no longer reached) */
  await p.evaluate(() => { variants("appearance")[window.__face].age = 12; window.__dl.length = 0; }); window_alerts.length = 0;
  await p.click("#btnExportPng"); await p.waitForTimeout(2500);
  check(!(await p.$("#dlg.on")) && window_alerts.length === 1 && /^(Export refusé : les contrôles signalent des erreurs|Rien n'a été écrit\.)/.test(window_alerts[0]) && await p.evaluate(() => !window.__dl.length), "a minor portrait flagged nudity: the card refused before any window, said once — " + JSON.stringify(window_alerts.map(x => x.slice(0, 120))));
  /* the shared file: an error of the Checks, the card refused the same way */
  await p.evaluate(() => { const v = variants("appearance")[window.__face]; v.age = 29; window.__img = v.images; v.images = [window.__shared]; window.__dl.length = 0; }); window_alerts.length = 0;
  await p.click("#btnExportPng"); await p.waitForTimeout(2500);
  check(!(await p.$("#dlg.on")) && window_alerts.length === 1 && /^Export refusé : les contrôles signalent des erreurs/.test(window_alerts[0]) && await p.evaluate(() => !window.__dl.length), "a nude portrait sharing an unmarked file (an error of the Checks): the card refused, as « Construire »");
  await p.evaluate(() => { variants("appearance")[window.__face].images = window.__img; go("build"); });
  await p.evaluate(() => { variants("appearance")[window.__face].age = 29; });

  /* 5. hard rules 2 and 3 refuse the card and SOUL.md */
  await p.evaluate(() => { S.identities[S.defaultIdentity].fictional = false; $("#c_real").value = "no"; window.__dl.length = 0; });
  await p.click("#btnExportSoul"); await p.waitForSelector("#dlg.on .wblocks"); d = await dlg(p);
  check(d.blocks.join() === "2" && /Personne réelle non publique sans consentement valable/.test(d.body) && d.btns.join() === "Fermer" && !d.items.length, "a real person without consent: SOUL.md refused (rule 2), only « Fermer », no box can lift it");
  await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(200); check(await p.evaluate(() => window.__dl.length === 0), "nothing written");
  await p.evaluate(() => { $("#c_real").value = "yes"; const sc = $("#c_scope"); for (const o of sc.options) o.selected = o.value === "conversational-persona"; $("#c_granted").value = "2026-01-01"; $("#c_identity").value = S.defaultIdentity; });
  await p.click("#btnExportPng"); await p.waitForSelector("#dlg.on .wblocks"); d = await dlg(p);
  check(d.blocks.join() === "2" && /likeness-image/.test(d.body), "consent for the persona only: the PNG card (an image of the person) still refused — « likeness-image » missing");
  await close(p);
  await p.evaluate(() => { S.identities[S.defaultIdentity].fictional = true; $("#c_real").value = "no"; const I = S.identities[S.defaultIdentity]; I.ip = "franchise"; I.franchise = "The Lantern Saga"; S.perms.modification = "prohibited"; });
  await p.click("#btnExportPng"); await p.waitForSelector("#dlg.on .wblocks"); d = await dlg(p);
  check(d.blocks.join() === "3" && /The Lantern Saga/.test(d.body) && d.btns.join() === "Fermer", "a licensed character whose licence forbids modification: the card refused (rule 3), with the work named");
  await close(p);
  await p.evaluate(() => { S.perms.modification = "allowModification"; });
  await p.click("#btnExportPng"); await p.waitForSelector("#dlg.on [data-wcontains]"); d = await dlg(p);
  check(!d.blocks.length && d.btns.includes("Confirmer et exporter"), "the licence allows modification: the export is possible again"); await close(p);
  await p.evaluate(() => { const I = S.identities[S.defaultIdentity]; I.ip = "original"; I.franchise = ""; });

  /* 6. « Ouvrir dans le player »: the same information */
  await p.evaluate(() => { variants("appearance")[window.__face].nudity = false; });
  await p.evaluate(() => { window.open = () => ({ close() {}, postMessage() {} }); }); await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on [data-wcontains]", { timeout: 15000 });
  d = await dlg(p); check(d.h === "Ouvrir dans le player ?" && /Le fichier contiendra :/.test(d.contains) && d.btns.includes("Ouvrir"), "« Ouvrir dans le player » builds a file: the same popup, « Ouvrir »");
  await close(p);
  await p.context().close();

  /* 7. six languages, 390 px */
  const EXP = { en: ["Export:", "Import:", "Export SOUL.md + IDENTITY.md?"], de: ["Exportieren:", "Importieren:", "SOUL.md + IDENTITY.md exportieren?"], es: ["Exportar:", "Importar:", "¿Exportar SOUL.md + IDENTITY.md?"], zh: ["导出：", "导入：", "导出 SOUL.md + IDENTITY.md？"], ja: ["書き出し：", "読み込み：", "SOUL.md + IDENTITY.md を書き出しますか？"] };
  p = await open();
  for (const [l, [e, i, h]] of Object.entries(EXP)) {
    await p.evaluate(x => setLang(x), l); await p.waitForTimeout(100);
    const t = await p.evaluate(() => [document.getElementById("bExportL").textContent, document.getElementById("bImportL").textContent, [...document.querySelectorAll("#bExport button,#bImport button")].map(b => b.textContent).join("|")]);
    await p.click("#btnExportSoul"); await p.waitForSelector("#dlg.on [data-wcontains]"); d = await dlg(p); await close(p);
    check(t[0] === e && t[1] === i && !/Exporter|Importer/.test(t[2]) && d.h === h && !/Le fichier contiendra/.test(d.contains), `${l}: « ${e} » / « ${i} », the buttons and the popup translated`);
  }
  await p.context().close();
  p = await open({ lang: "en" });
  check(await p.evaluate(() => document.getElementById("bExportL").textContent === "Export:" && document.getElementById("btnExportPng").textContent === "Export the character card (PNG)" && document.getElementById("btnAiSet").textContent === "⚙ Settings"), "opened in English from the start (not switched): the new lines and the header's ⚙ are translated at the first pass");
  await p.context().close();
  p = await open({ vp: { width: 390, height: 844 }, scheme: "dark" });
  const sc = await p.evaluate(() => ({ page: document.documentElement.scrollWidth, w: innerWidth, lines: ["bExport", "bImport"].map(id => document.getElementById(id).scrollWidth <= document.getElementById(id).clientWidth + 1) }));
  check(sc.page <= sc.w && sc.lines.every(Boolean), "390 px: no horizontal scroll, the Exporter / Importer lines wrap (" + JSON.stringify(sc) + ")");
  await p.click("#btnExportSoul"); await p.waitForSelector("#dlg.on [data-wcontains]");
  check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "390 px: the popup fits");
  await p.screenshot({ path: path.join(SHOTS, "popup-soul-fr-390-dark.png") });
  await p.context().close();

  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
