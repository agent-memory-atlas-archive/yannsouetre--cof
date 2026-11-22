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
  await ctx.route(/^https:\/\/(generativelanguage\.googleapis\.com|api\.openai\.com|api\.anthropic\.com|openrouter\.ai|gw\.example\.com)\//, async rt => {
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
    /* lot 11c */
    if (/api\.openai\.com\/v1\/models$/.test(u) && h.authorization === "Bearer sk-openai-long") return json(200, { data: Array.from({ length: 20 }, (_, i) => ({ id: "gpt-" + (i + 1), created: 1700000000 + i })).concat([{ id: "o3", created: 1600000000 }]) });
    if (/api\.openai\.com\/v1\/chat\/completions$/.test(u) && h.authorization === "Bearer sk-openai-setting") return json(400, { error: { message: "Unsupported parameter: 'top_p' is not supported with this model.", type: "invalid_request_error" } });
    if (/openrouter\.ai\/api\/v1\/models$/.test(u) && h.authorization === "Bearer sk-or-nodefault") return json(200, { data: [{ id: "openai/gpt-6-luna", created: 1780000000 }, { id: "anthropic/claude-sonnet-5-5", created: 1790000000 }] });
    if (/gw\.example\.com\/v1\/models$/.test(u)) return json(200, { data: [{ id: "team-a" }, { id: "team-b" }, { id: "team-c" }] });
    if (/api\.openai\.com\/v1\/models$/.test(u)) return h.authorization === "Bearer " + O_OK ? json(200, { data: [{ id: "gpt-6-luna" }, { id: "gpt-image-2.6-flare" }] }) : json(401, { error: { message: "Incorrect API key provided: sk-***", type: "invalid_request_error", code: "invalid_api_key" } });
    if (/api\.anthropic\.com\/v1\/models/.test(u) && h["x-api-key"] === "sk-ant-fifteen-models") return json(200, { data: Array.from({ length: 15 }, (_, i) => ({ id: i ? "claude-test-" + i : "claude-sonnet-5-5", type: "model" })) });   /* lot 14b B4 */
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
    check(!(await p.isVisible("#dlg [data-ai=model]")) && !(await p.isVisible("#dlg [data-aimodelsel]")) && !/Démo : réponses fixes/.test(await p.textContent("#dlg .aipanel")), "lot 11c (C13) builder, fresh profile: no model field, no demo text while no provider is chosen");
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
    { await p.fill("#dlg [data-ai=key]", "sk-or-nodefault"); await p.press("#dlg [data-ai=key]", "Tab"); await p.waitForTimeout(500);
      check(/Ce modèle ne figure pas dans la liste de votre fournisseur\./.test((await p.textContent("#dlg [data-aimodelabsent]").catch(() => "")) || ""), "lot 11c (C9d) builder: OpenRouter's default absent from the list read → the remark");
      await p.fill("#dlg [data-ai=key]", "sk-or-anything"); await p.press("#dlg [data-ai=key]", "Tab"); await p.waitForTimeout(300); }
    check((await ks()).trim() === "Liste des modèles lue chez OpenRouter — 2 modèles" && !/Clé reconnue/.test(await ks()), "lot 11 (A6) builder: OpenRouter's list does not prove the key → « Liste des modèles lue chez OpenRouter — 2 modèles »");
    /* lot 11c: C9a the note when the list is cut; C10 a refused setting; C11 custom's words */
    await p.selectOption("#dlg [data-ai=provider]", "openai"); await p.fill("#dlg [data-ai=key]", "sk-openai-long"); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/21 modèles/);
    check(await p.isVisible("#dlg [data-aimodelcut]") && (await p.textContent("#dlg [data-aimodelcut]")) === "Les 15 modèles de texte les plus récents. « Autre nom… » pour un autre.", "lot 11c (C9a) builder: the list cut at 15 says so under the select");
    /* lot 14 H10: the labels « Fournisseur d'IA » and « Modèle » on one line and their two fields on one line, at the dialog's widths and on a phone; the cut notice under both; no « Suggestions » line next to the drop-down */
    for (const w of [1040, 1440, 390]) { await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(120);
      const g = await p.evaluate(() => { const r = e => e.getBoundingClientRect(); const pl = document.querySelector("#dlg [data-ai=provider]").closest("label"), ml = document.querySelector("#dlg [data-aimodelpick]"); const ps = document.querySelector("#dlg [data-ai=provider]"), ms = document.querySelector("#dlg [data-aimodelsel]"); const cut = document.querySelector("#dlg [data-aimodelcut]"), cnt = document.querySelector("#dlg [data-aimodelcount]");
        return { lt: Math.round(r(pl).top - r(ml).top), ft: Math.round(r(ps).top - r(ms).top), stacked: r(ml).top > r(pl).bottom - 1, cutBelow: r(cut).top >= Math.max(r(ps).bottom, r(ms).bottom) - 1, cut: !cut.hidden, count: !!cnt && !cnt.hidden && getComputedStyle(cnt).display !== "none" }; });
      check((g.stacked || (g.lt === 0 && g.ft === 0)) && g.cut && g.cutBelow && !g.count, `H10 builder at ${w} px: ${g.stacked ? "the two fields stacked" : "labels and fields on one line"}; the cut notice under them; no « Suggestions » line ` + JSON.stringify(g)); }
    await p.setViewportSize({ width: 1440, height: 900 });
    /* lot 14 H17: the version line, last of the panel — the shared constant of tools/shared/cofai.js */
    { const src = fs.readFileSync(path.join(ROOT, "tools", "shared", "cofai.js"), "utf8"); const pb = (src.match(/pageBuild: "([^"]+)"/) || [])[1], vv = (src.match(/const COFAI = \{ version: "([^"]+)"/) || [])[1]; global.__VER = "Version : outils " + vv + " · page " + pb;
      const v = await p.evaluate(() => { const e = document.querySelector("#dlg [data-aiversion]"); const all = [...document.querySelectorAll("#dlg .aiset > *")]; return { txt: e && e.textContent, last: all[all.length - 1] === e, tag: COFAI.buildTag }; });
      check(pb === "r33" && v.txt === global.__VER && v.txt === "Version : " + v.tag && v.last, "H17 builder: « " + v.txt + " », the last line of ⚙ Paramétrage, from the shared constant (COFAI.buildTag)"); }
    await p.fill("#dlg [data-ai=key]", "sk-openai-setting"); await p.press("#dlg [data-ai=key]", "Tab"); await p.waitForTimeout(300);
    await p.evaluate(() => { const o = document.querySelector("#dlg [data-aimodeledit]"); if (o) o.click(); }); await p.waitForTimeout(80);
    await p.click("#dlg [data-aitest]"); await p.waitForFunction(() => document.querySelector("#dlg [data-aitestout]")?.dataset.ok === "0", null, { timeout: 8000 });
    { const r = await p.textContent("#dlg [data-aitestout]"); check(/un réglage envoyé n'est pas accepté par ce modèle/.test(r) && !/Vérifiez d'abord le champ « Modèle »/.test(r) && /Le journal technique \(bouton ci-dessous\) aide à comprendre/.test(r), "lot 11c (C10) builder: a refused setting is not followed by « Vérifiez d'abord le champ « Modèle »… »"); }
    await p.selectOption("#dlg [data-ai=provider]", "custom"); await p.fill("#dlg [data-ai=baseUrl]", "https://gw.example.com/v1"); await p.press("#dlg [data-ai=baseUrl]", "Tab"); await p.waitForTimeout(200);
    await p.fill("#dlg [data-ai=model]", "team-a"); await p.fill("#dlg [data-ai=key]", "ck-1"); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/3 modèles/);   /* custom needs its model name before any request */
    check((await ks()).trim() === "Liste des modèles lue sur ce service — 3 modèles", "lot 11c (C11) builder: custom — « Liste des modèles lue sur ce service — 3 modèles »");
    // Anthropic-shaped answer; then a network failure: calm, « modifier » reaches the field, the test button usable
    await p.selectOption("#dlg [data-ai=provider]", "anthropic"); await p.fill("#dlg [data-ai=key]", A_OK); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/Clé reconnue/);
    check(/Anthropic Claude — 2 modèles/.test(await ks()), "builder: an Anthropic-shaped list → ✓");
    { await p.fill("#dlg [data-ai=key]", "sk-ant-fifteen-models"); await p.press("#dlg [data-ai=key]", "Tab"); await waitKs(/15 modèles/);
      const vis = () => p.evaluate(() => { const c = document.querySelector("#dlg [data-aimodelcount]"); return !!c && !c.hidden && getComputedStyle(c).display !== "none"; });
      const c1 = await vis(); await p.evaluate(() => document.querySelector("#dlg [data-aimodeledit]")?.click()); await p.waitForTimeout(100); const sel = await p.isVisible("#dlg [data-aimodelsel]"); const c2 = await vis();
      check(!c1 && !c2, "B4 (lot 14b): 15 models (Anthropic-shaped) — no « Suggestions … (15) » line, folded or with the drop-down (drop-down shown: " + sel + ")"); }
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
    check(models(ctx) <= 13, "builder: one request per provider + key (" + models(ctx) + " requests for 13 provider + key pairs — lot 14b B4 adds one) " + ctx.calls.filter(x => /models/.test(x)).join(" "));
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
    await p.goto(BASE + "player/"); await p.click("#landExample"); await p.waitForSelector("#dlgSetup.on", { timeout: 15000 });   /* P7 (lot 1): the box comes with the first character opened, no longer over the empty page */ await p.waitForTimeout(200);
    check(models(ctx) === 0, "player, fresh profile: the setup dialog, no request before a key");
    check(await p.evaluate(() => t("keyLock")) === "Votre clé reste dans votre navigateur, jamais dans le fichier. Elle n'est envoyée qu'à votre fournisseur ; décochée, elle est oubliée à la fermeture de l'onglet.", "lot 11c (C12): the player's sentence under the key is the builder's");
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
    { const pv = await p.evaluate(() => [document.getElementById("setVersion")?.textContent, COFAI.buildTag]); check(pv[0] === global.__VER && pv[0] === "Version : " + pv[1], "H17 player: the same « " + pv[0] + " » as the builder (the shared constant)"); }
    check(await p.evaluate(() => { const c = document.getElementById("setModelCount"); return !c || c.hidden; }), "H10 player: no « Suggestions : la liste des modèles du fournisseur » line next to the drop-down");
    { const o = await p.evaluate(() => [...document.querySelectorAll("#setModelSel option")].map(x => x.value + (x.selected ? "*" : "")));
      check(o.join() === "gpt-6-luna*,__other" && !(await p.isVisible("#setModel")), "lot 11 (A7) player: a drop-down of the text models (no gpt-image), « Autre nom… » last: " + o.join(" | "));
      await p.selectOption("#setModelSel", "__other"); await p.waitForTimeout(80);
      check(await p.isVisible("#setModel"), "lot 11 (A7) player: « Autre nom… » shows the free field"); }
    await p.click("#provChips [data-p=openrouter]"); await p.fill("#setKey", "sk-or-anything"); await p.press("#setKey", "Tab"); await waitKs("set", /Liste des modèles/);
    await p.fill("#setKey", "sk-or-nodefault"); await p.press("#setKey", "Tab"); await p.waitForTimeout(500);
    check(/Ce modèle ne figure pas/.test(await p.textContent("#setModelListed")) && await p.isVisible("#setModelListed"), "lot 11c (C9d) player: OpenRouter's default absent → the remark");
    await p.fill("#setKey", "sk-or-anything"); await p.press("#setKey", "Tab"); await waitKs("set", /Liste des modèles/); await p.waitForTimeout(200);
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
    await p.click("#landExample"); await p.waitForSelector("#dlgSetup.on", { timeout: 15000 }).catch(() => { }); await p.waitForTimeout(900);   /* P7 (lot 1): the setup box, and the list it asks for, come with the first character opened */
    if (on) check(models(c2) === 1, "player: a stored key → the list asked once when the setup box opens with the first character (" + models(c2) + ")");
    else check(models(c2) === 0, "player: the setting off → no request at opening (" + models(c2) + ")");
    await c2.close();
  }

  check(!errors.length, "no page error " + errors.join(" | "));
  await browser.close(); server.close();
  console.log(ok ? "\nautomodels: ALL OK" : "\nautomodels: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
