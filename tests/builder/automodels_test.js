#!/usr/bin/env node
/* lot 10 (owner, 16 Nov. 2026) — ⚙ Paramétrage, builder AND player: the provider's own model list read automatically once a key is
   there (M3), the model field shown once the key is recognised (M4). Playwright `route` plays the providers (no real call):
   Gemini, OpenAI and Anthropic list answers; a refused key (400 API_KEY_INVALID / 401); a network failure; one request per
   provider + key; the setting off → nothing asked at opening; the demo → nothing; a fresh profile → nothing before a key.
   Usage: node tests/builder/automodels_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const G_OK = "AIzaSy-GOOD-KEY-0001", G_OTHER = "AIzaSy-OTHER-LIST-0002", O_OK = "sk-openai-good-0003", A_OK = "sk-ant-good-0004", A_NET = "sk-ant-network-0005";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, OPTIONS" };

async function ctxOf(browser, init) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, locale: "fr-FR" });
  ctx.calls = [];
  await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  await ctx.route(/^https:\/\/(generativelanguage\.googleapis\.com|api\.openai\.com|api\.anthropic\.com|openrouter\.ai)\//, async rt => {
    const q = rt.request(), u = q.url(), h = q.headers();
    if (q.method() === "OPTIONS") return rt.fulfill({ status: 204, headers: CORS });
    ctx.calls.push(q.method() + " " + u.replace(/\?.*/, ""));
    const json = (st, b) => rt.fulfill({ status: st, headers: Object.assign({ "content-type": "application/json" }, CORS), body: JSON.stringify(b) });
    if (/googleapis/.test(u) && /\/models\?/.test(u)) {
      const k = h["x-goog-api-key"];
      if (k === G_OK) return json(200, { models: [{ name: "models/gemini-3.8-flash" }, { name: "models/gemini-2.5-pro" }, { name: "models/gemini-3.1-flash-lite-image" }] });
      if (k === G_OTHER) return json(200, { models: [{ name: "models/gemini-4-flash" }, { name: "models/gemini-4-flash-lite" }, { name: "models/gemini-4-pro" }, { name: "models/text-embedding-9" }, { name: "models/gemini-4-pro-image" }] });
      return json(400, { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } });
    }
    if (/api\.openai\.com\/v1\/models$/.test(u)) return h.authorization === "Bearer " + O_OK ? json(200, { data: [{ id: "gpt-6-luna" }, { id: "gpt-image-2.6-flare" }] }) : json(401, { error: { message: "Incorrect API key provided: sk-***", type: "invalid_request_error", code: "invalid_api_key" } });
    if (/api\.anthropic\.com\/v1\/models/.test(u)) { if (h["x-api-key"] === A_NET) return rt.abort("failed"); return h["x-api-key"] === A_OK ? json(200, { data: [{ id: "claude-sonnet-5-5", type: "model" }, { id: "claude-haiku-5" }] }) : json(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }); }
    if (/openrouter\.ai\/api\/v1\/models$/.test(u)) return json(200, { data: [{ id: "openai/gpt-4.1-mini", created: 1700000000 }, { id: "mistralai/mistral-large", created: 1710000000 }] });   /* OpenRouter answers without checking the key */
    return json(404, { error: { message: "not stubbed" } });
  });
  if (init) await ctx.addInitScript(init);
  return ctx;
}
const models = c => c.calls.filter(x => /models/.test(x)).length;

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];

  /* ======================= builder ======================= */
  {
    const ctx = await ctxOf(browser, () => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-lang", "fr"); } } catch (e) { } });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push("builder: " + e.message)); p.on("dialog", d => d.dismiss().catch(() => { }));
    await p.goto(BASE + "builder/"); await p.waitForTimeout(400);
    await p.click("#welcome .wtop [data-aiopen]"); await p.waitForSelector("#dlg.on .aipanel"); await p.waitForTimeout(200);
    check(/— choisir un fournisseur —/.test(await p.textContent("#dlg [data-ai=provider]")) && ctx.calls.length === 0, "builder, fresh profile: « — choisir un fournisseur — » and no request before a key");
    const ks = () => p.textContent("#dlg [data-aikeystate]");
    const waitKs = re => p.waitForFunction(r => new RegExp(r).test((document.querySelector("#dlg [data-aikeystate]") || {}).textContent || ""), re.source, { timeout: 8000 });
    // Gemini: the list holds the default → ✓, the field shown, « ✓ figure dans la liste »
    await p.selectOption("#dlg [data-ai=provider]", "gemini"); await p.waitForTimeout(100);
    check(!(await p.isVisible("#dlg [data-aimodelhint]")) && !(await p.isVisible("#dlg [data-aimodelreset]")), "lot 11 (A6) builder: folded, no « Les noms de modèles changent… », no « remettre le modèle par défaut »");
    check(ctx.calls.length === 0 && await p.isVisible("#dlg [data-aimodelline]") && /Modèle : gemini-3\.8-flash \(par défaut\) — modifier/.test(await p.textContent("#dlg [data-aimodelline]")), "builder: Gemini without a key → no request, one line « Modèle : gemini-3.8-flash (par défaut) — modifier »");
    await p.fill("#dlg [data-ai=key]", G_OK); check(models(ctx) === 0, "builder: typing the key asks nothing (not at each keystroke)");
    await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/Clé reconnue/);
    check(/^✓ Clé reconnue par Google Gemini — 3 modèles$/.test((await ks()).trim()) && await p.isVisible("#dlg [data-aimodelsel]") && !(await p.isVisible("#dlg [data-ai=model]")) && /✓ figure dans la liste de Google Gemini/.test(await p.textContent("#dlg [data-aimodellisted]")) && models(ctx) === 1, "builder: key changed → « ✓ Clé reconnue par Google Gemini — 3 modèles », the field shown, « ✓ figure dans la liste » (1 request)");
    { const o = await p.evaluate(() => [...document.querySelectorAll("#dlg [data-aimodelsel] option")].map(x => x.value + (x.selected ? "*" : "")));
      check(o.join() === "gemini-3.8-flash*,gemini-2.5-pro,__other", "lot 11 (A7) builder: a drop-down of the text models (no image model), newest version first, the current one selected, « Autre nom… » last: " + o.join(" | "));
      await p.selectOption("#dlg [data-aimodelsel]", "gemini-2.5-pro"); await p.waitForTimeout(80);
      check(await p.inputValue("#dlg [data-ai=model]") === "gemini-2.5-pro" && await p.evaluate(() => COFAI.settings.load().model) === "gemini-2.5-pro", "lot 11 (A7) builder: choosing in the drop-down writes the (hidden) field and the setting");
      await p.selectOption("#dlg [data-aimodelsel]", "__other"); await p.waitForTimeout(80);
      check(await p.isVisible("#dlg [data-ai=model]") && !(await p.isVisible("#dlg [data-aimodelsel]")), "lot 11 (A7) builder: « Autre nom… » shows the free field");
      await p.fill("#dlg [data-ai=model]", "gemini-3.8-flash"); await p.waitForTimeout(50); }
    check(/Vérification des modèles auprès de Google Gemini|Clé reconnue/.test(await ks()) && !/auprès de OpenAI|liste de OpenAI/.test(await p.evaluate(() => { setLang("fr"); return [t("Vérification des modèles auprès de {p}…"), t("✓ figure dans la liste de {p}")].map(x => aiDe(x.replace("{p}", "OpenAI ChatGPT"), "OpenAI ChatGPT")).join(" "); })), "lot 11 (A6): « auprès d'OpenAI ChatGPT », « liste d'OpenAI ChatGPT »");
    check(await p.evaluate(() => [...document.querySelectorAll("#dlg datalist option")].length) === 3 && await p.evaluate(() => COFAI.log.entries().some(e => e.kind === "models")), "builder: the list as suggestions; the request in the technical log as « models »");
    // a redraw / a provider switch and back: no second request, each provider keeps its key and state
    await p.selectOption("#dlg [data-ai=provider]", "openai"); await p.waitForTimeout(100); await p.selectOption("#dlg [data-ai=provider]", "gemini"); await p.waitForTimeout(200);
    check(models(ctx) === 1 && await p.inputValue("#dlg [data-ai=key]") === G_OK && /Clé reconnue/.test(await ks()), "builder: switching provider and back keeps the key and the state, no second request (" + models(ctx) + ")");
    // a list without the default → remark + three candidates; a click fills the field and the setting
    await p.fill("#dlg [data-ai=key]", G_OTHER); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/5 modèles/);
    const cand = await p.evaluate(() => [...document.querySelectorAll("#dlg [data-aipickmodel]")].map(b => b.textContent));
    check(/Ce modèle ne figure pas dans la liste de votre fournisseur\./.test(await p.textContent("#dlg [data-aimodelabsent]")) && cand.join("|") === "Utiliser gemini-4-flash|Utiliser gemini-4-flash-lite|Utiliser gemini-4-pro" && await p.evaluate(() => COFAI.settings.load().model || "") !== "gemini-4-flash", "builder: the default absent → the remark and three candidates (no image / embedding), nothing changed by itself: " + cand.join(" · "));
    await p.click("#dlg [data-aipickmodel]"); await p.waitForTimeout(100);
    check(await p.inputValue("#dlg [data-ai=model]") === "gemini-4-flash" && await p.evaluate(() => COFAI.settings.load().model) === "gemini-4-flash" && /figure dans la liste/.test(await p.textContent("#dlg [data-aimodellisted]")), "builder: « Utiliser gemini-4-flash » fills the field and the stored setting");
    // the image-model note (lot 9) follows the automatic list
    check(/ne figure pas dans la liste de votre fournisseur ; modèles d'images proposés : gemini-4-pro-image/.test(await p.textContent("#dlg [data-aiimgnotlisted]")), "builder: the image-model note follows the automatic list");
    // a refused key
    await p.fill("#dlg [data-ai=key]", "AIzaSy-WRONG-9"); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/refusée/);
    check(/^✗ Clé refusée par Google Gemini — /.test((await ks()).trim()) && /API key not valid/.test(await ks()), "builder: a refused key → « ✗ Clé refusée par Google Gemini » + the plain sentence");
    // OpenAI-shaped answer, then a 401
    await p.selectOption("#dlg [data-ai=provider]", "openai"); await p.fill("#dlg [data-ai=key]", O_OK); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/Clé reconnue/);
    check(/OpenAI ChatGPT — 2 modèles/.test(await ks()) && /figure dans la liste/.test(await p.textContent("#dlg [data-aimodellisted]")), "builder: an OpenAI-shaped list ({data:[{id}]}) → ✓, the default listed");
    await p.fill("#dlg [data-ai=key]", "sk-wrong"); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/refusée/);
    check(/✗ Clé refusée par OpenAI ChatGPT/.test(await ks()) && !(await p.isVisible("#dlg [data-ai=model]")), "builder: OpenAI 401 → « ✗ Clé refusée », the model stays one line");
    await p.selectOption("#dlg [data-ai=provider]", "openrouter"); await p.fill("#dlg [data-ai=key]", "sk-or-anything"); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/Liste des modèles/);
    check((await ks()).trim() === "Liste des modèles lue chez OpenRouter — 2 modèles" && !/Clé reconnue/.test(await ks()), "lot 11 (A6) builder: OpenRouter's list does not prove the key → « Liste des modèles lue chez OpenRouter — 2 modèles »");
    // Anthropic-shaped answer; then a network failure: calm, « modifier » reaches the field, the test button usable
    await p.selectOption("#dlg [data-ai=provider]", "anthropic"); await p.fill("#dlg [data-ai=key]", A_OK); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/Clé reconnue/);
    check(/Anthropic Claude — 2 modèles/.test(await ks()), "builder: an Anthropic-shaped list → ✓");
    await p.fill("#dlg [data-ai=key]", A_NET); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/indisponible/);
    check((await ks()).trim() === "Liste des modèles indisponible : le nom du modèle reste modifiable." && !/✗/.test(await ks()), "builder: a network failure → the calm line, no ✗");
    await p.click("#dlg [data-aimodeledit]"); await p.waitForTimeout(80);
    check(await p.isVisible("#dlg [data-ai=model]") && await p.isEnabled("#dlg [data-aitest]"), "builder: « modifier » shows the field; « Tester la connexion » still usable");
    // the demo: nothing asked
    const before = ctx.calls.length; await p.selectOption("#dlg [data-ai=provider]", "mock"); await p.waitForTimeout(200);
    check(ctx.calls.length === before && !(await p.$("#dlg [data-aikeystate]")), "builder: the demo → no request, no status line");
    // six languages: no raw key, no « (s) »
    await p.selectOption("#dlg [data-ai=provider]", "gemini"); await p.fill("#dlg [data-ai=key]", G_OK); await p.press("#dlg [data-ai=key]", "Tab"); await p.waitForTimeout(300);
    for (const l of ["fr", "en", "de", "es", "zh", "ja"]) {
      await p.evaluate(l => { setLang(l); document.querySelector("#dlg .aipanel") && (document.querySelector("#dlg .aipanel").innerHTML = asSettingsHtml()); }, l);
      const tx = await p.evaluate(() => (document.querySelector("#dlg [data-aikeystate]") || {}).textContent + " | " + ((document.querySelector("#dlg [data-aimodellisted]") || {}).textContent || ""));
      check(!tx.includes(G_OK) && !/\((s|e|n|en|er|es)\)/.test(tx) && /3/.test(tx) && !/Clé reconnue/.test(l === "fr" ? "" : tx), `builder ${l}: « ${tx} » — no raw key, no « (s) »`);
    }
    await p.evaluate(() => setLang("fr"));
    check(models(ctx) <= 9, "builder: one request per provider + key (" + models(ctx) + " requests for 7 provider + key pairs)");
    await ctx.close();
  }
  /* builder: a stored key → asked once at opening; the setting off → nothing at opening */
  for (const on of [true, false]) {
    const ctx = await ctxOf(browser, o => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-lang", "fr"); localStorage.setItem("cof-ai-settings", JSON.stringify({ v: 2, provider: "gemini", temperature: 0.8, remember: true, providers: { gemini: { key: o.k } } })); if (!o.on) localStorage.setItem("cof-ai-automodels", "0"); } } catch (e) { } });
    await ctx.addInitScript(o => { window.__o = o; }, { k: G_OK, on });
    await ctx.close();
    const c2 = await ctxOf(browser, null);
    await c2.addInitScript(o => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-lang", "fr"); localStorage.setItem("cof-ai-settings", JSON.stringify({ v: 2, provider: "gemini", temperature: 0.8, remember: true, providers: { gemini: { key: o.k } } })); if (!o.on) localStorage.setItem("cof-ai-automodels", "0"); } } catch (e) { } }, { k: G_OK, on });
    const p = await c2.newPage(); p.on("pageerror", e => errors.push("builder: " + e.message)); p.on("dialog", d => d.dismiss().catch(() => { }));
    await p.goto(BASE + "builder/"); await p.waitForTimeout(400);
    const n0 = models(c2);
    await p.click("#welcome .wtop [data-aiopen]"); await p.waitForSelector("#dlg.on .aipanel"); await p.waitForTimeout(600);
    if (on) check(models(c2) - n0 === 1 && /Clé reconnue/.test(await p.textContent("#dlg [data-aikeystate]")), "builder: a stored key → the list asked once at opening (" + (models(c2) - n0) + ")");
    else check(models(c2) - n0 === 0 && !(await p.isChecked("#dlg [data-aiautomodels]")) && await p.isVisible("#dlg [data-aimodelline]"), "builder: the setting off → no request at opening, the box unticked, the model one line (today's behaviour)");
    await c2.close();
  }

  /* ======================= player ======================= */
  {
    const ctx = await ctxOf(browser, () => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-player-lang", "fr"); localStorage.setItem("cof-lang", "fr"); } } catch (e) { } });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push("player: " + e.message)); p.on("dialog", d => d.dismiss().catch(() => { }));
    await p.goto(BASE + "player/"); await p.waitForSelector("#dlgSetup.on", { timeout: 5000 }); await p.waitForTimeout(200);
    check(models(ctx) === 0, "player, fresh profile: the setup dialog, no request before a key");
    const ks = pre => p.textContent("#" + pre + "KeyState");
    const waitKs = (pre, re) => p.waitForFunction(o => new RegExp(o.r).test((document.querySelector("#" + o.pre + "KeyState") || {}).textContent || ""), { pre, r: re.source }, { timeout: 8000 });
    // setup dialog: Gemini
    await p.click("#suChips [data-p=gemini]"); await p.waitForTimeout(100);
    check(await p.isVisible("#suModelLine [data-medit]") && !(await p.isVisible("#suModel")) && /gemini-3\.8-flash/.test(await p.textContent("#suModelLine")), "player setup: before the key, one line « Modèle : gemini-3.8-flash (par défaut) — modifier », the input hidden but in the page");
    await p.fill("#suKey", G_OK); check(models(ctx) === 0, "player setup: typing asks nothing");
    await p.press("#suKey", "Tab"); await waitKs("su", /Clé reconnue/);
    check(/^✓ Clé reconnue par Google Gemini — 3 modèles$/.test((await ks("su")).trim()) && await p.isVisible("#suModelSel") && /figure dans la liste/.test(await p.textContent("#suModelListed")) && models(ctx) === 1, "player setup: ✓ Clé reconnue, the field shown, « ✓ figure dans la liste » (1 request)");
    // settings dialog: same provider + key → no second request
    await p.click("#btnSuMore"); await p.waitForSelector("#dlgSettings.on"); await p.waitForTimeout(200);
    check(models(ctx) === 1 && /Clé reconnue/.test(await ks("set")) && await p.isVisible("#setModelSel"), "player settings: the same provider + key → the state kept, no second request");
    await p.fill("#setKey", G_OTHER); await p.press("#setKey", "Tab"); await waitKs("set", /5 modèles/);
    const cand = await p.evaluate(() => [...document.querySelectorAll("#setModelListed [data-mpick]")].map(b => b.textContent));
    check(/Ce modèle ne figure pas/.test(await p.textContent("#setModelListed")) && cand.join("|") === "Utiliser gemini-4-flash|Utiliser gemini-4-flash-lite|Utiliser gemini-4-pro", "player: the default absent → remark + three candidates: " + cand.join(" · "));
    await p.click("#setModelListed [data-mpick]"); await p.waitForTimeout(100);
    check(await p.inputValue("#setModel") === "gemini-4-flash" && await p.evaluate(() => COFAI.settings.load().model) === "gemini-4-flash", "player: « Utiliser gemini-4-flash » fills the field and the stored setting");
    await p.fill("#setKey", "AIzaSy-WRONG-9"); await p.press("#setKey", "Tab"); await waitKs("set", /refusée/);
    check(/✗ Clé refusée par Google Gemini/.test(await ks("set")), "player: a refused key → « ✗ Clé refusée par Google Gemini »");
    await p.click("#provChips [data-p=openai]"); await p.fill("#setKey", O_OK); await p.press("#setKey", "Tab"); await waitKs("set", /Clé reconnue/);
    check(/OpenAI ChatGPT — 2 modèles/.test(await ks("set")), "player: an OpenAI-shaped list → ✓");
    { const o = await p.evaluate(() => [...document.querySelectorAll("#setModelSel option")].map(x => x.value + (x.selected ? "*" : "")));
      check(o.join() === "gpt-6-luna*,__other" && !(await p.isVisible("#setModel")), "lot 11 (A7) player: a drop-down of the text models (no gpt-image), « Autre nom… » last: " + o.join(" | "));
      await p.selectOption("#setModelSel", "__other"); await p.waitForTimeout(80);
      check(await p.isVisible("#setModel"), "lot 11 (A7) player: « Autre nom… » shows the free field"); }
    await p.click("#provChips [data-p=openrouter]"); await p.fill("#setKey", "sk-or-anything"); await p.press("#setKey", "Tab"); await waitKs("set", /Liste des modèles/);
    { const k = (await ks("set")).trim(); check(k === "Liste des modèles lue chez OpenRouter — 2 modèles", "lot 11 (A6) player: OpenRouter → « Liste des modèles lue chez OpenRouter — 2 modèles » (" + k + ")"); }
    await p.click("#provChips [data-p=anthropic]"); await p.fill("#setKey", A_NET); await p.press("#setKey", "Tab"); await waitKs("set", /indisponible/);
    check((await ks("set")).trim() === "Liste des modèles indisponible : le nom du modèle reste modifiable.", "player: a network failure → the calm line");
    await p.click("#setModelLine [data-medit]"); check(await p.isVisible("#setModel") && await p.isEnabled("#btnSetTest"), "player: « modifier » shows the field, the test button usable");
    await p.click("#provChips [data-p=gemini]"); await p.waitForTimeout(100);
    check(await p.inputValue("#setKey") === "AIzaSy-WRONG-9", "player: switching provider keeps each provider's key");
    const before = ctx.calls.length; await p.click("#provChips [data-p=mock]"); await p.waitForTimeout(200);
    check(ctx.calls.length === before, "player: the demo → no request");
    await p.click("#provChips [data-p=openai]"); await p.waitForTimeout(100);
    for (const l of ["fr", "en", "de", "es", "zh", "ja"]) {
      await p.evaluate(l => { LANG = l; paintSettings(); }, l);
      const tx = await p.evaluate(() => document.querySelector("#setKeyState").textContent + " | " + document.querySelector("#setModelListed").textContent);
      check(!tx.includes(O_OK) && !/\((s|e|n|en|er|es)\)/.test(tx) && /2/.test(tx), `player ${l}: « ${tx} » — no raw key, no « (s) »`);
    }
    await ctx.close();
  }
  for (const on of [true, false]) {
    const c2 = await ctxOf(browser, null);
    await c2.addInitScript(o => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("cof-player-lang", "fr"); localStorage.setItem("cof-lang", "fr"); localStorage.setItem("cof-ai-settings", JSON.stringify({ v: 2, provider: "gemini", temperature: 0.8, remember: true, providers: { gemini: { key: o.k } } })); if (!o.on) localStorage.setItem("cof-ai-automodels", "0"); } } catch (e) { } }, { k: G_OK, on });
    const p = await c2.newPage(); p.on("pageerror", e => errors.push("player: " + e.message)); p.on("dialog", d => d.dismiss().catch(() => { }));
    await p.goto(BASE + "player/"); await p.waitForTimeout(900);
    if (on) check(models(c2) === 1, "player: a stored key → the list asked once at opening (" + models(c2) + ")");
    else check(models(c2) === 0, "player: the setting off → no request at opening (" + models(c2) + ")");
    await c2.close();
  }

  check(!errors.length, "no page error " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "\nautomodels: ALL OK" : "\nautomodels: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
