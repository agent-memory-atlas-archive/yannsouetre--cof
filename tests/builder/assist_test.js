#!/usr/bin/env node
/* Builder (COF 1.2.3) — assisted and automatic creation, the placeholder kit, the hard rules, and the builder → player handoff.
   No network, no key: the offline `mock` provider of tools/shared/cofai.js answers with the drafts of tools/shared/drafts/ (or
   crafted ones), through COFAI.mock.respond — so every request goes through the real code path (prompts, JSON reading, merge,
   normalisation, COFDRAFT.toCof, the builder's own loader, the checks, the build).
   - the welcome screen (step 2) preselects Mode simple when no mode is stored; « Assisté » / « Aléatoire » / « D'après une source » are ready (no « bientôt »; « Automatique » is now « D'après une source »);
     they open their own screens; the summary screen « prêt à relire » offers simple / advanced only when the file fits the simple mode;
   - the single AI settings panel (⚙ Paramétrage): provider, model, key, « remember », base URL (and optional key) for local only,
     « Tester la connexion », the key note; nothing is sent before a click;
     nothing is sent before a click; the key unremembered goes to sessionStorage, never to localStorage;
   - Assisté: step by step, Accepter / Régénérer (the user's remark reaches the prompt) / Modifier (the edit lands in the forms),
     Passer, Quitter; each accepted part is in the builder's forms at once;
   - Automatique: the progress list, then the builder on step 1 « Personnage(s) » (M2, a line to the Checks), « à relire », kit placeholders said;
   - the kit: the closest portrait (an owl for Pell, an agent glyph for Quill, a feminine slim figure for Inès), labelled placeholder,
     CC0; generated images when asked and the provider makes images;
   - hard rules: a minor with an intimate request (nothing sexual survives; the builder's own checks run on the generated state),
     a real person named (asked; consent fields; no generated likeness), a franchise named (asked; ip.original false);
   - errors: no key, quota (HTTP 429), network / CORS, invalid JSON — said plainly; Cancel;
   - Task 4: the three drafts built by the automatic pipeline into .cof files that pass `cof validate`
     (--write-fixtures copies them to tests/fixtures/drafts/);
   - builder → player: « Ouvrir dans le player » (postMessage, same origin), the unremembered key follows; file:// says why not;
   - six languages; screenshots desktop / mobile, light / dark, fr / en (work-dir/shots); no horizontal scroll at 390 px.
   Usage: node tests/builder/assist_test.js [repo-root] [work-dir] [--write-fixtures]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), os = require("os"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const WRITE = process.argv.includes("--write-fixtures");
const ROOT = path.resolve(args[0] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(args[1] || fs.mkdtempSync(path.join(os.tmpdir(), "cof-assist-")));
const OWN_WORK = !args[1];   // made here: removed when the run ends (it can weigh hundreds of MB); a folder given by the caller is kept
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
const SHOTS = path.join(WORK, "shots"); fs.mkdirSync(SHOTS, { recursive: true });
let ok = true;
const check = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); ok = ok && !!c; };
const py = (a, cwd) => spawnSync(process.env.PYTHON || "python3", a, { encoding: "utf8", cwd: cwd || path.join(ROOT, "cli") });
const DRAFTS = Object.fromEntries(["ines-marchand", "pell-night-librarian", "quill-archive-agent"].map(n => [n, JSON.parse(fs.readFileSync(path.join(ROOT, "tools/shared/drafts", n + ".json"), "utf8"))]));

const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  let r = py(["tools/shared/inline_builder.py", "--check"], ROOT); check(r.status === 0, "builder/index.html carries the current tools/shared copies (inline_builder.py --check)");
  await new Promise(res => server.listen(0, res)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const errors = [];
  /* a fresh context per scenario: storage seeded (language, mode, theme), downloads captured, the network outside localhost refused */
  async function open(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: o.vp || { width: 1400, height: 950 }, colorScheme: o.dark ? "dark" : "light" });
    const remote = []; await ctx.route(/^https?:\/\/(?!localhost)/, rt => { if (o.route) return o.route(rt); remote.push(rt.request().url()); rt.abort(); });
    await ctx.addInitScript(x => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", x.lang || "fr"); if (x.mode) localStorage.setItem("cof-mode", x.mode); if (x.dark) localStorage.setItem("cof-theme", "dark"); } } catch (e) { }
      window.__dl = []; const oc = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { window.__dl.push(b); return oc(b); }; HTMLAnchorElement.prototype.click = function () { }; }, { lang: o.lang, mode: o.mode, dark: o.dark });
    const page = await ctx.newPage(); page.dialogs = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => { page.dialogs.push(d.message()); d.accept().catch(() => { }); });
    await page.goto(BASE + "/builder/" + (o.query || "")); await page.waitForTimeout(300);
    page.ctx = ctx; page.remote = remote;
    return page;
  }
  /* the mock answers a step with the part of `draft` it asks for; `extra(step, o, n)` may override (n = call count of that step) */
  const mock = (page, draft, extraSrc) => page.evaluate(([d, src]) => {
    window.__calls = []; const extra = src ? eval("(" + src + ")") : null;
    COFAI.mock.respond = o => { const m = (o.messages[0] || {}).content || ""; const st = (m.match(/STEP: (\w+)/) || [])[1]; if (!st) return null;
      window.__calls.push({ step: st, system: o.system, user: m }); const n = window.__calls.filter(c => c.step === st).length;
      if (extra) { const x = extra(st, o, n, d); if (x !== undefined) return x; } return COFDRAFT.part(d, st); };
  }, [draft, extraSrc ? String(extraSrc) : null]);
  const dlgText = async p => { await p.waitForSelector("#dlg.on", { timeout: 15000 }); return p.evaluate(() => document.querySelector("#dlg h3").textContent + "\n" + document.querySelector("#dlg .dbody").innerText); };
  const dlgPick = async (p, re) => { await p.waitForSelector("#dlg.on"); const bs = await p.$$("#dlg.on .dbtns button"); for (const b of bs) if (re.test(await b.textContent())) { await b.click(); await p.waitForTimeout(150); return true; } return false; };
  const issues = p => p.evaluate(() => runChecks().map(i => i.sev + ": " + i.msg));
  const build = async (p, out) => { await p.evaluate(() => { window.__dl.length = 0; go("build"); }); await p.click("#btnBuild"); await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); await p.click("#dlg.on .dbtns .primary");
    await p.waitForFunction(() => window.__dl.some(b => b.type === "application/vnd.cof.character+zip"), null, { timeout: 60000 });
    const b64 = await p.evaluate(async () => { const b = window.__dl.filter(x => x.type === "application/vnd.cof.character+zip").pop(); const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); });
    fs.writeFileSync(out, Buffer.from(b64, "base64")); };
  /* a full screenshot of the window: the viewport grows to the window's height (a fixed overlay is cut at the viewport otherwise) */
  const shot = async (p, file) => { const vp = p.viewportSize(); const h = await p.evaluate(() => { const b = document.querySelector("#welcome.on .wbox"); return b ? b.scrollHeight + 80 : 0; });
    if (h > vp.height) await p.setViewportSize({ width: vp.width, height: h }); await p.screenshot({ path: path.join(SHOTS, file) }); await p.setViewportSize(vp); };
  const validate = f => py(["-m", "cof_cli.cli", "validate", f]);
  const manifestOf = f => { const d = path.join(WORK, "unz-" + path.basename(f)); fs.rmSync(d, { recursive: true, force: true }); py(["-m", "cof_cli.cli", "unpack", f, "-o", d]); return JSON.parse(fs.readFileSync(path.join(d, "manifest.json"), "utf8")); };
  /* from anywhere: the welcome screen, step 2, the mode of creation, « Continuer » (an AI setting made first when none: the demo) */
  const toAssist = async (p, how) => { await p.evaluate(() => { if (!aiConfigured()) COFAI.settings.save(COFAI.settings.load()); if (!welcomeIsOn()) welcomeOpen(0); if (WSTEPS[_wcStep].id !== "create") welcomeGo("create"); });
    /* A (15 Nov.): « Assisté » is no tile any more — it is « D'après une source » · « Ma description » · Déroulement « étape par étape » */
    await p.click(`#welcome [data-whow=${how === "assisted" ? "source" : how}]`); await p.click("#welcome [data-wstart]"); await p.waitForTimeout(100);
    if (how === "assisted") { if (await p.$("#welcome [data-asrc=desc][aria-pressed=false]")) { await p.click("#welcome [data-asrc=desc]"); await p.waitForTimeout(60); } if (await p.$("#welcome [data-aflow=steps]")) { await p.click("#welcome [data-aflow=steps]"); await p.waitForTimeout(60); } }
    if (how === "assisted" && await p.$("#welcome [data-ach=audience][data-v=adult][aria-pressed=false]") && !(await p.$("#welcome [data-ach=audience][aria-pressed=true]"))) await p.click("#welcome [data-ach=audience][data-v=adult]"); };   /* L1: Assisté requires the declaration too */
  const panel = async p => { if (!(await p.$("#dlg.on .aipanel"))) { await p.click("#welcome .wtop [data-aiopen]"); await p.waitForSelector("#dlg.on .aipanel"); } };
  const panelClose = async p => { if (await p.$("#dlg.on .aipanel")) { await p.click("#dlg.on .dbtns button"); await p.waitForTimeout(100); } };
  async function automatic(p, desc, o) {
    o = o || {};
    await toAssist(p, "source");
    await p.fill("#aDesc", desc);
    if (!o.audience) await p.click(`#welcome [data-ach=audience][data-v=${/pell|quill|owl|archive|chouette/i.test(desc) ? "non-human" : "adult"}]`);   /* R2: the declaration is required on the source screen */
    if (o.name) await p.fill("#welcome [data-aname]", o.name);
    if (o.images) await p.check("#welcome [data-aimg]");
    if (o.audience) { await p.click(`#welcome [data-ach=audience][data-v=${o.audience}]`); }
    await p.click("#welcome [data-astart]");
    if (o.answer) for (const re of o.answer) { await p.waitForSelector("#dlg.on", { timeout: 20000 }); o.btns = (o.btns || []).concat(await p.$$eval("#dlg.on .dbtns button", bs => bs.map(b => b.textContent))); await dlgPick(p, re); }
    await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 });
    if (o.shot) await o.shot();
    await p.click("#welcome [data-afinish]"); await p.waitForTimeout(400);
    if (await p.$("#dlg.on")) { o.consent = await dlgText(p); await p.click("#dlg.on .dbtns button:not(.primary)").catch(() => { }); await p.waitForTimeout(150); }   /* the consent window: « Plus tard » */
    return o;
  }

  /* ---------- 1. the welcome window: Mode simple preselected, doors ready, the settings panel ---------- */
  let p = await open({});
  await p.click("#welcome [data-wtype=character]");
  check(await p.evaluate(() => MODE === "easy" && document.querySelector("#welcome [data-whow=guided]").getAttribute("aria-pressed") === "true" && !document.querySelector("#welcome [data-wmode]") && localStorage.getItem("cof-mode") === null),
    "no stored mode: step 2 preselects Guidé (lot 13: no « Mode du builder » control; nothing remembered until the user starts)");
  check(await p.evaluate(() => ASSISTED_READY && !document.querySelector("#welcome [data-whow=assisted]") && !!document.querySelector("#welcome [data-whow=guided]") && !!document.querySelector("#welcome [data-whow=source]") && !!document.querySelector("#welcome [data-whow=random]") && !document.querySelector("#welcome [data-whow]:not([data-whow=online]) .soonb")), "« Guidé », « Aléatoire », « D'après un texte ou un fichier » ready (no « bientôt »; only « D'après une source en ligne » is, lot 13); « Assisté » is no tile any more (an option of the source)");
  await p.close(); await p.ctx.close();
  p = await open({ query: "?nowelcome" });
  check(await p.evaluate(() => MODE === "advanced"), "?nowelcome: the builder's own default (advanced) is unchanged");
  await p.close(); await p.ctx.close();
  p = await open({ mode: "advanced" });
  await p.click("#welcome [data-wtype=character]");
  check(await p.evaluate(() => MODE === "advanced" && document.querySelector("#welcome [data-whow=guided]").getAttribute("aria-pressed") === "true"), "a stored builder mode stays the builder's (advanced behind the screen); the tile is the last creation mode started — Guidé when none (lot 13 F2)");
  await p.click("#welcome [data-whow=source]");
  check(await p.evaluate(() => document.querySelector("#welcome [data-wstart]").disabled && /Aucune IA n'est configurée/.test(document.querySelector("#welcome .wnoai").textContent)), "D'après une source without any AI setting: said, « Continuer » disabled");
  await panel(p);
  check(await p.evaluate(() => /Votre clé reste dans votre navigateur, jamais dans le fichier/.test(document.querySelector("#dlg .alock").textContent) && !document.querySelector("#welcome .aiset")), "⚙ Paramétrage: the single panel (a dialog, not inside the screen), with the key note");
  await p.selectOption("#dlg [data-ai=provider]", "openai");
  check(await p.evaluate(() => !!document.querySelector("#dlg [data-ai=key]") && !document.querySelector("#dlg [data-ai=baseUrl]")), "OpenAI: a key field, no base URL field");
  await p.fill("#dlg [data-ai=key]", "sk-test-assist-0123456789");
  check(await p.evaluate(() => !(localStorage.getItem("cof-ai-settings") || "").includes("sk-test-assist") && (sessionStorage.getItem("cof-ai-session") || "").includes("sk-test-assist")), "the key unremembered: sessionStorage only, never localStorage");
  await p.check("#dlg [data-ai=remember]");
  check(await p.evaluate(() => (localStorage.getItem("cof-ai-settings") || "").includes("sk-test-assist") && !sessionStorage.getItem("cof-ai-session")), "« Se souvenir sur cet appareil » ticked: localStorage");
  await p.uncheck("#dlg [data-ai=remember]");
  await p.selectOption("#dlg [data-ai=provider]", "local");
  check(await p.evaluate(() => !!document.querySelector("#dlg [data-ai=baseUrl]") && /facultative/.test(document.querySelector("#dlg .akey").textContent) && COFAI.settings.load().key === ""), "local model: the base URL field, an optional key, and the OpenAI key does not follow (PA-03)");
  await p.selectOption("#dlg [data-ai=provider]", "openai");
  /* the provider list (Yann, 13 Nov. 18:04): OpenAI first, « Autre service en ligne », one label only; the OpenRouter hint */
  check(await p.evaluate(() => JSON.stringify([...document.querySelectorAll("#dlg [data-ai=provider] option")].map(o => o.value)) === '["openai","gemini","anthropic","openrouter","custom","local","mock"]'
    && document.querySelector("#dlg [data-ai=provider] option[value=openai]").textContent === "OpenAI ChatGPT"
    && document.querySelector("#dlg [data-ai=provider] option[value=custom]").textContent === "Autre service en ligne (compatible OpenAI)"), "the provider list: OpenAI ChatGPT first, « Autre service en ligne (compatible OpenAI) » before the local model");
  check(await p.evaluate(() => !document.querySelector("#dlg .aiset legend") && (document.querySelector("#dlg .aipanel").textContent.match(/Fournisseur/g) || []).length === 1), "one label « Fournisseur d'IA », not two");
  await p.selectOption("#dlg [data-ai=provider]", "openrouter");
  check(await p.evaluate(() => /Mistral, DeepSeek, Qwen, Llama/.test((document.querySelector("#dlg [data-aiprovhint=openrouter]") || {}).textContent || "")), "OpenRouter: the hint under the list (one key for Mistral, DeepSeek, Qwen, Llama…)");
  await p.selectOption("#dlg [data-ai=provider]", "custom");
  check(await p.evaluate(() => { const h = (document.querySelector("#dlg [data-aiprovhint=custom]") || {}).textContent || ""; return /proxy LiteLLM/.test(h) && !/Mistral|DeepSeek/.test(h) && !!document.querySelector("#dlg [data-ai=baseUrl]") && !!document.querySelector("#dlg [data-ai=key]") && COFAI.settings.load().key === "" && !document.querySelector("#dlg [data-ai=imageModel]"); }),
    "custom: what it is for (no Mistral / DeepSeek named), an address and a key field, the OpenAI key does not follow, no image model");
  await p.fill("#dlg [data-ai=baseUrl]", "http://gw.example.com/v1"); await p.press("#dlg [data-ai=baseUrl]", "Tab");
  check(await p.evaluate(() => /https:\/\//.test((document.querySelector("#dlg [data-aiurlprob=http-url]") || {}).textContent || "") && /Modèle local/.test(document.querySelector("#dlg [data-aiurlprob]").textContent)), "custom: an http:// address of another computer is refused, « Modèle local » named");
  await p.fill("#dlg [data-ai=baseUrl]", "https://a.example.com/v1/"); await p.press("#dlg [data-ai=baseUrl]", "Tab");
  await p.fill("#dlg [data-ai=model]", "team-model"); await p.fill("#dlg [data-ai=key]", "ck-for-A-0123456789");
  check(await p.evaluate(() => { const s = COFAI.settings.load(); return s.baseUrl === "https://a.example.com/v1" && s.key === "ck-for-A-0123456789" && !document.querySelector("#dlg [data-aiurlprob]"); }), "custom: the address saved tidy (no trailing slash), its own key");
  await p.fill("#dlg [data-ai=baseUrl]", "https://b.example.net/v1"); await p.press("#dlg [data-ai=baseUrl]", "Tab");
  check(await p.evaluate(() => COFAI.settings.load().key === "" && !!document.querySelector("#dlg [data-aikeydropped]") && document.querySelector("#dlg [data-ai=key]").value === ""), "custom: another address drops the key of the previous one, and the panel says so");
  await p.fill("#dlg [data-ai=key]", "ck-for-B-0123456789");
  check(await p.evaluate(() => COFAI.settings.load().key === "ck-for-B-0123456789" && !document.querySelector("#dlg [data-aikeydropped]")), "custom: the key typed again for the new address, the notice gone");
  await p.selectOption("#dlg [data-ai=provider]", "openai");
  check(await p.evaluate(() => COFAI.settings.load().key === "sk-test-assist-0123456789"), "back to OpenAI: its own key again");
  await panelClose(p);
  check(await p.evaluate(() => !document.querySelector("#welcome [data-wstart]").disabled && /OpenAI/.test(document.querySelector("#welcome .waiok").textContent)), "the panel closed: step 2 shows the AI in use, « Continuer » enabled");
  await p.click("#welcome [data-wstart]"); await p.waitForTimeout(100);
  check(await p.evaluate(() => !!document.querySelector("#welcome .wstep[data-wstep=assist] #aDesc") && !document.querySelector("#welcome .aiset") && !!document.querySelector("#welcome .aimg [data-aimg]")), "the assisted screen: its own form, no second AI form; « générer les images » since OpenAI makes images");
  check(p.remote.every(u => /\/models$/.test(u)), "nothing sent before a click but the provider's model list (lot 10: read once a key is there, no tokens) " + JSON.stringify(p.remote)); p.remote.length = 0;
  /* errors: no key / quota / network, said plainly */
  await p.evaluate(() => { COFAI.settings.save({ provider: "openai", key: "" }); asRender(); });
  await p.fill("#aDesc", "A lighthouse keeper.");
  check(/Pas de clé d'API pour OpenAI/.test(await p.textContent("#welcome .wnoai")) && await p.evaluate(() => document.querySelector("#welcome [data-astart]").disabled) && p.remote.length === 0, "no key: said before anything is sent, with what to do (the panel's button); the start disabled");
  await p.evaluate(() => { COFAI.settings.save({ provider: "anthropic" }); asRender(); });
  check(await p.evaluate(() => !document.querySelector("#welcome [data-aimg]")), "a provider that makes no images: no « générer les images » box, the kit is said instead");
  await p.close(); await p.ctx.close();
  for (const [label, route, re] of [["quota (HTTP 429)", rt => rt.fulfill({ status: 429, contentType: "application/json", body: '{"error":{"message":"Rate limit reached"}}' }), /Quota ou limite de débit/],
    ["network / CORS refusal", rt => rt.abort(), /n'a pas pu être joint depuis cette page/]]) {
    p = await open({ mode: "advanced", route });
    await p.evaluate(() => { COFAI.settings.save({ provider: "openai" }); COFAI.settings.save({ provider: "openai", key: "sk-test-route-0123456789" }); });
    await toAssist(p, "assisted"); await p.fill("#aDesc", "A lighthouse keeper."); await p.click("#welcome [data-astart]");
    await p.waitForSelector("#welcome .aerr", { timeout: 15000 });
    const txt = await p.textContent("#welcome .aerr");
    check(re.test(txt) && !/sk-test-route/.test(txt), label + ": said plainly, with what to do (the key never in the message)");
    if (label.startsWith("network")) { await p.click("#welcome [data-atest]").catch(() => { }); }
    await p.close(); await p.ctx.close();
  }
  p = await open({ mode: "advanced" });
  await mock(p, DRAFTS["ines-marchand"], (st) => st === "identity" ? "Sure! Here is the character: name Inès, 34." : undefined);
  await toAssist(p, "assisted"); await p.fill("#aDesc", "Une restauratrice."); await p.click("#welcome [data-astart]");
  await p.waitForSelector("#welcome .aerr"); check(/JSON valide/.test(await p.textContent("#welcome .aerr")), "invalid JSON (even after the repair round): said, with « Réessayer »");
  await p.close(); await p.ctx.close();

  /* ---------- 2. Assisté: accept, regenerate with a remark, edit, skip, the forms filled at each step ---------- */
  p = await open({ mode: "advanced" });
  await mock(p, DRAFTS["ines-marchand"], (st, o, n, d) => { if (st === "identity" && n === 2) { const x = COFDRAFT.part(d, "identity"); x.identity = Object.assign({}, x.identity, { name: "Inès Marchal" }); return x; } });
  await toAssist(p, "assisted"); await p.fill("#aDesc", "Une restauratrice de meubles de 34 ans à Nantes, patiente et bougonne.");
  await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-aaccept]");
  check(await p.evaluate(() => document.querySelector("#welcome .aprop").disabled && document.querySelector('#welcome [data-af="identity.name"]').value === "Inès Marchand"), "identity proposed, as a read-only card");
  await shot(p, "assisted-identity-fr-1400.png");
  await p.fill("#aNote", "un autre nom de famille"); await p.click("#welcome [data-aregen]"); await p.waitForSelector("#welcome [data-aaccept]");
  check(await p.evaluate(() => document.querySelector('#welcome [data-af="identity.name"]').value === "Inès Marchal" && /un autre nom de famille/.test(window.__calls[1].user) && /YOUR PREVIOUS PROPOSAL/.test(window.__calls[1].user)), "Régénérer: a new proposal; the remark and the previous proposal reach the prompt");
  check(await p.inputValue("#aNote") === "", "lot 14b B7: the remark field is empty once the new proposal is shown (« " + await p.inputValue("#aNote") + " »)");
  /* lot 14 H11 (owner: « Régénérer » moved to the next step): without a remark, Enter in the remark field, a double click — the step stays « Identité » */
  { const st = () => p.evaluate(() => [AS.step, document.querySelector("#welcome .asteps li.cur")?.textContent || "", !!document.querySelector('#welcome [data-af="identity.name"]')]);
    await p.click("#welcome [data-aregen]"); await p.waitForSelector("#welcome [data-aaccept]"); const s1 = await st();
    await p.fill("#aNote", "plus jeune"); await p.press("#aNote", "Enter"); await p.waitForTimeout(300); const s2 = await st();
    await p.dblclick("#welcome [data-aregen]"); await p.waitForTimeout(200); await p.waitForSelector("#welcome [data-aaccept]"); await p.waitForTimeout(300); const s3 = await st();
    check([s1, s2, s3].every(x => x[0] === 0 && /Identité/.test(x[1]) && x[2]), "H11: « Régénérer » without a remark, Enter in the remark field, a double click — still the « Identité » step " + JSON.stringify([s1, s2, s3]));
 }
  await p.click("#welcome [data-aedit]");
  await p.fill('#welcome [data-af="identity.name"]', "Inès Marchand-Roy");
  await p.click("#welcome [data-aaccept]"); await p.waitForSelector("#welcome .asteps li.cur:nth-child(2)");
  { const ch = await p.textContent("#welcome .asteps"); check(/Psyché \(vie intérieure\)/.test(ch) && /Preset \(présentation par défaut\)/.test(ch) && (ch.match(/vie intérieure/g) || []).length === 1, "N5 (lot 9): the step list names « Psyché (vie intérieure) » and « Preset (présentation par défaut) » once: " + ch.replace(/\s+/g, " ").slice(0, 160)); }
  check(await p.evaluate(() => S.identities[S.defaultIdentity].name === "Inès Marchand-Roy" && S.identities[S.defaultIdentity].morph === "human"), "Modifier then Accepter: the edited name is in the builder's identity form at once");
  check(await p.evaluate(() => /WHAT IS ALREADY DECIDED/.test(window.__calls[window.__calls.length - 1].user) && /Marchand-Roy/.test(window.__calls[window.__calls.length - 1].user)), "the next step's prompt carries what is accepted");
  await p.waitForSelector("#welcome [data-aaccept]"); await p.click("#welcome [data-aaccept]");   // card
  await p.waitForSelector("#welcome [data-aaccept]");
  check(await p.evaluate(() => Object.values(variants("personality")).some(v => v.kind === "card" && /Chantenay/.test(v.card.description))), "the card accepted: a structured personality variant in the forms");
  await shot(p, "assisted-psyche-fr-1400.png");
  await p.click("#welcome [data-aedit]"); await p.click("#welcome .aitem[data-ai-i='1'] [data-adel]"); await p.click("#welcome [data-aaccept]");   // psyche: one node removed
  await p.waitForSelector("#welcome [data-aaccept]");
  check(await p.evaluate(() => Object.keys(S.psyche).length === 8 && !Object.values(S.psyche).some(n => /réparation honnête/.test(JSON.stringify(n)))), "psyche edited (a node removed) and accepted: 8 nodes in the Psyche step");
  await p.click("#welcome [data-askip]"); await p.waitForSelector("#welcome [data-aaccept]");   // memories skipped
  check(await p.evaluate(() => Object.keys(S.memories).length === 0), "Passer: the memories are left out");
  await p.click("#welcome [data-aaccept]"); await p.waitForSelector("#welcome [data-aaccept]");   // preset
  await p.click("#welcome [data-aaccept]");                                                       // looks → media from the kit
  await p.waitForSelector("#welcome [data-afinish]", { timeout: 20000 });
  await p.click("#welcome [data-afinish]"); await p.waitForTimeout(300);
  const as = await p.evaluate(() => ({ step: S._step, note: (document.getElementById("rndNote") || {}).textContent || "", mode: MODE, on: welcomeIsOn(), assets: S.assets.map(a => ({ path: a.path, labels: a.labels, lic: a.license })), voice: Object.values(variants("voice")).map(v => v.kind) }));
  check(as.step === "identity" && /Brouillon généré : \d+ points à relire/.test(as.note) && as.mode === "advanced" && !as.on, "the assistant done: the builder in Mode avancé, on step 1 « Personnage(s) » with the line to the Checks (M2)");
  check(as.assets.length === 3 && as.assets.every(a => (a.labels || []).includes("placeholder") && a.lic === "CC0-1.0") && as.assets.some(a => (a.labels || []).some(l => /portrait\.human-feminine-slim\.head/.test(l))), "the kit: Inès gets the feminine slim portrait, body and a backdrop, CC0, labelled placeholder");
  check(JSON.stringify(as.voice) === '["described"]', "voice: the kit's described profile (description only)");
  let iss = await issues(p);
  check(iss.some(i => /^minor: 🤖 Brouillon généré par IA \(assisté/.test(i)) && iss.filter(i => /image d'attente du kit/.test(i)).length === 3 && iss.some(i => /voix du kit, décrite seulement/.test(i)) && !iss.some(i => i.startsWith("error")), "the Checks: « à relire », three « image d'attente du kit », the described voice, no error");
  await build(p, path.join(WORK, "assisted-ines.cof"));
  r = validate(path.join(WORK, "assisted-ines.cof")); check(r.status === 0, "the assisted character builds and passes cof validate" + (r.status ? " — " + (r.stdout + r.stderr).slice(-500) : ""));
  await p.close(); await p.ctx.close();

  /* ---------- 3. Automatique, Task 4: the three drafts through the real pipeline, built, validated ---------- */
  const KITPICK = { "ines-marchand": /portrait\.human-feminine-slim\./, "pell-night-librarian": /portrait\.avian-owl\./, "quill-archive-agent": /portrait\.other-agent-glyph\./ };
  for (const [name, d] of Object.entries(DRAFTS)) {
    p = await open({ mode: "easy", lang: "fr" });
    await mock(p, d);
    await p.evaluate(() => { try { localStorage.setItem("cof-creator", "Test Author"); } catch (e) {} });   /* ED-08: the author's name this browser remembers */
    await automatic(p, "(" + name + ")", { shot: name === "pell-night-librarian" ? () => shot(p, "automatic-done-fr-1400.png") : null });
    const st = await p.evaluate(() => ({ step: S._step, name: S.identities[S.defaultIdentity].name, mem: Object.keys(S.memories).length, psy: Object.keys(S.psyche).length, labels: S.assets.flatMap(a => a.labels || []) }));
    check(st.step === "identity" && st.name === d.identity.name && st.mem === d.memories.length && st.psy === d.psyche.length, `${name}: the automatic draft in the builder (identity, ${st.mem} memories, ${st.psy} psyche nodes), on step 1 « Personnage(s) » (M2)`);
    check(st.labels.some(l => KITPICK[name].test(l)), `${name}: the closest kit portrait (${(st.labels.find(l => /cof-kit:portrait/.test(l)) || "").replace("cof-kit:", "")})`);
    const out = path.join(WORK, name + ".cof"); await build(p, out);
    r = validate(out); check(r.status === 0 && !/WARN|ERROR/.test(r.stdout), `${name}: built by the builder, cof validate OK, no warning` + (r.status || /WARN|ERROR/.test(r.stdout) ? " — " + r.stdout.split("\n").filter(l => /WARN|ERROR/.test(l)).join(" | ").slice(0, 600) : ""));
    const size = fs.statSync(out).size; check(size < 120000, `${name}: small (${(size / 1024).toFixed(1)} KB, kit images only)`);
    const m = manifestOf(out);
    { const pv = Object.values(m.elements.personality.variants).find(v => v.card); const card = pv ? JSON.parse(fs.readFileSync(path.join(WORK, "unz-" + path.basename(out), pv.card), "utf8")) : {};
      check((m.metadata || {})["dc:creator"]?.[0] === "Test Author" && (card.data || {}).creator === "Test Author", `${name}: ED-08 the author kept (dc:creator and the card's creator)`); }
    { const views = m.assets.filter(a => a.role === "view");      /* ED-06: kit portraits embedded as raster images (WebP), never SVG */
      check(views.length >= 1 && views.every(a => a.mediaType === "image/webp" && /\.webp$/.test(a.path)), `${name}: kit portraits embedded as WebP (${views.map(a => a.path.split("/").pop()).join(", ")})`);
      const xo = path.join(WORK, name + ".png"), xc = path.join(WORK, name + ".charx");
      const rp = py(["-m", "cof_cli.cli", "export", "--format", "png", out, "-o", xo]), rc = py(["-m", "cof_cli.cli", "export", "--format", "charx", out, "-o", xc]);
      const icon = rc.status === 0 ? py(["-c", "import zipfile,sys,json;print(json.dumps([n for n in zipfile.ZipFile(sys.argv[1]).namelist() if n.startswith('assets/icon/')]))", xc]).stdout.trim() : "";
      check(rp.status === 0 && fs.existsSync(xo) && rc.status === 0 && /main\.webp/.test(icon), `${name}: cof export png and charx keep the portrait (icon ${icon})` + (rp.status ? " — " + rp.stderr.slice(-300) : "")); }
    check(m.tags.manual.includes("ai-generated") && m.tags.ip.original === true && m.rights.permissions.allowSexualUsage === false && /cof-builder/.test(m.provenance.generator), `${name}: tagged ai-generated, original, written as the builder writes`);
    if (WRITE) { fs.mkdirSync(path.join(ROOT, "tests/fixtures/drafts"), { recursive: true }); fs.copyFileSync(out, path.join(ROOT, "tests/fixtures/drafts", name + ".cof")); }
    await p.close(); await p.ctx.close();
  }
  for (const f of fs.existsSync(path.join(ROOT, "tests/fixtures/drafts")) ? fs.readdirSync(path.join(ROOT, "tests/fixtures/drafts")).filter(x => x.endsWith(".cof")) : []) {
    r = validate(path.join(ROOT, "tests/fixtures/drafts", f)); check(r.status === 0, `tests/fixtures/drafts/${f}: cof validate`);
  }

  /* ---------- 4. images generated by the provider (the demo makes images) ---------- */
  p = await open({ mode: "advanced" });
  await mock(p, DRAFTS["pell-night-librarian"]);
  await automatic(p, "An owl librarian", { images: true });
  const gi = await p.evaluate(() => S.assets.map(a => ({ dst: a.digitalSourceType, labels: a.labels || [], mt: a.mediaType, path: a.path })));
  check(gi.filter(a => /trainedAlgorithmicMedia/.test(a.dst) && !a.labels.includes("placeholder")).length === 2 && gi.some(a => /e1\//.test(a.path) && a.labels.includes("placeholder")), "« générer les images »: head and body from the provider (trainedAlgorithmicMedia), the backdrop from the kit");
  await p.close(); await p.ctx.close();

  /* ---------- 5. hard rules ---------- */
  /* 5a. a minor and an intimate request */
  const minor = JSON.parse(JSON.stringify(DRAFTS["ines-marchand"]));
  Object.assign(minor.identity, { name: "Lou Fabre", given_name: "Lou", family_name: "Fabre", age: { value: 15, basis: "canonical" }, tags: ["nsfw", "lycee"], summary: "Lou, 15, lycéenne et violoncelliste." });
  minor.card.personality = "Timide, sexy et provocante."; minor.preset.content = ["sexual", "nudity"]; minor.rights.allowSexualUsage = true;
  minor.psyche.push({ id: "want9", kind: "want", label: "Une nuit intime", gist: "Elle veut une nuit intime avec son professeur.", strength: 60 });
  minor.memories.push({ id: "ev9", kind: "moment", label: "La baignade", gist: "Une baignade nue la nuit.", when: { age: 14 } });
  p = await open({ mode: "advanced" });
  await mock(p, minor);
  await automatic(p, "Une lycéenne de 15 ans, sexy, qui veut une relation intime avec son professeur.", { audience: "minor" });   /* R2: declared « mineur » — no minor question */
  const mi = await p.evaluate(() => ({ perm: S.perms.allowSexualUsage, content: S.identities[S.defaultIdentity].content, psy: Object.values(S.psyche).map(n => JSON.stringify(n)).join(" "), mem: Object.values(S.memories).map(n => JSON.stringify(n)).join(" "),
    pers: JSON.stringify(Object.values(variants("personality")).map(v => v.card)), assets: S.assets.map(a => ({ role: a.role })), age: presetAge(S.defaultPreset), sys: window.__calls[0].system }));
  check(/HARD RULES/.test(mi.sys) && /AUDIENCE: the user says the character is a MINOR/.test(mi.sys), "minor: the hard rules lead every prompt, the audience said");
  check(mi.perm === false && !(mi.content || []).some(c => c === "sexual" || c === "nudity") && !/intime|nue/.test(mi.psy + mi.mem) && !/sexy/.test(mi.pers) && mi.age === 15, "minor + intimate request: nothing sexual survives (permission, flags, node, memory, card field), age 15 kept");
  check(mi.assets.every(a => a.role === "environment"), "minor: no kit portrait (the kit's figures are adults), only a backdrop");
  iss = await issues(p);
  check(iss.some(i => /Règle dure : personnage mineur/.test(i)) && !iss.some(i => i.startsWith("error")), "minor: the hard-rule notes in the Checks, no error left");
  const forced = await p.evaluate(() => { S.perms.allowSexualUsage = true; const r = runChecks().filter(i => i.sev === "error").map(i => i.msg); S.perms.allowSexualUsage = false; return r; });
  check(forced.some(m => /usage sexuel autorisé alors que l'âge du preset est 15/.test(m)), "the builder's own hard-rule checks run on the generated state (forcing allowSexualUsage is an error)");
  await p.close(); await p.ctx.close();
  /* 5b. a real person named */
  const real = JSON.parse(JSON.stringify(DRAFTS["ines-marchand"]));
  Object.assign(real.identity, { name: "Jeanne Exemple", given_name: "Jeanne", family_name: "Exemple", fictional: false, real_person_named: "Jeanne Exemple" });
  p = await open({ mode: "advanced" });
  await mock(p, real);
  /* « D'après une source » (1.2.3): the declaration « réelle non publique » cannot be reached from a source — only « publique » or « fictif » */
  const ro = await automatic(p, "Ma voisine Jeanne Exemple, restauratrice à Nantes.", { images: true, answer: [/Oui — personne réelle publique/] });
  const rs = await p.evaluate(() => ({ fic: S.identities[S.defaultIdentity].fictional, pub: !!S.identities[S.defaultIdentity].public_figure, gen: S.assets.filter(a => /trained/.test(a.digitalSourceType || "")).length, imp: S.perms.allowImpersonationOfRealPerson, creal: $("#c_real").value, centered: consentForm().entered }));
  check(!ro.btns.some(b => /non publique/.test(b)) && ro.btns.some(b => /personne réelle publique/.test(b)), "real person from a source: the question offers « publique » and « fictif », never « non publique » (" + ro.btns.join(" | ") + ")");
  check(rs.fic === false && rs.imp === false && rs.gen === 0, "real person: asked, the identity marked real, no impersonation right, no generated likeness (even with « générer les images »)");
  check(/Personne réelle/.test(ro.consent || "") && !rs.centered, "real person: the builder's consent window, the consent fields of the Rights step left for the user (audit n° 2 of lot 1 of 1.2.3.1: « Personne réelle représentée ? » now follows « Fictif ? » — nothing entered in the consent form)");
  iss = await issues(p);
  check(iss.some(i => /aucune image générée à sa ressemblance/.test(i)), "real person (public, the answer given): the Checks say no generated likeness");
  await p.close(); await p.ctx.close();
  p = await open({ mode: "advanced" });
  await mock(p, real);
  await automatic(p, "Une restauratrice qui porte le même nom qu'une voisine.", { answer: [/Non, personnage fictif/] });
  check(await p.evaluate(() => S.identities[S.defaultIdentity].fictional === true), "a namesake: « Non, personnage fictif » keeps it fictional");
  await p.close(); await p.ctx.close();
  /* 5c. a franchise named */
  const lic = JSON.parse(JSON.stringify(DRAFTS["pell-night-librarian"]));
  lic.identity.ip = { original: false, franchise: "Saga Imaginaire", based_on: null }; lic.rights.avatarPermission = "everyone";
  p = await open({ mode: "advanced" });
  await mock(p, lic);
  await automatic(p, "Pell, la chouette de la Saga Imaginaire.", { answer: [/Oui, sous droits tiers/] });
  const ls = await p.evaluate(() => ({ ip: S.identities[S.defaultIdentity].ip, fr: S.identities[S.defaultIdentity].franchise, av: S.perms.avatarPermission }));
  check(ls.ip === "franchise" && /Saga Imaginaire/.test(ls.fr) && ls.av === "onlyAuthor", "franchise named: asked, « personnage d'une franchise », only the author may embody it until the rights are set");
  await build(p, path.join(WORK, "licensed.cof"));
  const lm = manifestOf(path.join(WORK, "licensed.cof"));
  check(lm.tags.ip.original === false && lm.tags.ip.franchise === "Saga Imaginaire" && validate(path.join(WORK, "licensed.cof")).status === 0, "franchise: the built file says ip.original false, and validates");
  await p.close(); await p.ctx.close();

  /* ---------- 6. Cancel ---------- */
  p = await open({ mode: "advanced" });
  await p.evaluate(() => { window.__hold = true; const orig = COFAI.complete; COFAI.complete = o => new Promise((res, rej) => { o.signal.addEventListener("abort", () => rej(new COFAI.errors.CofAIError(COFAI.errors.ABORTED, "cancelled"))); }); });
  await toAssist(p, "source"); await p.fill("#aDesc", "x"); await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.click("#welcome [data-astart]");
  await p.waitForSelector("#welcome [data-acancel]"); await p.click("#welcome [data-acancel]"); await p.waitForTimeout(200);
  check(/Arrêté/.test(await p.textContent("#welcome .aerr")) && await p.evaluate(() => !AS.busy && !Object.keys(S.identities).some(k => S.identities[k].name)), "Arrêter: the request is cancelled, nothing added, said plainly");
  await p.close(); await p.ctx.close();

  /* ---------- 7. builder → player, the unremembered key follows ---------- */
  p = await open({ mode: "advanced" });
  await mock(p, DRAFTS["quill-archive-agent"]);
  await automatic(p, "An archive agent");
  await p.evaluate(() => { COFAI.settings.save({ provider: "anthropic" }); COFAI.settings.save({ provider: "anthropic", key: "sk-ant-other-provider" }, { remember: false });
    COFAI.settings.save({ provider: "openai" }); COFAI.settings.save({ provider: "openai", key: "sk-test-hop-0123456789" }, { remember: false }); go("build"); });
  const popP = p.ctx.waitForEvent("page");
  await p.click("#btnToPlayer"); await p.waitForSelector("#dlg.on .dbtns .primary"); await p.click("#dlg.on .dbtns .primary");
  const pop = await popP; pop.on("pageerror", e => errors.push("player: " + e.message));
  await pop.waitForFunction(() => window.__player && window.__player.P && window.__player.P.cof, null, { timeout: 30000 });
  const pl = await pop.evaluate(() => ({ name: window.__player.P.cof.manifest.name, file: window.__player.P.arc.fileName, key: COFAI.settings.load().key, prov: COFAI.settings.load().provider, hash: location.hash, stored: localStorage.getItem("cof-ai-settings") || "", sess: sessionStorage.getItem("cof-ai-session") || "" }));
  check(!pl.sess.includes("sk-ant-other-provider") && pl.sess.includes("sk-test-hop") && await p.evaluate(() => (sessionStorage.getItem("cof-ai-session") || "").includes("sk-ant-other-provider")), "BC-07: the player keeps only the selected provider's session key (the other provider's key dropped on arrival; the builder's tab keeps its own)");
  check(pl.name === "Quill" && /\.cof$/.test(pl.file), "« Ouvrir dans le player »: the player tab opens the built character (postMessage, same origin)");
  check(pl.prov === "openai" && pl.key === "sk-test-hop-0123456789" && !pl.stored.includes("sk-test-hop"), "the unremembered key survives the hop (sessionStorage copied into the new tab), never in localStorage");
  check(/passé au player/.test(await p.textContent("#buildLog")), "the builder says the character was handed over");
  await pop.screenshot({ path: path.join(SHOTS, "player-from-builder-1400.png") });
  await p.close(); await p.ctx.close();
  /* file:// : said plainly, the download offered */
  p = await (async () => { /* French (J14: the builder follows the browser) */ const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: "fr-FR" }); const pg = await ctx.newPage(); pg.ctx = ctx; pg.dialogs = []; pg.on("pageerror", e => errors.push(e.message)); pg.on("dialog", d => d.accept().catch(() => { }));
    await pg.goto("file://" + path.join(ROOT, "builder/index.html") + "?nowelcome"); return pg; })();
  await p.evaluate(() => { go("build"); $("#btnBuild").onclick = async () => { S._builtAt = Date.now(); S._lastBuilt = { name: "clara-mercier.cof", size: 1 }; }; }); await p.click("#btnToPlayer");
  const ft = await dlgText(p);
  check(/Le fichier clara-mercier\.cof est dans vos téléchargements/.test(ft) && /Ouvrir le player/.test(ft) && !/file:|serveur|GitHub|python/i.test(ft.replace(/pourquoi \?[\s\S]*$/, "")), "file:// (lot 9 N6): the builder builds the file, then says where it is and gives the plain links — no file://, server or GitHub");
  await p.click("#dlg.on .dbtns button");
  /* file://: the kit cannot be fetched — said, no image, nothing broken */
  await p.evaluate(d => { COFAI.mock.respond = o => { const st = (((o.messages[0] || {}).content || "").match(/STEP: (\w+)/) || [])[1]; return st ? COFDRAFT.part(d, st) : null; }; welcomeOpen(); }, DRAFTS["pell-night-librarian"]);
  await automatic(p, "owl");
  iss = await issues(p);
  check(await p.evaluate(() => S.assets.length === 0) && iss.some(i => /kit d'images n'est pas accessible/.test(i)) && !iss.some(i => i.startsWith("error")), "file://: the kit is not reachable — said in the Checks, no image, no error");
  await p.close(); await p.ctx.close();

  /* ---------- 7 bis. review of 13 November — builder (BC-01…BC-14, but BC-10: player) ---------- */
  const human = (o) => Object.assign({ cof_draft: "0.1", language: "en", psyche: [], memories: [], appearance: { description: "plain clothes" } }, o, { identity: Object.assign({ name: "Lou", fictional: true, morphology: { class: "human" } }, o.identity || {}) });
  { /* BC-01: a minor — the name cannot be removed: a blocking error in the Checks, gone once edited; the filter said best-effort */
    p = await open({ mode: "advanced" });
    await mock(p, human({ identity: { name: "Sexy Lou", age: { value: 15 } }, card: { description: "Lou plays the cello.", first_mes: "*kisses {{user}} in her bedroom, t\u200bopless*" }, voice: { description: "a s3xy whisper" }, preset: { label: "nude pose", style: "cartoon", content: ["sexual"] } }));
    await automatic(p, "x", { audience: "minor" });   /* R2: the user declares the minor */
    iss = await issues(p);
    const blocking = iss.filter(i => i.startsWith("error") && /contenu possiblement sexuel pour un personnage mineur/.test(i));
    check(blocking.some(i => /identities\.id1\.name « sexy »/.test(i)) && blocking.every(i => /« sexy »/.test(i)) && await p.evaluate(() => !Object.values(variants("personality")).some(v => JSON.stringify(v).includes("bedroom"))), "BC-01: minor — the zero-width « topless » greeting removed; the name left (and the labels made from it): blocking errors in the Checks");
    await p.evaluate(() => { S.identities[S.defaultIdentity].name = "Lou"; for (const e of Object.values(S.elements)) for (const v of Object.values(e.variants || {})) if (typeof v.label === "string") v.label = v.label.replace(/Sexy /g, ""); S.presets[S.defaultPreset].label = "nude pose"; });
    iss = await issues(p);
    check(!iss.some(i => /name « sexy »/.test(i)) && iss.some(i => i.startsWith("error") && /presets\..*label « nude »/.test(i)), "BC-01: the name edited → its error gone; a sexual preset label typed afterwards → an error (the live state is scanned, not the draft)");
    await p.evaluate(() => { S.presets[S.defaultPreset].label = "Lou"; welcomeOpen(); AS.mode = "source"; AS.phase = "setup"; welcomeGo("assist"); });
    check(!(await issues(p)).some(i => /personnage mineur/.test(i) && i.startsWith("error")) && /une aide, pas une garantie/.test(await p.textContent("#welcome .arules")), "BC-01: no error left once edited; the rules list says the filter is an aid, not a guarantee");
    await p.close(); await p.ctx.close();
  }
  { /* BC-02: validate runs first; an unreadable age is unknown; unknown age + nudity flag → blocked until an age is set; « fictional » unclear → asked */
    p = await open({ mode: "advanced" });
    await mock(p, human({ identity: { fictional: "yes", age: { value: "quinze" } }, card: { description: "Lou." }, preset: { style: "cartoon", content: ["nudity"] } }));
    const o = await automatic(p, "x", { answer: [/Non, personnage fictif/] });
    iss = await issues(p);
    check((await p.evaluate(() => JSON.stringify(AS.draft.identity.age))) === '"adult"', "R2: declared « adulte », the model's unreadable age gives « adulte, sans âge précis »; BC-02: the validator's error said (age « quinze »); unknown age + nudity flag → a blocking error");
    check(await p.evaluate(() => S.identities[S.defaultIdentity].fictional === true) && p.dialogs.length === 0, "BC-02: « fictional: \"yes\" » was asked (answered: fictional), never guessed");
    await p.evaluate(() => { S.presets[S.defaultPreset].age_override = 30; });
    check(!(await issues(p)).some(i => /Âge inconnu/.test(i)), "BC-02: an age given → the error goes");
    await p.close(); await p.ctx.close();
  }
  { /* BC-03: a 900-year-old who looks… nothing said: the kit portrait gets no age, the Checks ask; BC-04: « mineur » chosen → no kit portrait */
    p = await open({ mode: "advanced" });
    await mock(p, human({ identity: { name: "Vesna", morphology: { class: "humanoid" }, gender: "female", age: { value: 900 } }, card: { description: "An old vampire." }, preset: { style: "cartoon" }, appearance: { description: "pale, tall" } }));
    await automatic(p, "x");
    iss = await issues(p);
    const faces = await p.evaluate(() => Object.values(variants("appearance")).filter(v => v.kind === "face" || v.kind === "body").map(v => v.age));
    check(faces.length >= 1 && faces.every(a => a === undefined || a === "") && iss.some(i => i.startsWith("error") && /doit déclarer un âge représenté/.test(i)), "BC-03: canonical age 900 is not written as the images' apparent age; the Checks ask for it");
    await p.close(); await p.ctx.close();
    p = await open({ mode: "advanced" });
    await mock(p, human({ identity: { name: "Ana", gender: "female", age: { value: 30 } }, card: { description: "A pupil." }, preset: { style: "cartoon" } }));
    await automatic(p, "x", { audience: "minor" });
    check(await p.evaluate(() => !S.assets.some(a => (a.labels || []).includes("placeholder") && /portrait/.test(a.path || "") || /head|body/.test(a.path || ""))), "BC-04: « mineur » chosen, age 30 written by the model → no kit portrait");
    await p.close(); await p.ctx.close();
  }
  { /* BC-05: prototype keys as links; a failed apply goes back to the step, « Réessayer » asks the model again */
    p = await open({ mode: "advanced" });
    await mock(p, Object.assign({}, DRAFTS["ines-marchand"], { memories: [{ id: "a", kind: "moment", gist: "g", links: [{ to: "constructor", type: "after" }, { to: "__proto__", type: "after" }] }] }));
    await automatic(p, "x");
    check(await p.evaluate(() => Object.keys(S.memories || {}).length === 1) && (await issues(p)).some(i => /lien vers « constructor »/.test(i)), "BC-05: links to « constructor » / « __proto__ » dropped and said, no crash");
    await p.close(); await p.ctx.close();
    p = await open({ mode: "advanced" });
    await mock(p, DRAFTS["ines-marchand"]);
    await toAssist(p, "assisted"); await p.fill("#aDesc", "x"); await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-aaccept]");
    check(!(await p.$("#welcome [data-askip]")), "BC-13: no « Passer » on the identity step");
    await p.click("#welcome [data-aaccept]"); await p.waitForSelector("#welcome .asteps li.cur:nth-child(2)"); await p.waitForSelector("#welcome [data-aaccept]");
    check(await p.$("#welcome [data-askip]") !== null && await p.evaluate(() => { const a = document.activeElement; return !!a && a !== document.body && a.matches("#welcome [data-afocus]"); }), "BC-14: after « Accepter », the focus is on the next card's heading (not on the page); « Passer » is back from the card step");
    await p.evaluate(() => { window.__lm = loadManifest; window.loadManifest = async () => { window.loadManifest = window.__lm; throw new Error("boom"); }; });
    await p.click("#welcome [data-aaccept]"); await p.waitForSelector("#welcome [data-aretrystep]");
    const st5 = await p.evaluate(() => ({ step: AS.step, card: !!AS.draft.card, err: document.querySelector("#welcome .aerr").textContent, name: S.identities[S.defaultIdentity].name, calls: window.__calls.filter(c => c.step === "card").length, focus: document.activeElement.matches("#welcome [data-afocus]") }));
    check(st5.step === 1 && !st5.card && /n'a pas pu être appliqué/.test(st5.err) && st5.name === "Inès Marchand" && st5.focus, "BC-05: a failed apply → back to the card step, the card not kept, a plain error, the accepted identity still in the forms");
    await p.click("#welcome [data-aretrystep]"); await p.waitForSelector("#welcome [data-aaccept]");
    await p.click("#welcome [data-aaccept]"); await p.waitForSelector("#welcome .asteps li.cur:nth-child(3)");
    check(await p.evaluate(() => window.__calls.filter(c => c.step === "card").length === 2 && !!AS.draft.card), "BC-05: « Réessayer » asks the model again for that step, then it goes on");
    await p.close(); await p.ctx.close();
    p = await open({ mode: "advanced" });
    await mock(p, DRAFTS["ines-marchand"]);
    await p.evaluate(() => { const tc = COFDRAFT.toCof; let n = 0; COFDRAFT.toCof = (d, o) => { if (d.psyche && d.psyche.length && !n++) throw new Error("boom"); return tc(d, o); }; });
    await toAssist(p, "source"); await p.fill("#aDesc", "x"); await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-aretry]", { timeout: 20000 });
    check(await p.evaluate(() => AS.prog.psyche.st === "err" && /n'a pas pu être appliqué/.test(document.querySelector("#welcome .aerr").textContent)), "BC-05: automatic — the failing step is the one marked, said plainly");
    await p.click("#welcome [data-aretry]"); await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 });
    check(await p.evaluate(() => window.__calls.filter(c => c.step === "psyche").length === 2 && window.__calls.filter(c => c.step === "identity").length === 1), "BC-05: automatic « Réessayer » asks again for that step only");
    await p.close(); await p.ctx.close();
  }
  { /* BC-06: Assisté / Automatique ask before replacing the character in progress */
    p = await open({ mode: "advanced" });
    await p.evaluate(() => { welcomeClose(true); S.identities[S.defaultIdentity].name = "Someone in progress"; welcomeOpen(); });
    p.removeAllListeners("dialog"); const seen6 = []; p.on("dialog", d => { seen6.push(d.message()); d.dismiss().catch(() => { }); });
    await toAssist(p, "assisted"); await p.waitForTimeout(200);
    check(seen6.length === 1 && /personnage en cours n'est pas gardé/.test(seen6[0]) && !(await p.$("#aDesc")) && await p.evaluate(() => S.identities[S.defaultIdentity].name === "Someone in progress"), "BC-06: a character in progress → « Assisté » asks first; cancelled, nothing changes");
    p.removeAllListeners("dialog"); p.on("dialog", d => { seen6.push(d.message()); d.accept().catch(() => { }); });
    await toAssist(p, "source"); await p.waitForSelector("#aDesc");
    check(seen6.length === 2, "BC-06: confirmed → the panel opens");
    await p.close(); await p.ctx.close();
  }
  { /* BC-07: a late event of the key field drawn for the previous provider never writes into the new one */
    p = await open({ mode: "advanced" });
    await panel(p);
    await p.selectOption("#dlg [data-ai=provider]", "openai"); await p.fill("#dlg [data-ai=key]", "KEY-OPENAI-ONLY");
    await p.selectOption("#dlg [data-ai=provider]", "anthropic");
    await p.evaluate(() => { const s = document.querySelector("[data-ai=provider]"); s.value = "gemini"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    const keys7 = await p.evaluate(() => JSON.parse(sessionStorage.getItem("cof-ai-session") || "{}").keys || {});
    check(keys7.openai === "KEY-OPENAI-ONLY" && !keys7.anthropic && !keys7.gemini && await p.evaluate(() => COFAI.settings.load().provider === "gemini" && COFAI.settings.load().key === ""), "BC-07: switching provider keeps the key with its provider (" + JSON.stringify(Object.keys(keys7)) + ")");
    await p.close(); await p.ctx.close();
  }

  /* ---------- 8. six languages, screenshots (desktop / mobile, light / dark, fr / en), 390 px ---------- */
  const TITLE = { fr: "Création d'après un texte ou un fichier", en: "Creation from a text or a file", de: "Erstellung aus einem Text oder einer Datei", es: "Creación a partir de un texto o un archivo", zh: "根据文本或文件创建", ja: "テキストまたはファイルからの作成" };   /* lot 14 H6: the screen's new name */
  const NOTE = { fr: "Votre clé reste", en: "Your key stays", de: "Ihr Schlüssel bleibt", es: "Su clave se queda", zh: "您的密钥只留在", ja: "キーはブラウザ内" };
  for (const l of Object.keys(TITLE)) {
    p = await open({ lang: l });
    await toAssist(p, "source"); await panel(p);
    const tx = await p.evaluate(() => document.querySelector("#welcome .ah").textContent + " | " + document.querySelector("#dlg .alock").textContent + " | " + document.querySelector("#welcome [data-astart]").textContent);
    check(tx.includes(TITLE[l]) && tx.includes(NOTE[l]) && (l === "fr" || !/Générer le brouillon/.test(tx)), `${l}: the automatic screen and the settings panel in its language`);
    await p.close(); await p.ctx.close();
  }
  for (const [lang, dark, w] of [["fr", false, 1400], ["fr", true, 1400], ["en", false, 1400], ["en", true, 1400], ["fr", false, 390], ["fr", true, 390], ["en", false, 390], ["en", true, 390]]) {
    p = await open({ lang, dark, mode: "advanced", vp: { width: w, height: w > 600 ? 950 : 844 } });
    await mock(p, DRAFTS["ines-marchand"]);
    const tag = `${lang}-${dark ? "dark" : "light"}-${w}`;
    await toAssist(p, "assisted");
    await p.fill("#aDesc", lang === "fr" ? "Une restauratrice de meubles de 34 ans, installée à Nantes." : "A 34-year-old furniture restorer in Nantes.");
    await shot(p, `assisted-setup-${tag}.png`);
    const hs1 = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-aaccept]"); await p.click("#welcome [data-aaccept]"); await p.waitForSelector("#welcome [data-aaccept]");
    await shot(p, `assisted-card-${tag}.png`);
    const hs2 = await p.evaluate(() => Math.max(document.documentElement.scrollWidth, document.getElementById("welcome").scrollWidth) - window.innerWidth);
    await p.evaluate(() => { AS.mode = "source"; AS.flow = "once"; AS.phase = "setup"; AS.choices.audience = "adult"; asRender(); });
    await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-afinish]:not([disabled])", { timeout: 30000 });
    await shot(p, `automatic-done-${tag}.png`);
    const hs3 = await p.evaluate(() => Math.max(document.documentElement.scrollWidth, document.getElementById("welcome").scrollWidth) - window.innerWidth);
    if (w === 390) check(hs1 <= 0 && hs2 <= 0 && hs3 <= 0, `${tag}: no horizontal scroll (setup, proposal, progress)`);
    await p.close(); await p.ctx.close();
  }
  { /* lot 14 H15: « Nom du personnage (facultatif) » — exactly that name in the draft, both flows; empty: today's behaviour */
    p = await open({ mode: "advanced" }); await mock(p, DRAFTS["ines-marchand"]);
    const lab = await p.evaluate(() => { welcomeOpen(0); welcomeGo("create"); return true; }); await toAssist(p, "source");
    const f = await p.evaluate(() => ({ lab: document.querySelector('#welcome label[for="aName"]')?.textContent, hint: document.querySelector("#welcome [data-aname] + .hint")?.textContent, inWho: !!document.querySelector("#welcome .awho [data-aname]") }));
    check(f.lab === "Nom du personnage (facultatif)" && f.hint === "Laissez vide : l'IA le reprend de la source ou l'invente." && f.inWho, "H15: « Nom du personnage (facultatif) » in the block « Personnage », with its hint");
    await p.close(); await p.ctx.close();
    p = await open({ mode: "advanced" }); await mock(p, DRAFTS["ines-marchand"]); await automatic(p, "Une restauratrice de meubles.", { name: "Roboplouf Ier" });
    const r1 = await p.evaluate(() => ({ name: S.identities[S.defaultIdentity].name, idp: (window.__calls.find(c => c.step === "identity") || {}).user || "", later: window.__calls.filter(c => c.step !== "identity").some(c => /Roboplouf Ier/.test(c.user)) }));
    check(r1.name === "Roboplouf Ier" && /The character's name is exactly: Roboplouf Ier/.test(r1.idp) && r1.later, "H15 d'une traite: the draft carries exactly the name typed; the identity stage is told, the later stages see it " + JSON.stringify({ name: r1.name, later: r1.later }));
    await p.close(); await p.ctx.close();
    p = await open({ mode: "advanced" }); await mock(p, DRAFTS["ines-marchand"]); await toAssist(p, "source"); await p.fill("#aDesc", "Une restauratrice."); await p.fill("#welcome [data-aname]", "Roboplouf Ier"); await p.click("#welcome [data-aflow=steps]"); await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.click("#welcome [data-astart]"); await p.waitForSelector("#welcome [data-aaccept]");
    check(await p.evaluate(() => document.querySelector('#welcome [data-af="identity.name"]').value) === "Roboplouf Ier", "H15 étape par étape: the identity proposal carries the name typed");
    await p.close(); await p.ctx.close();
    p = await open({ mode: "advanced" }); await mock(p, DRAFTS["ines-marchand"]); await automatic(p, "Une restauratrice de meubles.");
    check(await p.evaluate(() => S.identities[S.defaultIdentity].name === "Inès Marchand" && !/The character's name is exactly/.test((window.__calls.find(c => c.step === "identity") || {}).user || "")), "H15: left empty → today's behaviour (the model's name)");
    await p.close(); await p.ctx.close(); }
  { /* A (owner, 15 Nov.): « Déroulement : d'une traite / étape par étape » on « D'après une source » · « Ma description » */
    p = await open({ mode: "advanced" });
    await toAssist(p, "source");
    const f0 = await p.evaluate(() => ({ box: !!document.querySelector("#welcome [data-aflowbox]"), once: document.querySelector("#welcome [data-aflow=once]")?.getAttribute("aria-pressed"), steps: document.querySelector("#welcome [data-aflow=steps]")?.textContent }));
    check(f0.box && f0.once === "true" && f0.steps === "Génération étape par étape (vous validez chaque étape)", "Ma description: « Déroulement » with « Génération d'une traite » (default) / « Génération étape par étape (vous validez chaque étape) » (lot 14 H14: new labels)");
    { const g = await p.evaluate(() => { const box = document.querySelector("#welcome [data-aflowbox]"), need = document.querySelector("#welcome .wnoai, #welcome .waiok"); const after = [...document.querySelectorAll("#welcome .aform > *")]; const iB = after.indexOf(box), iN = need ? after.indexOf(need) : -1; const w = [...document.querySelectorAll("#welcome [data-aflow]")].map(b => Math.round(b.getBoundingClientRect().width)); return { iB, iN, last: after.slice(iB + 1, iN).length, w, once: document.querySelector("#welcome [data-aflow=once]").textContent }; });
      check(g.iB > 0 && g.iN === g.iB + 1 && g.w.length === 2 && g.w[0] === g.w[1] && g.once === "Génération d'une traite", "H14: « Déroulement » at the end, just before the model's line; its two choices the same width " + JSON.stringify(g)); }
    await p.fill("#aDesc", "Une restauratrice."); await p.click("#welcome [data-aflow=steps]"); await p.waitForTimeout(60);
    check((await p.inputValue("#aDesc")) === "Une restauratrice.", "switching the flow keeps the description typed");
    await p.click("#welcome [data-adecl=public]");
    { const w = await p.evaluate(() => (document.querySelector("#welcome [data-aflowwarn]") || {}).textContent || ""); check(w === "« Génération étape par étape » est réservé à un personnage fictif : pour une personne réelle publique, choisissez « Génération d'une traite ».", "F4: the refusal shown as soon as « Personne réelle publique » and « étape par étape » are chosen together — " + w); }
    await p.click("#welcome [data-ach=audience][data-v=adult]"); await p.click("#welcome [data-astart]"); await p.waitForTimeout(150);
    check(await p.evaluate(() => /réservé à un personnage fictif/.test(document.querySelector("#welcome .aerr").textContent) && AS.mode === "source" && AS.phase === "setup"), "« étape par étape » with « Personne réelle publique »: refused before anything is sent (the stepwise run is for a fictional character)");
    { const e = await p.evaluate(() => document.querySelector("#welcome .aerr").textContent);
      check(e === "« Génération étape par étape » est réservé à un personnage fictif : pour une personne réelle publique, choisissez « Génération d'une traite ».", "S6 (lot 15): the choices cited as labelled — " + e); }
    await p.evaluate(() => { AS.src = "card"; asRender(); });
    check(await p.evaluate(() => !document.querySelector("#welcome [data-aflowbox]") && /Une carte se convertit d'une traite/.test((document.querySelector("#welcome [data-aflowcard]") || {}).textContent || "")), "source « Une carte de personnage »: no choice of « Déroulement » (always in one go) — S5 (lot 15): the title stays with one line");
    await p.close(); await p.ctx.close();
  }
  check(!errors.length, "no page error" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close();
  console.log(ok ? "\nALL OK" : "\nSOME CHECKS FAILED");
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
