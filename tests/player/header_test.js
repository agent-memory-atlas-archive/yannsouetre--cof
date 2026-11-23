#!/usr/bin/env node
/* Player — the header on one row at 1400 px in the six languages (lot 1, integration). Since the icons (E34) and « 🏠 Home » (E25)
   the French and German headers wrapped onto two rows at 1400 px. On a computer the gaps and paddings are tighter, the provider line is
   capped at 180 px (its full text in its tooltip) and the character's line shrinks first; every word stays. Checked with Clara Mercier
   and the Demo provider, and with a long provider line (OpenRouter and a long model name): every visible item of the header sits on one
   row, no horizontal scroll, every button keeps its word. At 390 px (phone) the header is unchanged: icons only, the words kept as
   accessible names. The licence / origin mark is never cut: the summary shrinks first; on a phone the mark has its own line under the
   name (merge of the rights audit into lot 1, 2.d). Usage: node tests/player/header_test.js [repo-root]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const HOME = { fr: "Accueil", en: "Home", de: "Start", es: "Inicio", ja: "ホーム", zh: "首页" };

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const open = async (l, width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: "dark", locale: "en-US" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
    await p.goto(BASE + "player/?lang=" + l); await p.waitForTimeout(400);
    await p.click("#landExample"); await p.waitForSelector("#dlgSetup.on", { timeout: 15000 }); await p.click("#btnSuDemo"); await p.waitForTimeout(1000);
    return { ctx, p };
  };
  const layout = p => p.evaluate(() => {
    const h = document.querySelector("header.bar-top");
    const items = [...h.querySelectorAll(":scope > .who, :scope > .pre, .tools > *")].filter(e => !e.hidden && e.offsetParent !== null && getComputedStyle(e).display !== "none");
    const r = items.map(e => e.getBoundingClientRect());
    const btn = [...h.querySelectorAll(".tools .btn")].filter(e => !e.hidden && e.offsetParent !== null);
    return { oneRow: Math.max(...r.map(x => x.top)) < Math.min(...r.map(x => x.bottom)), n: items.length, height: Math.round(h.getBoundingClientRect().height),
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      words: btn.map(b => { const l = b.querySelector(".lbl"); return l ? { t: l.textContent.trim(), shown: l.getBoundingClientRect().width > 4 } : { t: b.textContent.trim(), shown: true }; }),
      mstate: (() => { const m = document.getElementById("modelState"); return { w: Math.round(m.getBoundingClientRect().width), title: m.title, text: m.textContent }; })() };
  });

  for (const l of ["fr", "en", "de", "es", "ja", "zh"]) {
    const { ctx, p } = await open(l, 1400, 900); const s = await layout(p);
    check(s.oneRow && s.n >= 8 && s.sw <= s.cw, `1400 px, ${l}: the header on one row (${s.n} items, ${s.height} px high), no horizontal scroll`);
    check(s.words.length >= 4 && s.words.every(w => w.t && w.shown) && s.words.some(w => w.t === HOME[l]), `1400 px, ${l}: every button keeps its word (${s.words.map(w => w.t).join(" · ")})`);
    // a long provider line: capped, the full text in the tooltip, still one row
    await p.evaluate(() => { COFAI.settings.save({ provider: "openrouter", model: "anthropic/claude-sonnet-4.5-20250929", key: "sk-or-test-0000000000000000" }); renderInputHint(); });
    await p.waitForTimeout(200); const t = await layout(p);
    check(t.oneRow && t.mstate.w <= 182 && t.mstate.title.includes(t.mstate.text) && /claude-sonnet-4\.5-20250929/.test(t.mstate.title), `1400 px, ${l}: a long provider line (« ${t.mstate.text.slice(0, 40)}… ») is capped at ${t.mstate.w} px, its full text in the tooltip, the header still on one row`);
    await ctx.close();
  }
  // the phone keeps its header: icons only, the words as accessible names (visually hidden), no horizontal scroll
  for (const l of ["fr", "de"]) {
    const { ctx, p } = await open(l, 390, 844); const s = await layout(p);
    check(s.sw <= s.cw && s.words.length >= 4 && s.words.every(w => w.t && !w.shown), `390 px, ${l}: icons only, every word kept as the accessible name, no horizontal scroll (${s.height} px high)`);
    await ctx.close();
  }
  // merge of the rights audit into lot 1 (2.d): the licence / origin mark is never cut — the summary shrinks first (ellipsis); on a phone the
  // mark stays, on its own line under the name. A copy of example 10 with a long summary, as a licensed character and as « non original — œuvre non précisée »
  { const { spawnSync } = require("child_process"), os = require("os");
    const W = fs.mkdtempSync(path.join(os.tmpdir(), "cof-hdrmark-"));
    const mk = (name, ip) => { const d = path.join(W, name); fs.cpSync(path.join(ROOT, "spec", "examples", "10-clara-mercier"), d, { recursive: true }); const mp = path.join(d, "manifest.json"); const m = JSON.parse(fs.readFileSync(mp, "utf8"));
      m.tags = m.tags || {}; m.tags.ip = ip; m.rights.permissions.avatarPermission = "everyone";   /* played: the header as in a conversation */ const longS = "Graphiste indépendante qui vit entre deux villes, passionnée de typographie ancienne, de randonnée en montagne et de cuisine du marché, toujours un carnet à la main";
      for (const I of Object.values(m.identities || {})) I.summary = longS; m.summary = longS; fs.writeFileSync(mp, JSON.stringify(m, null, 1));
      const out = path.join(W, name + ".cof"); const r = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "pack", d, "-o", out, "--force"], { encoding: "utf8", cwd: path.join(ROOT, "cli") }); if (r.status !== 0) throw new Error(r.stderr); return out; };
    const files = { licensed: [mk("lic", { original: false, franchise: "Les Chroniques d'une saga au titre long", based_on: null }), /^personnage sous licence : Les Chroniques d'une saga au titre long$/], unnamed: [mk("unn", { original: false, franchise: null, based_on: null }), /^non original — œuvre non précisée$/] };
    const measure = p => p.evaluate(() => { const sub = document.getElementById("charSub"), mk = sub.querySelector(".cs-mark"), sm = sub.querySelector(".cs-sum"); const vis = e => !!e && e.offsetParent !== null && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0;
      const r = mk && mk.getBoundingClientRect(), sr = sub.getBoundingClientRect(), nr = document.getElementById("charName").getBoundingClientRect();
      return { text: sub.textContent, mark: mk ? mk.textContent : "", markVis: vis(mk), markWhole: !!mk && mk.scrollWidth <= Math.ceil(mk.getBoundingClientRect().width) + 1 && r.right <= Math.ceil(sr.right) + 1 && r.right <= document.documentElement.clientWidth,
        sumVis: vis(sm), sumCut: !!sm && sm.scrollWidth > sm.clientWidth + 1, under: !!r && r.top >= nr.bottom - 2, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
    for (const [k, [f, re]] of Object.entries(files)) for (const [w, h] of [[1400, 900], [390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "dark", locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
      const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
      await p.goto(BASE + "player/?lang=fr"); await p.waitForTimeout(400); await p.setInputFiles("#fileOpen", f);
      await p.waitForFunction(() => window.__player && window.__player.P.cof, null, { timeout: 60000 }); await p.waitForTimeout(500);
      if (await p.$("#dlgSetup.on")) { await p.click("#btnSuDemo"); await p.waitForTimeout(700); }
      const s = await measure(p);
      if (process.env.HDR_DEBUG) { console.log(JSON.stringify(s)); await p.screenshot({ path: path.join(process.env.HDR_DEBUG, `hdr-${k}-${w}.png`) }); }
      if (w === 1400) check(re.test(s.mark.replace(/^ · /, "")) && s.markVis && s.markWhole && s.sumCut && s.sw <= s.cw, `licence mark, ${k}, 1400 px: « ${s.mark} » whole and visible (wrapped if it must), the summary cut first (ellipsis), no horizontal scroll`);
      else check(re.test(s.mark) && s.markVis && s.markWhole && s.under && !s.sumVis && s.sw <= s.cw, `licence mark, ${k}, 390 px: « ${s.mark} » visible, whole, on its own line under the name; the summary hidden as before; no horizontal scroll`);
      check(s.text.startsWith(s.mark) && s.text.includes("Graphiste indépendante"), `licence mark, ${k}, ${w} px: the line's text unchanged (mark · summary · age), for the tooltip and the readers`);
      await ctx.close();
    }
    /* addendum to review 6 (a): the origin mark « personnage fictif » is never cut either — a fictional, original character with a long
       summary: at 1400 px the summary shrinks first; at 390 px the line stays hidden as before (or, shown, whole) */
    { const f = mk("fic", { original: true, franchise: null, based_on: null });
      for (const [w, h] of [[1400, 900], [390, 844]]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "dark", locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
        const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
        await p.goto(BASE + "player/?lang=fr"); await p.waitForTimeout(400); await p.setInputFiles("#fileOpen", f);
        await p.waitForFunction(() => window.__player && window.__player.P.cof, null, { timeout: 60000 }); await p.waitForTimeout(500);
        if (await p.$("#dlgSetup.on")) { await p.click("#btnSuDemo"); await p.waitForTimeout(700); }
        const s = await p.evaluate(() => { const sub = document.getElementById("charSub"), o = sub.querySelector(".cs-orig"), sm = sub.querySelector(".cs-sum"); const vis = e => !!e && e.offsetParent !== null && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0;
          const r = o && o.getBoundingClientRect(), sr = sub.getBoundingClientRect();
          return { orig: o ? o.textContent : "", vis: vis(o), whole: !!o && o.scrollWidth <= Math.ceil(r.width) + 1 && r.right <= Math.ceil(sr.right) + 1, sumCut: !!sm && sm.scrollWidth > sm.clientWidth + 1, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
        if (process.env.HDR_DEBUG) await p.screenshot({ path: path.join(process.env.HDR_DEBUG, `hdr-fictif-${w}.png`) });
        if (w === 1400) check(s.orig.replace(/^ · /, "") === "personnage fictif" && s.vis && s.whole && s.sumCut && s.sw <= s.cw, `origin mark, 1400 px: « personnage fictif » whole, the summary cut first ` + JSON.stringify(s));
        else check((!s.vis || s.whole) && s.sw <= s.cw, `origin mark, 390 px: never cut (hidden with the line, as before, or whole) ` + JSON.stringify(s));
        await ctx.close(); } }
    fs.rmSync(W, { recursive: true, force: true }); }
  check(errors.length === 0, "no page error" + (errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
