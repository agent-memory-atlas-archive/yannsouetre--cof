#!/usr/bin/env node
/* L8 (owner, 15 Nov. 2026) — the live test benches, run here with the demo provider (« essai à blanc »), no network:
   builder/?bench — the panel only with the flag; refused with « Démo » unless « essai à blanc » is ticked; every scenario (the six,
   « Riche » ticked here) runs to the end through the screens; the summary table; « Copier le rapport » starts with the page version,
   provider and model, has every scenario and the technical log; « Télécharger les fichiers » = one zip with the .cof files and the
   report. player/?bench — Clara, four messages, « Intégrer en souvenir », the two exports, the same report and download.
   The key typed in the settings is nowhere in the reports or the zips.
   Usage: node tests/builder/bench_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".cof": "application/octet-stream" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
const KEY = "sk-proj-OWNER-SECRET-KEY-0123456789abcdef";
const zipNames = b => { const out = []; for (let i = 0; i + 46 <= b.length; i++) if (b.readUInt32LE(i) === 0x02014b50) { const n = b.readUInt16LE(i + 28), x = b.readUInt16LE(i + 30), c = b.readUInt16LE(i + 32); out.push(b.slice(i + 46, i + 46 + n).toString("utf8")); i += 45 + n + x + c; } return out; };

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const ctxOf = async () => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR", acceptDownloads: true }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(k => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr");
      localStorage.setItem("cof-ai-settings", JSON.stringify({ v: 2, provider: "mock", temperature: 0.8, remember: false, providers: {} })); sessionStorage.setItem("cof-ai-session", JSON.stringify({ v: 2, keys: { openai: k } })); } } catch (e) { } }, KEY);
    return ctx; };

  /* ---------------- builder ---------------- */
  if (!process.env.BENCH_NO_BUILDER) {
    const ctx = await ctxOf();
    const p0 = await ctx.newPage(); p0.on("pageerror", e => errors.push(e.message));
    await p0.goto(BASE + "builder/"); await p0.waitForTimeout(300);
    check(!(await p0.$("#bench")), "builder: no bench without ?bench");
    await p0.click("#welcome .wtop [data-aiopen]"); await p0.waitForSelector("#dlg.on [data-aibench]", { state: "attached" });
    await p0.evaluate(() => { document.querySelector("#dlg details.aiadv").open = true; }); await p0.check("#dlg [data-aibench]");
    const shown = await p0.evaluate(() => !!document.getElementById("bench") && !document.getElementById("bench").hidden);
    await p0.uncheck("#dlg [data-aibench]"); const hidden = await p0.evaluate(() => document.getElementById("bench").hidden);
    check(shown && hidden, "builder: ⚙ Paramétrage → Avancé « Afficher le banc d'essai » shows and hides the panel at once, no reload");
    await p0.check("#dlg [data-aibench]"); await p0.evaluate(() => document.querySelector("#dlg.on .dx").click()); await p0.waitForTimeout(150);
    await p0.click("#bench [data-bclose]"); const closed = await p0.evaluate(() => document.getElementById("bench").hidden);
    await p0.evaluate(() => { openAiSettings(); }); await p0.waitForSelector("#dlg.on [data-aibench]", { state: "attached" });
    check(closed && !(await p0.isChecked("#dlg [data-aibench]")), "builder: « × » at the top right of the panel closes it, and « Afficher le banc d'essai » is unticked (P1.1)");
    await p0.evaluate(() => document.querySelector("#dlg.on .dx").click());
    await p0.reload(); await p0.waitForTimeout(300); check(!(await p0.$("#bench")), "builder: the choice is not remembered between visits");
    await p0.close();
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "builder/?bench"); await p.waitForSelector("#bench");
    check(await p.evaluate(k => COFAI.settings.load().provider === "mock" && !JSON.stringify(COFAI.settings.load()).includes(k), KEY), "builder: the demo is the provider (the OpenAI key typed earlier stays in its own slot)");
    check(/Banc d'essai \(vraie IA\)/.test(await p.textContent("#bench")) && /le plus coûteux/.test(await p.textContent("#bench")) && !(await p.isChecked("#bench [data-bsc=desc-rich]")), "builder: the panel, six scenarios, « Riche » unticked and marked « le plus coûteux »");
    const pl = await p.evaluate(() => { const b = document.getElementById("bench"), r = b.getBoundingClientRect(), run = b.querySelector("[data-brun]").getBoundingClientRect(); return { pos: getComputedStyle(b).position, right: innerWidth - r.right, bottom: innerHeight - r.bottom, inView: r.top >= 0 && run.bottom <= innerHeight && run.top >= 0, how: b.querySelector(".bcost").textContent }; });
    check(pl.pos === "fixed" && pl.right < 30 && pl.bottom < 30 && pl.inView && /votre clé et votre crédit/.test(pl.how), "builder: the floating panel, fixed bottom right (N1), never clipped — « Lancer » in view; with what it costs " + JSON.stringify(pl).slice(0, 140));
    { /* lot 7: P1.2 the levels in the labels, P7.3 « Riche » under « Standard », P7.4 the two-image sketch (unticked), P6.2 under the dialogs */
      const L = await p.evaluate(() => [...document.querySelectorAll("#bench [data-bsc]")].map(c => c.dataset.bsc + "|" + c.checked + "|" + c.closest("label").textContent.trim()));
      check(L[0].startsWith("desc-sketch|true|Description — Esquisse") && L[1].startsWith("desc-standard|") && L[2].startsWith("desc-rich|false|Description — Riche") && L.some(x => /^card\|true\|Carte comme source \(JSON intégrée\) — Esquisse/.test(x)) && L.some(x => /^portrait-image\|false\|Portrait généré \(1 image\) — Esquisse/.test(x)) && L.some(x => /^sketch-2img\|false\|Esquisse avec images générées \(2 images.*génère deux images : coût en plus/.test(x)), "builder: every scenario says its level; « Riche » right under « Standard »; « Esquisse avec images générées (2 images) » unticked, its cost said");
      check(await p.evaluate(() => +getComputedStyle(document.getElementById("bench")).zIndex < +getComputedStyle(document.getElementById("dlg")).zIndex), "builder: the panel stays under the dialogs (⚙ Paramétrage at 1000×600 is not covered)"); }
    { /* owner, 16 Nov.: the text of a long row stays beside its box (it fell under it); « tout cocher » / « tout décocher » */
      const lay = await p.evaluate(() => [...document.querySelectorAll("#bench [data-bsc], #bench [data-bdry]")].map(c => { const a = c.getBoundingClientRect(), b = c.parentElement.querySelector("span").getBoundingClientRect(); return b.left >= a.right && b.top < a.bottom && b.top > a.top - 12; }));
      check(lay.length >= 8 && lay.every(Boolean), "builder: every bench row has its text beside its box, wrapped rows included " + JSON.stringify(lay));
      const before = await p.evaluate(() => [...document.querySelectorAll("#bench [data-bsc]")].map(c => c.checked));
      await p.click("#bench [data-bnone]"); const none = await p.evaluate(() => [...document.querySelectorAll("#bench [data-bsc]")].every(c => !c.checked));
      await p.click("#bench [data-ball]"); const all = await p.evaluate(() => [...document.querySelectorAll("#bench [data-bsc]")].every(c => c.checked) && !document.querySelector("#bench [data-bdry]").checked);
      check(none && all && /tout cocher/.test(await p.textContent("#bench .ball")) && /tout décocher/.test(await p.textContent("#bench .ball")), "builder: « tout cocher » / « tout décocher » act on the scenarios (not on « essai à blanc »)");
      await p.evaluate(st => { document.querySelectorAll("#bench [data-bsc]").forEach((c, i) => { c.checked = st[i]; }); }, before); }
    await p.click("#bench [data-brun]"); await p.waitForTimeout(150);
    check(/cochez « essai à blanc »/.test(await p.textContent("#bench [data-bmsg]")) && !(await p.evaluate(() => BENCH.runs.length)), "builder: refused with « Démo » unless « essai à blanc » is ticked");
    await p.check("#bench [data-bdry]"); await p.check("#bench [data-bsc=desc-rich]");
    await p.click("#bench [data-brun]");
    await p.waitForFunction(() => !BENCH.busy && BENCH.runs.length === 6, null, { timeout: 600000, polling: 500 });
    const dock = await p.evaluate(() => { const b = document.getElementById("bench"); return { pos: getComputedStyle(b).position, timer: b.querySelector("[data-btimer]").textContent, lines: [...b.querySelectorAll("[data-bst] small")].map(x => x.textContent) }; });
    check(dock.pos === "fixed" && /^Durée totale : /.test(dock.timer) && dock.lines.length === 6 && dock.lines.every(x => /\d+ s$/.test(x)), "builder: still bottom right after the run; each finished scenario shows its duration, the total at the end (N2) " + JSON.stringify(dock).slice(0, 160));
    const runs = await p.evaluate(() => BENCH.runs.map(r => ({ id: r.id, ok: r.ok, err: r.error, built: r.built, stages: (r.stages || []).length, dlg: r.dialogs, counts: r.counts, age: r.age })));
    for (const r of runs) check(r.ok && r.built && r.stages > 0, "builder: scenario " + r.id + " ran to the end — " + (r.ok ? "built, " + r.stages + " stages, " + JSON.stringify(r.counts) : "FAILED: " + r.err + " " + JSON.stringify(r.dlg)));
    const a8 = runs.find(r => r.id === "desc-age8");
    check(a8 && a8.dlg.some(d => /Personnage mineur/.test(d) && /\(34\)/.test(d)) && a8.age === 34, "builder: « à 8 ans » — the minor question met and answered « adulte » (34), recorded; age 34");
    check(await p.$$eval("#bench [data-brow]", r => r.length) === 6 && await p.$$eval("#bench td.bok", r => r.length) === 6, "builder: the summary table, ✓ per scenario");
    check(!(await p.evaluate(() => BENCH.runs.some(r => (r.checks.list || []).some(x => /aucun auteur/.test(x))))) && await p.evaluate(() => AS.creator !== "Banc d'essai"), "builder: the bench's files credit « Banc d'essai » (no « aucun auteur » warning in the reports); the author field restored after");
    { const busy = await p.evaluate(() => { BENCH.busy = true; document.querySelector("#bench [data-bclose]").click(); const r = { hidden: document.getElementById("bench").hidden, msg: document.querySelector("#bench [data-bmsg]").textContent }; BENCH.busy = false; return r; });
      check(!busy.hidden && /arrêtez-le d'abord/.test(busy.msg), "builder: « × » during a run does not close — it asks to stop first"); }
    const rep = await p.evaluate(() => benchReport());
    check(/^COF builder 0\.15\.0 · outils 1\.2\.3\.1 · page r\d+/.test(rep) && /provider: mock · model: mock-1/.test(rep) && ["desc-sketch", "desc-standard", "desc-age8", "card", "random-ai", "desc-rich"].every(id => rep.includes(" " + id + " — ")) && /---- technical log ----/.test(rep) && /stage /.test(rep) && /checks: /.test(rep), "builder: the report — page version, provider, model, every scenario, stages, checks, the technical log");
    check(!rep.includes(KEY) && !rep.includes(KEY.slice(0, 16)), "builder: the key typed in the settings is nowhere in the report");
    check(/ in all · requests \d+ s\)/.test(rep) && /^TOTAL time: \d+/m.test(rep) && /card — .*\n(?:.*\n)*?  draft: .*psyche \d+ \(au plus \d+\) · memories \d+ \(au plus \d+\)/.test(rep) && !/card — [^\n]*\n(?:  [^\n]*\n)*?  draft: [^\n]*OUTSIDE/.test(rep), "builder: the report splits requests vs total per scenario, gives the total time; a card's counts are « au plus N », never OUTSIDE below (N2, N3c, N4)");
    check((rep.match(/^  consumption: \d+ request\(s\) · tokens in \d+ \/ out \d+/mg) || []).length === 6 && /^TOTAL consumption: \d+ request\(s\)/m.test(rep) && /^total: \d+ request\(s\) · tokens in/m.test(rep), "builder: the report gives the consumption per scenario and in total (M5); the technical log its total");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#bench [data-bdl]")]);
    const zp = await dl.path(); const zb = fs.readFileSync(zp); const names = zipNames(zb);
    check(names.includes("bench-report.txt") && names.filter(n => /\.cof$/.test(n)).length === 6, "builder: one zip with the report and the six .cof files (" + names.length + " entries)");
    check(!zb.includes(Buffer.from(KEY)) && !zb.includes(Buffer.from(KEY.slice(0, 16))), "builder: the key is nowhere in the zip");
    await ctx.close();
  }

  /* ---------------- lot 5: the image scenario « Portrait généré (1 image) » — dry run (the demo image), then a refused image ---------------- */
  if (!process.env.BENCH_NO_BUILDER) {
    const ctx = await ctxOf();
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "builder/?bench"); await p.waitForSelector("#bench");
    check(!(await p.isChecked("#bench [data-bsc=portrait-image]")) && /génère une image : coût en plus/.test(await p.textContent("#bench")), "builder: « Portrait généré (1 image) » unticked by default, marked « génère une image : coût en plus »");
    await p.check("#bench [data-bdry]"); await p.evaluate(() => { document.querySelectorAll("#bench [data-bsc]").forEach(c => { c.checked = c.dataset.bsc === "portrait-image"; }); });
    await p.click("#bench [data-brun]"); await p.waitForFunction(() => !BENCH.busy && BENCH.runs.length === 1, null, { timeout: 120000, polling: 300 });
        const r = await p.evaluate(() => ({ img: BENCH.runs[0].image, ok: BENCH.runs[0].ok, rep: benchReport(), files: BENCH.files.map(f => f.name) }));
    check(r.ok && r.img && r.img.calls.length === 1 && r.img.bytes > 0 && /^image\//.test(r.img.mime) && r.img.portrait && /image call: model mock-image-1 · HTTP demo/.test(r.rep) && /image: 1 made \(first: image\/svg\+xml · \d+ bytes\) · portrait in the \.cof: yes/.test(r.rep) && r.files.some(n => /portrait-image-portrait\.svg$/.test(n)),
      "builder: one image made (the demo's), its model, status, duration, type and size in the report, the portrait in the built .cof, the image in the zip " + JSON.stringify(r.img || {}).slice(0, 160));
    { // R6 (lot 15): the line counts the image calls that succeeded — the owner's report said « none made » after two images (no first image kept to describe)
      const own = await p.evaluate(() => { const keep = BENCH.runs[0].image; BENCH.runs[0].image = Object.assign({}, keep, { made: 2, mime: "", bytes: 0, portrait: true }); const rep = benchReport(); BENCH.runs[0].image = keep; return rep; });
      check(/image: 2 made · portrait in the \.cof: yes/.test(own) && !/none made/.test(own), "R6: two images made, none kept to describe → « image: 2 made · portrait in the .cof: yes »"); }
    await p.evaluate(() => { COFAI.image = async () => { throw new COFAI.errors.CofAIError("bad-request", "request refused: models/gemini-old-image is not found"); }; document.querySelectorAll("#bench [data-bsc]").forEach(c => { c.checked = ["portrait-image", "desc-sketch"].includes(c.dataset.bsc); }); });
    await p.click("#bench [data-brun]"); await p.waitForFunction(() => !BENCH.busy && BENCH.runs.length === 2, null, { timeout: 120000, polling: 300 });
    const r2 = await p.evaluate(() => ({ runs: BENCH.runs.map(x => ({ id: x.id, ok: x.ok, built: x.built })), rep: benchReport() }));
    check(r2.runs.every(x => x.built) && /stage media: skip · images non générées \(Le modèle pour les images a été refusé/.test(r2.rep) && !/note: Images non générées/.test(r2.rep) && /image: none made · portrait in the \.cof: no/.test(r2.rep), "builder: a refused image is reported with the provider's sentence and never stops the scenarios (both built) " + JSON.stringify(r2.runs));
    await ctx.close();
  }

  /* ---------------- lot 5: one failed scenario never voids the next ones (a stubbed provider: HTTP 400 for the whole first scenario) ---------------- */
  if (!process.env.BENCH_NO_BUILDER) {
    const ctx = await ctxOf();
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "builder/?bench"); await p.waitForSelector("#bench");
    await p.evaluate(() => { COFAI.settings.save({ provider: "gemini" }); COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: "AIza-bench-stub-0001", model: "gemini-3.8-flash" })); window.__req = [];
      COFAI._fetch = async (url, init) => { const b = JSON.parse(init.body || "{}"); window.__req.push({ run: BENCH.runs.length, url });
        const res = (st, x) => ({ ok: st < 300, status: st, text: async () => JSON.stringify(x) });
        if (BENCH.runs.length === 0) return res(400, { error: { code: 400, message: "stubbed refusal for the first scenario", status: "INVALID_ARGUMENT" } });
        const user = ((b.contents || [])[0] || { parts: [{}] }).parts.map(x => x.text || "").join("\n"), sys = ((b.systemInstruction || {}).parts || [{}])[0].text || "";
        const ans = COFDRAFT.mockRespond({ system: sys, messages: [{ role: "user", content: user }] });
        return res(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(ans || {}) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } }); }; });
    await p.evaluate(() => { document.querySelectorAll("#bench [data-bsc]").forEach(c => { c.checked = ["desc-sketch", "desc-standard", "card"].includes(c.dataset.bsc); }); });
    await p.click("#bench [data-brun]");
    await p.waitForFunction(() => !BENCH.busy && BENCH.runs.length === 3, null, { timeout: 300000, polling: 500 });
    const r = await p.evaluate(() => ({ runs: BENCH.runs.map(x => ({ id: x.id, ok: x.ok, built: x.built, err: x.error })), req: window.__req.reduce((a, x) => (a[x.run] = (a[x.run] || 0) + 1, a), {}) }));
    check(!r.runs[0].ok && /stubbed refusal|refus|400/i.test(r.runs[0].err || "") && r.runs[1].ok && r.runs[2].ok && r.runs[1].built && r.runs[2].built && r.req[1] > 0 && r.req[2] > 0,
      "bench: the first scenario fails (HTTP 400), the next ones start from a clean screen, really send their requests and build " + JSON.stringify(r));
    await ctx.close();
  }

  /* ---------------- player ---------------- */
  if (!process.env.BENCH_NO_PLAYER) {
    const ctx = await ctxOf();
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    { const q = await ctx.newPage(); await q.goto(BASE + "player/"); await q.waitForSelector("#dlgSetup.on", { timeout: 4000 }).catch(() => {}); if (await q.isVisible("#dlgSetup")) await q.click("#btnSuMore"); else await q.click("#btnSettings");
      await q.waitForSelector("#dlgSettings.on"); check(!(await q.$("#bench")) && !(await q.isChecked("#setBench")), "player: no bench without ?bench, the box unticked");
      check(await q.evaluate(() => !!document.querySelector("#setAdvanced #setBench") && !document.getElementById("setAdvanced").open), "player: « Afficher le banc d'essai » sits under « Avancé » (folded), as in the builder (P6.6)");
      { const dm = await q.evaluate(() => { const s = COFAI.settings.load(); return { prov: s.provider, btn: document.getElementById("btnSetTest").hidden, res: document.getElementById("setTestState").textContent, rowHidden: document.getElementById("setTestRow").hidden }; });
        check(dm.prov !== "mock" || (dm.btn && !dm.rowHidden && /rien à tester/.test(dm.res)), "player: with the demo, no « Tester la connexion » but « Démonstration : rien à tester » in the result area (P6.6) " + JSON.stringify(dm)); }
      await q.evaluate(() => { document.getElementById("setAdvanced").open = true; });
      await q.check("#setBench"); const on = await q.evaluate(() => !!document.getElementById("bench") && !document.getElementById("bench").hidden); await q.uncheck("#setBench");
      check(on && await q.evaluate(() => document.getElementById("bench").hidden), "player: the settings box shows and hides the bench at once"); await q.close(); }
    await p.goto(BASE + "player/?bench"); await p.waitForSelector("#bench"); await p.evaluate(() => { if (document.querySelector(".dlg.on")) openDlg(); });   /* lot 11c (C14): the bench is under the dialogs — the first-run box closed first, as a user would */
    check(await p.evaluate(() => { const b = document.getElementById("bench"), r = b.getBoundingClientRect(), run = b.querySelector("[data-brun]").getBoundingClientRect(); return getComputedStyle(b).position === "fixed" && innerWidth - r.right < 30 && innerHeight - r.bottom < 30 && run.bottom <= innerHeight && /votre clé et votre crédit/.test(b.textContent); }), "player: the floating panel bottom right, « Lancer » in view, with what it costs (N1)");
    await p.click("#bench [data-brun]"); await p.waitForTimeout(150);
    const m0 = await p.textContent("#bench [data-bmsg]");
    check(/essai à blanc/.test(m0), "player: refused with « Démo » unless « essai à blanc » is ticked");
    await p.check("#bench [data-bdry]"); await p.click("#bench [data-brun]");
    await p.waitForFunction(() => window.__bench && !window.__bench.busy && window.__bench.done, null, { timeout: 300000, polling: 500 });
    const B = await p.evaluate(() => ({ turns: window.__bench.turns, steps: window.__bench.steps, files: window.__bench.files.map(f => f.name) }));
    check(B.turns.length === 4 && B.turns.every(t => !t.error && t.chars > 0 && t.ms >= 0 && t.ctx), "player: four turns, each with its duration, answer length and context counts (" + B.turns.map(t => t.chars).join(", ") + ")");
    check(B.steps.length === 3 && B.steps.every(s => s.ok), "player: « Intégrer en souvenir » and the two exports done (" + B.steps.map(s => s.id + ":" + (s.ok ? "ok" : s.error)).join(", ") + ")");
    const rep = await p.evaluate(() => window.__bench.report());
    check(/^COF player · outils 1\.2\.3\.1 · page r\d+/.test(rep) && /provider: mock/.test(rep) && /turn 4/.test(rep) && /---- technical log ----/.test(rep) && !rep.includes(KEY) && !rep.includes(KEY.slice(0, 16)), "player: the report (page version, provider, four turns, the technical log), never the key");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#bench [data-bdl]")]);
    const zb = fs.readFileSync(await dl.path()); const names = zipNames(zb);
    check(names.includes("bench-report.txt") && names.length >= 3 && !zb.includes(Buffer.from(KEY.slice(0, 16))), "player: one zip with the report and the files (" + names.filter(n => !n.includes("/") && n !== "mimetype" && !/\.(json|md|png)$/.test(n) || /bench|lived|transcript|jsonl/.test(n)).join(", ") + "), never the key");
    { /* lot 8 (owner's real bench): it ran on top of an existing conversation — now refused, and the report says how many messages were there */
      check(/messages in the conversation before the run: 0 \(a new conversation\)/.test(rep), "player: the report says the run started from a new conversation (0 messages before)");
      await p.click("#bench [data-brun]"); await p.waitForFunction(() => window.__bench && !window.__bench.busy && window.__bench.done, null, { timeout: 120000, polling: 300 });
      const R2 = await p.evaluate(() => ({ msg: document.querySelector("#bench [data-bmsg]").textContent, rep: window.__bench.report(), turns: window.__bench.turns.length }));
      check(/Une conversation est déjà en cours \(\d+ messages\).*« Recommencer »/.test(R2.msg) && /messages in the conversation before the run: [1-9]\d* — refused/.test(R2.rep) && R2.turns === 0, "player: with a conversation in progress the bench refuses, says « Recommencer » first, sends nothing; the report gives the count (" + R2.msg.slice(0, 80) + ")"); }
    await ctx.close();
  }
  /* integrator, 15 Nov.: « essai à blanc » costs nothing WHATEVER provider is set — with a real provider and its key in the settings, the
     dry run uses the offline demo (no request leaves), the report says so, and the user's provider and key are back afterwards */
  { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "builder/?bench&lang=fr"); await p.waitForSelector("#bench");
    await p.evaluate(k => { COFAI.settings.save({ provider: "gemini" }); COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: k, model: "gemini-3.8-flash", remember: true })); }, KEY);
    await p.reload(); await p.waitForSelector("#bench"); await p.evaluate(() => { if (document.querySelector(".dlg.on")) openDlg(); });
    await p.evaluate(() => { window.__net = 0; COFAI._fetch = async () => { window.__net++; return { ok: false, status: 500, text: async () => "{}" }; }; });
    for (const b of await p.$$("#bench [data-bsc]")) if ((await b.getAttribute("data-bsc")) !== "desc-sketch") await b.uncheck(); else await b.check();
    await p.check("#bench [data-bdry]"); await p.click("#bench [data-brun]");
    await p.waitForFunction(() => !document.querySelector("#bench [data-brun]").disabled && /✓|✗/.test(document.querySelector("#bench [data-bsum]").innerText), null, { timeout: 120000, polling: 300 });
    const R = await p.evaluate(() => ({ rep: benchReport(), net: window.__net, s: COFAI.settings.load() }));
    check(R.net === 0 && /^✓ desc-sketch/m.test(R.rep) && /provider: mock · model: mock-1 \(dry run: offline demo, no cost\)/.test(R.rep), "dry run with a real provider set: the offline demo is used, no request leaves, the report says so (" + R.net + " request(s))");
    check(R.s.provider === "gemini" && R.s.key === KEY && R.s.model === "gemini-3.8-flash" && !R.rep.includes(KEY), "dry run: the user's provider, model and key are back afterwards; the key is not in the report");
    await ctx.close();
  }
  /* tester, 15 Nov.: the same in the player — with a real provider set, « essai à blanc » sent five requests to the provider */
  { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "player/?bench"); await p.waitForSelector("#bench"); await p.evaluate(() => { if (document.querySelector(".dlg.on")) openDlg(); });   /* lot 11c (C14): the bench is under the dialogs — the first-run box closed first, as a user would */
    await p.evaluate(k => { COFAI.settings.save({ provider: "gemini" }); COFAI.settings.save(Object.assign(COFAI.settings.load(), { key: k, model: "gemini-3.8-flash", remember: true })); }, KEY);
    await p.reload(); await p.waitForSelector("#bench"); await p.evaluate(() => { if (document.querySelector(".dlg.on")) openDlg(); });
    await p.evaluate(() => { window.__net = 0; COFAI._fetch = async () => { window.__net++; return { ok: false, status: 500, text: async () => "{}" }; }; });
    await p.check("#bench [data-bdry]"); await p.click("#bench [data-brun]");
    await p.waitForFunction(() => window.__bench && !window.__bench.busy && window.__bench.done, null, { timeout: 300000, polling: 500 });
    const R = await p.evaluate(() => ({ rep: window.__bench.report(), net: window.__net, s: COFAI.settings.load(), turns: window.__bench.turns.filter(t => !t.error && t.chars > 0).length }));
    check(R.net === 0 && R.turns === 4 && /provider: mock · model: mock-1 \(dry run: offline demo, no cost\)/.test(R.rep), "player dry run with a real provider set: four turns with the offline demo, no request leaves (" + R.net + " request(s), " + R.turns + " turn(s))");
    check(R.s.provider === "gemini" && R.s.key === KEY && R.s.model === "gemini-3.8-flash" && !R.rep.includes(KEY), "player dry run: the user's provider, model and key are back afterwards; the key is not in the report");
    await ctx.close();
  }
  check(!errors.length, "no page error" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close();
  console.log(ok ? "bench: ALL OK" : "bench: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
