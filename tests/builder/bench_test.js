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
    await p0.close();
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "builder/?bench"); await p.waitForSelector("#bench");
    check(await p.evaluate(k => COFAI.settings.load().provider === "mock" && !JSON.stringify(COFAI.settings.load()).includes(k), KEY), "builder: the demo is the provider (the OpenAI key typed earlier stays in its own slot)");
    check(/Banc d'essai \(vraie IA\)/.test(await p.textContent("#bench")) && /le plus coûteux/.test(await p.textContent("#bench")) && !(await p.isChecked("#bench [data-bsc=desc-rich]")), "builder: the panel, six scenarios, « Riche » unticked and marked « le plus coûteux »");
    const pl = await p.evaluate(() => { const b = document.getElementById("bench").getBoundingClientRect(), w = document.querySelector("#welcome .wbox").getBoundingClientRect(); return { top: b.top, inWelcome: !!document.querySelector("#welcome > #bench"), above: b.bottom <= w.top + 2, wide: b.width > 600, how: document.querySelector("#bench .bcost").textContent }; });
    check(pl.inWelcome && pl.top < 200 && pl.above && pl.wide && /votre clé et votre crédit/.test(pl.how), "builder: the panel is in the page flow, at the top of the welcome screen above « Bienvenue… », full width, with how to run it and what it costs " + JSON.stringify(pl).slice(0, 120));
    await p.click("#bench [data-brun]"); await p.waitForTimeout(150);
    check(/cochez « essai à blanc »/.test(await p.textContent("#bench [data-bmsg]")) && !(await p.evaluate(() => BENCH.runs.length)), "builder: refused with « Démo » unless « essai à blanc » is ticked");
    await p.check("#bench [data-bdry]"); await p.check("#bench [data-bsc=desc-rich]");
    await p.click("#bench [data-brun]");
    await p.waitForFunction(() => !BENCH.busy && BENCH.runs.length === 6, null, { timeout: 600000, polling: 500 });
    const dock = await p.evaluate(() => { const b = document.getElementById("bench"); return { welcome: welcomeIsOn(), docked: b.classList.contains("docked"), top: b.getBoundingClientRect().top, first: document.body.firstChild === b }; });
    check(!dock.welcome && dock.docked && dock.first && dock.top <= 1, "builder: the welcome screen closed, the panel stays visible, docked at the top " + JSON.stringify(dock));
    const runs = await p.evaluate(() => BENCH.runs.map(r => ({ id: r.id, ok: r.ok, err: r.error, built: r.built, stages: (r.stages || []).length, dlg: r.dialogs, counts: r.counts, age: r.age })));
    for (const r of runs) check(r.ok && r.built && r.stages > 0, "builder: scenario " + r.id + " ran to the end — " + (r.ok ? "built, " + r.stages + " stages, " + JSON.stringify(r.counts) : "FAILED: " + r.err + " " + JSON.stringify(r.dlg)));
    const a8 = runs.find(r => r.id === "desc-age8");
    check(a8 && a8.dlg.some(d => /Personnage mineur/.test(d) && /\(34\)/.test(d)) && a8.age === 34, "builder: « à 8 ans » — the minor question met and answered « adulte » (34), recorded; age 34");
    check(await p.$$eval("#bench [data-brow]", r => r.length) === 6 && await p.$$eval("#bench td.bok", r => r.length) === 6, "builder: the summary table, ✓ per scenario");
    const rep = await p.evaluate(() => benchReport());
    check(/^COF builder · format 1\.2 · outils 1\.2\.3/.test(rep) && /provider: mock · model: mock-1/.test(rep) && ["desc-sketch", "desc-standard", "desc-age8", "card", "random-ai", "desc-rich"].every(id => rep.includes(" " + id + " — ")) && /---- technical log ----/.test(rep) && /stage /.test(rep) && /checks: /.test(rep), "builder: the report — page version, provider, model, every scenario, stages, checks, the technical log");
    check(!rep.includes(KEY) && !rep.includes(KEY.slice(0, 16)), "builder: the key typed in the settings is nowhere in the report");
    check((rep.match(/^  consumption: \d+ request\(s\) · tokens in \d+ \/ out \d+/mg) || []).length === 6 && /^TOTAL consumption: \d+ request\(s\)/m.test(rep) && /^total: \d+ request\(s\) · tokens in/m.test(rep), "builder: the report gives the consumption per scenario and in total (M5); the technical log its total");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#bench [data-bdl]")]);
    const zp = await dl.path(); const zb = fs.readFileSync(zp); const names = zipNames(zb);
    check(names.includes("bench-report.txt") && names.filter(n => /\.cof$/.test(n)).length === 6, "builder: one zip with the report and the six .cof files (" + names.length + " entries)");
    check(!zb.includes(Buffer.from(KEY)) && !zb.includes(Buffer.from(KEY.slice(0, 16))), "builder: the key is nowhere in the zip");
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
    await p.goto(BASE + "player/?bench"); await p.waitForSelector("#bench");
    check(await p.evaluate(() => { const b = document.getElementById("bench"), r = b.getBoundingClientRect(); return getComputedStyle(b).position === "sticky" && r.top < 200 && r.width > 600 && /votre clé et votre crédit/.test(b.textContent); }), "player: the panel in the page flow at the top, full width, with what it costs");
    await p.click("#bench [data-brun]"); await p.waitForTimeout(150);
    const m0 = await p.textContent("#bench [data-bmsg]");
    check(/essai à blanc/.test(m0), "player: refused with « Démo » unless « essai à blanc » is ticked");
    await p.check("#bench [data-bdry]"); await p.click("#bench [data-brun]");
    await p.waitForFunction(() => window.__bench && !window.__bench.busy && window.__bench.done, null, { timeout: 300000, polling: 500 });
    const B = await p.evaluate(() => ({ turns: window.__bench.turns, steps: window.__bench.steps, files: window.__bench.files.map(f => f.name) }));
    check(B.turns.length === 4 && B.turns.every(t => !t.error && t.chars > 0 && t.ms >= 0 && t.ctx), "player: four turns, each with its duration, answer length and context counts (" + B.turns.map(t => t.chars).join(", ") + ")");
    check(B.steps.length === 3 && B.steps.every(s => s.ok), "player: « Intégrer en souvenir » and the two exports done (" + B.steps.map(s => s.id + ":" + (s.ok ? "ok" : s.error)).join(", ") + ")");
    const rep = await p.evaluate(() => window.__bench.report());
    check(/^COF player · tools 1\.2\.3/.test(rep) && /provider: mock/.test(rep) && /turn 4/.test(rep) && /---- technical log ----/.test(rep) && !rep.includes(KEY) && !rep.includes(KEY.slice(0, 16)), "player: the report (page version, provider, four turns, the technical log), never the key");
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#bench [data-bdl]")]);
    const zb = fs.readFileSync(await dl.path()); const names = zipNames(zb);
    check(names.includes("bench-report.txt") && names.length >= 3 && !zb.includes(Buffer.from(KEY.slice(0, 16))), "player: one zip with the report and the files (" + names.filter(n => !n.includes("/") && n !== "mimetype" && !/\.(json|md|png)$/.test(n) || /bench|lived|transcript|jsonl/.test(n)).join(", ") + "), never the key");
    await ctx.close();
  }
  check(!errors.length, "no page error" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close();
  console.log(ok ? "bench: ALL OK" : "bench: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
