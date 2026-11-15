#!/usr/bin/env node
/* Builder and player (COF 1.2.3, lot 7, the tester's pass of 15 Nov.): P6.3 a fresh profile shows « — choisir un fournisseur — » (builder
   select, player chips) until a choice is made, so the screen agrees with « Aucune IA n'est configurée »; choosing the demo is a choice.
   P6.5 the question « Personnage mineur ? » gives no default focus to either answer (the age field, else the title). P6.7 « modèle
   d'images : non testé » until an image call worked with that model in this browser (builder and player). No real provider: the demo
   and a stubbed image call. Usage: node tests/builder/settings_lot7_test.js [repo-root]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const open = async (url, seed) => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(sd => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); if (sd) for (const [k, v] of Object.entries(sd)) localStorage.setItem(k, v); } } catch (e) { } }, seed || null);
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => { })); await p.goto(BASE + url); await p.waitForTimeout(400); p.ctx = ctx; return p; };
  const close = async p => { await p.close(); await p.ctx.close(); };

  /* ---- P6.3, builder ---- */
  { const p = await open("/builder/");
    await p.click("#welcome [data-wtype=character]"); await p.click("#welcome [data-whow=source]"); await p.waitForTimeout(100);
    const a = await p.evaluate(() => ({ dis: document.querySelector("#welcome [data-wstart]").disabled, line: (document.querySelector("#welcome .wnoai") || {}).textContent || "" }));
    await p.evaluate(() => { openAiSettings(); }); await p.waitForSelector("#dlg.on [data-ai=provider]");
    const sel = await p.evaluate(() => { const s = document.querySelector("#dlg.on [data-ai=provider]"); return { v: s.value, first: s.options[0].textContent }; });
    check(a.dis && /Aucune IA n'est configurée/.test(a.line) && sel.v === "" && sel.first === "— choisir un fournisseur —", "P6.3 builder: a fresh profile — the menu shows « — choisir un fournisseur — » (not « Démo ») while the screen says no AI is configured");
    await p.selectOption("#dlg.on [data-ai=provider]", "mock"); await p.waitForTimeout(100);
    const b = await p.evaluate(() => ({ v: document.querySelector("#dlg.on [data-ai=provider]").value, hasEmpty: [...document.querySelector("#dlg.on [data-ai=provider]").options].some(o => o.value === "") }));
    await p.evaluate(() => document.querySelector("#dlg.on .dbtns button").click()); await p.waitForTimeout(150);
    check(b.v === "mock" && !b.hasEmpty && await p.evaluate(() => !document.querySelector("#welcome [data-wstart]").disabled), "P6.3 builder: choosing « Démo » is a choice — the menu shows it, « Continuer » enabled");
    await close(p); }
  /* ---- P6.3, player ---- */
  { const p = await open("/player/");
    await p.waitForSelector("#dlgSetup.on", { timeout: 4000 }).catch(() => { }); if (await p.isVisible("#dlgSetup")) { await p.keyboard.press("Escape"); await p.waitForTimeout(150); } await p.click("#btnSettings");
    await p.waitForSelector("#dlgSettings.on");
    const c = await p.evaluate(() => ({ hint: (document.querySelector("#provChips [data-nochoice]") || {}).textContent || "", pressed: [...document.querySelectorAll("#provChips [aria-pressed=true]")].length, prov: COFAI.settings.load().provider }));
    await p.click('#provChips [data-p="mock"]'); await p.waitForTimeout(100);
    const c2 = await p.evaluate(() => ({ hint: !!document.querySelector("#provChips [data-nochoice]"), pressed: [...document.querySelectorAll("#provChips [aria-pressed=true]")].map(b => b.dataset.p).join() }));
    check(!c2.hint && c2.pressed === "mock", "P6.3 player: a click on « Démo » is a choice — pressed, the line gone");
    check(c.prov === "mock" && (c.hint === "— choisir un fournisseur —" && c.pressed === 0), "P6.3 player: nothing chosen yet — no chip pressed, « — choisir un fournisseur — » " + JSON.stringify(c));
    await close(p); }

  /* ---- P6.5: the minor question, no default focus on an answer ---- */
  { const p = await open("/builder/?nowelcome");
    const f = await p.evaluate(async () => { const pr = adultQuestion("« seize ans »", { withAge: true }); await new Promise(r => setTimeout(r, 120)); const a = document.activeElement; const out = { tag: a.tagName, minage: a.hasAttribute("data-minage"), btn: a.closest(".dbtns") ? a.textContent : "" }; document.querySelector("#dlg.on .dx").click(); await pr; return out; });
    check(f.minage && !f.btn, "P6.5: « Personnage mineur ? » opens with the focus in the age field, on neither answer (" + JSON.stringify(f) + ")");
    const g = await p.evaluate(async () => { const pr = adultQuestion("« seize ans »", { withAge: false }); await new Promise(r => setTimeout(r, 120)); const a = document.activeElement; const out = { tag: a.tagName, btn: a.closest(".dbtns") ? a.textContent : "" }; document.querySelector("#dlg.on .dx").click(); await pr; return out; });
    check(g.tag === "H3" && !g.btn, "P6.5: without an age field, the focus is on the dialog's title (" + JSON.stringify(g) + ")");
    await close(p); }

  /* ---- P6.7: the image model, « non testé » until an image call worked ---- */
  { const seed = { "cof-ai-settings": JSON.stringify({ v: 2, provider: "gemini", temperature: 0.8, remember: false, providers: { gemini: { model: "gemini-3.8-flash" } } }) };
    const p = await open("/builder/?nowelcome", seed);
    const line = () => p.evaluate(() => (document.querySelector("#dlg.on [data-aiimgtested]") || {}).textContent || "");
    await p.evaluate(() => { openAiSettings(); }); await p.waitForSelector("#dlg.on [data-aiimgtested]", { state: "attached" });
    const l0 = await line(); await p.evaluate(() => document.querySelector("#dlg.on .dbtns button").click());
    /* an image call that works (the request stubbed: no network, no key used) */
    await p.evaluate(async () => { const f0 = window.fetch; window.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } }] }, finishReason: "STOP" }] }), { status: 200, headers: { "content-type": "application/json" } });
      const st = COFAI.settings.load(); COFAI.settings.save(Object.assign({}, st, { key: "test-key-not-real" })); try { await COFAI.image({ prompt: "x" }); } catch (e) { window.__imgErr = String(e.message || e); } window.fetch = f0; });
    await p.evaluate(() => { openAiSettings(); }); await p.waitForSelector("#dlg.on [data-aiimgtested]", { state: "attached" });
    const l1 = await line();
    await p.evaluate(() => { const d = document.querySelector("#dlg.on details.aiadv"); if (d) d.open = true; }); await p.fill("#dlg.on [data-ai=imageModel]", "another-image-model"); await p.waitForTimeout(100); const l2 = await line();
    check(/modèle d'images : non testé/.test(l0) && /a déjà fonctionné dans ce navigateur/.test(l1) && /non testé/.test(l2), "P6.7 builder: « modèle d'images : non testé » → after an image call worked « a déjà fonctionné » → another image model: « non testé » again (" + [l0, l1, l2].join(" / ") + (await p.evaluate(() => window.__imgErr || "")) + ")");
    check(!(await p.evaluate(() => localStorage.getItem("cof-img-tested") || "")).includes("test-key"), "P6.7: what is remembered is the provider and the model, never the key");
    await close(p);
    const q = await open("/player/", Object.assign({}, seed, { "cof-img-tested": JSON.stringify({ gemini: "gemini-3.1-flash-lite-image" }) }));
    await q.waitForSelector("#dlgSetup.on", { timeout: 4000 }).catch(() => { }); if (await q.isVisible("#dlgSetup")) await q.click("#btnSuMore"); else await q.click("#btnSettings");
    await q.waitForSelector("#dlgSettings.on"); await q.evaluate(() => { const b = document.querySelector('#provChips [data-p="gemini"]'); if (b) b.click(); }); await q.waitForTimeout(100);
    const m0 = await q.textContent("#setImgTested"); await q.fill("#setImgModel", "another-image-model"); const m1 = await q.textContent("#setImgTested");
    check(/a déjà fonctionné/.test(m0) && /non testé/.test(m1), "P6.7 player: the same line (« " + m0 + " » → « " + m1 + " »)");
    await close(q); }

  check(errors.length === 0, "no page errors " + errors.slice(0, 5).join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "settings_lot7: ALL OK" : "settings_lot7: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
