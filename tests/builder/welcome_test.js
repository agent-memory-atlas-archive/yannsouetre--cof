#!/usr/bin/env node
/* Builder (COF 1.2.3) — the welcome SCREEN (decided by Yann on 13 November: a full screen, not a popup) and the renamed modes.
   Shown at every opening, the builder's form NOT behind it (header, form, footer inert; opaque background); its own top bar: language,
   light / dark, ⚙ Paramétrage. Step 1: Créer (« Un personnage », « Un agent » greyed « bientôt · version 1.3 »), Ouvrir un .cof (the drop
   zone as tall as the two create choices), Importer. Step 2 after « Un personnage » (« ← Retour » goes back): Personnel (preselected) or
   Pro (greyed, 1.3); Manuel → Mode simple / Mode avancé (the stored mode, else simple) and « Commencer »; Assisté / Aléatoire / D'après une source (four tiles, « Automatique » gone) → without a
   usable AI setting, the line that says to configure the API with ⚙ Paramétrage and the button that opens the single settings panel.
   Keyboard: focus on « Un personnage », Tab kept inside, Escape = back (step 2) or continue with the form (step 1). « Ne plus afficher au
   démarrage »; ?nowelcome / #nowelcome skip it, ?welcome forces it; any file opened or imported goes straight in. Inside the builder: no
   « Ouvrir un .cof » in the header, 🏠 asks first when work is in progress (« Construire d'abord » / « Revenir à l'accueil »), the same
   confirmation for a .cof dropped on a builder that holds work; the mode button left of the right-hand group, the group does not move
   when the mode changes; ⚙ Paramétrage = the only AI form of the page (no other key field). Six languages, light and dark, no horizontal
   scroll at 390 px, the header on one line at 1440 px. Screenshots in <work-dir>/shots.
   Usage: node tests/builder/welcome_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-welcome-")));
const OWN_WORK = !process.argv[3];   // made here: removed when the run ends (it can weigh hundreds of MB); a folder given by the caller is kept
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const FX = path.join(ROOT, "tests", "fixtures", "platform-import");
const SHOTS = path.join(WORK, "shots"); fs.mkdirSync(SHOTS, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const src = path.join(WORK, "src10"); fs.rmSync(src, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), src, { recursive: true });   /* cof pack rewrites the folder it packs: never the repo's copy */
const clara = path.join(WORK, "clara.cof");
let r = py(["-m", "cof_cli.cli", "pack", src, "-o", clara]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);

const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const TITLE = { fr: "Bienvenue dans le builder COF", en: "Welcome to the COF builder", de: "Willkommen im COF-Builder", es: "Bienvenido al builder de COF", zh: "欢迎使用 COF builder", ja: "COF Builder へようこそ" };
const MODES = { fr: ["Mode simple", "Mode avancé"], en: ["Simple mode", "Advanced mode"], de: ["Einfacher Modus", "Erweiterter Modus"], es: ["Modo simple", "Modo avanzado"], zh: ["简易模式", "高级模式"], ja: ["シンプルモード", "詳細モード"] };

(async () => {
  await new Promise(r => server.listen(0, r)); const URL = `http://localhost:${server.address().port}/builder/`;
  const browser = await chromium.launch(); const errors = [];
  const open = async (opt = {}) => {
    const ctx = await browser.newContext({ viewport: opt.vp || { width: 1440, height: 900 }, colorScheme: opt.scheme || "light" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(o => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-lang", o.lang || "fr"); if (o.mode) localStorage.setItem("cof-mode", o.mode); else localStorage.removeItem("cof-mode"); localStorage.removeItem("cof-welcome"); } } catch (e) {} }, opt);
    const page = await ctx.newPage(); page.dialogs = []; page.answer = true;
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); (page.answer ? d.accept() : d.dismiss()).catch(() => {}); });
    await page.goto(URL + (opt.suffix || "")); await page.waitForTimeout(500); return page;
  };
  const on = p => p.evaluate(() => !!document.getElementById("welcome")?.classList.contains("on"));
  const focusIn = p => p.evaluate(() => !!document.activeElement?.closest("#welcome"));

  const step = p => p.evaluate(() => document.querySelector("#welcome.on .wstep")?.dataset.wstep || "");
  /* T4 (owner, 13 Nov. 19:12): no empty bordered bar at the top after the welcome screen — a `hidden` element is never shown (#importOrigin) */
  const emptyTop = q => q.evaluate(() => { const io = document.getElementById("importOrigin"); const bad = [];
    for (const el of document.querySelectorAll("body *")) { const r = el.getBoundingClientRect(); if (!r.height || !r.width || r.top > 260 || el.closest("#welcome,#dlg")) continue;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || !["DIV", "SECTION", "P", "ASIDE"].includes(el.tagName)) continue;
      const bw = ["Top", "Right", "Bottom", "Left"].some(k => parseFloat(cs["border" + k + "Width"]) > 0 && cs["border" + k + "Style"] !== "none");
      if (bw && !el.textContent.trim() && !el.querySelector("img,input,select,textarea,button,svg,canvas,video")) bad.push((el.id ? "#" + el.id : el.tagName.toLowerCase()) + "." + el.className); }
    return { io: io.hidden ? io.getBoundingClientRect().height : -1, bad }; });
  const toCreate = async p => { await p.click("#welcome [data-wtype=character]"); await p.waitForSelector("#welcome .wstep[data-wstep=create]"); };

  /* 1. at opening: a screen, keyboard */
  { const pw = await open(); const w = await pw.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const rows = [...document.querySelectorAll("#welcome .wrows li")].map(x => Math.round(x.getBoundingClientRect().height)); const d = r("#welcome .doors"), b = r("#welcome .wbottom"), l = r("#welcome .wnever"); const txt = document.querySelector("#welcome .wnever"); const rng = document.createRange(); rng.selectNodeContents(txt); const lines = [...rng.getClientRects()].map(x => Math.round(x.top)).filter((v, i, a) => a.indexOf(v) === i).length; return { rows, edges: [Math.round(b.left - d.left), Math.round(d.right - b.right)], lw: Math.round(l.width), dw: Math.round(d.width), lines }; });
    check(new Set(w.rows).size === 1 && w.edges.every(x => Math.abs(x) <= 1) && w.lw >= w.dw - 2, "W: « Importer »'s three rows the same height (" + w.rows.join("/") + "); the bottom line within the columns' edges, the label one sentence across their width " + JSON.stringify(w)); await pw.context().close(); }
  { const pw = await open(); check(/^\(le builder s'ouvrira directement sur un personnage vide, en création manuelle\)$/.test(await pw.textContent("#welcome [data-wneverwhere]")), "lot 5: « Ne plus afficher au démarrage » says where the builder then opens, in one short sentence (lot 8, C7)"); await pw.context().close(); }
  let p = await open();
  check(await on(p) && await step(p) === "start", "shown at the opening of the builder, step 1");
  check(await p.evaluate(() => { const w = document.getElementById("welcome"), cs = getComputedStyle(w); const r = w.getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight && !/rgba\(.*, 0\.\d+\)|transparent/.test(cs.backgroundColor) && cs.backdropFilter === "none" && document.querySelector("header").inert && document.querySelector("main").inert && document.getElementById("easy").inert; }), "a full screen: opaque background, no blur, the builder's header, form and footer inert behind it");
  check(await p.evaluate(() => { const t = document.querySelector("#welcome .wtop"); return !!t && !!t.querySelector("[data-wlang]") && !!t.querySelector("[data-wtheme]") && !!t.querySelector("[data-aiopen]") && !t.querySelector("[data-wmode]") && !document.querySelector("#welcome [data-wmode]") && !/Guide|complétude|📦/.test(t.textContent); }), "its own top bar: language, light / dark, ⚙ Paramétrage only (no mode toggle, no guide, score or size)");
  check(await p.evaluate(() => document.activeElement?.dataset?.wtype === "character"), "focus on « Un personnage »");
  check(await p.evaluate(() => { const w = document.getElementById("welcome"); return w.getAttribute("role") === "dialog" && w.getAttribute("aria-modal") === "true" && !!document.getElementById(w.getAttribute("aria-labelledby")); }), "role=dialog, aria-modal, labelled by its title");
  const geo = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const c = r("[data-wtype=character]"), a = r("[data-wtype=world]"), d = r("#welcome .wdrop"); return { c: Math.round(c.height), a: Math.round(a.height), span: Math.round(a.bottom - c.top), drop: Math.round(d.height), top: Math.round(d.top - c.top) }; });
  check(Math.abs(geo.c - geo.a) <= 2 && Math.abs(geo.drop - geo.span) <= 3 && Math.abs(geo.top) <= 3, "« Un personnage », « Un agent » and « Monde » the same size; the drop zone as tall as the three together (" + JSON.stringify(geo) + ")");
  check(await p.evaluate(() => { const a = document.querySelector("[data-wtype=agent]"); return a.classList.contains("later") && a.getAttribute("aria-disabled") === "true" && /bientôt/i.test(a.textContent) && /version 1\.3/.test(a.textContent); }), "« Un agent » greyed, « bientôt », says « version 1.3 »");
  check(await p.evaluate(() => { const w = document.querySelector("[data-wtype=world]"), ag = document.querySelector("[data-wtype=agent]"); return !!w && w.classList.contains("later") && w.getAttribute("aria-disabled") === "true" && /bientôt/i.test(w.textContent) && /Monde/.test(w.textContent) && /Un univers, ses lieux, son histoire, ses règles/.test(w.textContent) && w.getBoundingClientRect().top > ag.getBoundingClientRect().top && w.className === ag.className; }), "R9: a greyed « Monde » tile under « Agent », « bientôt », « Un univers, ses lieux, son histoire, ses règles », the same look");
  await p.click("[data-wtype=world]", { force: true }); check(await step(p) === "start" && /Monde.*prochaine version/.test(await p.textContent("#welcome .door.create .wsoon")), "« Monde » does not go further: a note says a later version");
  await p.click("[data-wtype=agent]", { force: true }); check(await step(p) === "start" && /1\.3/.test(await p.textContent("#welcome .door.create .wsoon")), "« Un agent » does not go further: a note says 1.3");
  check(await p.evaluate(() => { const soon = [...document.querySelectorAll("#welcome .door .wrows li.soon")]; const x = soon[0]; return soon.length === 1 && !!x && x.hasAttribute("data-wsoonimport") && /^Un export d'une plateforme d'IA/.test(x.querySelector(".t").textContent) && x.querySelector(".t small").textContent === "ChatGPT, Claude, Gemini…" && getComputedStyle(x.querySelector(".soonb")).textTransform === "uppercase" && /bientôt/i.test(x.querySelector(".soonb").textContent) && !x.querySelector("button") && !/Export ChatGPT|Export Claude|Export Gemini/.test(document.querySelector("#welcome").textContent); }),
    "« Importer »: one greyed tile « Un export d'une plateforme d'IA » (sub-line « ChatGPT, Claude, Gemini… », « BIENTÔT »), no button, no three export tiles");
  let inside = true; for (let i = 0; i < 30; i++) { await p.keyboard.press("Tab"); inside = inside && await focusIn(p); }
  for (let i = 0; i < 8; i++) { await p.keyboard.press("Shift+Tab"); inside = inside && await focusIn(p); }
  check(inside, "Tab and Shift+Tab stay inside the screen");
  await p.focus("[data-wtype=character]"); await p.keyboard.press("Enter"); await p.waitForTimeout(100);
  check(await step(p) === "create" && await p.evaluate(() => document.activeElement?.id === "wcTitle"), "Enter on « Un personnage »: step 2, focus on its title");
  const s2 = await p.evaluate(() => ({ back: !!document.querySelector("#welcome [data-wback]"), pers: document.querySelector("[data-wuse=personal]").getAttribute("aria-pressed"), pro: [document.querySelector("[data-wuse=pro]").classList.contains("later"), document.querySelector("[data-wuse=pro]").getAttribute("aria-disabled"), /bientôt · 1\.3/i.test(document.querySelector("[data-wuse=pro]").textContent)], hows: [...document.querySelectorAll("[data-whow]")].map(b => b.dataset.whow + ":" + b.getAttribute("aria-pressed")).join(","), modes: [...document.querySelectorAll("#welcome [data-wmode]")].map(b => b.dataset.wmode + ":" + b.getAttribute("aria-pressed")).join(","), start: document.querySelector("[data-wstart]")?.textContent }));
  check(s2.back && s2.pers === "true" && s2.pro.join() === "true,true,true", "step 2: « ← Retour », « Personnel » preselected, « Pro » greyed « bientôt · 1.3 »");
  check(s2.hows === "manual:true,guided:false,random:false,source:false" && s2.modes === "easy:true,advanced:false" && s2.start === "Commencer", "Manuel preselected, then Mode simple (none stored) / Mode avancé and « Commencer » (" + s2.modes + ")");
  await p.click("[data-wuse=pro]", { force: true }); check(await p.evaluate(() => document.querySelector("[data-wuse=personal]").getAttribute("aria-pressed") === "true" && /1\.3/.test(document.querySelector("#welcome .wq .wsoon").textContent)), "« Pro » cannot be chosen: a note says 1.3");
  await p.click("[data-whow=source]");
  const noai = await p.evaluate(() => ({ modes: document.querySelectorAll("#welcome [data-wmode]").length, line: document.querySelector("#welcome .wnoai")?.textContent || "", btn: !!document.querySelector("#welcome .wnoai [data-aiopen]"), dis: document.querySelector("[data-wstart]").disabled }));
  check(noai.modes === 0 && /Aucune IA n'est configurée/.test(noai.line) && /⚙ Paramétrage/.test(noai.line) && /en haut à droite/.test(noai.line) && noai.btn && noai.dis, "D'après une source without an AI setting: no simple / advanced choice, the line says to configure the API with ⚙ Paramétrage at the top right, a button, « Continuer » disabled");
  await p.click("#welcome .wnoai [data-aiopen]"); await p.waitForSelector("#dlg.on .aipanel");
  check(await p.evaluate(() => /Paramétrage/.test(document.querySelector("#dlg.on h3").textContent) && !!document.querySelector("#dlg [data-ai=provider]") && !!document.querySelector("#dlg [data-aitest]") && /jamais dans le fichier/.test(document.querySelector("#dlg .alock").textContent)), "the button opens the single settings panel (provider, « Tester la connexion », the key never goes into the file)");
  await p.selectOption("#dlg [data-ai=provider]", "openai"); check(await p.evaluate(() => !!document.querySelector("#dlg [data-ai=key]") && /Garder la clé sur cet appareil/.test(document.querySelector("#dlg .arem").textContent)), "per provider: a key field and « Garder la clé sur cet appareil »");
  await p.click("#dlg .dbtns button"); await p.waitForTimeout(100);
  check(/Pas de clé d'API pour OpenAI/.test(await p.textContent("#welcome .wnoai")) && await p.evaluate(() => document.querySelector("[data-wstart]").disabled), "back on step 2: OpenAI without a key is said, still disabled");
  await p.click("#welcome .wtop [data-aiopen]"); await p.selectOption("#dlg [data-ai=provider]", "mock"); await p.click("#dlg .dbtns button"); await p.waitForTimeout(100);
  check(await p.evaluate(() => !document.querySelector("#welcome .wnoai") && /Démo/.test(document.querySelector("#welcome .waiok").textContent) && !document.querySelector("[data-wstart]").disabled), "the demo chosen in the panel (top bar ⚙): the AI line, « Continuer » enabled");
  await p.click("[data-wstart]"); await p.waitForTimeout(150);
  check(await step(p) === "assist" && await p.evaluate(() => !!document.querySelector("#welcome #aDesc") && /Création d'après une source/.test(document.getElementById("wcTitle").textContent) && !document.querySelector("#welcome .aiset")), "« Continuer »: the assisted screen (its own form; no settings form in it)");
  await p.keyboard.press("Escape"); check(await step(p) === "create", "Escape on the assisted form: back to step 2");
  await p.click("[data-whow=manual]"); await p.keyboard.press("Escape"); check(await step(p) === "start", "Escape on step 2: back to step 1");
  await toCreate(p); await p.click("[data-wback]"); check(await step(p) === "start", "« ← Retour »: step 1");
  await p.keyboard.press("Escape");
  check(!(await on(p)) && await p.evaluate(() => MODE === "easy" && document.activeElement?.id === "e_name" && localStorage.getItem("cof-mode") === null && !document.querySelector("header").inert), "Escape on step 1: the form, Manuel in the preselected mode (Mode simple when none is stored), focus on the name");
  check(await p.evaluate(() => !document.getElementById("btnOpen") && !!document.getElementById("fileOpen")), "no « Ouvrir un .cof » button in the builder's header any more");
  { const t4 = await emptyTop(p); check(t4.io === 0 && !t4.bad.length, "Mode simple after the welcome screen: #importOrigin hidden has zero height, no empty bordered box at the top " + JSON.stringify(t4)); }
  await p.click("#btnWelcome"); check(await on(p) && await step(p) === "start", "🏠 on an empty builder: the welcome screen at once");
  await toCreate(p);
  { const gap = await p.evaluate(() => { const l = document.getElementById("wcModeL"), g = l && l.nextElementSibling; return l && g ? Math.round(g.getBoundingClientRect().top - l.getBoundingClientRect().bottom) : -1; });
    check(gap >= 6, `step 2: « Mode du builder » does not touch its buttons (${gap}px of air)`); }
  await p.click("#welcome [data-wmode=advanced]"); await p.click("[data-wstart]"); await p.waitForTimeout(200);
  check(!(await on(p)) && await p.evaluate(() => MODE === "advanced" && localStorage.getItem("cof-mode") === "advanced"), "Manuel + Mode avancé + « Commencer »: the builder in Mode avancé, remembered");
  check(await p.evaluate(() => document.getElementById("btnMode").textContent) === "Mode simple", "header button reads « Mode simple » in advanced mode");
  { const t4 = await emptyTop(p); check(t4.io === 0 && !t4.bad.length, "Mode avancé after the welcome screen: #importOrigin hidden has zero height, no empty bordered box at the top " + JSON.stringify(t4)); }
  /* header: order and stability */
  const order = await p.evaluate(() => [...document.querySelector("header").querySelectorAll("button,select")].filter(e => e.offsetParent !== null).map(e => e.id));
  check(order.join(",") === "btnGuide,btnMode,btnWelcome,langSel,btnTheme,btnAiSet", "header: Guide (left of the group), mode first of the right-hand group, 🏠, language, light / dark, ⚙ Paramétrage (" + order.join(",") + ")");
  const pos = () => p.evaluate(() => Object.fromEntries(["btnMode", "btnWelcome", "langSel", "btnTheme", "btnAiSet"].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [id, [Math.round(r.left), Math.round(r.right), Math.round(r.top)]]; })));
  const pA = await pos(); await p.click("#btnMode"); await p.waitForTimeout(150); const pE = await pos(); await p.click("#btnMode"); await p.waitForTimeout(150);
  check(JSON.stringify(pA) === JSON.stringify(pE), "the mode button and everything right of it stay in place when the mode changes (" + JSON.stringify(pA.btnMode) + " / " + JSON.stringify(pE.btnMode) + ")");
  /* 🏠 with work in progress */
  await p.fill("#identityList input[type=text]", "Lou"); await p.dispatchEvent("#identityList input[type=text]", "input");
  await p.click("#btnWelcome"); await p.waitForSelector("#dlg.on");
  const hd = await p.evaluate(() => ({ h: document.querySelector("#dlg.on h3").textContent, b: document.querySelector("#dlg .dbody").textContent, btns: [...document.querySelectorAll("#dlg .dbtns button")].map(x => x.textContent) }));
  check(hd.h === "Revenir à l'accueil ?" && /Toutes les modifications en cours seront perdues/.test(hd.b) && hd.btns.join("|") === "Annuler|Revenir à l'accueil|Construire d'abord", "🏠 with work in progress: « all changes in progress will be lost », « Construire d'abord » offered (" + hd.btns.join("|") + ")");
  await p.click("#dlg .dbtns button:first-child"); check(!(await on(p)) && await p.evaluate(() => S.identities[S.defaultIdentity].name === "Lou"), "Annuler: nothing lost");
  await p.click("#btnWelcome"); await p.click("#dlg .dbtns .primary"); await p.waitForTimeout(400);
  check(await p.evaluate(() => S._step === "build" && /Construire le \.cof/.test(document.querySelector("#dlg.on h3")?.textContent || "")), "« Construire d'abord »: the Fichier final step and the build confirmation");
  await p.click("#dlg .dx");
  await p.click("#btnWelcome"); await Promise.all([p.waitForNavigation(), p.click("#dlg .dbtns button:nth-child(2)")]); await p.waitForTimeout(500);
  check(await on(p) && !/welcome/.test(new (require("url").URL)(p.url()).search) && await p.evaluate(() => !S.identities[S.defaultIdentity].name), "« Revenir à l'accueil »: the welcome screen, the work gone, the URL clean");
  /* « Ne plus afficher » */
  await p.check("#welcome [data-wnever]");
  check(await p.evaluate(() => localStorage.getItem("cof-welcome")) === "off", "« Ne plus afficher au démarrage » stored");
  await p.reload(); await p.waitForTimeout(400);
  check(!(await on(p)) && await p.evaluate(() => MODE) === "advanced", "not shown at the next opening: Manuel in the stored mode");
  await p.click("#btnWelcome"); check(await p.isChecked("#welcome [data-wnever]"), "opened from the header, the box is ticked");
  await p.uncheck("#welcome [data-wnever]"); await p.reload(); await p.waitForTimeout(400);
  check(await on(p), "unticked: shown again at the opening");
  await p.context().close();
  for (const suf of ["?nowelcome", "#nowelcome"]) { p = await open({ suffix: suf }); check(!(await on(p)), `${suf} skips it`); await p.context().close(); }
  p = await open({ mode: "easy" }); await toCreate(p);
  check(await p.evaluate(() => document.querySelector("#welcome [data-wmode=easy]").getAttribute("aria-pressed") === "true"), "a stored mode is preselected on step 2");
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
  check(await p.evaluate(() => MODE === "easy" && document.getElementById("btnMode").textContent === "Mode avancé"), "a mode stored before 1.2.3 (cof-mode = easy) still opens the simple mode");
  await p.context().close();

  /* 2. the doors */
  p = await open();
  await p.setInputFiles("#fileOpen", clara); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(500);
  check(!(await on(p)) && await p.evaluate(() => (S.loadedManifest.name || S.identities[S.defaultIdentity].name) === "Clara Mercier" && MODE === "advanced"), "« Ouvrir un .cof »: straight in; a file the simple mode cannot show opens in Mode avancé");
  /* a .cof dropped on a builder that holds work: the same confirmation */
  const b64 = fs.readFileSync(clara).toString("base64");
  const dropOn = (sel, b) => p.evaluate(([b, sel]) => { const bin = atob(b); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], "clara2.cof")); document.querySelector(sel).dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); }, [b, sel]);
  await dropOn("#nav", b64); await p.waitForSelector("#dlg.on");
  const dd = await p.evaluate(() => ({ h: document.querySelector("#dlg.on h3").textContent, b: document.querySelector("#dlg .dbody").textContent, btns: [...document.querySelectorAll("#dlg .dbtns button")].map(x => x.textContent) }));
  check(dd.h === "Ouvrir ce .cof ?" && /clara2\.cof/.test(dd.b) && /toutes les modifications en cours seront perdues/.test(dd.b) && dd.btns.includes("Construire d'abord"), "a .cof dropped on a builder that holds work: the same confirmation (" + dd.btns.join("|") + ")");
  await p.click("#dlg .dbtns button:first-child"); check(await p.evaluate(() => !document.querySelector("#dlg.on")), "Annuler: the file is not opened");
  await p.context().close();
  p = await open();
  await p.evaluate(b => { const bin = atob(b); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], "clara.cof")); document.querySelector("#welcome .wdrop").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); }, b64);
  await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 });
  check(!(await on(p)), "a .cof dropped on the welcome screen opens through the same path");
  check(await p.evaluate(() => [...document.querySelectorAll("input[type=password]")].filter(i => !i.closest("#dlg")).length === 0 && !document.getElementById("ai_key") && !document.getElementById("ai_url")), "the single settings panel: no other key field anywhere in the page");
  await p.context().close();
  p = await open({ lang: "en" });
  const clickDlgs = async (until, n = 8) => { for (let i = 0; i < n; i++) { if (await until()) return; const has = await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 8000 }).catch(() => null); if (!has) return; await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(300); } };
  await p.setInputFiles("#welcome [data-wcaifile]", [path.join(FX, "caitools-card.json"), path.join(FX, "Wren_Calloway_TavernHistory.zip")]);
  await clickDlgs(() => p.evaluate(() => Object.keys(S.memories || {}).length > 0 && !document.querySelector("#dlg.on")));
  const cai = await p.evaluate(() => ({ on: !!document.getElementById("welcome")?.classList.contains("on"), cards: Object.values(variants("personality")).filter(v => v.kind === "card").length, name: S.identities[S.defaultIdentity].name, mem: Object.keys(S.memories).length, step: S._step, mode: MODE }));
  check(!cai.on && cai.cards === 1 && /Wren/.test(cai.name) && cai.mem > 1 && cai.step === "memories", "« Un export Character.AI »: the card and the conversations through the existing import (" + JSON.stringify(cai) + ")");
  await p.context().close();
  p = await open({ mode: "easy" });
  await p.setInputFiles("#welcome [data-wcardfile]", path.join(FX, "caitools-card.png")); await clickDlgs(() => p.evaluate(() => Object.values(variants("personality")).some(v => v.kind === "card") && !document.querySelector("#dlg.on")));
  check(await p.evaluate(() => MODE === "easy" && Object.values(variants("personality")).some(v => v.kind === "card") && document.querySelectorAll("#e_icons .easy-icon.done").length >= 1), "« Une carte de personnage » (PNG) in simple mode: the simple-mode card import");
  await p.context().close();

  /* 3. six languages, header, layout, screenshots */
  for (const l of Object.keys(TITLE)) {
    p = await open({ lang: l });
    const t = await p.evaluate(() => document.getElementById("wcTitle").textContent);
    const tile = await p.evaluate(() => { const x = document.querySelector("#welcome [data-wsoonimport]"); return x ? [x.querySelector(".t").firstChild.textContent, x.querySelector(".t small").textContent, x.querySelector(".soonb").textContent] : null; });
    const TILE = { fr: "Un export d'une plateforme d'IA", en: "An AI platform export", de: "Ein Export einer KI-Plattform", es: "Una exportación de una plataforma de IA", zh: "AI 平台的导出文件", ja: "AI プラットフォームのエクスポート" };
    check(!!tile && tile[0] === TILE[l] && /ChatGPT/.test(tile[1]) && tile[2].trim() && (l === "fr" || tile[2] !== "bientôt"), `${l}: the import tile « ${tile && tile.join(" / ")} »`);
    await toCreate(p);
    const mb = await p.evaluate(() => [document.getElementById("btnMode").textContent, [...document.querySelectorAll("#welcome [data-wmode]")].map(b => b.textContent)]);
    await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
    const hdr = await p.evaluate(() => document.querySelector("header").offsetHeight);
    check(t === TITLE[l] && mb[0] === MODES[l][1] && mb[1].join("|") === MODES[l].join("|") && hdr < 70, `${l}: title, « ${MODES[l][0]} / ${MODES[l][1]} » on step 2 (the header offers « ${MODES[l][1]} »), header on one line at 1440 px (${hdr}px)`);
    await p.context().close();
    p = await open({ lang: l, vp: { width: 390, height: 844 } });
    const scr = async () => p.evaluate(() => { const b = document.querySelector("#welcome .wbox"); return { page: document.documentElement.scrollWidth, win: document.getElementById("welcome").scrollWidth, box: b.scrollWidth - b.clientWidth, w: innerWidth }; });
    const sc1 = await scr(); await toCreate(p); await p.click("[data-whow=source]"); const sc2 = await scr();
    check([sc1, sc2].every(sc => sc.page <= sc.w && sc.win <= sc.w && sc.box <= 0), `${l}: no horizontal scroll at 390 px, step 1 and step 2 (${JSON.stringify([sc1, sc2])})`);
    await p.context().close();
  }
  p = await open({ lang: "fr" }); await p.selectOption("#welcome [data-wlang]", "de"); check(await p.evaluate(() => document.getElementById("wcTitle").textContent === "Willkommen im COF-Builder" && LANG === "de" && document.getElementById("langSel").value === "de"), "language changed from the screen's own selector: the screen and the builder follow"); 
  const th0 = await p.evaluate(() => document.documentElement.dataset.theme || ""); await p.click("#welcome [data-wtheme]"); check(await p.evaluate(t0 => (document.documentElement.dataset.theme || "") !== t0, th0), "light / dark from the screen's own button"); await p.context().close();
  for (const [w, h, tag] of [[1440, 900, "desktop"], [390, 844, "mobile"]]) for (const scheme of ["light", "dark"]) for (const l of ["fr", "en"]) {
    p = await open({ lang: l, vp: { width: w, height: h }, scheme }); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(SHOTS, `welcome-${tag}-${scheme}-${l}.png`) });
    await toCreate(p); await p.screenshot({ path: path.join(SHOTS, `welcome-step2-${tag}-${scheme}-${l}.png`) });
    await p.click("[data-whow=source]"); await p.screenshot({ path: path.join(SHOTS, `welcome-step2-noapi-${tag}-${scheme}-${l}.png`) });
    await p.context().close();
  }
  check(fs.readdirSync(SHOTS).filter(f => /^welcome-.*\.png$/.test(f)).length === 24, "24 screenshots (step 1, step 2 Manuel, step 2 D'après une source without API; 1440×900 and 390×844, light and dark, fr and en) in " + SHOTS);
  check(errors.length === 0, "no page errors " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
