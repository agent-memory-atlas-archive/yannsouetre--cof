#!/usr/bin/env node
/* Player — the header on one row at 1400 px in the six languages (lot 1, integration). Since the icons (E34) and « 🏠 Home » (E25)
   the French and German headers wrapped onto two rows at 1400 px. On a computer the gaps and paddings are tighter, the provider line is
   capped at 180 px (its full text in its tooltip) and the character's line shrinks first; every word stays. Checked with Clara Mercier
   and the Demo provider, and with a long provider line (OpenRouter and a long model name): every visible item of the header sits on one
   row, no horizontal scroll, every button keeps its word. At 390 px (phone) the header is unchanged: icons only, the words kept as
   accessible names. Usage: node tests/player/header_test.js [repo-root]. Exit code 1 on any failure. */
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
  check(errors.length === 0, "no page error" + (errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
