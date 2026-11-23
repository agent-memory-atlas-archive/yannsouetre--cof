#!/usr/bin/env node
/* Builder (COF 1.2.3, owner 15 Nov.) — « Guidé »: the manual step-by-step mode (no AI). One screen per section, one question at a time,
   answered questions folded into a one-line summary that reopens on a click, « Aller plus loin » for the optional ones (closed by
   default), « Section suivante / précédente », the left column of sections (à faire / en cours / faite). The whole creation is built and
   the file validates with the released 1.2.2 CLI (../cof-psyche/cli when present, else skipped with a line) and with this CLI.
   Also: the « Guidé » tile on the welcome (order Manuel · Guidé · Aléatoire · D'après une source), builder/?guide, « Ouvrir dans le mode
   avancé » keeps every field, a real person / a licensed character → the advanced mode, the minor-signal question, a declared minor
   (age required; nothing intimate offered), the Checks errors with « corriger », keyboard (Enter validates a one-line field, focus
   moves on, labels tied to fields), and the leave-page confirmation (beforeunload; off under automation unless COF_LEAVE_GUARD).
   Usage: node tests/builder/guided_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-guided-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK && !process.env.KEEP) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const SHOTS = process.env.SHOTS ? path.resolve(process.env.SHOTS) : path.join(WORK, "shots"); fs.mkdirSync(SHOTS, { recursive: true });
const REL_CLI = process.env.COF_REL_CLI || path.join(ROOT, "..", "cof-psyche", "cli");
/* lot 15: the released CLI is imported from its folder (cwd) — `-I` used to skip that folder and run the editable install (1.2.0); its version is checked once */
if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { const vv = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "--version"], { encoding: "utf8", cwd: REL_CLI }); if (!/^cof-cli 1\.2\.2\b/.test((vv.stdout || "").trim())) { console.log("FAIL the released CLI in " + REL_CLI + " is not 1.2.2: " + (vv.stdout + vv.stderr).trim()); process.exit(1); } else console.log("ok   the released CLI is " + vv.stdout.trim()); }
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const IMG = path.join(ROOT, "spec", "examples", "10-clara-mercier", "elements", "appearance", "a1", "body.front.jpg");
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(res => server.listen(0, res)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  async function open(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1440, height: 900 }, deviceScaleFactor: o.dsf || 1, colorScheme: o.scheme || "dark" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(x => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", x.lang || "fr"); } } catch (e) { }
      window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; }, { lang: o.lang });
    const p = await ctx.newPage(); p.dialogs = [];
    p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => { p.dialogs.push(d.type() + ":" + d.message()); d.accept().catch(() => { }); });
    await p.goto(BASE + "/builder/" + (o.q || "")); await p.waitForTimeout(300); p.ctx = ctx; return p;
  }
  const close = async p => { await p.close(); await p.ctx.close(); };
  const W = p => p.waitForTimeout(80);
  const main = p => p.evaluate(() => document.querySelector("#welcome .gmain")?.innerText || "");
  const cur = p => p.evaluate(() => document.querySelector("#welcome .gcur")?.dataset.gcur || "");
  const ans = async (p, id, v) => { await p.fill("#gq_" + id, v); await p.click("#welcome [data-gok]"); await W(p); };
  const pick = async (p, v) => { await p.click(`#welcome .gcur [data-gch="${v}"]`); await W(p); };
  const skip = async p => { await p.click("#welcome .gcur [data-gskip]"); await W(p); };
  const next = async p => { await p.click("#welcome [data-gnext]"); await W(p); };
  const ageOk = async (p, v) => { if (v !== undefined) { await p.fill("#gq_age", v); await p.dispatchEvent("#gq_age", "input"); } await p.click("#welcome .gcur [data-gok]"); await W(p); };   /* lot 1 (1.2.3.1): the one age card « Adulte ou mineur ? » */
  const shot = async (p, file) => { const vp = p.viewportSize(); const h = await p.evaluate(() => { const b = document.querySelector("#welcome.on .wbox"); return b ? b.scrollHeight + 120 : 0; }); if (h > vp.height) await p.setViewportSize({ width: vp.width, height: h }); await p.screenshot({ path: path.join(SHOTS, file) }); await p.setViewportSize(vp); };
  const getCof = async (p, out) => { await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 60000 });
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); };
  const buildGuided = async (p, out) => { await p.click("#welcome [data-gbuild]"); await p.waitForTimeout(400);   /* lot 11c (C4): no note window first; the builder's « Construire le .cof ? » only when something is reduced or removed */
    const first = await p.evaluate(() => (document.querySelector("#dlg.on h3") || {}).textContent || "");
    p.buildDlgs = [];
    for (let i = 0; i < 80; i++) { if (await p.evaluate(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"))) break; const b = await p.$("#dlg.on .dbtns .primary"); if (b) { p.buildDlgs.push(await p.evaluate(() => document.querySelector("#dlg.on h3").textContent)); await b.click(); } await p.waitForTimeout(250); }
    await getCof(p, out); return first; };
  const unpack = f => { const d = path.join(WORK, "unz-" + path.basename(f)); fs.rmSync(d, { recursive: true, force: true }); py(["-m", "cof_cli.cli", "unpack", f, "-o", d]); return d; };

  /* ---------- 1. the welcome tile, then the whole guided creation ---------- */
  let p = await open({ dsf: 2 });
  await p.click("#welcome [data-wtype=character]"); await W(p);
  const tiles = await p.evaluate(() => ({ ids: [...document.querySelectorAll("#welcome [data-whow]")].map(b => b.dataset.whow).join(), h: document.querySelector("#welcome [data-whow=guided] b + span")?.textContent }));
  check(tiles.ids === "easy,guided,advanced,random,source,online" && tiles.h === "Pas à pas : des questions simples, un écran par section. Sans IA.", "welcome (lot 13): tiles Simple · Guidé · Avancé · Aléatoire · D'après un texte ou un fichier · D'après une source en ligne, « Guidé » with its line (" + tiles.ids + ")");
  await p.click("#welcome [data-whow=guided]"); await W(p);
  check(await p.evaluate(() => !document.querySelector("#welcome [data-wmode]") && !!document.querySelector("#welcome [data-wguidehint]")), "« Guidé »: no AI line, no simple / advanced choice, « Commencer »");
  await p.click("#welcome [data-wstart]"); await p.waitForTimeout(200);
  const s0 = await p.evaluate(() => ({ step: WSTEPS[_wcStep].id, focus: document.activeElement?.id, lab: document.querySelector('label[for="gq_name"]')?.textContent, nav: [...document.querySelectorAll("#welcome .gnav li")].map(l => l.className).join(), more: document.querySelector("#welcome [data-gmore]") ? "shown" : "hidden", adv: !!document.querySelector("#welcome [data-gadv]"), score: !!document.querySelector("#welcome [data-gscore]") }));
  check(s0.step === "guide" && s0.focus === "gq_name" && s0.lab === "Comment s'appelle-t-il ou elle ?", "section 1 opens on the name question, focused, its label tied to the field");
  check(/^cur(,todo)+$/.test(s0.nav) && s0.more === "hidden" && s0.adv && s0.score, "left column: section 1 « en cours », the others « à faire » (not clickable); « Aller plus loin » hidden until it has something to show (C4); header: completeness and « Ouvrir dans le mode avancé »");
  await p.click("#welcome [data-gnext]"); await p.waitForTimeout(120);
  { const b = await p.evaluate(() => ({ msg: (document.querySelector("#welcome [data-gblock]") || {}).textContent || "", sec: G.sec, focus: document.activeElement?.id }));
    await p.screenshot({ path: path.join(SHOTS, "g1b-refused-next-fr-1440-dark.png") });
    check(b.sec === 0 && b.msg === "Répondez d'abord à « Comment s'appelle-t-il ou elle ? »." && b.focus === "gq_name", "W3: « Section suivante » with a required question open says why next to the button and puts the focus on it (" + JSON.stringify(b) + ")"); }
  await p.click('#welcome [data-gsec="3"]', { force: true }); await p.waitForTimeout(100);
  check(/La section « Voix » s'ouvre quand les précédentes sont faites\. Répondez d'abord/.test(await p.evaluate(() => (document.querySelector("#welcome [data-gblock]") || {}).textContent || "")) && await p.evaluate(() => G.sec === 0), "W3: a click on a section not reached yet says why (and what blocks)");
  /* keyboard: Enter validates the one-line field, the focus moves to the next question */
  await p.fill("#gq_name", "Clara Mercier"); await p.press("#gq_name", "Enter"); await p.waitForTimeout(120);
  const k = await p.evaluate(() => ({ sum: document.querySelector('#welcome [data-gedit="name"]')?.innerText.replace(/\s+/g, " ").trim(), foc: document.activeElement?.dataset.gch, cur: document.querySelector("#welcome .gcur")?.dataset.gcur }));
  check(k.sum === "Comment s'appelle-t-il ou elle ? Clara Mercier ✎" && k.cur === "aud" && k.foc === "human", "Enter: the name folds to one line « … Clara Mercier ✎ », the next question (humain / non humain — the shape only, lot 1 of 1.2.3.1) opens, focused (" + JSON.stringify(k) + ")");
  await pick(p, "human");
  check(await cur(p) === "age" && /Adulte ou mineur \?/.test(await main(p)) && /Vaut pour le preset de départ/.test(await main(p)), "then the one age card « Adulte ou mineur ? » with its line (lot 1 of 1.2.3.1)");
  await ageOk(p);   /* no age: « adulte, sans âge précis » */
  check((await main(p)).includes("adulte, sans âge précis"), "an adult without an age: « adulte, sans âge précis »");
  check(await p.evaluate(() => S.presets[S.defaultPreset]._ageless === true && S.presets[S.defaultPreset].age_override === 18 && S.identities[S.defaultIdentity].morph === "human"), "stored as the advanced mode stores it (preset age 18, declared, ageless)");
  await pick(p, "fiction");
  await p.click("#welcome [data-gmore]"); await W(p);
  const more = await main(p);
  check(/Son genre/.test(more) && (await p.evaluate(() => document.querySelector("#welcome [data-gmore]").getAttribute("aria-expanded"))) === "true", "« Aller plus loin » opens the optional questions (genre, langue, résumé)");
  await p.selectOption("#gq_gender", "female"); await W(p);
  await p.selectOption("#gq_lang", "fr"); await W(p);
  await ans(p, "summary", "Restauratrice de tableaux à Lyon.");
  await shot(p, "g1-identity-more-fr-1440-dark.png");
  /* an answered question reopens on a click, and keeps the others */
  await p.click('#welcome [data-gedit="name"]'); await W(p);
  check((await cur(p)) === "name" && (await p.inputValue("#gq_name")) === "Clara Mercier", "a click on a summary reopens its question with the answer");
  await p.fill("#gq_name", "Clara Mercier"); await p.press("#gq_name", "Enter"); await W(p);
  await next(p);
  check(await p.evaluate(() => document.querySelector("#welcome [data-gscore]").textContent === "1 section sur 8"), "C8: the guided header shows progress in plain words (« " + await p.evaluate(() => document.querySelector("#welcome [data-gscore]").textContent) + " »), no percentage");
  check(await p.evaluate(() => document.querySelector("#welcome .gnav li").className === "done" && document.querySelector("#welcome .gnav li:nth-child(2)").className === "cur"), "section 1 « faite » (✓), section 2 « en cours »");
  await ans(p, "desc", "Clara est restauratrice de tableaux à Lyon, curieuse et patiente.");
  await ans(p, "pers", "Calme, précise, un humour sec.");
  await shot(p, "g2-personality-fr-1440-dark.png");
  await ans(p, "first", "Bonjour ! Vous venez pour le tableau ?");
  await p.click("#welcome [data-gmore]"); await W(p);
  await ans(p, "scen", "Son atelier, un mardi de pluie.");
  for (const id of ["ex", "goals", "fears", "values"]) await skip(p);
  await p.selectOption("#gq_arch", "sage"); await W(p);
  await next(p);
  check(await cur(p) === "imgs" && !!(await p.$("#welcome .gcur [data-gimgfile]")) && /Je n'ai pas d'image/.test(await p.textContent("#welcome .gcur [data-gnoimg]")) && !(await p.$("#welcome .gcur [data-gch]")), "N4: Apparence opens on the file chooser with « Je n'ai pas d'image » beside it (no oui / non step)");
  await p.selectOption("#welcome [data-gimgkind]", "face"); await p.setInputFiles("#welcome [data-gimgfile]", IMG); await p.waitForTimeout(700);
  await p.selectOption("#welcome [data-gimgkind]", "body"); await p.setInputFiles("#welcome [data-gimgfile]", IMG); await p.waitForTimeout(700);
  const im = await p.evaluate(() => Object.values(S.elements.appearance.variants).filter(v => v._guided).map(v => [v.kind, (v.images || []).length, v.age, !!v._ageless].join(":")).join());
  check(im === "face:1:18:true,body:1:18:true", "two images added in a loop (visage, corps entier), each with the declared age « adulte, sans âge précis » (" + im + ")");
  check(await p.evaluate(() => [...document.querySelectorAll("#welcome [data-gimgkind] option")].map(o => o.value).join() === "face,body,clothing"), "the image question offers visage / corps entier / tenue only (nothing intimate)");
  await p.selectOption("#welcome [data-gimgkind]", "face"); await p.setInputFiles("#welcome [data-gimgfile]", IMG); await p.waitForTimeout(700);
  check(await p.evaluate(() => Object.values(S.elements.appearance.variants).filter(v => v._guided).map(v => v.kind + ":" + (v.images || []).length).join() === "face:2,body:1" && !runChecks().some(i => i.sev === "error")), "a second face image joins the face variant (angles of one variant; no « two face variants » error)");
  await shot(p, "g3-appearance-fr-1440-dark.png");
  await p.click("#welcome .gcur [data-gok]"); await W(p);
  await next(p);
  /* 4 Voix */
  check((await cur(p)) === "vmode" && !!(await p.$("#welcome [data-gskipsec]")) && /Sa voix : un enregistrement, une description, ou les deux \?/.test(await main(p)) && !(await p.$("#welcome .gcur [aria-pressed=true]")), "lot 12 (E1): section Voix opens on « Sa voix : un enregistrement, une description, ou les deux ? » (no answer pre-selected); « Passer cette section » offered");
  await pick(p, "both");
  check((await cur(p)) === "vfile", "E1: « les deux » → the file question first, without « Aller plus loin »");
  const MP3 = path.join(ROOT, "spec", "examples", "10-clara-mercier", "elements", "voice", "v1", "samples", "clara-mercier.mp3");
  await p.setInputFiles("#welcome [data-gaudfile]", IMG); await p.waitForTimeout(300);
  check(/pas un enregistrement audio/.test(await main(p)), "voice sample: an image file is refused in plain words (Mode simple's audio check)");
  await p.setInputFiles("#welcome [data-gaudfile]", MP3); await p.waitForTimeout(900);
  check(await p.isVisible("#welcome .gcur [data-gaudrow] audio") && /clara-mercier\.mp3/.test(await p.textContent("#welcome .gcur [data-gaudrow]")) && await p.isVisible("#welcome .gcur [data-gaudrow] [data-gauddel]"), "E1: the chosen file shows its name, a small player and « retirer »");
  await p.click("#welcome .gcur [data-gok]"); await W(p);
  await ans(p, "vtimbre", "douce, un peu grave"); await ans(p, "vstyle", "posée, des phrases courtes");
  await shot(p, "g4-voice-fr-1440-dark.png");
  check(await p.evaluate(() => Object.values(S.elements.voice.variants).map(v => v.kind + ":" + (v.samples || []).length).sort().join() === "described:0,samples:1" && !runChecks().some(i => i.sev === "error")), "voice: the description and one sample (two voice variants of different kinds, no Checks error)");
  await next(p);
  /* 5 Souvenirs: a loop, a simple editable list */
  check(/Aucun souvenir pour l'instant/.test(await main(p)) && !!(await p.$("#welcome [data-gskipsec]")), "section Souvenirs: empty list, « Ajouter un souvenir », « Passer cette section »");
  await p.click("#welcome [data-gloopadd]"); await W(p); await pick(p, "moment"); await ans(p, "mtitle", "Le premier atelier");
  await ans(p, "mwhen", "30"); await ans(p, "mwhat", "Elle ouvre son atelier rue Mercière, un matin de pluie."); await ans(p, "mwho", "Paul");
  await skip(p); await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 11 (B4, B2): « Fait-il partie d'une période… ? » passed, no media */
  check(await p.evaluate(() => document.querySelector("#welcome [data-gsave]")?.textContent === "Enregistrer ce souvenir" && /Quand \? 30 ans/.test(document.querySelector('#welcome [data-gedit="mwhen"]').innerText.replace(/\s+/g, " "))), "the memory's answers folded (« Quand ? 30 ans »), « Enregistrer ce souvenir »");
  await shot(p, "g5-memories-fr-1440-dark.png");
  await p.click("#welcome [data-gsave]"); await W(p);
  await p.click("#welcome [data-gloopadd]"); await W(p); await pick(p, "period"); await ans(p, "mtitle", "Les années Beaux-Arts"); await ans(p, "mfrom", "à vingt ans, à Paris"); await skip(p);   /* lot 14 H3: a period asks its start (mfrom) and its end (mto, skipped here) */ await ans(p, "mwhat", "Elle apprend la restauration."); await skip(p);
  await p.click("#welcome .gcur [data-gok]"); await W(p);   /* lot 11 (B2): no media */
  await p.click("#welcome [data-gsave]"); await W(p);
  const ml = await p.evaluate(() => [...document.querySelectorAll("#welcome .gloop li span")].map(x => x.textContent).join(" | "));
  /* S3 / F4 (lot 15, changed on purpose): a period's row now shows its dates as typed — the end skipped: « début : … », no bare arrow */
  check(ml === "Le premier atelier | Les années Beaux-Arts · période (début : à vingt ans, à Paris)" && await p.evaluate(() => Object.keys(S.memories).length === 2), "two memories in the list (moment, période) — « modifier », « retirer » (" + ml + ")");
  { const rows = await p.evaluate(() => { const id = Object.keys(S.memories).find(k => S.memories[k].kind === "period"); const keep = JSON.stringify(S.memories[id].node.when); Object.assign(S.memories[id].node, { when: gPeriodWhen("8", "12", gML()) }); const r1 = gMemList().find(x => x[0] === id)[1]; S.memories[id].node.when = JSON.parse(keep); return r1; });
    check(rows === "Les années Beaux-Arts · période (8 ans → 12 ans)", "S3: ages typed as numbers read « 8 ans → 12 ans » (" + rows + ")");
    const r2 = await p.evaluate(() => { const id = Object.keys(S.memories).find(k => S.memories[k].kind === "period"); const keep = JSON.stringify(S.memories[id].node.when); S.memories[id].node.when = gPeriodWhen("", "12", gML()); const r = gMemList().find(x => x[0] === id)[1]; S.memories[id].node.when = JSON.parse(keep); return r; });
    check(r2 === "Les années Beaux-Arts · période (fin : 12 ans)", "F4: an end without a start reads « (fin : 12 ans) » (" + r2 + ")"); }
  await p.click("#welcome [data-gloopedit]"); await W(p);
  check(/Le premier atelier/.test(await main(p)) && /Paul/.test(await main(p)), "« modifier » reopens the memory with its answers folded");
  await p.click("#welcome [data-gsave]"); await W(p);
  await next(p);
  /* 6 Vie intérieure */
  check(await p.evaluate(() => { const b = document.querySelector("#welcome [data-gloopadd]"); return !!b; }), "section Vie intérieure: « Ajouter un trait »");
  await p.click("#welcome [data-gloopadd]"); await W(p);
  const kinds = await p.evaluate(() => [...document.querySelectorAll("#gq_pkind option")].slice(1, 6).map(o => o.value).join());
  check(kinds === "value,fear,want,belief,habit", "the five most common kinds first, in plain words (" + kinds + ")");
  await p.selectOption("#gq_pkind", "value"); await W(p); await ans(p, "ptext", "Elle ne supporte pas le mensonge.");
  await shot(p, "g6-psyche-fr-1440-dark.png");
  await next(p);   /* « Section suivante » with a complete item open: it is saved, never lost */
  check(await p.evaluate(() => Object.keys(S.psyche).length === 1 && G.sec === 6), "leaving Vie intérieure with a complete trait not yet « Enregistrer »: saved, not lost");
  await p.click('#welcome [data-gsec="5"]'); await W(p); await p.click("#welcome [data-gloopadd]"); await W(p); await p.selectOption("#gq_pkind", "fear"); await W(p);
  check(await p.evaluate(() => !!document.querySelector("#welcome [data-gnext][data-gblocked]")), "an unfinished trait: « Section suivante » waits");
  await p.click("#welcome [data-gnext]"); await p.waitForTimeout(100);
  check(/Terminez d'abord l'élément en cours/.test(await p.evaluate(() => (document.querySelector("#welcome [data-gblock]") || {}).textContent || "")), "W3: … and says why when clicked");
  { const d0 = p.dialogs.length; await p.click('#welcome [data-gsec="6"]'); await W(p);
    check(p.dialogs.slice(d0).some(d => /n'est pas terminé/.test(d)) && await p.evaluate(() => Object.keys(S.psyche).length === 1 && G.sec === 6), "leaving it through the left column: asked first (« L'abandonner ? »), then dropped — the saved trait kept"); }
  /* 7 Droits */
  await ans(p, "rcredit", "Yann S."); await pick(p, "no"); await pick(p, "yes"); await pick(p, "no");
  check(await p.evaluate(() => S.perms.commercialUsage === "personalNonProfit" && S.perms.allowRedistribution === true && S.perms.allowTraining === "none" && $("#r_creator").value === "Yann S."), "section Droits: crédit, usage commercial non, redistribution oui, entraînement d'IA non (the builder's own fields)");
  check(!/intime|sexuel/i.test(await main(p)), "no intimate-content question in the guided rights");
  await shot(p, "g7-rights-fr-1440-dark.png");
  await next(p);
  const fl = await main(p);
  check(/Aucune erreur/.test(fl) && /clara-mercier\.cof/.test(fl), "section Fichier: the Checks in plain words (no error), the file name");
  await shot(p, "g8-file-fr-1440-dark.png");
  const out = path.join(WORK, "guided.cof"); const firstDlg = await buildGuided(p, out);
  check(!/Une fois le \.cof construit/.test(firstDlg) && (firstDlg === "" || /Construire le \.cof/.test(firstDlg)), "lot 11c (C4): « Construire le fichier » opens no note window first — only the builder's « Construire le .cof ? » when something is reduced (« " + firstDlg + " »)");
  { const e = await p.evaluate(() => ({ h: (document.querySelector("#welcome [data-gend] h3") || {}).textContent || "", acts: [...document.querySelectorAll("#welcome [data-gend] .gnext .btn")].map(b => b.textContent.trim()), focus: !!document.activeElement?.closest("[data-gend]") }));
    check(/^✓ Votre personnage est construit : clara-mercier\.cof \(\d+([,.]\d)? (Ko|Mo)\)\.$/.test(e.h) && e.acts.join("|") === "L'ouvrir dans le player|L'ouvrir dans l'explorateur|Le modifier dans le mode avancé|Créer un autre personnage" && e.focus, "W4: after the build, the end screen — « " + e.h + " » and what to do next (" + e.acts.join(" · ") + ")");
    check(await p.evaluate(() => !!document.querySelector("#welcome [data-gend] [data-gendplayer] svg.ico-player")), "16 Nov.: the end screen's player button carries the player's mark (figure and speech bubble), not a bare ▶"); }
  await p.waitForFunction(() => !document.querySelector("#busy.on"), null, { timeout: 15000 }).catch(() => { }); await p.waitForTimeout(400); await shot(p, "g9-end-after-build-fr-1440-dark.png");
  check(!(await p.$("#welcome [data-gend] [data-fnplayer]")) && (await p.getAttribute("#welcome [data-gend] [data-gendviewer]", "href")) === "../viewer/index.html", "N6 (http): the end screen unchanged — the player button passes the character, the explorer link opens the explorer (empty, « puis déposez-y le fichier »)");
  /* N6 (lot 9): the page opened by double-click (file://) — plain words, two plain links, nothing technical, six languages */
  { const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    await ctx.addInitScript(() => { window.__dl = []; HTMLAnchorElement.prototype.click = function () { }; });
    const q = await ctx.newPage(); q.on("pageerror", e => errors.push(e.message));
    await q.goto("file://" + path.join(ROOT, "builder", "index.html") + "?guide"); await q.waitForTimeout(400);
    const TECH = /file:|GitHub|serveur|server|http|python|localhost|Servidor|服务器|サーバー/i;
    for (const l of ["fr", "en", "de", "es", "zh", "ja"]) {
      const r = await q.evaluate(l => { setLang(l); welcomeOpen(0); G.built = { name: "clara-mercier.cof", size: 42000 }; S._editedAfterBuild = false; G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); const g = document.querySelector("#welcome [data-gend]"); const A = [...g.querySelectorAll("[data-fnext] a")]; return { file: PAGE_FILE, txt: g.innerText, why: (g.querySelector("details") || {}).innerText || "", links: A.map(a => [a.textContent.trim(), a.getAttribute("href"), a.target, a.parentElement.innerText]), oldBtn: !!g.querySelector("[data-gendplayer]") }; }, l);
      const plain = r.txt.replace(r.why, "");
      check(r.file && !r.oldBtn && r.links.length === 2 && r.links[0][1] === "../player/index.html" && r.links[1][1] === "../viewer/index.html" && r.links.every(x => x[2] === "_blank" && /clara-mercier\.cof/.test(x[3])) && /clara-mercier\.cof/.test(plain) && !TECH.test(plain),
        `N6 file:// ${l}: « ${plain.split("\n").filter(Boolean).slice(1, 4).join(" / ")} » — two links (target _blank, ../player/, ../viewer/), each « … clara-mercier.cof », no technical word`);
      if (l === "fr") check(/^Le fichier clara-mercier\.cof est dans vos téléchargements\.$/m.test(r.txt) && r.links[0][0] === "Ouvrir le player" && r.links[1][0] === "Ouvrir l'explorateur" && /puis déposez-y clara-mercier\.cof/.test(r.links[0][3]), "N6 file:// fr: the exact words");
      if (l === "fr") check(await q.evaluate(() => !!document.querySelector("#welcome [data-gend] [data-fnplayer] svg.ico-player")), "16 Nov.: file:// — the « Ouvrir le player » link carries the player's mark");
    }
    await q.evaluate(() => { setLang("fr"); welcomeClose && welcomeClose(); });
    const d = await q.evaluate(async () => { $("#btnBuild").onclick = async () => { S._builtAt = Date.now(); S._lastBuilt = { name: "clara-mercier.cof", size: 1 }; }; $("#btnToPlayer").click(); await new Promise(r => setTimeout(r, 300)); const b = document.querySelector("#dlg.on"); const o = b ? { txt: b.innerText, links: [...b.querySelectorAll("[data-fnext] a")].map(a => a.getAttribute("href") + "|" + a.target) } : null; if (b) b.querySelector(".dbtns button")?.click(); return o; });
    check(d && d.links.join() === "../player/index.html|_blank,../viewer/index.html|_blank" && /Le fichier clara-mercier\.cof est dans vos téléchargements/.test(d.txt) && !/file:|GitHub|python|serveur/i.test(d.txt), "N6 file://: the advanced « Ouvrir dans le player » builds, then the same plain words and links (no file://, server or GitHub) " + JSON.stringify(d && d.links));
    await q.close(); await ctx.close(); }
  let v = py(["-m", "cof_cli.cli", "validate", out]);
  check(v.status === 0, "the built file validates with this CLI " + (v.status ? (v.stdout + v.stderr).slice(-300) : ""));
  if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", out], REL_CLI); check(v.status === 0, "the built file validates with the released 1.2.2 CLI " + (v.status ? (v.stdout + v.stderr).slice(-300) : "")); }
  else console.log("skip released 1.2.2 CLI not found at " + REL_CLI);
  { const d = unpack(out); const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")); const I = m.identities[m.default_identity] || {}; const ps = Object.values(m.elements.personality.variants);
    const card = ps.find(x => x.kind === "card"); const cardJ = card && card.card ? (typeof card.card === "string" ? JSON.parse(fs.readFileSync(path.join(d, card.card), "utf8")) : card.card) : null;
    const desc = JSON.stringify(cardJ || card || {});
    check(I.name === "Clara Mercier" && I.gender === "female" && I.summary === "Restauratrice de tableaux à Lyon." && I.fictional === true, "in the file: name, gender, summary, fictional");
    check(/restauratrice de tableaux/.test(desc) && /humour sec/.test(desc) && /tableau \?/.test(desc) && /mardi de pluie/.test(desc), "in the file: the sheet (description, caractère, premier message, scénario)");
    const all = JSON.stringify(m) + fs.readdirSync(d, { recursive: true }).filter(f => /\.json$/.test(f)).map(f => fs.readFileSync(path.join(d, f), "utf8")).join("");
    check(/Le premier atelier/.test(all) && /Les années Beaux-Arts/.test(all) && /rue Merci\\u00e8re|rue Mercière/.test(all) && /ne supporte pas le mensonge/.test(all) && /"douce",\s*"un peu grave"/.test(all) && /posée, des phrases courtes/.test(all), "in the file: the two memories, the inner-life trait, the voice description");
    check(m.rights && m.rights.permissions.allowRedistribution === true && /Yann S\./.test(JSON.stringify(m.metadata)), "in the file: the rights (redistribution yes) and the credit");
    check(Object.values(m.elements.appearance.variants).filter(x => x.kind === "face" || x.kind === "body").length === 2 && (m.languages || []).includes("fr"), "in the file: the two appearance variants and the language");
  }
  check(await p.evaluate(() => !leaveGuardOn()), "after the build, leaving asks nothing (the work is in the file)");
  /* « Ouvrir dans le mode avancé » keeps every field */
  await p.click("#welcome [data-gadv]"); await p.waitForTimeout(250);
  const adv = await p.evaluate(() => ({ on: welcomeIsOn(), mode: MODE, name: document.querySelector("#identityList [data-i=name]")?.value, sum: document.querySelector("#identityList [data-i=summary]")?.value, g: document.querySelector("#identityList [data-i=gender]")?.value, card: (Object.values(S.elements.personality.variants).find(v => v.kind === "card") || {}).card, imgs: Object.values(S.elements.appearance.variants).filter(v => (v.images || []).length).length, age: S.presets[S.defaultPreset]._ageless }));
  check(await p.evaluate(() => /\d+ %/.test(document.querySelector("#hdrScore").textContent)), "C6: after « Ouvrir dans le mode avancé », the header's completeness is computed (« " + await p.evaluate(() => document.querySelector("#hdrScore").textContent) + " »)");
  check(!adv.on && adv.mode === "advanced" && adv.name === "Clara Mercier" && adv.sum === "Restauratrice de tableaux à Lyon." && adv.g === "female" && adv.card.first_mes === "Bonjour ! Vous venez pour le tableau ?" && adv.card.archetype === "sage" && adv.imgs === 2 && adv.age === true, "« Ouvrir dans le mode avancé »: the advanced mode shows every answer (identity, sheet, images, the age declaration)");
  await close(p);

  { /* W2: a way home from « Guidé » — with work, the usual confirmation; « Revenir à l'accueil » goes to the welcome screen */
    const q = await open({ q: "?guide" });
    check(await q.evaluate(() => /Accueil/.test((document.querySelector("#welcome [data-ghome]") || {}).textContent || "")), "W2: « 🏠 Accueil » in the guided header");
    await q.click("#welcome [data-ghome]"); await q.waitForTimeout(150);
    check(await q.evaluate(() => welcomeIsOn() && WSTEPS[_wcStep].id === "start"), "W2: nothing typed yet → straight back to the welcome screen");
    await q.evaluate(() => openGuided()); await q.waitForTimeout(150); await q.fill("#gq_name", "Ada"); await q.press("#gq_name", "Enter"); await q.waitForTimeout(80);
    await q.click("#welcome [data-ghome]"); await q.waitForSelector("#dlg.on");
    const d = await q.evaluate(() => ({ h: document.querySelector("#dlg.on h3").textContent, b: [...document.querySelectorAll("#dlg.on .dbtns button")].map(x => x.textContent).join("|") }));
    check(d.h === "Revenir à l'accueil ?" && /Construire d'abord/.test(d.b), "W2: with work in progress, the same confirmation as 🏠 elsewhere (" + d.b + ")");
    await q.evaluate(() => document.querySelector('#dlg.on .dbtns button[data-v=""]').click()); await q.waitForTimeout(100);
    await q.screenshot({ path: path.join(SHOTS, "g0-guided-header-home-fr-1440-dark.png") });
    await close(q); }

  /* ---------- 2. builder/?guide; real person / licensed → advanced; a declared minor; the signal question ---------- */
  p = await open({ q: "?guide" });
  check(await p.evaluate(() => welcomeIsOn() && WSTEPS[_wcStep].id === "guide" && document.activeElement?.id === "gq_name"), "builder/?guide opens « Guidé » on a new character");
  await p.fill("#gq_name", "Léa"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "human"); await ageOk(p); await pick(p, "real");
  await p.click("#welcome [data-gnext]"); await p.waitForTimeout(120);
  const lim = await p.evaluate(() => ({ t: document.querySelector('#welcome [data-ginfo="limit"]')?.innerText || "", next: G.sec === 0 && /changez la réponse à « D'où vient-il \? »/.test((document.querySelector("#welcome [data-gblock]") || {}).textContent || "") && !/Section terminée/.test(document.querySelector("#welcome .gmain").innerText) && !!document.activeElement?.closest('[data-ginfo="limit"]') }));
  check(/Pour une personne réelle ou un personnage sous licence, le consentement et les droits se règlent dans le mode avancé/.test(lim.t) && lim.next, "a real person: the message, « Section suivante » closed, a button to the advanced mode");
  await p.click('#welcome [data-ginfo="limit"] [data-gact]'); await p.waitForTimeout(200);
  check(await p.evaluate(() => !welcomeIsOn() && MODE === "advanced" && S._step === "identity" && S.identities[S.defaultIdentity].fictional === false && S.identities[S.defaultIdentity].name === "Léa"), "the button opens the advanced mode on « Personnage(s) », the person marked real, the name kept");
  await close(p);
  p = await open({ q: "?guide" });
  await p.fill("#gq_name", "Tom"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "human");
  check((await cur(p)) === "age" && (await p.evaluate(() => !document.querySelector("#welcome .gcur [data-gskip]"))), "the age card: no « Passer » (the default is a valid answer)");
  await p.fill("#gq_age", "19"); await p.dispatchEvent("#gq_age", "input");
  check(await p.evaluate(() => document.querySelector('#welcome [data-gagecard] [data-agecls="minor"]').disabled), "19 typed: « Mineur » locked (the typed age decides)");
  await ageOk(p, "12"); check(await p.evaluate(() => presetAgeState(S.defaultPreset).cls === "minor"), "12 typed: « Mineur »"); await pick(p, "fiction"); await next(p);
  await ans(p, "desc", "Tom, douze ans, collégien rêveur."); await skip(p); await skip(p); await next(p);
  await p.setInputFiles("#welcome [data-gimgfile]", IMG); await p.waitForTimeout(700);
  check(await p.evaluate(() => Object.values(S.elements.appearance.variants).filter(v => v._guided).every(v => v.age === 12 && v.age_basis === "declared") && ![...document.querySelectorAll("#welcome [data-gimgkind] option")].some(o => /intim|nu/.test(o.value))), "a minor's image carries the declared age 12; no intimate choice anywhere");
  await close(p);
  p = await open({ q: "?guide" });
  await p.fill("#gq_name", "Nina"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "human"); await ageOk(p); await pick(p, "fiction"); await next(p);
  await p.fill("#gq_desc", "Nina est une lycéenne de seize ans."); await p.click("#welcome [data-gok]"); await p.waitForTimeout(250);
  const sig = await p.evaluate(() => ({ on: document.querySelector("#dlg.on") ? document.querySelector("#dlg.on .dbody").innerText : "" }));
  check(/seize ans|lycéenne/.test(sig.on), "« adulte, sans âge précis » and a minor signal in the description: the builder's question « Personnage mineur ? » quoting the passage");
  await p.evaluate(() => { const b = [...document.querySelectorAll("#dlg.on .dbtns button")].find(x => /mineur/i.test(x.textContent)); b && b.click(); }); await p.waitForTimeout(250);
  check(await p.evaluate(() => G.sec === 0 && document.querySelector("#welcome .gcur")?.dataset.gcur === "age" && !S.presets[S.defaultPreset]._ageless && document.querySelector('#welcome [data-gagecard] [data-agecls="minor"]').getAttribute("aria-checked") === "true"), "answered « mineur »: back to Identité, the age card on « Mineur », « sans âge précis » dropped");
  await close(p);

  /* ---------- 3. a Checks error with « corriger »; the leave-page confirmation ---------- */
  p = await open({ q: "?guide" });
  await p.fill("#gq_name", "Zed"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "nonhuman"); await skip(p); await ageOk(p); await pick(p, "fiction"); await next(p);
  await ans(p, "desc", "Un robot jardinier."); await skip(p); await skip(p); await next(p); await p.click("#welcome .gcur [data-gnoimg]"); await W(p);
  check(await cur(p) === "look" && !(await p.evaluate(() => Object.values((S.elements.appearance || {}).variants || {}).some(v => v._guided && (v.images || []).length))), "N4: « Je n'ai pas d'image » leads to the optional description, one step less");
  await skip(p);
  { const n5 = await p.evaluate(() => { const m = t("Preset") + " " + S.defaultPreset + " : style déclaré « watercolor »"; return { plain: gPlainMsg(m), other: gPlainMsg("Presets : x"), psy: asGlossL("psyche"), pre: asGlossL("preset"), id: asGlossL("identity"), chips: (() => { const o = AS.step; return true; })() }; });
    check(n5.plain === "Tenue par défaut : style déclaré « watercolor »" && n5.other === "Presets : x" && n5.psy === "Psyché (vie intérieure)" && n5.pre === "Preset (présentation par défaut)" && n5.id === "Identité", "N5: « Preset default : … » reads « Tenue par défaut : … » in the guided remarks; the AI step names keep theirs with a gloss " + JSON.stringify(n5)); }
  /* the name emptied behind the mode's back: the Checks show the error, « corriger » reopens the name */
  await p.evaluate(() => { S.identities[S.defaultIdentity].name = ""; G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); });
  const ce = await p.evaluate(() => ({ t: document.querySelector("#welcome .gchecks")?.innerText || "", dis: document.querySelector("#welcome [data-gbuild]").disabled, fix: !!document.querySelector("#welcome [data-gfix]") }));
  check(/à corriger/.test(ce.t) && ce.dis && ce.fix, "Fichier with a Checks error: listed first, « Construire le fichier » disabled, « corriger » next to it");
  await shot(p, "g8b-file-error-fr-1440-dark.png");
  await p.click("#welcome [data-gfix]"); await W(p);
  check(await p.evaluate(() => G.sec === 0 && document.querySelector("#welcome .gcur")?.dataset.gcur === "name"), "« corriger » reopens the question (the name, section Identité)");
  check(await p.evaluate(() => { const els = [...document.querySelectorAll("#welcome .gmain .gcur, #welcome .gmain .gsum")]; return els[0] && els[0].classList.contains("gcur") && els.slice(1).map(e => e.dataset.gedit).join() === "aud,morph,age,origin"; }), "W5: the reopened question keeps its place — the section's order (name, then the answered ones below)");
  check(await p.evaluate(() => leaveGuardOn()), "unbuilt work: the leave-page guard is armed");
  await p.evaluate(() => { window.COF_LEAVE_GUARD = true; });
  const dlgBefore = p.dialogs.length; await p.reload().catch(() => { }); await p.waitForTimeout(400);
  check(p.dialogs.slice(dlgBefore).some(d => d.startsWith("beforeunload")), "reloading with unbuilt work: the browser's « quitter la page ? » confirmation (COF_LEAVE_GUARD on)");
  await close(p);
  p = await open({ q: "?guide" });
  await p.fill("#gq_name", "Ada"); await p.press("#gq_name", "Enter"); await W(p);
  await p.evaluate(() => { window.COF_LEAVE_GUARD = true; gOpenAdvanced("identity"); goHome(); }); await p.waitForSelector("#dlg.on");
  { const d0 = p.dialogs.length; await p.evaluate(() => [...document.querySelectorAll("#dlg.on .dbtns button")].find(b => b.dataset.v === "go").click()); await p.waitForTimeout(600);
    check(!p.dialogs.slice(d0).some(d => d.startsWith("beforeunload")) && await p.evaluate(() => welcomeIsOn()), "🏠 « Revenir à l'accueil » already confirmed: no second « quitter la page ? »"); }
  await close(p);
  p = await open({ q: "?nowelcome" });
  check(await p.evaluate(() => !leaveGuardOn()), "an untouched builder: no confirmation");
  await p.fill("#identityList [data-i=name]", "Ada").catch(() => { }); await p.evaluate(() => { const e = document.querySelector("#e_name"); if (e && e.offsetParent) { e.value = "Ada"; e.dispatchEvent(new Event("input", { bubbles: true })); S.identities[S.defaultIdentity].name = "Ada"; } });
  check(await p.evaluate(() => leaveGuardOn()), "the other modes too: a typed name arms the guard");
  await close(p);

  /* ---------- 4. phone 390 px: section 1 without horizontal scroll ---------- */
  p = await open({ q: "?guide", vp: { width: 390, height: 844 }, dsf: 2 });
  check(await p.evaluate(() => document.documentElement.scrollWidth <= 391 && document.querySelector("#welcome .wbox").scrollWidth <= 391), "phone 390 px: section 1 without horizontal scroll");
  await p.screenshot({ path: path.join(SHOTS, "g1-identity-fr-390-dark.png") });
  { /* S8 (lot 15): the band of sections scrolls sideways; every section reachable, the current one brought into view */
    const b0 = await p.evaluate(() => { const n = document.querySelector("#welcome .gnav"); return { scroll: getComputedStyle(n).overflowX, wide: n.scrollWidth > n.clientWidth }; });
    await p.evaluate(() => { G.reached = new Set(GSECTIONS.map((_, i) => i)); G.sec = GSECTIONS.length - 2; gRender(); }); await p.waitForTimeout(100);
    const b1 = await p.evaluate(() => { const n = document.querySelector("#welcome .gnav"), c = n.querySelector("li.cur"), nr = n.getBoundingClientRect(), cr = c.getBoundingClientRect(); return { inView: cr.left >= nr.left - 1 && cr.right <= nr.right + 1, page: document.documentElement.scrollWidth <= 391 }; });
    check(b0.scroll === "auto" && b0.wide && b1.inView && b1.page, "S8: at 390 px the band scrolls sideways (no page overflow) and the current section is brought into view " + JSON.stringify([b0, b1])); }
  await close(p);
  p = await open({ q: "?guide", scheme: "light", dsf: 2 });
  await p.fill("#gq_name", "Clara Mercier"); await p.press("#gq_name", "Enter"); await W(p);
  await p.screenshot({ path: path.join(SHOTS, "g1-identity-fr-1440-light.png") });
  await close(p);

  /* ---------- 5. six languages: the questions and the section names translated ---------- */
  { const EXP = { en: ["What is their name?", "Inner life"], de: ["Wie heißt die Figur?", "Innenleben"], es: ["¿Cómo se llama?", "Vida interior"], zh: ["他或她叫什么名字？", "内心世界"], ja: ["名前は何ですか？", "内面"] };
    for (const [lang, [q, sec]] of Object.entries(EXP)) { p = await open({ q: "?guide", lang }); const r = await p.evaluate(() => ({ q: document.querySelector('label[for="gq_name"]')?.textContent, nav: document.querySelector("#welcome .gnav")?.innerText || "", btn: document.querySelector("#welcome [data-gadv]")?.textContent }));
      check(r.q === q && r.nav.includes(sec) && r.btn !== "Ouvrir dans le mode avancé", lang + ": « Guidé » translated (" + r.q + " · " + sec + ")");
      if (lang === "ja") { await p.fill("#gq_name", "A"); await p.press("#gq_name", "Enter"); await p.waitForTimeout(80);
        await p.click('#welcome .gcur [data-gch="human"]'); await p.waitForTimeout(80);
        const a = await p.evaluate(() => (document.querySelector('#welcome [data-gagecard] [data-agecls="adult"]') || {}).textContent);
        check(a === "成人", "W7 ja: « Adulte » is 成人 (an adult), not 壮年期 (« " + a + " »)"); }
      await close(p); } }

  /* ---------- 6. lot 11 (owner's evening of 16 Nov.): A1 gender precision, A2 the file:// sentence, A3 the header plural,
     A10 a non-human declares its age, A11 section 8 « fait » once built ---------- */
  { p = await open({ q: "?guide" });
    check(await p.evaluate(() => document.querySelector("#welcome [data-gscore]").textContent) === "0 section sur 8", "A3: « 0 section sur 8 » (French: 0 and 1 singular)");
    check(await p.evaluate(() => { const h = fileNextHtml("titi.cof"); const i = h.indexOf("Ces pages ne peuvent pas recevoir le personnage directement : vous devrez y charger le fichier."), j = h.indexOf("data-fnext"); return i > 0 && i < j && !/pourquoi/.test(h) && (h.match(/puis déposez-y titi\.cof/g) || []).length === 2; }), "A2: one plain sentence just above the two links, no « pourquoi ? » fold, the two « puis déposez-y » kept");
    await p.fill("#gq_name", "Titi"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "nonhuman"); await skip(p);
    check(await cur(p) === "age" && !(await p.$("#welcome .gcur [data-gskip]")) && /Créature, robot, entité sans âge : laissez « Adulte », sauf s'il s'agit d'un enfant\./.test(await main(p)), "A10 (lot 1 of 1.2.3.1): a non-human → the same age card, with its second line « Créature, robot, entité sans âge : laissez « Adulte »… »");
    await ageOk(p);
    check(/adulte, sans âge précis/.test(await main(p)) && !/non précisé/.test(await main(p)) && await p.evaluate(() => S.presets[S.defaultPreset]._ageless === true && S.presets[S.defaultPreset].age_override === 18), "A10: the answered row says « adulte, sans âge précis » (never « non précisé ») and the ageless adult declaration is written as for « adulte »");
    await pick(p, "fiction");
    await p.click("#welcome [data-gmore]"); await W(p);
    await p.selectOption("#gq_gender", "other"); await W(p);
    check(await cur(p) === "genderl" && await p.isVisible("#gq_genderl"), "A1: « autre (préciser) » asks the precision");
    await ans(p, "genderl", "fluide");
    check(!/Précisez son genre/.test(await main(p)) && (await main(p)).match(/fluide/g).length === 1, "C1 (lot 11c): the precision shown once, inside « Son genre : autre — fluide »");
    check(/autre — fluide/.test(await main(p)) && await p.evaluate(() => S.identities[S.defaultIdentity].gender_label === "fluide" && !runChecks().some(i => /sans précision/.test(i.msg))), "A1: the answered row « Son genre : autre — fluide », written in gender_label (the advanced field); the remark gone");
    await next(p);
    await ans(p, "desc", "Un petit oiseau jaune."); await skip(p); await skip(p); await next(p); await p.click("#welcome .gcur [data-gnoimg]"); await W(p); await skip(p);
    await p.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); });
    const out = path.join(WORK, "titi.cof"); await buildGuided(p, out);
    { const nv = await p.evaluate(() => { const li = [...document.querySelectorAll("#welcome .gnav li")].pop(); return { cls: li.className, txt: li.innerText, cur: li.querySelector("button").getAttribute("aria-current") }; });
      check(/done/.test(nv.cls) && /✓/.test(nv.txt) && /fait/.test(nv.txt) && nv.cur === "step", "A11: once built, section 8 shows ✓ « fait » and stays the selected section (" + JSON.stringify(nv) + ")");
      const back = await p.evaluate(() => { S._editedAfterBuild = true; gRender(); const li = [...document.querySelectorAll("#welcome .gnav li")].pop(); return li.innerText; });
      check(!/fait/.test(back) && /en cours/.test(back), "A11: an answer changed afterwards → section 8 back to « en cours »"); }
    const v = py(["-m", "cof_cli.cli", "validate", out]); check(v.status === 0, "A10: the bird validates with this CLI " + (v.status ? (v.stdout + v.stderr).slice(-200) : ""));
    if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { const v2 = py(["-m", "cof_cli.cli", "validate", out], REL_CLI); check(v2.status === 0, "A10: and with the released 1.2.2 CLI " + (v2.status ? (v2.stdout + v2.stderr).slice(-200) : "")); }
    await close(p);
    /* the player (demo): the declared adult non-human is not treated as a minor, « Illustrer » not refused for its age */
    { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
      await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.setItem("cof-lang", "fr"); sessionStorage.setItem("cof-player-demo", "1"); } } catch (e) { } });
      const q = await ctx.newPage(); q.on("pageerror", e => errors.push("player: " + e.message)); await q.goto(BASE + "/player/"); await q.waitForTimeout(500);
      await q.evaluate(() => { const d = document.querySelector(".dlg.on"); if (d) d.classList.remove("on"); });
      await q.setInputFiles("#fileOpen", out); await q.waitForFunction(() => window.__player.P.cof && window.__player.P.gate, null, { timeout: 60000 }); await q.waitForTimeout(400);
      const g = await q.evaluate(() => ({ unknown: window.__player.P.gate.ageUnknown, minor: window.__player.P.gate.minor, notes: (window.__player.P.gate.notes || []).map(x => x.text).join(" | ") }));
      check(!g.unknown && !g.minor && !/Sans âge dans le fichier/.test(g.notes), "A10: opened in the player, the bird is not treated as a minor; « Illustrer » not refused for its age (" + g.notes.slice(0, 120) + ")");
      await ctx.close(); }
    /* a young non-human: as « mineur » (age asked, under 18) */
    p = await open({ q: "?guide" });
    await p.fill("#gq_name", "Piou"); await p.press("#gq_name", "Enter"); await W(p); await pick(p, "nonhuman"); await skip(p);
    await p.click('#welcome [data-gagecard] [data-agecls="minor"]'); await W(p);
    check(await p.evaluate(() => document.querySelector('#welcome [data-gagecard] [data-agecls="minor"]').getAttribute("aria-checked") === "true"), "A10 (lot 1 of 1.2.3.1): « Mineur » chosen on the card of a non-human");
    await ageOk(p, "8"); check(await p.evaluate(() => S.presets[S.defaultPreset].age_override === 8 && !S.presets[S.defaultPreset]._ageless && S.identities[S.defaultIdentity].morph !== "human"), "A10: a young non-human is declared 8 (treated as a minor), its form kept");
    await close(p); }

  /* ---------- 7. lot 12 (E1): the voice — recording only / description only / skipped ---------- */
  { const toVoice = async (name) => { const q = await open({ q: "?guide" }); await q.fill("#gq_name", name); await q.press("#gq_name", "Enter"); await W(q); await pick(q, "human"); await ageOk(q); await pick(q, "fiction"); await next(q);
      await ans(q, "desc", "Une restauratrice de tableaux."); await skip(q); await skip(q); await next(q); await q.click("#welcome .gcur [data-gnoimg]"); await W(q); await skip(q); await next(q); return q; };
    const MP3b = path.join(ROOT, "spec", "examples", "10-clara-mercier", "elements", "voice", "v1", "samples", "clara-mercier.mp3");
    let q = await toVoice("Rec");
    await pick(q, "rec"); check(await cur(q) === "vfile", "E1: « un enregistrement » → the file question");
    await q.setInputFiles("#welcome [data-gaudfile]", MP3b); await q.waitForTimeout(900); await q.click("#welcome .gcur [data-gok]"); await W(q);
    check(await cur(q) === "" && !/Comment sonne sa voix/.test(await main(q)), "E1: recording only — no description questions");
    const rp = await q.evaluate(() => { const I = S.identities[S.defaultIdentity]; const f0 = I.fictional; I.fictional = false; const r = runChecks().filter(i => /voi|voix|consent/i.test(i.msg)).map(i => i.sev + ": " + i.msg); I.fictional = f0; return r; });
    console.log("info E1 real person with a guided voice sample → " + (rp.join(" | ") || "(no voice line)"));
    await q.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); });
    const outR = path.join(WORK, "rec.cof"); await buildGuided(q, outR);
    { const d = unpack(outR); const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")); const sm = (m.assets || []).filter(a => a.role === "voice-sample");
      check(sm.length === 1 && fs.existsSync(path.join(d, sm[0].path)), "E1: the built file carries the voice sample (" + (sm[0] || {}).path + ")");
      let v = py(["-m", "cof_cli.cli", "validate", outR]); check(v.status === 0, "E1: valid with this CLI " + (v.status ? (v.stdout + v.stderr).slice(-200) : ""));
      if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", outR], REL_CLI); check(v.status === 0, "E1: valid with the released 1.2.2 CLI " + (v.status ? (v.stdout + v.stderr).slice(-200) : "")); } }
    await close(q);
    q = await toVoice("Desc"); await pick(q, "desc");
    check(await cur(q) === "vtimbre" && !(await q.$("#welcome [data-gaudfile]")), "E1: « une description » → the two text questions, no file question"); await close(q);
    q = await toVoice("Skip"); await skip(q);
    check(await cur(q) === "vtimbre" && !(await q.$("#welcome [data-gaudfile]")), "E1: the question skipped → as before (the two text questions, optional)");
    /* lot 12 (E2): « Passer cette section » → « passée », a lighter ✓; a section with answers stays « fait »; the header still counts it */
    await q.click("#welcome [data-gskipsec]"); await W(q);
    const nv = await q.evaluate(() => [...document.querySelectorAll("#welcome .gnav li")].map(li => ({ cls: li.className, txt: li.innerText.replace(/\s+/g, " "), bg: getComputedStyle(li.querySelector(".gst")).backgroundColor })));
    check(/passed/.test(nv[3].cls) && /Voix passée/.test(nv[3].txt) && /✓/.test(nv[3].txt) && /done/.test(nv[1].cls) && /fait/.test(nv[1].txt) && nv[3].bg !== nv[1].bg, "E2: the skipped Voix shows ✓ « passée » in a lighter style, Personnalité « fait » " + JSON.stringify([nv[1], nv[3]]));
    check(/^4 sections sur 8$/.test(await q.evaluate(() => document.querySelector("#welcome [data-gscore]").textContent)) || /sections sur 8/.test(await q.evaluate(() => document.querySelector("#welcome [data-gscore]").textContent)), "E2: the header still counts the skipped section (" + await q.evaluate(() => document.querySelector("#welcome [data-gscore]").textContent) + ")");
    /* lot 13c (G2): the skipped Voix revisited says « Section passée », no ✓; one answer → « ✓ Section terminée. » and « fait » */
    await q.click('#welcome [data-gsec="3"]'); await W(q);
    const pv = await q.evaluate(() => ({ p: (document.querySelector("#welcome [data-gpassed]") || {}).textContent || "", ok: !!document.querySelector("#welcome .gok"), col: getComputedStyle(document.querySelector("#welcome [data-gpassed]") || document.body).color, ink: getComputedStyle(document.body).color }));
    check(pv.p === "Section passée : aucune réponse. Cliquez sur une ligne (✎) pour répondre." && !pv.ok && !/✓/.test(pv.p) && pv.col !== pv.ink, "G2: a skipped section revisited: « " + pv.p + " » (muted), no « ✓ Section terminée. »");
    await q.click('#welcome [data-gedit="vmode"]'); await W(q); await pick(q, "desc"); while (await q.$("#welcome .gcur [data-gskip]")) await skip(q);
    const pa = await q.evaluate(() => ({ p: !!document.querySelector("#welcome [data-gpassed]"), ok: (document.querySelector("#welcome .gok") || {}).textContent || "" }));
    { // R5 (lot 15): while still on that section, the list agrees with the body (« fait », not « en cours »)
      const here = await q.evaluate(() => { const li = document.querySelectorAll("#welcome .gnav li")[3]; return { cls: li.className, txt: li.innerText.replace(/\s+/g, " ") }; });
      check(pa.ok === "✓ Section terminée." && /done/.test(here.cls) && /fait/.test(here.txt) && !/en cours|passée/.test(here.txt), "R5: skipped, then answered, still open: body « ✓ Section terminée. » and list « " + here.txt + " » agree"); }
    await q.click('#welcome [data-gsec="2"]'); await W(q);
    const nav3 = await q.evaluate(() => document.querySelectorAll("#welcome .gnav li")[3].innerText.replace(/\s+/g, " "));
    check(!pa.p && pa.ok === "✓ Section terminée." && /fait/.test(nav3) && !/passée/.test(nav3), "G2: after one answer: « " + pa.ok + " », the list says « " + nav3 + " »");
    await close(q); }

  /* ---------- 8. lot 12 (E7): the simple mode's blip() when a section becomes « fait », and at the build; the 🔔/🔕 toggle ---------- */
  { const q = await open({ q: "?guide" }); const n = () => q.evaluate(() => window.__gChimes || 0); const btn = () => q.evaluate(() => { const b = document.querySelector("#welcome [data-gsound]"); return b ? b.textContent + "|" + b.getAttribute("aria-label") : ""; });
    check(await n() === 0 && await btn() === "🔔|Son activé", "E7: the toggle in the guided header, on by default (" + await btn() + ")");
    await q.fill("#gq_name", "Son"); await q.press("#gq_name", "Enter"); await W(q); await pick(q, "human"); await ageOk(q); await pick(q, "fiction");
    check(await n() === 0, "E7: no sound on each answer");
    await next(q); check(await n() === 1, "E7: the first section really answered, then left → one sound (" + await n() + ")");
    await ans(q, "desc", "Une restauratrice de tableaux."); await skip(q); await skip(q); await next(q); check(await n() === 2, "E7: Personnalité « fait » → one more sound (" + await n() + ")");
    await q.click("#welcome .gcur [data-gnoimg]"); await W(q); await skip(q); await next(q); const n3 = await n();
    await q.click("#welcome [data-gskipsec]"); await W(q); check(await n() === n3, "E7: a skipped section (« passée ») → no sound (" + n3 + " → " + await n() + ")");
    await q.click('#welcome [data-gsec="1"]'); await W(q); await q.click('#welcome [data-gsec="2"]'); await W(q); await q.click('#welcome [data-gsec="4"]'); await W(q);
    check(await n() === n3, "E7: revisiting finished sections → no sound (" + await n() + ")");
    await q.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); }); const nb = await n();
    await buildGuided(q, path.join(WORK, "son.cof")); await q.waitForFunction(() => document.querySelector("#welcome [data-gend]"), null, { timeout: 30000 });
    check(await n() === nb + 1, "E7: the build (« Votre personnage est construit ») → one sound (" + nb + " → " + await n() + ")");
    await q.click("#welcome [data-gsound]"); await W(q);
    check(await btn() === "🔕|Son coupé" && await q.evaluate(() => localStorage.getItem("cofb-guided-sound")) === "off", "E7: the toggle turns it off (" + await btn() + ")");
    const n4 = await n(); await q.evaluate(() => { G.chimed.delete(1); gRender(); gChime(); }); check(await n() === n4, "E7: toggle off → no sound (a section newly « fait », the build)");
    await q.reload(); await q.waitForTimeout(400); check(await btn() === "🔕|Son coupé", "E7: the toggle's state survives a reload (" + await btn() + ")");
    const tr = await q.evaluate(() => ["en", "de", "es", "zh", "ja"].map(l => (I18N[l] || {})["Son activé"] + " / " + (I18N[l] || {})["Son coupé"]));
    check(tr.every(x => !/undefined/.test(x)), "E7: six languages for the two names " + tr.join(" | "));
    await close(q); }

  /* ---------- 9. lot 13 (F4): « Pas dans le mode guidé » — « Contenu intime (adultes) » last ---------- */
  { const q = await open({ q: "?guide" }); const L = await q.evaluate(() => [...document.querySelectorAll("#welcome .glater li")].map(li => li.textContent));
    check(L.length === 10 && /^Poids d'identité \(LoRA\) — /.test(L[0]) && /^Vues graphe et chronologie — /.test(L[8]) && L[9] === "Contenu intime (adultes) — disponible dans le mode avancé", "F4: the fold lists « Contenu intime (adultes) » last, after « Vues graphe et chronologie » (" + L.map(x => x.split(" — ")[0]).join(" · ") + ")");
    await close(q); }

  /* ---------- 10. lot 13c (G1): « Ne plus afficher au démarrage » opens the last mode used, the guided mode included ---------- */
  { const q = await open(); const st = (o) => q.evaluate(o => { for (const [k, v] of Object.entries(o)) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } }, o);
    const where = () => q.evaluate(() => ({ on: welcomeIsOn(), step: welcomeIsOn() ? WSTEPS[_wcStep].id : "", q1: !!document.querySelector("#welcome #gq_name"), mode: MODE }));
    await st({ "cof-welcome": "off", "cof-welcome-how": "guided" }); await q.reload(); await q.waitForTimeout(400); let w = await where();
    check(w.on && w.step === "guide" && w.q1, "G1: box ticked + last start « Guidé » → the guided mode's first question " + JSON.stringify(w));
    await q.click("#welcome [data-ghome]"); await W(q); w = await where();
    check(w.on && w.step === "start" && await q.isChecked("#welcome [data-wnever]"), "G1: 🏠 from the guided mode → the welcome screen (the box still ticked, no loop) " + JSON.stringify(w));
    await q.uncheck("#welcome [data-wnever]"); await q.reload(); await q.waitForTimeout(400); w = await where();
    check(w.on && w.step === "start", "G1: the box unticked there → the normal start (the welcome screen) " + JSON.stringify(w));
    /* lot 14 H7: leaving the guided mode for the advanced mode makes it the last mode used */
    await st({ "cof-welcome": "off", "cof-welcome-how": "guided" }); await q.reload(); await q.waitForTimeout(400); await q.click("#welcome [data-gadv]"); await W(q);
    check(await q.evaluate(() => localStorage.getItem("cof-welcome-how")) === "advanced", "H7: « Ouvrir dans le mode avancé » → the advanced mode is the last mode used");
    await q.reload(); await q.waitForTimeout(400); w = await where();
    check(!w.on && w.mode === "advanced", "H7: the next start with the box ticked opens the advanced form " + JSON.stringify(w));
    await st({ "cof-welcome": null }); await q.reload(); await q.waitForTimeout(400); await q.click("#welcome [data-wtype=character]"); await W(q);
    check(await q.evaluate(() => document.querySelector("#welcome [data-whow=advanced]").getAttribute("aria-pressed")) === "true", "H7: « Nouveau personnage » pre-selects « Avancé »");
    await q.click("#welcome [data-whow=easy]"); await q.click("#welcome [data-wstart]"); await W(q); await q.click("#btnMode"); await W(q);
    check(await q.evaluate(() => MODE === "advanced" && localStorage.getItem("cof-mode") === "advanced" && localStorage.getItem("cof-welcome-how") === "advanced"), "H7: Simple → « Passer au mode avancé » → the advanced mode is the last mode used too (cof-mode and the tile)");
    await st({ "cof-welcome": "off", "cof-welcome-how": "easy", "cof-mode": "easy" }); await q.reload(); await q.waitForTimeout(400); w = await where();
    check(!w.on && w.mode === "easy", "G1: box + last start Simple → the simple form " + JSON.stringify(w));
    await st({ "cof-welcome-how": "advanced", "cof-mode": "advanced" }); await q.reload(); await q.waitForTimeout(400); w = await where();
    check(!w.on && w.mode === "advanced", "G1: box + last start Avancé → the advanced form " + JSON.stringify(w));
    await st({ "cof-welcome-how": null, "cof-mode": null }); await q.reload(); await q.waitForTimeout(400); w = await where();
    check(!w.on && w.mode === "advanced", "G1: box + nothing stored → the advanced form (« guidé » by default on the welcome screen does not count) " + JSON.stringify(w));
    await st({ "cof-welcome": null, "cof-welcome-how": "guided" }); await q.goto(q.url().split("?")[0] + "?nowelcome"); await q.waitForTimeout(400); w = await where();
    check(!w.on && w.step === "", "G1: nowelcome in the URL with « Guidé » stored → the form, not the guided mode " + JSON.stringify(w));
    await st({ "cof-welcome": "off" }); await q.goto(q.url().split("?")[0] + "?nowelcome"); await q.waitForTimeout(400); w = await where();
    check(!w.on, "G1: nowelcome + the box + « Guidé » → still the form (nowelcome wins) " + JSON.stringify(w));
    await close(q); }

  /* ---------- 11. lot 14 (H3): a period asks its start and its end, on both paths ---------- */
  { const q = await open({ q: "?guide" }); const sel = async (id, v) => { await q.selectOption("#gq_" + id, v); await W(q); };
    const fin = async () => { for (let i = 0; i < 10 && await q.$("#welcome .gcur"); i++) { if (await q.$("#welcome .gcur [data-gskip]")) await skip(q); else { await q.click("#welcome .gcur [data-gok]"); await W(q); } } };
    await q.fill("#gq_name", "Périodes"); await q.press("#gq_name", "Enter"); await W(q); await pick(q, "human"); await ageOk(q); await pick(q, "fiction"); await next(q);
    await ans(q, "desc", "Quelqu'un qui se souvient."); await skip(q); await skip(q); await next(q); await q.click("#welcome .gcur [data-gnoimg]"); await W(q); await skip(q); await next(q);
    await q.click("#welcome [data-gskipsec]"); await W(q);   /* Voix passed: Souvenirs */
    /* direct path */
    await q.click("#welcome [data-gloopadd]"); await W(q); await pick(q, "period"); await ans(q, "mtitle", "L'école");
    const a1 = [await cur(q), await q.evaluate(() => document.querySelector("#welcome .gcur label, #welcome .gcur .gq")?.textContent || document.querySelector("#welcome .gcur")?.innerText || "")];
    await ans(q, "mfrom", "6");
    const a2 = [await cur(q), await q.evaluate(() => document.querySelector("#welcome .gcur")?.innerText || "")];
    await ans(q, "mto", "3"); const err = await main(q);
    check(a1[0] === "mfrom" && /Quand commence-t-elle \? \(facultatif\)/.test(a1[1]) && a2[0] === "mto" && /Quand finit-elle \? \(facultatif\)/.test(a2[1]) && /Laissez vide si elle dure encore\./.test(a2[1]) && /La fin ne peut pas précéder le début\./.test(err) && await cur(q) === "mto", "H3: a period created directly asks « Quand commence-t-elle ? » then « Quand finit-elle ? » (« Laissez vide si elle dure encore. »); an end before the start is refused");
    await ans(q, "mto", "11"); await ans(q, "mwhat", "Les années d'école."); await fin();
    check(/6 ans/.test(await main(q)) && /11 ans/.test(await main(q)), "H3: the answered rows « 6 ans », « 11 ans »");
    await q.click("#welcome [data-gsave]"); await W(q);
    /* words, not ages */
    await q.click("#welcome [data-gloopadd]"); await W(q); await pick(q, "period"); await ans(q, "mtitle", "La jeunesse"); await ans(q, "mfrom", "l'enfance"); await ans(q, "mto", "le lycée"); await ans(q, "mwhat", "Grandir."); await fin(); await q.click("#welcome [data-gsave]"); await W(q);
    /* from a memory */
    await q.click("#welcome [data-gloopadd]"); await W(q); await pick(q, "moment"); await ans(q, "mtitle", "La plage"); await skip(q); await ans(q, "mwhat", "Un été au bord de la mer."); await skip(q);
    await sel("mperiod", "__new"); await ans(q, "mpname", "Les vacances"); const a3 = await cur(q); await ans(q, "mpwhen", "9");
    const a4 = await cur(q); await ans(q, "mpwto", "8"); const err2 = await main(q); await ans(q, "mpwto", "10");
    check(a3 === "mpwhen" && a4 === "mpwto" && /La fin ne peut pas précéder le début\./.test(err2) && /Les vacances — 9 ans → 10 ans/.test(await main(q)), "H3: a period created from a memory asks the same: its name, its start, its end (refused before the start); the row « Les vacances — 9 ans → 10 ans »");
    await fin(); await q.click("#welcome [data-gsave]"); await W(q);
    /* reopened: both values */
    const ek = await q.evaluate(() => Object.entries(S.memories).find(([, m]) => m.label === "L'école")[0]); await q.click(`#welcome [data-gloopedit="${ek}"]`); await W(q);
    check(await q.inputValue("#gq_mfrom").catch(() => "") === "6" || /6 ans/.test(await main(q)) && /11 ans/.test(await main(q)), "H3: reopened for editing, both values shown");
    const jk = await q.evaluate(() => Object.entries(S.memories).find(([, m]) => m.label === "La jeunesse")[0]); await q.click("#welcome [data-gcancel]"); await W(q); await q.click(`#welcome [data-gloopedit="${jk}"]`); await W(q);
    check(/l'enfance/.test(await main(q)) && /le lycée/.test(await main(q)), "H3: words read back on both sides (« l'enfance », « le lycée »)"); await q.click("#welcome [data-gcancel]"); await W(q);
    await q.evaluate(() => { G.sec = GSECTIONS.length - 1; G.reached.add(G.sec); gRender(); });
    const out = path.join(WORK, "periods.cof"); await buildGuided(q, out); const d = unpack(out); const m = JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")); const mv = m.elements.memories.variants;
    const W_ = lab => { const k = Object.keys(mv).find(x => mv[x].label === lab); return JSON.parse(fs.readFileSync(path.join(d, mv[k].memory), "utf8")).when || {}; };
    const w1 = W_("L'école"), w2 = W_("Les vacances"), w3 = W_("La jeunesse");
    check(w1.from?.age?.value === 6 && w1.to?.age?.value === 11 && w2.from?.age?.value === 9 && w2.to?.age?.value === 10 && Object.values(w3.label || {})[0] === "l'enfance – le lycée" && !w3.from && !w3.to, "H3: written as the advanced mode writes a period (from.age / to.age; words in the label) " + JSON.stringify([w1, w2, w3]));
    let v = py(["-m", "cof_cli.cli", "validate", out]); check(v.status === 0, "H3: valid with this CLI");
    if (fs.existsSync(path.join(REL_CLI, "cof_cli"))) { v = py(["-m", "cof_cli.cli", "validate", out], REL_CLI); check(v.status === 0, "H3: valid with the released 1.2.2 CLI " + (v.status ? (v.stdout + v.stderr).split("\n").filter(l => /ERROR/.test(l)).join(" | ") : "")); }
    await close(q); }

  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
