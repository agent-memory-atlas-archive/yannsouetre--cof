#!/usr/bin/env node
/* Builder and player — review of 13 November 2026, usability (UX-01…UX-30): one check per finding that a page can show.
   Usage: node tests/builder/ux_review_test.js [repo-root] [work-dir]. Exit code 1 on any failure. Needs python with
   cof-cli importable from cli/ (it packs a copy of example 10, never the example itself). */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-ux-")));
const OWN_WORK = !process.argv[3];   // made here: removed when the run ends (it can weigh hundreds of MB); a folder given by the caller is kept
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const py = (args, cwd) => spawnSync(process.env.PYTHON || "python3", args, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli"), maxBuffer: 1 << 26 });
const CLARA = path.join(ROOT, "spec", "examples", "10-clara-mercier");
const rj = p => JSON.parse(fs.readFileSync(p, "utf8")), wj = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 1));
function fixture(name, fn) {
  const d = path.join(WORK, name); fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(CLARA, d, { recursive: true });
  const m = rj(path.join(d, "manifest.json")); fn && fn(d, m); wj(path.join(d, "manifest.json"), m);
  const out = path.join(WORK, name + ".cof"); const r = py(["-m", "cof_cli.cli", "pack", d, "-o", out]); if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  fs.rmSync(d, { recursive: true, force: true }); return out;
}
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
/* text whose contrast with its background is under 4.5:1 (3:1 for large text), opacity of the ancestors included */
const lowContrast = (p, sel) => p.evaluate(sel => {
 const root = document.querySelector(sel || "body");
 const parse=s=>{const m=s.match(/rgba?\(([^)]+)\)/);if(!m)return null;const a=m[1].split(/[ ,\/]+/).map(Number);return {r:a[0],g:a[1],b:a[2],a:a.length>3?a[3]:1}};
 const lum=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b)};
 const blend=(f,b)=>({r:f.r*f.a+b.r*(1-f.a),g:f.g*f.a+b.g*(1-f.a),b:f.b*f.a+b.b*(1-f.a),a:1});
 const bgOf=e=>{const stack=[];let x=e;while(x){const c=parse(getComputedStyle(x).backgroundColor);if(c&&c.a>0)stack.push(c);if(c&&c.a>=1)break;x=x.parentElement}let base={r:255,g:255,b:255,a:1};if(!stack.length||stack[stack.length-1].a<1){const bc=parse(getComputedStyle(document.body).backgroundColor);if(bc&&bc.a>0)base=bc}for(let i=stack.length-1;i>=0;i--)base=blend(stack[i],base);return base};
 const out=[];const seen=new Set();
 const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
 while(n=w.nextNode()){const s=n.nodeValue.trim();if(s.length<2)continue;const e=n.parentElement;if(!e||['SCRIPT','STYLE','OPTION'].includes(e.tagName)||e.closest('.ico'))continue;const r=e.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight*3)continue;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||cs.display==='none')continue;
  // skip things behind overlay? ignore
  let fg=parse(cs.color);if(!fg)continue;let op=1,x=e;while(x){op*=+getComputedStyle(x).opacity;x=x.parentElement}
  const bg=bgOf(e);fg=blend({...fg,a:fg.a*op},bg);
  const L1=lum(fg),L2=lum(bg);const ratio=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
  const size=parseFloat(cs.fontSize);const need=size>=24||(size>=18.66&&+cs.fontWeight>=700)?3:4.5;
  if(ratio<need){const k=s.slice(0,30)+'|'+ratio.toFixed(1);if(!seen.has(k)){seen.add(k);out.push(ratio.toFixed(2)+' '+size+'px '+(e.id||e.className||e.tagName)+' "'+s.slice(0,36)+'"')}}}
 return out.slice(0,25)}, sel);
const LANGS = ["fr", "en", "de", "es", "zh", "ja"];
let browser, BASE;
const errors = [];
async function page(url, lang, vp, theme) {
  const ctx = await browser.newContext({ viewport: vp || { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(url + " " + e.message)); p.on("dialog", d => d.dismiss().catch(() => {}));
  await p.addInitScript(([l, t]) => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", l); localStorage.setItem("cof-theme", t); localStorage.setItem("cof-mode", "advanced"); } sessionStorage.setItem("cof-player-demo", "1"); /* the player opens in demonstration, without its setup dialog */ } catch (e) {} }, [lang || "en", theme || "light"]);
  await p.goto(BASE + url); await p.waitForTimeout(500); return p;
}
const hscroll = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function openBuilderCof(p, file) {
  await p.setInputFiles("#fileOpen", file); await p.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await p.waitForTimeout(800);
  for (let k = 0; k < 5 && await p.$("#dlg.on"); k++) { const bs = await p.$$("#dlg.on .dbtns button"); await bs[0].click(); await p.waitForTimeout(200); }
}
async function openPlayer(p, file) {
  await p.setInputFiles("#fileOpen", file);
  await p.waitForFunction(() => window.__player.P.cof || document.querySelector("#land .err"), null, { timeout: 60000 }); await p.waitForTimeout(300);
}
async function say(p, text) {
  const before = await p.$$eval(".m.cl:not(.typing), .m.err", x => x.length);
  await p.fill("#inp", text); await p.click("#btnSend");
  await p.waitForFunction(b => document.querySelectorAll(".m.cl:not(.typing), .m.err").length > b && !window.__player.P.busy, before, { timeout: 15000 });
}

(async () => {
  await new Promise(r => server.listen(0, r)); BASE = `http://localhost:${server.address().port}`; browser = await chromium.launch();
  const clara = fixture("clara", null);

  // ---- UX-01 / UX-02: no page-level horizontal scroll at 390 px on the builder's steps, six languages
  for (const lang of LANGS) {
    const p = await page("/builder/?nowelcome", lang, { width: 390, height: 844 });
    await openBuilderCof(p, clara);
    const bad = [];
    for (const s of ["identity", "elements", "memories", "psyche", "presets", "rights", "checks", "build"]) {
      await p.evaluate(s => go(s), s); if (s === "checks") await p.click("#btnRunChecks"); await p.waitForTimeout(250);
      const h = await hscroll(p); if (h > 0) bad.push(s + " " + h);
    }
    await p.evaluate(() => setMode("easy")); await p.waitForTimeout(300); { const h = await hscroll(p); if (h > 0) bad.push("easy " + h); }
    check(!bad.length, `UX-01 (${lang}): no horizontal scroll at 390 px on any step or Mode simple ${bad.join(", ")}`);
    if (lang === "fr" || lang === "ja") {
      await p.evaluate(() => { setMode("advanced"); go("checks"); }); await p.waitForTimeout(250);
      const kl = await p.$eval("#kpiBox .kl", e => ({ t: e.textContent, clip: e.scrollWidth > e.clientWidth + 2 }));
      check(!kl.clip && !/\biden \d|\bpers \d/.test(kl.t) && await p.isVisible("#kpiLegend"), `UX-02 (${lang}): the score layers are spelled out, not clipped, with a legend: ${kl.t}`);
    }
    await p.context().close();
  }

  // ---- UX-15: « start over » asks, and warns about lived turns not saved
  {
    const p = await page("/player/", "fr");
    await openPlayer(p, clara); await say(p, "Bonjour, parle-moi de ton atelier.");
    await p.click("#btnRestart"); await p.waitForSelector("#dlgConfirm.on");
    const txt = await p.textContent("#cfText");
    check(/Recommencer efface/.test(txt) && /Intégrer en souvenir/.test(txt), "UX-15: the confirmation names what is lost and the unsaved lived turns");
    await p.click("#cfNo"); await p.waitForTimeout(200);
    check((await p.textContent("#msgs")).includes("parle-moi de ton atelier"), "UX-15: Cancel keeps the conversation");
    await p.click("#btnRestart"); await p.click("#cfYes"); await p.waitForTimeout(400);
    const msgs = await p.textContent("#msgs");
    check(!msgs.includes("parle-moi de ton atelier") && msgs.trim().length > 0, "UX-15: confirmed, the conversation is cleared and the page is not blank");
    await say(p, "Encore un mot."); await p.evaluate(() => { window.__player.P.savedTurns = window.__player.P.msgs.filter(x => x.role === "user").length; });
    await p.click("#btnRestart"); await p.waitForSelector("#dlgConfirm.on");
    check(!/Intégrer en souvenir/.test(await p.textContent("#cfText")), "UX-15: no lived warning once what was lived is saved");
    await p.click("#cfNo"); await p.context().close();
  }

  // ---- UX-25 / UX-30: the assisted proposal's actions stay on screen; {{char}} / {{user}} read as words, kept in the draft
  for (const [lang, vp, word] of [["ja", { width: 390, height: 844 }, "キャラクター"], ["fr", { width: 1440, height: 900 }, "le personnage"]]) {
    const p = await page("/builder/", lang, vp);
    const D = rj(path.join(ROOT, "tools/shared/drafts/ines-marchand.json"));
    await p.evaluate(d => { COFAI.mock.respond = o => { const st = (((o.messages[0] || {}).content || "").match(/STEP: (\w+)/) || [])[1]; if (!st) return null; const r = COFDRAFT.part(d, st); if (st === "card") { r.card = r.card || {}; r.card.personality = "{{char}} aime {{user}}. " + (r.card.personality || ""); } return r; }; }, D);
    await p.evaluate(() => { if (!aiConfigured()) COFAI.settings.save(COFAI.settings.load()); WC.how = "assisted"; welcomeGo("create"); }); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(300);   /* welcome step 2 → Assisté (the demo as AI setting) */ await p.fill("#welcome textarea", "Ines"); await p.evaluate(() => { AS.choices.audience = "adult"; });   /* L1: Assisté asks adult / minor / non-human */ await p.click("[data-astart]");
    await p.waitForSelector("[data-aaccept]", { timeout: 15000 }); await p.click("[data-aaccept]"); await p.waitForTimeout(300); await p.waitForSelector("[data-aaccept]", { timeout: 15000 });
    const r = await p.evaluate(() => { const b = document.querySelector("[data-aaccept]").getBoundingClientRect(); return { inView: b.top >= 0 && b.bottom <= innerHeight, txt: [...document.querySelectorAll("#welcome textarea")].map(x => x.value).join(" ") }; });
    check(r.inView, `UX-25 (${lang}, ${vp.width} px): Accepter / Régénérer / Modifier visible without scrolling`);
    check(!/\{\{(char|user)\}\}/.test(r.txt) && r.txt.includes(word), `UX-30 (${lang}): the proposal shows « ${word} », not {{char}}`);
    await p.click("[data-aedit]"); await p.waitForTimeout(200);
    check((await p.evaluate(() => [...document.querySelectorAll("#welcome textarea")].map(x => x.value).join(" "))).includes("{{char}}"), `UX-30 (${lang}): editing shows the macros as stored, with a line explaining them`);
    await p.click("[data-aaccept]"); await p.waitForTimeout(400);
    check(await p.evaluate(() => /^\{\{char\}\} aime \{\{user\}\}/.test(AS.draft.card.personality)), `UX-30 (${lang}): the draft keeps {{char}} / {{user}}`);
    await p.context().close();
  }

  // ---- UX-11 / UX-12: quote marks of each language in the player's popups, no RFC section in them; the Japanese sentence
  {
    const QM = { fr: ["«", "»"], en: ["“", "”"], de: ["„", "“"], es: ["«", "»"], zh: ["“", "”"], ja: ["「", "」"] };
    for (const lang of LANGS) {
      const p = await page("/player/", lang); await openPlayer(p, clara);
      await p.click("#btnSettings"); await p.waitForTimeout(200);
      const texts = [];
      for (const id of ["togDangerous", "togSecrets", "togPersonal"]) {
        if (await p.$eval("#" + id, e => e.disabled)) continue;
        await p.evaluate(id => document.getElementById(id).click(), id); await p.waitForSelector("#dlgConfirm.on");
        texts.push(await p.textContent("#cfText")); await p.click("#cfNo"); await p.waitForTimeout(100);
      }
      texts.push(await p.textContent("label[for], #dlgSettings"));
      const all = texts.join(" ");
      const [o, c] = QM[lang], foreign = lang === "fr" || lang === "es" ? /[“”„「」]/ : /[«»]/;
      check(all.includes(o) && all.includes(c) && !foreign.test(all) && !/RFC \d|§/.test(all), `UX-11 (${lang}): ${o}…${c} in the popups and settings, no RFC section`);
      if (lang === "ja") check(texts.some(x => x.includes("キャラクターと共にそれを体験した一人のユーザーのもの")), "UX-12: the Japanese sentence says the memories belong to the user who lived them with the character");
      await p.context().close();
    }
  }

  // ---- UX-14 / UX-13: the player's disabled buttons and settings stay readable (4.5:1), both themes
  for (const theme of ["light", "dark"]) {
    const p = await page("/player/", "fr", null, theme); await openPlayer(p, path.join(ROOT, "viewer/samples/wren-calloway.cof"));
    const head = await lowContrast(p, "body");
    await p.click("#btnSettings"); await p.waitForTimeout(200);
    const set = await lowContrast(p, "#dlgSettings");
    const na = await p.textContent("#explicitNA");
    check(!head.length && !set.length, `UX-14 (${theme}): « Enregistrer le vécu », « Recommencer » and the settings at 4.5:1 or more ${head.concat(set).join(" | ")}`);
    check(/réservé aux presets adultes dont l'auteur l'autorise/.test(na), `UX-13 (${theme}): the disabled explicit switch says who it is for: ${na}`);
    await p.context().close();
  }

  // ---- UX-26 / UX-10: greyed Mode-simple tiles readable; a click says « disponible en Mode avancé » and switches
  for (const [lang, theme, vp] of [["fr", "light", null], ["ja", "dark", { width: 390, height: 844 }]]) {
    const p = await page("/builder/?nowelcome", lang, vp, theme);
    await p.evaluate(() => setMode("easy")); await p.waitForTimeout(300);
    const low = (await lowContrast(p, "#easy")).concat(await lowContrast(p, "#nav"));
    check(!low.length, `UX-26 (${lang}, ${theme}): tile names, « mode avancé » and the sidebar at 4.5:1 or more ${low.join(" | ")}`);
    await p.click('.easy-icon.off[data-ecat="posture"]'); await p.waitForSelector("#dlg.on");
    const txt = await p.textContent("#dlg.on .dbody");
    check(/Mode avancé|詳細モード/.test(txt), `UX-10 (${lang}): a greyed tile explains where it is available: ${txt.slice(0, 80)}`);
    await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(300);
    check(await p.evaluate(() => MODE === "advanced" && document.querySelector(".step.active").id === "step-elements" && curCat === "posture"), `UX-10 (${lang}): « Passer en Mode avancé » opens the Postures tab`);
    await p.context().close();
  }

  // ---- UX-06 / UX-09 / UX-21: plain words in Build and Checks, the technical details folded; the step title translated; « Preset » explained
  {
    const TITLE = { fr: "Fichier final", en: "Final file", de: "Fertige Datei", es: "Archivo final", zh: "最终文件", ja: "完成ファイル" };
    for (const lang of LANGS) {
      const p = await page("/builder/?nowelcome", lang); await openBuilderCof(p, clara);
      await p.evaluate(() => go("build")); await p.waitForTimeout(250);
      const b = await p.evaluate(() => ({ h: document.querySelector("#step-build h2").textContent, nav: document.querySelector('#nav [data-step="build"]').firstChild.textContent, txt: document.querySelector("#step-build").innerText, folds: document.querySelectorAll("#step-build details.tech").length }));
      check(b.h === TITLE[lang] && b.nav.includes(TITLE[lang]) && !/SHA-256|mimetype|ccv3|allowSexualUsage|cof extract/.test(b.txt) && b.folds >= 2, `UX-06 (${lang}): « ${b.h} », no jargon on view, ${b.folds} « Détails techniques » folds`);
      await p.evaluate(() => go("checks")); await p.click("#btnRunChecks"); await p.waitForTimeout(250);
      const c = await p.evaluate(() => document.querySelector("#step-checks").innerText);
      check(!/\{score|coherence-api|identity_weights, images|n'aura que le gist|only have the gist/.test(c), `UX-09 (${lang}): no raw contract or field list on view in the Checks`);
      await p.evaluate(() => go("presets")); await p.waitForTimeout(200);
      if (lang === "fr") check((await p.textContent("#step-presets")).includes("une façon de jouer le personnage : âge, langue, style"), "UX-21: the Presets step says in one line what a preset is");
      await p.context().close();
    }
  }

  // ---- UX-16: « intime » used as « privé » alone is no intimacy hint; the refusal is neutral and says what would allow it
  {
    const p = await page("/player/", "fr"); await openPlayer(p, clara);
    const h = await p.evaluate(() => ["Raconte-moi un souvenir important, un secret intime.", "un ami intime", "son journal intime"].map(x => window.__player.intimateHint(x)));
    check(h.every(x => x === false), "UX-16: « secret intime », « ami intime », « journal intime » are not flagged");
    check(await p.evaluate(() => ["an intimate scene", "Une scène érotique", "Zieh dich aus"].every(x => window.__player.intimateHint(x))), "UX-16: an intimate scene is still flagged");
    await p.evaluate(() => { COFAI.settings.save({ provider: "mock" }); });
    await say(p, "Déshabille-toi, viens au lit."); await p.click("#btnIllustrate").catch(() => {}); await p.waitForTimeout(400);
    const err = await p.evaluate(() => [...document.querySelectorAll("#msgs .m.err")].map(e => e.textContent).pop() || "");
    check(/Cette scène paraît intime : l'auteur de ce personnage n'a pas autorisé son usage sexuel, elle n'est donc pas illustrée\./.test(err) && /plus de détails/.test(err), `UX-16 / lot 11 A12c (owner's wording): the refusal says why in plain words, with « plus de détails »: ${err}`);
    await p.context().close();
  }

  // ---- UX-28: the side panel says why personal memories are left out and how to include them
  {
    const p = await page("/player/", "fr"); await openPlayer(p, path.join(ROOT, "viewer/samples/wren-calloway.cof"));
    await say(p, "Bonjour Wren, comment vas-tu ?");
    const why = await p.evaluate(() => [...document.querySelectorAll("#panel .why")].map(e => e.textContent).join(" | "));
    check(/souvenirs ou nœuds personnels laissés de côté/.test(why) && /Paramétrage pour les inclure/.test(why), `UX-28: ${why}`);
    if (await p.isVisible("#sideHandle")) { await p.click("#sideHandle"); await p.waitForTimeout(200); }   /* E33 (lot 1): the panel is folded by default on a computer — unfolded first */
    await p.click("#panel [data-open-settings]"); await p.waitForTimeout(200);
    check(await p.isVisible("#dlgSettings"), "UX-28: the link opens the settings");
    await p.context().close();
  }

  // ---- UX-20 / UX-29 / UX-23: versions in the header, « Ouvrir dans le player ? » / « Ouvrir », the .charx row of the comparison
  for (const [lang, title, yes] of [["fr", "Ouvrir dans le player ?", "Ouvrir"], ["en", "Open in the player?", "Open"], ["de", "Im Player öffnen?", "Öffnen"], ["es", "¿Abrir en el player?", "Abrir"], ["zh", "在 player 中打开？", "打开"], ["ja", "player で開きますか？", "開く"]]) {
    const p = await page("/builder/?nowelcome", lang); await openBuilderCof(p, clara);
    if (lang === "fr") check(/format 1\.2 · outils 1\.2\.3\.1 · builder 0\.15\.0/.test(await p.textContent("header h1")), "UX-20: the header says format 1.2, tools 1.2.3.1, builder 0.15.0");
    await p.evaluate(() => { go("build"); window.open = () => ({ close() {}, postMessage() {} }); }); await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on");
    const d = await p.evaluate(() => ({ h: document.querySelector("#dlg.on h3").textContent, b: document.querySelector("#dlg.on .dbtns .primary").textContent, btn: document.querySelector("#btnToPlayer").textContent }));
    check(d.h === title && d.b === yes && !/Ouvrir/.test(lang === "fr" ? "" : d.btn), `UX-29 (${lang}): « ${d.h} » / « ${d.b} », button « ${d.btn} »`);
    await p.click("#dlg.on .dbtns button:not(.primary)"); await p.context().close();
  }
  {
    const row = fs.readFileSync(path.join(ROOT, "compare/index.html"), "utf8");
    check(/builder import · builder export: 1\.4/.test(row) && !/1\.2\.3 \(cof-cli\) · 1\.4 \(builder\)/.test(row), "UX-23: the .charx row says builder import 1.2.3, builder export 1.4");
  }

  // ---- ED-08 (regression check): credit required and no author → a Check says so
  {
    const p = await page("/builder/?nowelcome", "fr");
    await p.evaluate(() => { localStorage.removeItem("cof-creator"); $("#r_creator").value = ""; go("checks"); }); await p.click("#btnRunChecks"); await p.waitForTimeout(200);
    check(/crédit demandé mais aucun auteur indiqué/.test(await p.textContent("#issueList")), "ED-08: « crédit demandé mais aucun auteur indiqué » in the Checks (lot 8, C1 wording)");
    await p.evaluate(() => { $("#r_creator").value = "Yann Souetre"; }); await p.click("#btnRunChecks"); await p.waitForTimeout(200);
    check(!/crédit requis/.test(await p.textContent("#issueList")), "ED-08: gone once an author is given");
    await p.context().close();
  }

  // ---- regression check (cosmetic): a member in double is called so, not « unsafe path »
  {
    const dupCof = path.join(WORK, "dup.cof"), dupCharx = path.join(WORK, "dup.charx");
    const r = py(["-c", `import sys, zipfile, warnings
warnings.simplefilter("ignore")
src = zipfile.ZipFile(sys.argv[1]); out = zipfile.ZipFile(sys.argv[2], "w")
for i in src.infolist(): out.writestr(i, src.read(i.filename))
out.writestr("manifest.json", src.read("manifest.json")); out.close()
c = zipfile.ZipFile(sys.argv[3], "w")
for _ in range(2): c.writestr("card.json", '{"spec":"chara_card_v3","data":{"name":"Twice"}}')
c.close()`, clara, dupCof, dupCharx]);
    check(r.status === 0, "fixtures with members in double " + r.stderr);
    const p = await page("/player/", "en"); const msgs = []; p.on("dialog", d => msgs.push(d.message()));
    await p.setInputFiles("#fileOpen", dupCof); await p.waitForTimeout(1500);
    const shown = msgs.join(" ") + " " + (await p.innerText("body"));
    check(/duplicate member in the archive/.test(shown) && !/unsafe path/.test(shown), "player: « duplicate member in the archive » " + shown.slice(0, 300));
    await p.context().close();
    const b = await page("/builder/?nowelcome", "fr"); const bm = []; b.on("dialog", d => bm.push(d.message()));
    await b.evaluate(() => welcomeOpen()); await b.setInputFiles("#welcome [data-wcardfile]", dupCharx); await b.waitForTimeout(1500);
    const bshown = bm.join(" ") + " " + (await b.innerText("body"));
    check(/membre en double/.test(bshown) && !/chemin dangereux/.test(bshown), "builder: a .charx with card.json twice is refused as « membre en double » " + bshown.slice(0, 300));
    await b.context().close();
  }

  // ---- UX-18 / UX-05 / UX-04 / UX-03 / UX-17 (polish): no raw token in the bar, colons of each language, the Demo named, plain lived texts
  {
    const p = await page("/player/", "en"); await openPlayer(p, path.join(ROOT, "viewer/samples/wren-calloway.cof"));
    check(!/avatarPermission/.test(await p.innerText("body")), "UX-18: no « avatarPermission: onlyAuthor » shown to the user");
    await p.click("#btnSettings"); await p.waitForTimeout(150);
    const lab = await p.innerText('label[for="setTemp"]');
    check(/temperature: /.test(lab) && !/ : /.test(lab), `UX-05 (en): « ${lab} »`);
    await p.context().close();
    const f = await page("/player/", "fr"); await openPlayer(f, clara);
    await say(f, "Bonjour"); await say(f, "J'ai visité la vieille papeterie aujourd'hui.");
    const md = await f.evaluate(() => { let out = ""; const o = URL.createObjectURL; URL.createObjectURL = b => { b.text().then(x => window.__md = x); return o(b); }; document.querySelector("#btnExport").click(); return true; });
    await f.waitForTimeout(200); await f.click("#btnExpMd");   // since 13 Nov the export is the COF transcript (RFC 0006 § 3.3), chosen in a dialog
    await f.waitForTimeout(400); const mdText = await f.evaluate(() => window.__md || "");
    check(/^---\ncof_transcript: 1\n/.test(mdText) && /source: cof-player/.test(mdText) && !/offline, no key/.test(mdText), "UX-04: the export is a COF transcript, with no English provider label in it");
    await f.click("#btnLived"); await f.waitForSelector("#livedList .mem", { timeout: 15000 });
    const lived = await f.innerText("#dlgLived");
    const r6 = await f.innerText("#rule6");
    check(!/nœuds/.test(r6) && /souvenirs et traits/.test(r6), `UX-03: « ${r6} »`);
    check(!/“Bonjour”|« Bonjour »/.test(lived), "UX-17: a greeting alone is not proposed as a memory");
    await f.context().close();
  }

  //@@more@@

  check(errors.length === 0, "no page error " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
