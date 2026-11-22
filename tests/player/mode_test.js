#!/usr/bin/env node
/* Player — the dialogue's mode chosen under the input (E35; lot 1, the owner's review of 22 Nov.: with the column folded by default, « where
   did the choice go? »). A two-position control « Transparent | Immersive » in the row of buttons under the input; « Custom » is no position
   (neither pressed when the settings match neither mode, and the hint says so); a « ? » opens the explanation in a line under the buttons
   (readable on a phone). It sets the mode exactly as ⚙ Settings does (the mode governs the memory pictures only); the selector of the opened
   column is gone; ⚙'s stays, in sync. Checked: the control changes the mode and the memory pictures, survives a reload, follows and drives ⚙,
   never touches the fold; the six languages; 390 px.
   Usage: node tests/player/mode_test.js [repo-root]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });
const WORDS = { en: ["Transparent", "Immersive"], fr: ["Transparent", "Immersif"], de: ["Transparent", "Immersiv"], es: ["Transparente", "Inmersivo"], zh: ["透明", "沉浸"], ja: ["透明", "没入"] };

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async (lang = "en", vp = { width: 1400, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: vp, locale: "en-US" }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {})); p.ctx = ctx; p.lang = lang; return p; };
  const open = async p => { await p.goto(BASE + "player/?lang=" + p.lang); await p.waitForTimeout(300); await p.click("#landExample"); await p.waitForSelector("#dlgSetup.on", { timeout: 15000 }).catch(() => {}); if (await p.isVisible("#btnSuDemo")) await p.click("#btnSuDemo"); await p.waitForTimeout(600); };
  const st = p => p.evaluate(() => ({ mode: window.__player.currentMode(), mm: window.__player.P.ps.memMedia, pressed: [...document.querySelectorAll("#modeSeg [data-mode]")].filter(b => b.getAttribute("aria-checked") === "true").map(b => b.dataset.mode).join(","),
    set: document.querySelector("#setMode").value, folded: document.querySelector("#main").classList.contains("folded"), hint: document.querySelector("#modeHintLine").hidden ? "" : document.querySelector("#modeHintLine").textContent,
    under: !!document.querySelector("#inputBar .acts #modeSeg"), side: !!document.querySelector("#side select, #side #selMode, #side .modebar"), imm: document.body.classList.contains("immersive") }));

  const p = await newPage(); await open(p);
  let s = await st(p);
  check(s.under && !s.side && s.mode === "transparent" && s.pressed === "transparent" && s.set === "transparent" && s.folded && s.hint === "", "under the input, « Transparent » pressed by default; no selector left in the column; ⚙ says the same; the column folded " + JSON.stringify(s));
  await p.click("#modeSeg [data-mode=immersive]"); s = await st(p);
  check(s.mode === "immersive" && s.pressed === "immersive" && s.set === "immersive" && s.mm === "off" && s.imm && s.folded && /does not read images/.test(s.hint), "« Immersive »: the mode, ⚙ in sync, the memory pictures inner (off with the Demo, which reads no images — said under the buttons), the fold untouched " + JSON.stringify(s));
  await p.click("#sideHandle"); await p.click("#modeSeg [data-mode=transparent]"); s = await st(p);
  check(s.mode === "transparent" && s.mm === "shown" && !s.imm && !s.folded && s.pressed === "transparent", "panel open, « Transparent »: pictures shown again, the panel stays open " + JSON.stringify(s));
  await p.click("#btnFold"); await p.click("#modeSeg [data-mode=immersive]"); await p.reload(); await p.waitForTimeout(300); await open(p); s = await st(p);
  check(s.mode === "immersive" && s.pressed === "immersive" && s.folded, "the choice survives a reload " + JSON.stringify(s));
  // ⚙ Settings drives the control
  await p.click("#btnSettings"); await p.selectOption("#setMode", "transparent"); s = await st(p);
  check(s.pressed === "transparent" && s.mode === "transparent", "⚙ Settings → Transparent: the control follows " + JSON.stringify(s));
  await p.selectOption("#setMemMedia", "inner"); s = await st(p);
  check(s.mode === "custom" && s.pressed === "" && s.set === "custom" && /Custom: your settings match neither mode/.test(s.hint), "one setting changed alone (« Custom »): neither position pressed, the hint says so " + JSON.stringify(s));
  await p.keyboard.press("Escape"); await p.click("#modeSeg [data-mode=transparent]"); s = await st(p);
  check(s.mode === "transparent" && s.pressed === "transparent" && s.hint === "", "a click on « Transparent » leaves « Custom » " + JSON.stringify(s));
  // the explanation, by the « ? »
  await p.click("#modeInfo"); s = await st(p);
  check(/Transparent: memories in pictures shown to you/.test(s.hint) && (await p.getAttribute("#modeInfo", "aria-expanded")) === "true" && (await p.getAttribute("#modeInfo", "aria-label")) === "What the two modes do", "« ? » opens the explanation in a line under the buttons (its accessible name: « What the two modes do ») ");
  await p.click("#modeInfo"); check((await st(p)).hint === "", "a second click closes it");
  check(await p.evaluate(() => document.querySelector("#modeSeg").getAttribute("role") === "radiogroup" && !!document.querySelector("#modeSegLbl").textContent), "a radio group with its label (« Mode »)");
  await p.ctx.close();

  // the six languages, and the phone
  for (const [l, w] of Object.entries(WORDS)) {
    const q = await newPage(l); await open(q);
    const got = await q.$$eval("#modeSeg [data-mode]", bs => bs.map(b => b.textContent.trim()));
    check(JSON.stringify(got) === JSON.stringify(w), `${l}: « ${got.join(" | ")} »`); await q.ctx.close();
  }
  { const q = await newPage("fr", { width: 390, height: 844 }); await open(q);
    await q.click("#modeSeg [data-mode=immersive]"); await q.click("#modeInfo"); const r = await q.evaluate(() => { const h = document.querySelector("#modeHintLine").getBoundingClientRect(), g = document.querySelector("#modeSeg").getBoundingClientRect();
      return { mode: window.__player.currentMode(), seg: g.width > 0 && g.right <= innerWidth + 1, hint: h.width > 0 && h.right <= innerWidth + 1, sw: document.documentElement.scrollWidth <= innerWidth }; });
    check(r.mode === "immersive" && r.seg && r.hint && r.sw, "390 px: the control and its explanation on screen, no horizontal scroll " + JSON.stringify(r)); await q.ctx.close(); }

  check(errors.length === 0, "no page error" + (errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close(); server.close(); console.log(ok ? "ALL OK" : "SOME CHECKS FAILED"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
