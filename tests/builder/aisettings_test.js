#!/usr/bin/env node
/* L0 (owner's first real-key try, 15 Nov. 2026) — the shared settings dialog, builder AND player, no network (fetch stubbed):
   1. « Tester la connexion »: a large mark on its own full-width line — ✓ « Connexion réussie » / ✗ « Connexion refusée », never tested
      « non testé »; the reason and the hint below in normal text width; the player's header chip uses the same marks.
   2. « Modèle »: « gemini 2.5 flash » (spaces) or an empty field refused BEFORE any request, « un nom de modèle n'a pas d'espaces, par
      exemple gemini-3.8-flash »; one click « remettre le modèle par défaut ».
   3. After a test that worked, the provider's model list (GET …/models) as suggestions (datalist); a model outside the list is said
      (« la clé est valide, mais ce modèle n'est pas dans la liste du fournisseur »); a list failure is not a test failure.
   4. « Modèle pour les images (illustrations, facultatif) » with its one-line hint.
   5. « Copier le journal technique »: the page version first, every call; the key typed in the settings appears NOWHERE in it.
   Usage: node tests/builder/aisettings_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".cof": "application/octet-stream" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const KEY = "AIzaSyTHIS-IS-THE-OWNER-SECRET-0042";
/* the stub: a Gemini that refuses any key but KEY (Google's own wording), answers OK, and lists two models */
const STUB = k => {
  window.__sent = [];
  COFAI._fetch = async (url, init) => {
    const key = (init.headers || {})["x-goog-api-key"] || "";
    window.__sent.push({ url, method: init.method });
    const res = (st, b) => ({ ok: st < 300, status: st, text: async () => JSON.stringify(b) });
    if (key !== k) return res(400, { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } });
    if (/models\/gemini-old-1:/.test(url)) return res(404, { error: { code: 404, message: "This model models/gemini-old-1 is no longer available to new users. Please update your code to use models/gemini-2.5-pro for the latest features.", status: "NOT_FOUND" } });
    if (/\/models\?/.test(url) && init.method === "GET") return window.__listFails ? res(500, { error: { message: "list down" } }) : res(200, { models: [{ name: "models/gemini-3.8-flash" }, { name: "models/gemini-2.5-pro" }] });
    return res(200, { candidates: [{ content: { parts: [{ text: "OK" }] }, finishReason: "STOP" }], modelVersion: url.split("/models/")[1].split(":")[0] });
  };
};

/* lot 11 (A7): once the provider's list is known the model is a drop-down; typing a name goes through its « Autre nom… » */
const bOther = async p => { if (await p.isVisible("#dlg [data-aimodelsel]")) { await p.selectOption("#dlg [data-aimodelsel]", "__other"); await p.waitForTimeout(50); } };
const pOther = async p => { if (await p.isVisible("#setModelSel")) { await p.selectOption("#setModelSel", "__other"); await p.waitForTimeout(50); } };
(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const ctxOf = async () => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "fr-FR" }); await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE.slice(0, -1) }).catch(() => {}); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort()); return ctx; };

  /* ---------------- builder ---------------- */
  {
    const ctx = await ctxOf();
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-lang", "fr"); } } catch (e) {} });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.dismiss().catch(() => {}));
    await p.goto(BASE + "builder/"); await p.waitForTimeout(400);
    await p.evaluate(STUB, KEY);
    await p.evaluate(() => COFAI.autoModels.set(false));   /* lot 10: this suite drives today's flow (list after a test); the automatic list has its own suite (automodels_test.js) */
    await p.click("#welcome .wtop [data-aiopen]"); await p.waitForSelector("#dlg.on .aipanel");
    await p.selectOption("#dlg [data-ai=provider]", "gemini");
    check(await p.isVisible("#dlg [data-aimodelline]") && !(await p.isVisible("#dlg [data-ai=model]")) && await p.evaluate(() => !!document.querySelector("#dlg [data-ai=model]")), "lot 10: before the key is recognised, one line « Modèle : … — modifier »; the field stays in the page, hidden");
    await p.click("#dlg [data-aimodeledit]");   /* lot 10: « modifier » shows the field (this suite then types in it as before) */
    const r0 = await p.evaluate(() => { const r = document.querySelector("#dlg [data-aitestout]"); const t = document.querySelector("#dlg [data-aitest]"); return { ok: r.dataset.ok, txt: r.textContent, full: r.getBoundingClientRect().width >= document.querySelector("#dlg .aiset").getBoundingClientRect().width - 4, below: r.getBoundingClientRect().top >= t.getBoundingClientRect().bottom,
      img: (document.querySelector("#dlg [data-ai=imageModel]")?.closest("label")?.textContent || "").trim(), imgHint: document.querySelector("#dlg [data-aiimghint]")?.textContent || "" }; });
    check(r0.ok === "" && /non testé/.test(r0.txt) && r0.full && r0.below, "builder: never tested → neutral « non testé », on its own full-width line under the button");
    check(r0.img === "Modèle pour les images (illustrations, facultatif)" && /pas le modèle de la conversation/.test(r0.imgHint), "builder: the image model field renamed, with its hint");
    { const im = await p.evaluate(() => ({ v: document.querySelector("#dlg [data-ai=imageModel]").value, hint: document.querySelector("#dlg [data-aiimghint]").textContent, reset: (document.querySelector("#dlg [data-aiimgdefault]") || {}).textContent || "" }));
      check(im.v === "gemini-3.1-flash-lite-image" && /Différent du modèle de texte : laissez la valeur proposée/.test(im.hint) && /remettre le modèle d'images par défaut \(gemini-3\.1-flash-lite-image\)/.test(im.reset), "lot 5: the image field shows the provider's default image model, its own default link, the hint « différent du modèle de texte »");
      await p.evaluate(() => document.querySelector("#dlg details.aiadv").open = true);
      await p.fill("#dlg [data-ai=imageModel]", "gemini-3.8-flash"); await bOther(p); await p.fill("#dlg [data-ai=model]", "gemini-3.8-flash");
      check(await p.isVisible("#dlg [data-aiimgsame]") && await p.evaluate(() => COFAI.settings.load().imageModel) === "gemini-3.8-flash", "lot 5: the text model typed in the image field → a visible warning « il ne sait probablement pas dessiner » (not a refusal)");
      await p.click("#dlg [data-aiimgdefault]"); await p.waitForTimeout(100);
      check(await p.inputValue("#dlg [data-ai=imageModel]") === "gemini-3.1-flash-lite-image" && !(await p.isVisible("#dlg [data-aiimgsame]")), "lot 5: « remettre le modèle d'images par défaut » in one click, the warning gone"); }
    // spaces: refused before any request
    await p.fill("#dlg [data-ai=key]", KEY); await bOther(p); await p.fill("#dlg [data-ai=model]", "gemini 2.5 flash");
    check(await p.isVisible("#dlg [data-aimodelprob]") && /pas d'espaces, par exemple gemini-3\.8-flash/.test(await p.textContent("#dlg [data-aimodelprob]")), "builder: the spaces are said while typing");
    await p.click("#dlg [data-aitest]"); await p.waitForTimeout(100);
    let r = await p.evaluate(() => { const o = document.querySelector("#dlg [data-aitestout]"); return { ok: o.dataset.ok, mark: o.querySelector(".atestmark").textContent, why: o.querySelector(".atestwhy")?.textContent || "", whyW: o.querySelector(".atestwhy")?.getBoundingClientRect().width || 0, w: o.getBoundingClientRect().width, sent: window.__sent.length }; });
    check(r.ok === "0" && /✗\s*Connexion refusée/.test(r.mark) && /Un nom de modèle n'a pas d'espaces, par exemple gemini-3\.8-flash/.test(r.why) && r.sent === 0, "builder: « gemini 2.5 flash » → ✗ Connexion refusée, the reason, and NO request sent");
    check(r.whyW > r.w * 0.8, "builder: the reason in normal text width (" + Math.round(r.whyW) + " / " + Math.round(r.w) + " px)");
    await bOther(p); await p.fill("#dlg [data-ai=model]", ""); await p.click("#dlg [data-aitest]"); await p.waitForTimeout(100);
    check(/le champ est vide/.test(await p.textContent("#dlg [data-aitestout]")) && await p.evaluate(() => window.__sent.length) === 0, "builder: an empty model field refused too, before any request");
    await p.click("#dlg [data-aimodelreset]"); await p.waitForTimeout(50);
    check(await p.inputValue("#dlg [data-ai=model]") === "gemini-3.8-flash" && await p.evaluate(() => COFAI.settings.load().model) === "gemini-3.8-flash", "builder: « remettre le modèle par défaut » in one click");
    // a wrong key: refused by the provider
    await p.fill("#dlg [data-ai=key]", "AIza-wrong-key-123456"); await p.click("#dlg [data-aitest]");
    await p.waitForFunction(() => document.querySelector("#dlg [data-aitestout]").dataset.ok === "0");
    r = await p.evaluate(() => document.querySelector("#dlg [data-aitestout]").textContent);
    check(/✗/.test(r) && /clé a été refusée/.test(r) && /API key not valid/.test(r) && /Vérifiez d'abord le champ « Modèle »/.test(r), "builder: a refused key → ✗, the provider's message, the hint");
    // the right key: ✓, the list as suggestions
    await p.fill("#dlg [data-ai=key]", KEY); await p.click("#dlg [data-aitest]");
    await p.waitForFunction(() => document.querySelector("#dlg [data-aitestout]")?.dataset.ok === "1" && document.querySelector("#dlg datalist"));
    r = await p.evaluate(() => ({ mark: document.querySelector("#dlg [data-aitestout] .atestmark").textContent, list: [...document.querySelectorAll("#dlg datalist option")].map(o => o.value), attr: document.querySelector("#dlg [data-ai=model]").getAttribute("list"), why: document.querySelector("#dlg [data-aitestout] .atestwhy")?.textContent || "", sent: window.__sent.map(s => s.method + " " + s.url.replace(/^https:\/\/[^/]+/, "")) }));
    check(/✓\s*Connexion réussie/.test(r.mark) && r.list.join() === "gemini-2.5-pro,gemini-3.8-flash" && r.attr && !r.why, "builder: ✓ Connexion réussie, the provider's models as suggestions under the field (" + r.sent.slice(-2).join(" | ") + ")");
    { const m1 = await p.evaluate(() => { const el = document.querySelector("#dlg [data-aiimgnotlisted]"); const im = document.querySelector("#dlg [data-ai=imageModel]").value; const c = COFAI.imageModelCheck("gemini-old-image", ["gemini-3.8-flash", "gemini-3-pro-image", "imagen-5", "x-image-2", "y-image-3", "z-image-4"]);
        return { txt: el ? el.textContent : "", im, same: document.querySelector("#dlg [data-ai=imageModel]").value === im, c, listed: COFAI.imageModelCheck("gemini-3.8-flash", ["gemini-3.8-flash"]), none: COFAI.imageModelCheck("x", []) }; });
      check(m1.txt === "Ce modèle ne figure pas dans la liste de votre fournisseur." && m1.same && m1.c.absent && m1.c.suggest.join() === "gemini-3-pro-image,imagen-5,x-image-2" && !m1.listed.absent && !m1.none.absent,
        "M1 (lot 9): after the test, the image model absent from the provider's list is said under its field (nothing changed: « " + m1.im + " »); with image ids in the list, up to three are proposed " + JSON.stringify(m1.c)); }
    await p.fill("#dlg [data-ai=key]", KEY + "x"); await p.waitForTimeout(80);
    check(await p.evaluate(() => document.querySelector("#dlg [data-aitestout]").dataset.ok === "" && /non testé/.test(document.querySelector("#dlg [data-aitestout]").textContent)), "lot 5: a changed key puts the result back to « non testé » at once");
    await p.fill("#dlg [data-ai=key]", KEY);
    await bOther(p); await p.fill("#dlg [data-ai=model]", "gemini-9-ultra"); await p.click("#dlg [data-aitest]");
    await p.waitForFunction(() => /n'est pas dans la liste/.test(document.querySelector("#dlg [data-aitestout]")?.textContent || ""));
    check(await p.evaluate(() => document.querySelector("#dlg [data-aitestout]").dataset.ok === "1"), "builder: a model outside the list → « la clé est valide, mais ce modèle n'est pas dans la liste du fournisseur » (still ✓)");
    await p.evaluate(() => { window.__listFails = true; }); await bOther(p); await p.fill("#dlg [data-ai=model]", "gemini-3.8-flash"); await p.click("#dlg [data-aitest]");
    await p.waitForTimeout(300);
    check(await p.evaluate(() => document.querySelector("#dlg [data-aitestout]").dataset.ok === "1"), "builder: a failure of the list call is not a test failure");
    // FACT 2 (owner's second try): a refusal that names a replacement model → its sentence kept, « Utiliser <id> » fills the field and tests again
    await p.evaluate(() => { window.__listFails = false; }); await bOther(p); await p.fill("#dlg [data-ai=model]", "gemini-old-1"); await p.click("#dlg [data-aitest]");
    await p.waitForSelector("#dlg [data-aiusemodel]");
    r = await p.evaluate(() => ({ t: document.querySelector("#dlg [data-aitestout]").textContent, b: document.querySelector("#dlg [data-aiusemodel]").textContent }));
    check(/no longer available to new users/.test(r.t) && r.b === "Utiliser gemini-2.5-pro", "builder: the provider's sentence stays visible, and « Utiliser gemini-2.5-pro » is offered");
    await p.click("#dlg [data-aiusemodel]");
    await p.waitForFunction(() => document.querySelector("#dlg [data-aitestout]")?.dataset.ok === "1");
    check(await p.inputValue("#dlg [data-ai=model]") === "gemini-2.5-pro", "builder: « Utiliser » fills the field and the test passes");
    // the technical log
    await p.click("#dlg [data-ailogcopy]"); await p.waitForTimeout(150);
    const log = await p.evaluate(async () => { let c = ""; try { c = await navigator.clipboard.readText(); } catch (e) { } return { clip: c, last: window.__cofLastLog || "" }; });
    const L = log.clip || log.last;
    check(/^COF builder 0\.15\.0 · outils 1\.2\.3\.1 · page r\d+/.test(L) && /bad-key/.test(L) && /models/.test(L) && /HTTP 400/.test(L) && /HTTP 200/.test(L) && /generativelanguage\.googleapis\.com/.test(L), "builder: « Copier le journal technique » — the page version first, every call (status, kind, host)");
    if (L.includes(KEY.slice(0, 16)) || L.includes("AIza-wrong-key")) console.log(L);
    check(!L.includes(KEY) && !L.includes(KEY.slice(0, 16)) && !L.includes("AIza-wrong-key-123456".slice(0, 14)) && !/x-goog-api-key|Reply with the single word/.test(L) && (!log.clip || log.clip === log.last), "builder: the key typed in the settings (and the wrong one) appears nowhere in the copied text; no header, no prompt");
    await ctx.close();
  }

  /* ---------------- L4: an old default name stored → moved when read, said once in the dialog (builder and player) ---------------- */
  for (const page of ["builder/", "player/"]) {
    const ctx = await ctxOf();
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-lang", "fr");
      localStorage.setItem("cof-ai-settings", JSON.stringify({ v: 2, provider: "gemini", temperature: 0.8, remember: false, providers: { gemini: { model: "gemini-2.5-flash" } } })); } } catch (e) {} });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.dismiss().catch(() => {}));
    await p.goto(BASE + page); await p.waitForTimeout(400);
    let txt;
    if (page === "builder/") { await p.click("#welcome .wtop [data-aiopen]"); await p.waitForSelector("#dlg.on .aipanel"); txt = await p.textContent("#dlg [data-aimigrated]"); check(/« gemini-2\.5-flash » est remplacé par « gemini-3\.8-flash »/.test(txt) && /noms de modèles changent/.test(await p.textContent("#dlg [data-aimodelhint]")), "builder: an old default stored → moved, the one-line notice; the hint under « Modèle »"); }
    else { if (await p.isVisible("#dlgSetup")) await p.click("#btnSuMore"); else await p.click("#btnSettings"); await p.waitForSelector("#dlgSettings.on"); txt = await p.textContent("#setMigrated"); check(/« gemini-2\.5-flash » est remplacé par « gemini-3\.8-flash »/.test(txt) && await p.inputValue("#setModel") === "gemini-3.8-flash", "player: the same notice, the field shows gemini-3.8-flash"); }
    await ctx.close();
  }

  /* ---------------- player ---------------- */
  {
    const ctx = await ctxOf();
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.dismiss().catch(() => {}));
    await p.goto(BASE + "player/"); await p.click("#landExample"); await p.waitForSelector("#dlgSetup.on", { timeout: 15000 });   /* P7 (lot 1): the box comes with the first character opened, no longer over the empty page */
    await p.evaluate(STUB, KEY);
    await p.evaluate(() => COFAI.autoModels.set(false));   /* lot 10: today's flow (list after a test); the automatic list: automodels_test.js */
    await p.click("#btnSuMore"); await p.waitForSelector("#dlgSettings.on");
    await p.click("#provChips [data-p=gemini]");
    check(await p.isVisible("#setModelLine [data-medit]") && !(await p.isVisible("#setModel")), "lot 10 (player): before the key is recognised, one line « Modèle : … — modifier »; the field stays in the page, hidden");
    await p.click("#setModelLine [data-medit]");
    let r = await p.evaluate(() => ({ st: document.querySelector("#setTestState").textContent, ok: document.querySelector("#setTestState").dataset.ok, model: document.querySelector("#setModel").value, chip: document.querySelector("#modelState")?.textContent || "", img: document.querySelector("label[for=setImgModel]").textContent }));
    check(r.ok === "" && /non testé/.test(r.st) && r.model === "gemini-3.8-flash" && /non testé/.test(r.chip) && !/✓|✗/.test(r.chip), "player: never tested → « non testé » in the dialog and in the header chip; the default shown in the field");
    check(r.img === "Modèle pour les images (illustrations, facultatif)", "player: the image model field renamed");
    await p.fill("#setKey", KEY); await pOther(p); await p.fill("#setModel", "gemini 2.5 flash");
    check(await p.isVisible("#setModelProb"), "player: the spaces are said while typing");
    await p.click("#btnSetTest"); await p.waitForTimeout(100);
    r = await p.evaluate(() => ({ ok: document.querySelector("#setTestState").dataset.ok, t: document.querySelector("#setTestState").textContent, sent: window.__sent.length, chip: document.querySelector("#modelState").textContent }));
    check(r.ok === "0" && /✗\s*Connexion refusée/.test(r.t) && /pas d'espaces, par exemple gemini-3\.8-flash/.test(r.t) && r.sent === 0 && /✗/.test(r.chip), "player: spaces refused before any request → ✗ in the dialog and in the header chip");
    await p.click("#setModelReset"); check(await p.inputValue("#setModel") === "gemini-3.8-flash", "player: « remettre le modèle par défaut »");
    await p.click("#btnSetTest"); await p.waitForFunction(() => document.querySelector("#setTestState").dataset.ok === "1" && document.querySelector("#setModel").getAttribute("list"));
    r = await p.evaluate(() => ({ t: document.querySelector("#setTestState").textContent, list: [...document.querySelectorAll("#aiModelList option")].map(o => o.value).join(), chip: document.querySelector("#modelState").textContent }));
    check(/✓\s*Connexion réussie/.test(r.t) && r.list === "gemini-2.5-pro,gemini-3.8-flash" && /^✓ /.test(r.chip), "player: ✓ Connexion réussie, the list as suggestions, ✓ in the header chip (" + r.chip + ")");
    { const m = await p.evaluate(() => { const el = document.querySelector("#setImgNotListed"); return { vis: !!el && !el.hidden, txt: el ? el.textContent : "", im: document.querySelector("#setImgModel").value }; });
      check(m.vis && m.txt === "Ce modèle ne figure pas dans la liste de votre fournisseur." && !!m.im, "M1 (lot 9) player: the image model absent from the provider's list is said under its field, nothing changed (« " + m.im + " »)"); }
    await p.fill("#setKey", KEY + "x"); await p.waitForTimeout(80);
    check(await p.evaluate(() => document.querySelector("#setTestState").dataset.ok === "" && /non testé/.test(document.querySelector("#setTestState").textContent)), "lot 5 (player): a changed key puts the result back to « non testé » at once");
    await p.fill("#setKey", KEY); await p.click("#provChips [data-p=gemini]");
    check(await p.inputValue("#setImgModel") === "gemini-3.1-flash-lite-image" && /laissez la valeur proposée/.test(await p.textContent("#dlgSettings")), "lot 5 (player): the image field shows the default image model, with the hint");
    await pOther(p); await p.fill("#setModel", "gemini-old-1"); await p.click("#btnSetTest"); await p.waitForSelector("#setTestState [data-usemodel]");
    check(/no longer available/.test(await p.textContent("#setTestState")) && (await p.textContent("#setTestState [data-usemodel]")) === "Utiliser gemini-2.5-pro", "player: the provider's sentence and « Utiliser gemini-2.5-pro »");
    await p.click("#setTestState [data-usemodel]"); await p.waitForFunction(() => document.querySelector("#setTestState").dataset.ok === "1");
    check(await p.inputValue("#setModel") === "gemini-2.5-pro", "player: « Utiliser » fills the field and the test passes");
    await p.click("#btnLogCopy"); await p.waitForTimeout(150);
    const L = await p.evaluate(async () => { let c = ""; try { c = await navigator.clipboard.readText(); } catch (e) { } return c || window.__cofLastLog || ""; });
    check(/^COF player · outils 1\.2\.3\.1 · page r\d+/.test(L) && /HTTP 200/.test(L) && !L.includes(KEY) && !L.includes(KEY.slice(0, 16)), "player: « Copier le journal technique » — the page version first; the key appears nowhere");
    await ctx.close();
  }
  /* S1 (r30): the coherence check's direct request (text + images) goes to the provider's address as COFAI resolves it — never to the
     page's own site; « Autre service en ligne » without an address sends nothing and says so */
  {
    const ctx = await browser.newContext({ locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "builder/?nowelcome"); await p.waitForTimeout(300);
    const r = await p.evaluate(async () => {
      const sent = []; COFAI._fetch = async (url, init) => { sent.push({ url, auth: JSON.stringify(init.headers || {}) }); return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: "{}" } }], candidates: [{ content: { parts: [{ text: "{}" }] } }], content: [{ type: "text", text: "{}" }] }) }; };
      const parts = [{ type: "text", text: "x" }, { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } }]; const out = {};
      for (const [prov, extra] of [["custom-empty", { baseUrl: "", model: "m-1" }], ["custom", { baseUrl: "https://api.example-llm.test/v1", model: "m-1" }], ["openrouter", {}], ["local", {}], ["openai", {}], ["anthropic", {}], ["gemini", {}]]) {
        const id = prov.replace("-empty", ""); COFAI.settings.save(Object.assign({ provider: id, key: "sk-SECRET-" + id + "-0001" }, extra)); sent.length = 0;
        let err = ""; try { await aiVision({ system: "s", parts }); } catch (e) { err = (e.code || "") + "|" + (e.reason || ""); }
        out[prov] = { urls: sent.map(x => x.url), err };
        if (prov === "custom-empty") { S.presets[S.defaultPreset] = S.presets[S.defaultPreset] || { label: "d", slots: {}, rules: {} }; fillPresetSelect(); document.querySelector("#btnAI").click(); await new Promise(r => setTimeout(r, 400)); out.status = document.querySelector("#aiStatus").textContent; out.statusUrls = sent.map(x => x.url); }
      }
      return { out, origin: location.origin };
    });
    const O = r.out, own = Object.values(O).flatMap(x => (x && x.urls) || []).filter(u => !/^https?:\/\//.test(u) || u.startsWith(r.origin));
    check(O.custom.urls.length === 1 && O.custom.urls[0] === "https://api.example-llm.test/v1/chat/completions", "S1: « Autre service » → its own address only " + JSON.stringify(O.custom));
    check(O.openrouter.urls[0] === "https://openrouter.ai/api/v1/chat/completions" && O.local.urls[0] === "http://localhost:11434/v1/chat/completions" && O.openai.urls[0] === "https://api.openai.com/v1/chat/completions" && O.anthropic.urls[0] === "https://api.anthropic.com/v1/messages" && /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[^/]+:generateContent$/.test(O.gemini.urls[0]), "S1: openrouter, local, openai, anthropic, gemini unchanged " + JSON.stringify([O.openrouter, O.local, O.openai, O.anthropic, O.gemini].map(x => x.urls[0])));
    check(!O["custom-empty"].urls.length && /^config\|/.test(O["custom-empty"].err) && !(O.statusUrls || []).length && /aucune adresse valable pour ce service|Réglez d'abord l'IA dans ⚙ Paramétrage\./.test(O.status || ""), "S1: « Autre service » without an address → no request, a clear message " + JSON.stringify([O["custom-empty"], O.status]));
    check(!own.length, "S1: no request ever targets the page's own origin " + JSON.stringify(own));
    await ctx.close();
  }
  check(!errors.length, "no page error" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close(); server.close();
  console.log(ok ? "aisettings: ALL OK" : "aisettings: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
