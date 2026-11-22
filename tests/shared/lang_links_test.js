#!/usr/bin/env node
/* J14 across the tools (lot 1, integration): the language a visitor reads in is kept when going from one page to another, in a
   real browser, for each of the six languages. The browser is English (en-US) except for the English home page, so that a page
   that dropped the language would show up in English — for the English page the browser is German, and the tools follow the
   browser (the English home page is the default landing page: its links carry no language on purpose).
   - home page → builder and home page → player: a click on the page's own links opens them in its language;
   - builder (opened from the home page) → « Ouvrir dans le player »: the player tab is in the same language (the shared `cof-lang`);
   - player (opened from the home page with ?lang=xx, a choice for that visit only) → the footer's Builder and Explorer links:
     the builder and the explorer open in the same language;
   - a choice made in the builder's language list (German) gives German in the player opened next (a deliberate behaviour);
   - the explorer and the import page with a ?lang= they get: no page error, the page renders (the import page ignores it).
   Usage: node tests/shared/lang_links_test.js [repo-root] [work-dir]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), { spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const WORK = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(require("os").tmpdir(), "cof-langlinks-")));
const OWN_WORK = !process.argv[3];
process.on("exit", () => { if (OWN_WORK) try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) { } });
fs.mkdirSync(WORK, { recursive: true });
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0].split("#")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f).toLowerCase()] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
// a small valid character for « Ouvrir dans le player » (a COPY of example 01, packed in the work dir)
const src = path.join(WORK, "ex01"); fs.cpSync(path.join(ROOT, "spec", "examples", "01-clara-text-only"), src, { recursive: true });
const COF = path.join(WORK, "ex01.cof");
{ const r = spawnSync(process.env.PYTHON || "python3", ["-m", "cof_cli.cli", "pack", src, "-o", COF], { encoding: "utf8", cwd: path.join(ROOT, "cli") }); if (r.status !== 0) { console.log("FAIL cof pack: " + r.stdout + r.stderr); process.exit(1); } }
const HOME = { en: "index.html", fr: "index.fr.html", de: "index.de.html", es: "index.es.html", ja: "index.ja.html", zh: "index.zh.html" };

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const ctxOf = async locale => { const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    ctx.on("page", p => { p.on("pageerror", e => errors.push(p.url().replace(BASE, "") + ": " + e.message)); p.on("dialog", d => d.accept().catch(() => {})); }); return ctx; };
  const langOf = p => p.evaluate(() => ({ html: document.documentElement.lang, lang: typeof LANG === "string" ? LANG : null }));
  const settle = async p => { await p.waitForLoadState("load"); await p.waitForFunction(() => typeof LANG === "string" && document.documentElement.lang, null, { timeout: 20000 }); await p.waitForTimeout(300); };
  // click the first link of the home page whose href starts with `tool/`; the link may open in the same tab or a new one
  const follow = async (ctx, p, sel) => { const n = await p.$$eval(sel, as => as.length); if (!n) return null; const target = await p.$eval(sel, a => a.target);
    if (target === "_blank") { const np = ctx.waitForEvent("page"); await p.click(sel); const q = await np; await settle(q); return q; }
    await Promise.all([p.waitForNavigation(), p.click(sel)]); await settle(p); return p; };

  for (const [l, file] of Object.entries(HOME)) {
    const locale = l === "en" ? "de-DE" : "en-US", want = l === "en" ? "de" : l;   // English page: no ?lang, the browser (German) decides
    for (const tool of ["builder", "player"]) {
      const ctx = await ctxOf(locale); const p = await ctx.newPage(); await p.goto(BASE + file);
      const sel = `a[href^="${tool}/"]:visible`; const href = await p.getAttribute(sel, "href").catch(() => null);
      const q = await follow(ctx, p, sel); const s = q ? await langOf(q) : {};
      check(!!q && s.html === want && s.lang === want, `${file} → ${tool} (« ${href} », browser ${locale}): the ${tool} in « ${want} » (${JSON.stringify(s)})`);
      await ctx.close();
    }
    // builder opened from the home page → « Ouvrir dans le player »
    { const ctx = await ctxOf(locale); const p = await ctx.newPage(); await p.goto(BASE + file);
      const b = await follow(ctx, p, `a[href^="builder/"]:visible`);
      await b.goto(b.url().replace(/[?#].*$/, "") + "?nowelcome"); await settle(b);   // the same tab, the stored choice (or the browser) decides again
      await b.setInputFiles("#fileOpen", COF); await b.waitForFunction(() => S.loadedManifest, null, { timeout: 60000 }); await b.waitForTimeout(600);
      await b.evaluate(() => go("build")); const popP = ctx.waitForEvent("page");
      await b.click("#btnToPlayer"); await b.waitForSelector("#dlg.on .dbtns .primary", { timeout: 15000 }); await b.click("#dlg.on .dbtns .primary");
      const pop = await popP; await settle(pop); await pop.waitForFunction(() => window.__player && window.__player.P && window.__player.P.cof, null, { timeout: 30000 }).catch(() => {});
      const s = await langOf(pop), bl = await langOf(b);
      check(bl.lang === want && s.html === want && s.lang === want, `${file} → builder (« ${bl.lang} ») → « Ouvrir dans le player »: the player in « ${want} » (${JSON.stringify(s)})`);
      await ctx.close(); }
    // player opened from the home page → its footer's Builder and Explorer links
    for (const [k, page] of [["builderLink", "builder"], ["explorerLink", "explorer"]]) {
      const ctx = await ctxOf(locale); const p = await ctx.newPage(); await p.goto(BASE + file);
      const pl = await follow(ctx, p, `a[href^="player/"]:visible`);
      const href = await pl.getAttribute(`footer a[data-t=${k}]`, "href");
      const q = await follow(ctx, pl, `footer a[data-t=${k}]`); const s = q ? await langOf(q) : {};
      check(!!q && s.html === want && s.lang === want, `${file} → player → footer « ${page} » (« ${href} »): the ${page} in « ${want} » (${JSON.stringify(s)})`);
      await ctx.close();
    }
  }

  // German chosen in the builder's language list → the player opened next is German (deliberate: one language for the tools)
  { const ctx = await ctxOf("en-US"); const p = await ctx.newPage(); await p.goto(BASE + "builder/?nowelcome"); await settle(p);
    await p.selectOption("#langSel", "de"); await p.waitForTimeout(200); const q = await ctx.newPage(); await q.goto(BASE + "player/"); await settle(q);
    const s = await langOf(q); check(s.lang === "de" && s.html === "de", "German chosen in the builder (an en-US browser) → the player opened next is German (" + JSON.stringify(s) + ")");
    await ctx.close(); }

  // the explorer (and its Character.AI version) and the import page with ?lang=
  for (const [u, what] of [["viewer/?lang=de", "the explorer"], ["viewer/character-ai/?lang=ja", "the explorer for Character.AI"], ["import/?lang=de", "the import page"]]) {
    const ctx = await ctxOf("en-US"); const p = await ctx.newPage(); const before = errors.length;
    const r = await p.goto(BASE + u); await p.waitForLoadState("load"); await p.waitForTimeout(800);
    const h = await p.evaluate(() => ({ lang: document.documentElement.lang, title: document.title, h1: (document.querySelector("h1") || {}).textContent || "" }));
    check(r.ok() && errors.length === before && h.title && h.h1, `${what} « ${u} »: renders, no page error (${JSON.stringify(h).slice(0, 140)})`);
    if (/^viewer/.test(u)) check(h.lang === u.slice(-2), `${what} « ${u} »: in « ${u.slice(-2)} » for that visit`);
    await ctx.close(); }

  check(errors.length === 0, "no page error" + (errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
