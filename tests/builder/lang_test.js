#!/usr/bin/env node
/* J14 (lot 1 of 1.2.4, reported by the first user): the builder's interface language follows the rule of the player and the
   explorer — the choice stored in this browser (localStorage `cof-lang`), else the browser's language (its first two letters)
   when it is one of the six, else English. A choice made with the language list (header or welcome window) or with ?lang=xx is
   stored and wins over the browser's language at the next visits; ?lang=xx wins over everything for its visit. simple/ (a
   redirect to builder/?simple) follows the same rule. The home pages and the READMEs link to builder/ (and player/) in their
   own language. Usage: node tests/builder/lang_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });
// the title of the header's language list, in each language (builder/i18n_src.py)
const LIST_TITLE = { fr: "Langue de l'interface", en: "Interface language", de: "Sprache der Oberfläche", es: "Idioma de la interfaz", ja: "表示言語", zh: "界面语言" };

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const ctxOf = async locale => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort()); return ctx; };
  const visit = async (ctx, suffix) => { const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {})); await p.goto(BASE + suffix); await p.waitForFunction(() => typeof LANG === "string" && document.getElementById("langSel")?.options.length === 6, null, { timeout: 15000 }); await p.waitForTimeout(300); return p; };
  const state = p => p.evaluate(() => ({ lang: LANG, html: document.documentElement.lang, sel: document.getElementById("langSel").value, title: document.getElementById("langSel").title, stored: (() => { try { return localStorage.getItem("cof-lang"); } catch (e) { return "?"; } })() }));
  const shows = (s, l) => s.lang === l && s.html === l && s.sel === l && s.title === LIST_TITLE[l];

  // a first visit follows the browser's language
  for (const [locale, want, what] of [["en-US", "en", "an en-US browser"], ["fr-FR", "fr", "a fr-FR browser"], ["de-DE", "de", "a de-DE browser"], ["ja-JP", "ja", "a ja-JP browser"], ["zh-CN", "zh", "a zh-CN browser"], ["es-MX", "es", "an es-MX browser"],
    ["pt-BR", "en", "a pt-BR browser (not one of the six): the fallback, English"], ["it-IT", "en", "an it-IT browser: English"]]) {
    const ctx = await ctxOf(locale); const p = await visit(ctx, "builder/"); const s = await state(p);
    check(shows(s, want) && s.stored === null, `first visit, ${what}: the builder in « ${want} » (${JSON.stringify(s)}), nothing stored`);
    await ctx.close();
  }
  // the welcome window speaks the same language (it is what a first visitor sees)
  { const ctx = await ctxOf("en-US"); const p = await visit(ctx, "builder/");
    const w = await p.evaluate(() => { const o = document.getElementById("welcome"); return o && getComputedStyle(o).display !== "none" ? o.textContent : ""; });
    check(/Welcome to the COF builder/.test(w) && !/Bienvenue dans le builder COF/.test(w), "an en-US browser: the welcome window is in English");
    await ctx.close(); }
  // ?lang=de, then a visit without parameter stays German (stored); the browser is English
  { const ctx = await ctxOf("en-US"); let p = await visit(ctx, "builder/?lang=de"); let s = await state(p);
    check(shows(s, "de") && s.stored === "de", "?lang=de in an en-US browser: German, and the choice is stored (" + s.stored + ")");
    await p.close(); p = await visit(ctx, "builder/"); s = await state(p);
    check(shows(s, "de"), "the next visit without parameter stays German (" + s.lang + ")");
    // ?lang=xx wins over the stored choice for that visit
    await p.close(); p = await visit(ctx, "builder/?lang=ja"); s = await state(p);
    check(shows(s, "ja"), "?lang=ja over a stored « de »: Japanese for that visit");
    // an unknown ?lang changes nothing
    await p.close(); p = await visit(ctx, "builder/?lang=xx"); s = await state(p);
    check(shows(s, "ja") && s.stored === "ja", "?lang=xx (unknown): the stored choice is kept (" + s.lang + ")");
    await ctx.close(); }
  // the header's language list: the choice survives a reload, and wins over the browser's language
  { const ctx = await ctxOf("fr-FR"); const p = await visit(ctx, "builder/?nowelcome");
    await p.selectOption("#langSel", "es"); await p.waitForTimeout(200); let s = await state(p);
    check(shows(s, "es") && s.stored === "es", "the language list → Español: Spanish at once, stored");
    await p.reload(); await p.waitForFunction(() => typeof LANG === "string", null, { timeout: 15000 }); await p.waitForTimeout(300); s = await state(p);
    check(shows(s, "es"), "after a reload, in a fr-FR browser: still Spanish (" + s.lang + ")");
    await ctx.close(); }
  // the welcome window's language list does the same
  { const ctx = await ctxOf("en-US"); const p = await visit(ctx, "builder/?welcome");
    const has = await p.$("#welcome [data-wlang]");
    if (has) { await p.selectOption("#welcome [data-wlang]", "zh"); await p.waitForTimeout(200); await p.reload(); await p.waitForFunction(() => typeof LANG === "string", null, { timeout: 15000 }); await p.waitForTimeout(300); const s = await state(p);
      check(shows(s, "zh"), "the welcome window's language list → 中文: kept after a reload (" + s.lang + ")"); }
    else check(false, "the welcome window has a language list");
    await ctx.close(); }
  // the player shares the stored choice (same key)
  { const ctx = await ctxOf("en-US"); const p = await visit(ctx, "builder/?lang=de"); await p.close();
    const q = await ctx.newPage(); q.on("pageerror", e => errors.push("player: " + e.message)); await q.goto(BASE + "player/"); await q.waitForTimeout(600);
    check(await q.evaluate(() => document.documentElement.lang) === "de", "the player opened next in the same browser is German too (the shared `cof-lang`)");
    await ctx.close(); }
  // simple/ follows the same rule (it forwards to builder/?simple, carrying ?lang)
  { const ctx = await ctxOf("en-US"); let p = await visit(ctx, "simple/"); let s = await state(p);
    check(shows(s, "en") && /simple/.test(p.url()), "simple/ in an en-US browser: the builder's Mode simple in English (" + s.lang + ")");
    check((await p.textContent("#btnMode")).trim() === "Switch to advanced mode", "simple/: the header button in English");
    await ctx.close(); }
  { const ctx = await ctxOf("en-US"); const p = await visit(ctx, "simple/?lang=fr"); const s = await state(p);
    check(shows(s, "fr") && s.stored === "fr", "simple/?lang=fr: French, stored");
    await ctx.close(); }

  // the home pages link to the builder and the player in their own language; the English page lets the browser decide
  const pages = { en: "index.html", fr: "index.fr.html", de: "index.de.html", es: "index.es.html", ja: "index.ja.html", zh: "index.zh.html" };
  for (const [l, f] of Object.entries(pages)) {
    const h = fs.readFileSync(path.join(ROOT, f), "utf8"); const hrefs = [...h.matchAll(/href="([^"]*)"/g)].map(m => m[1]);
    const tools = hrefs.filter(x => /^(builder|player)\/(\?|#|$)/.test(x)); const want = l === "en" ? null : "lang=" + l;
    check(tools.length >= 3 && tools.every(x => want ? x.includes("?" + want) : !/lang=/.test(x)), `${f}: ${tools.length} links to builder/ and player/ ${want ? "carry ?" + want : "carry no language (the browser's)"} (${[...new Set(tools)].join(", ")})`);
  }
  // the READMEs likewise (links to the public site's builder/ and player/)
  for (const l of ["fr", "de", "es", "ja", "zh", "en"]) {
    const f = l === "en" ? "README.md" : `README.${l}.md`; const md = fs.readFileSync(path.join(ROOT, f), "utf8");
    const links = [...md.matchAll(/yannsouetre\.github\.io\/cof\/(builder|player)\/([^\s)>\]"]*)/g)].map(m => m[0]);
    const want = l === "en" ? null : "lang=" + l;
    check(links.length >= 2 && links.every(x => want ? x.includes(want) : !/lang=/.test(x)), `${f}: ${links.length} links to the builder and the player ${want ? "carry " + want : "carry no language"}`);
  }

  // the theme button follows every change of language (merge of the rights audit, 2.f): « ☀️ Light » stayed on a page opened in English and
  // changed to French by code (setLang), and on the welcome screen's own theme button, which copies the header's word
  { const THEME = { fr: ["☀️ Clair", "🌙 Sombre"], de: ["☀️ Hell", "🌙 Dunkel"], es: ["☀️ Claro", "🌙 Oscuro"], ja: ["☀️ ライト", "🌙 ダーク"], zh: ["☀️ 浅色", "🌙 深色"], en: ["☀️ Light", "🌙 Dark"] };
    for (const cs of ["dark", "light"]) for (const l of ["fr", "de", "es", "ja", "zh"]) {
      const ctx = await browser.newContext({ locale: "en-US", colorScheme: cs }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort()); const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message));
      await p.goto(BASE + "builder/"); await p.waitForTimeout(700);
      const viaWelcome = await p.evaluate(l => { const s = document.querySelector("[data-wlang]"); if (!s) return null; s.value = l; s.dispatchEvent(new Event("change")); return [document.getElementById("btnTheme").textContent, document.querySelector("[data-wtheme]").textContent]; }, l);
      const viaCode = await p.evaluate(l => { setLang("en"); setLang(l); return document.getElementById("btnTheme").textContent; }, l);
      const w = THEME[l][cs === "dark" ? 0 : 1];
      check(viaWelcome && viaWelcome[0] === w && viaWelcome[1].replace(/\s+/g, " ").trim() === w && viaCode === w, `theme button, ${cs}, opened in English then ${l}: « ${w} » in the header and on the welcome screen, and after setLang — ${JSON.stringify([viaWelcome, viaCode])}`);
      await ctx.close();
    } }

  check(errors.length === 0, "no page error" + (errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
