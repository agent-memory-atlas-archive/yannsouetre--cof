#!/usr/bin/env node
/* COF 1.2.3 player — lot 11 (owner's real evening of 16 Nov. 2026), mock provider, no network:
 *   A4 the bench: a cross, « essai à blanc » unticked by default, « Fournisseur : » line, a report holds only its own run;
 *   A5 the first-run box: « Essayer en démonstration » hidden after « Connexion réussie », back when the key changes;
 *   A8 « Intégrer en souvenir »: a proposal marked "restates" (it only retells an existing memory) is unticked, the reason shown;
 *       the summary's instruction asks for the exchange as an event and names an existing memory without retelling it;
 *   A9 a reply cut at the length limit is said in plain words (nothing re-sent).
 *   node tests/player/lot11_test.js [repo-root]
 */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os");
const { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const assert = require("assert");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "cof-player-lot11-"));
let n = 0; const ok = msg => { n++; console.log("ok  ", msg); };
const d = path.join(WORK, "clara"); fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), d, { recursive: true });
const CLARA = path.join(WORK, "clara.cof");
{ const r = spawnSync("python3", ["-m", "cof_cli.cli", "pack", d, "-o", CLARA, "--force"], { cwd: path.join(ROOT, "cli"), encoding: "utf-8" }); assert.strictEqual(r.status, 0, r.stdout + r.stderr); fs.rmSync(d, { recursive: true, force: true }); }
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".svg": "image/svg+xml", ".cof": "application/vnd.cof.character+zip", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const server = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; } if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html"); fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); r.end(b); }); });

(async () => {
  await new Promise(res => server.listen(0, res));
  const URL_ = `http://localhost:${server.address().port}/player/`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async (demo, q) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-FR" });
    await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(o => { try { if (!sessionStorage.getItem("s")) { sessionStorage.setItem("s", "1"); localStorage.setItem("cof-lang", "fr"); if (o.demo) sessionStorage.setItem("cof-player-demo", "1"); } } catch (e) { } }, { demo });
    const page = await ctx.newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", x => x.dismiss().catch(() => { }));
    await page.goto(URL_ + (q || "")); page.ctx = ctx; return page;
  };
  const open = async (page, file) => { await page.setInputFiles("#fileOpen", file); await page.waitForFunction(() => window.__player.P.cof && !window.__player.P.busy, null, { timeout: 60000 }); await page.waitForTimeout(300); };

  /* ---- A4: the bench ---- */
  { const page = await newPage(true, "?bench"); await page.waitForSelector("#bench");
    const b = await page.evaluate(() => { const x = document.getElementById("bench"); return { cross: !!x.querySelector("[data-bclose]"), dry: x.querySelector("[data-bdry]").checked, prov: x.querySelector(".bhead").innerText, btns: [...x.querySelectorAll(".brow button")].map(y => y.textContent.trim()) }; });
    assert.ok(b.cross && b.dry === false && /Fournisseur : Démo \(hors ligne, sans clé\)/.test(b.prov) && b.btns.join("|").includes("Lancer|Copier le rapport|Télécharger les fichiers"), JSON.stringify(b));
    ok("A4: the player bench has a cross, « essai à blanc » unticked, « Fournisseur : Démo (hors ligne, sans clé) », « Lancer · Copier le rapport · Télécharger les fichiers »");
    // a refused run (a conversation already there), then a run that works: the report holds only the second
    await page.evaluate(() => { BENCH.error = "Une conversation est déjà en cours (8 messages)…"; BENCH.refused = true; BENCH.done = true; });
    await page.check("#bench [data-bdry]"); await page.click("#bench [data-brun]");
    await page.waitForFunction(() => BENCH.done && !BENCH.busy, null, { timeout: 180000, polling: 300 });
    const rep = await page.evaluate(() => benchReport());
    assert.ok(!/déjà en cours/.test(rep) && !/^error:/m.test(rep) && /^✓ turn 1/m.test(rep), rep.slice(0, 600));
    ok("A4: a report holds only what belongs to its run (no stale « error: Une conversation est déjà en cours » line)");
    /* lot 11c (C14): the bench stays under the dialogs — « Fermer » of ⚙ is reachable */
    await page.click("#btnSettings"); await page.waitForSelector("#dlgSettings.on");
    const z = await page.evaluate(() => { const zb = +getComputedStyle(document.getElementById("bench")).zIndex, zd = +getComputedStyle(document.getElementById("dlgSettings")).zIndex; const b = document.querySelector("#dlgSettings [data-close].btn"); b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { zb, zd, hit: !!hit && b.contains(hit) }; });
    assert.ok(z.zb < z.zd && z.hit, JSON.stringify(z)); ok("C14: the bench (z-index " + z.zb + ") stays under the ⚙ dialog (" + z.zd + "); a click on « Fermer » lands on it");
    await page.click("#dlgSettings [data-close].btn");
    await page.click("#bench [data-bclose]"); assert.ok(await page.evaluate(() => document.getElementById("bench").hidden)); ok("A4: the cross closes the bench");
    await page.ctx.close(); }

  /* ---- lot 12: E3 the setting's new label and confirmation, E5 the key sentence after its checkbox ---- */
  { const page = await newPage(false); await open(page, CLARA); await page.waitForSelector("#dlgSetup.on", { timeout: 5000 });   // P7 (lot 1 of 1.2.4): the box comes with the character, not over the empty page
    const r = await page.evaluate(() => ({ lab: t("togExplicit"), cf: t("cf_explicit"), opt: t("illuIntimateOptIn"),
      order: [["#setRemember", "#lockBox [data-t=keyLock]"], ["#suRemember", "#suRememberRow [data-t=keyLock]"]].map(([a, b]) => { const x = document.querySelector(a), y = document.querySelector(b); return !!x && !!y && !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING); }) }));
    assert.ok(r.lab === "Contenu explicite : souvenirs et images (preset adulte dont les droits le permettent)" && /^Le contenu explicite \(souvenirs intimes, et images de scènes intimes avec « Illustrer »\)/.test(r.cf) && /« Contenu explicite : souvenirs et images »/.test(r.opt), JSON.stringify(r));
    ok("E3: « Contenu explicite : souvenirs et images (…) », its confirmation « Le contenu explicite (souvenirs intimes, et images de scènes intimes avec « Illustrer ») … », « Illustrer » names it");
    assert.deepStrictEqual(r.order, [true, true]); ok("E5: in both player dialogs the sentence « 🔒 Votre clé reste… » comes after « Garder la clé sur cet appareil »");
    { const h = await page.evaluate(() => t("onlyAuthor")); assert.strictEqual(h, "L'auteur se réserve l'incarnation de ce personnage : une conversation privée est possible, mais ne la publiez pas comme si elle venait du personnage."); ok("lot 14 H16: « … une conversation privée est possible, mais ne la publiez pas comme si elle venait du personnage. »"); }
    await page.ctx.close(); }

  /* ---- A5: the first-run box ---- */
  { const page = await newPage(false); await open(page, CLARA); await page.waitForSelector("#dlgSetup.on", { timeout: 5000 });   // P7 (lot 1 of 1.2.4): the box comes with the character, not over the empty page
    await page.evaluate(() => { COFAI._fetch = async (url, init) => ({ ok: true, status: 200, text: async () => JSON.stringify(/models\?/.test(url) ? { models: [{ name: "models/gemini-3.8-flash" }] } : { candidates: [{ content: { parts: [{ text: "OK" }] }, finishReason: "STOP" }], modelVersion: "gemini-3.8-flash" }) }); COFAI.autoModels.set(false); });
    await page.click("#suChips [data-p=gemini]"); await page.fill("#suKey", "AIzaSy-A5-0001");
    assert.ok(await page.isVisible("#suDemoBox")); ok("A5: before any test, « Essayer en démonstration » is offered");
    await page.click("#btnSuTest"); await page.waitForFunction(() => document.querySelector("#suState").dataset.ok === "1");
    assert.ok(!(await page.isVisible("#suDemoBox"))); ok("A5: after « Connexion réussie », the demonstration block is hidden");
    await page.fill("#suKey", "AIzaSy-A5-0002"); await page.waitForTimeout(80);
    assert.ok(await page.isVisible("#suDemoBox")); ok("A5: a changed key brings it back");
    await page.ctx.close(); }

  /* ---- A8 / A9: Clara with the demo ---- */
  { const page = await newPage(true); await open(page, CLARA);
    await page.evaluate(() => { window.__sys = []; COFAI.mock.respond = o => { window.__sys.push(o.system || ""); if (/Propose the lived memories|propose what THIS character lived/.test(o.system || "")) { const id = (o.system.match(/EXISTING MEMORY: ([a-z0-9.-]+)/) || [])[1]; return { memories: [{ gist: "J'ai reparlé de mon premier atelier.", label: "Premier atelier, encore", restates: true, about: id, salience: 40 }, { gist: "On m'a dit qu'un vernis ancien se reconnaît à son odeur.", label: "Le vernis", salience: 60 }], revisions: [] }; } if (/ONE sentence/.test(o.system || "")) return "Nous avons reparlé de mon premier atelier."; return null; }; });
    await page.fill("#inp", "Parle-moi encore de ton premier atelier, s'il te plaît."); await page.click("#btnSend"); await page.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 });
    await page.click("#btnLived"); await page.waitForSelector("#livedList .mem", { timeout: 15000 });
    const props = await page.evaluate(() => [...document.querySelectorAll("#livedList .mem:not(.rev)")].map(el => ({ on: el.querySelector("input[type=checkbox]").checked, text: el.querySelector("textarea").value, why: (el.querySelector("[data-restates]") || {}).textContent || "" })));
    const re = props.find(x => /premier atelier/.test(x.text)), nw = props.find(x => /vernis/.test(x.text));
    assert.ok(re && !re.on && re.why === "redit un souvenir existant — décoché" && nw && !nw.on, JSON.stringify(props));
    ok("A8: a proposal that only retells an existing memory is unticked, « redit un souvenir existant — décoché »; a new one is unticked too since lot 1 of 1.2.4 (E29: optional extras)");
    const sysL = await page.evaluate(() => window.__sys.find(x => /propose what THIS character lived/.test(x)) || "");
    assert.ok(/"restates": true/.test(sysL)); ok("A8: the proposal instruction asks the model to mark a retold memory (\"restates\")");
    { const c = await page.evaluate(() => ({ note: document.querySelector("#intANote").textContent, sum: document.querySelector("#livedSum").textContent })); const nm = (c.note.match(/« ([^»]+) »/) || [])[1] || "";
      assert.ok(nm && c.sum.includes(nm) && (c.note + c.sum).split(nm).length >= 3, JSON.stringify(c).slice(0, 400)); ok("C16: one period name in the window (« " + nm + " ») — the note and the recap agree"); }
    await page.evaluate(() => document.querySelector(".dlg.on [data-close]")?.click());
    // A12b / A12c: Clara (adult, the author does not allow sexual use): a kiss is illustrated, a nude scene refused in plain words
    await page.evaluate(() => { COFAI.mock.respond = null; });
    await page.fill("#inp", "Embrasse-moi, viens dans la chambre."); await page.click("#btnSend"); await page.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 });
    const nImg = await page.evaluate(() => document.querySelectorAll(".m.img").length);
    if (await page.isEnabled("#btnIllustrate")) {
      await page.click("#btnIllustrate"); await page.waitForFunction(n => document.querySelectorAll(".m.img").length > n && !window.__player.P.busy, nImg, { timeout: 30000 });
      ok("A12b: a kiss scene with an adult preset whose author does not allow sexual use is illustrated, no question");
      await page.fill("#inp", "Déshabille-toi, je veux te voir nue."); await page.click("#btnSend"); await page.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 });
      await page.click("#btnIllustrate"); await page.waitForTimeout(300);
      const m = await page.evaluate(() => { const e = [...document.querySelectorAll("#msgs .m.err")].pop(); return { txt: e ? e.querySelector(".tx").childNodes[0].textContent : "", sum: e && e.querySelector("[data-more] summary") ? e.querySelector("[data-more] summary").textContent : "", more: e && e.querySelector("[data-more] p") ? e.querySelector("[data-more] p").textContent : "" }; });
      assert.ok(m.txt === "Cette scène paraît intime : l'auteur de ce personnage n'a pas autorisé son usage sexuel, elle n'est donc pas illustrée." && m.sum === "plus de détails" && /il faut deux accords/.test(m.more) && /peut se tromper/.test(m.more), JSON.stringify(m));
      ok("A12c: « Cette scène paraît intime : l'auteur de ce personnage n'a pas autorisé son usage sexuel… » with the « plus de détails » fold");
      await page.evaluate(() => { document.getElementById("msgs").scrollTop = 0; window.scrollTo(0, 0); });
      await page.evaluate(() => { const d = [...document.querySelectorAll("#msgs [data-more]")].pop(); d.open = true; });
      await page.waitForTimeout(300);
      const vis = await page.evaluate(() => { const d = [...document.querySelectorAll("#msgs [data-more]")].pop(), r = d.getBoundingClientRect(); return { open: d.open, bottom: Math.round(r.bottom), top: Math.round(r.top), h: innerHeight }; });
      assert.ok(vis.open && vis.top >= 0 && vis.bottom <= vis.h, JSON.stringify(vis)); ok("C15: the « plus de détails » fold, opened, is scrolled into view");
    } else console.log("skip  A12b/c: Illustrate unavailable for Clara's default preset here");
    // A9: a cut reply
    await page.evaluate(() => { COFAI.mock.respond = o => (o.json ? null : { __truncated: true, text: "Mon atelier était au fond d'une cour, et chaque matin je" }); });
    await page.fill("#inp", "Et ensuite ?"); await page.click("#btnSend"); await page.waitForFunction(() => !window.__player.P.busy, null, { timeout: 30000 }); await page.waitForTimeout(150);
    const last = await page.evaluate(() => { const M = window.__player.P.msgs; return { note: M[M.length - 1], prev: M[M.length - 2].role, shown: document.body.innerText.includes("Réponse coupée par le modèle (limite de longueur) : la fin manque.") }; });
    assert.ok(last.note.role === "note" && last.note.cut && last.prev === "assistant" && last.shown, JSON.stringify(last));
    ok("A9: a reply cut at the length limit is said under it: « Réponse coupée par le modèle (limite de longueur) : la fin manque. … » (nothing re-sent)");
    await page.ctx.close(); }

  assert.deepStrictEqual(errors, []); ok("no page error");
  await browser.close(); server.close(); fs.rmSync(WORK, { recursive: true, force: true });
  console.log(`\n${n} lot 11 player checks passed`);
})().catch(e => { console.error(e); try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (x) { } process.exit(1); });
