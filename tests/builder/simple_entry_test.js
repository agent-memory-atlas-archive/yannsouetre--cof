#!/usr/bin/env node
/* L2 — direct entry to Mode simple: builder/?simple (alias ?mode=simple) opens straight on a NEW character in Manuel + Mode simple,
   no welcome screen whatever « Ne plus afficher » says; ?simple&lang=… works; the header switch to Mode avancé keeps every field
   (filled in simple → seen in the advanced steps → back in simple); 🏠 still returns to the welcome screen; simple/index.html sends
   to ../builder/?simple carrying the query and the hash (meta refresh + location.replace, a plain link, rel=canonical, no copy of
   the builder). Usage: node tests/builder/simple_entry_test.js [repo-root]. Exit code 1 on any failure. */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
let ok = true;
const check = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); ok = ok && !!cond; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); const b = fs.readFileSync(f); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(); const errors = [];
  const open = async (suffix, seed) => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
    await ctx.addInitScript(o => { try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("cof-lang", "fr"); if (o.never) localStorage.setItem("cof-welcome", "off"); if (o.mode) localStorage.setItem("cof-mode", o.mode); } } catch (e) { } }, seed || {});
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {})); p.ctx = ctx;
    await p.goto(BASE + suffix); await p.waitForTimeout(500); return p;
  };
  const state = p => p.evaluate(() => ({ welcome: welcomeIsOn(), mode: MODE, easy: getComputedStyle(document.getElementById("easy")).display !== "none", name: document.getElementById("e_name").value, lang: LANG, dirty: welcomeDirty(), focus: document.activeElement && document.activeElement.id }));

  for (const [suffix, seed, what] of [["builder/?simple", {}, "?simple (welcome would show)"], ["builder/?simple", { never: true, mode: "advanced" }, "?simple with « Ne plus afficher » and Mode avancé stored"], ["builder/?mode=simple", { mode: "advanced" }, "?mode=simple"]]) {
    const p = await open(suffix, seed); const s = await state(p);
    check(!s.welcome && s.mode === "easy" && s.easy && s.name === "" && !s.dirty, what + ": no welcome screen, a new character in Mode simple");
    await p.ctx.close();
  }
  { const p = await open("builder/?simple&lang=en"); const s = await state(p);
    check(!s.welcome && s.mode === "easy" && s.lang === "en" && /Advanced mode|Simple mode/.test(await p.textContent("#btnMode")), "?simple&lang=en: Mode simple, the interface in English (" + (await p.textContent("#btnMode")).trim() + ")");
    await p.ctx.close(); }
  { const p = await open("builder/?nowelcome", { mode: "advanced" }); const s = await state(p);
    check(s.mode === "advanced", "without ?simple, the stored mode is kept (no simple by accident)"); await p.ctx.close(); }
  { const p = await open("builder/?simple");
    await p.fill("#e_name", "Lina Moreau"); await p.dispatchEvent("#e_name", "input");
    await p.setInputFiles("#e_file", path.join(ROOT, "spec", "examples", "03-clara-photos", "elements", "appearance", "b1", "body.front.jpg")); await p.waitForTimeout(800);
    await p.waitForSelector("#e_age", { state: "visible", timeout: 10000 }); await p.fill("#e_age", "29"); await p.dispatchEvent("#e_age", "input"); await p.dispatchEvent("#e_age", "change");
    await p.click("#btnMode"); await p.waitForTimeout(300);
    const adv = await p.evaluate(() => ({ mode: MODE, name: S.identities[S.defaultIdentity] && S.identities[S.defaultIdentity].name, field: [...document.querySelectorAll("#identityList input[type=text]")].map(i => i.value).join("|"), age: presetAge(S.defaultPreset), photos: (S.assets || []).length }));
    check(adv.mode === "advanced" && adv.name === "Lina Moreau" && adv.field.includes("Lina Moreau") && adv.age === 29 && adv.photos > 0, "header switch → Mode avancé: the name, the photo and the age given in Mode simple are in the advanced steps (" + JSON.stringify(adv) + ")");
    await p.click("#btnMode"); await p.waitForTimeout(300);
    const back = await state(p); check(back.mode === "easy" && back.name === "Lina Moreau" && await p.inputValue("#e_age") === "29" && await p.evaluate(() => (S.assets || []).length) > 0, "and back to Mode simple: the fields are still there");
    await p.ctx.close(); }
  { const p = await open("builder/?simple");
    await p.click("#btnWelcome"); await p.waitForTimeout(300);
    check(await p.evaluate(() => welcomeIsOn()), "🏠 still opens the welcome screen"); await p.ctx.close(); }
  { const html = fs.readFileSync(path.join(ROOT, "simple", "index.html"), "utf8");
    check(/http-equiv="refresh"[^>]*\.\.\/builder\/\?simple/.test(html) && /location\.replace/.test(html) && /<a href="\.\.\/builder\/\?simple">/.test(html) && /rel="canonical"/.test(html) && html.length < 4000 && !/COFAI|asSettingsHtml/.test(html), "simple/index.html: meta refresh + location.replace + a plain link + canonical, no copy of the builder");
    const p = await open("simple/?lang=de#e_name"); await p.waitForTimeout(400);
    const u = new URL(p.url()); const s = await state(p);
    check(u.pathname === "/builder/" && u.search === "?simple&lang=de" && u.hash === "#e_name" && !s.welcome && s.mode === "easy" && s.lang === "de", "simple/?lang=de#e_name → builder/?simple&lang=de#e_name, Mode simple, German (" + p.url().replace(BASE, "") + ")");
    await p.ctx.close(); }
  check(!errors.length, "no page error" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close(); server.close();
  console.log(ok ? "simple_entry: ALL OK" : "simple_entry: FAILURES"); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
