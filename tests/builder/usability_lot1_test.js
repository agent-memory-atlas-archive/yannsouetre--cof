#!/usr/bin/env node
/* Builder — usability defects found by running every step of the owner's test notebook on lot 1 (items 5, 6, 7 and 9).
   5. Guided mode: the shape list validates on its click and the age card's « Valider » appeared under the pointer — a double click
      validated the age card unseen. Now « Valider » is enabled 500 ms after the card appears and the focus goes to its title.
   6. Guided mode, age « -3 » then « Valider »: the refusal once, under the field, gone as soon as the entry is corrected.
   7. The refusal of a build when a Check fails says « Corrigez d'abord les erreurs (étape 7 · Contrôles) : … » (six languages).
   9. The advanced header stays on one line at 1400 px (and 1440, 1600) in the six languages, the version text giving way, nothing removed.
   Usage: node tests/builder/usability_lot1_test.js [repo-root] [work-dir] [sections: G5,G6,S,H]. Exit code 1 on any failure. */
"use strict";
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, "..", ".."));
const ONLY = process.argv[4] ? process.argv[4].split(",") : null; const want = k => !ONLY || ONLY.includes(k);
let ok = true, nOk = 0, nFail = 0;
const check = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (c) nOk++; else nFail++; ok = ok && !!c; };
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };
const server = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT)) { s.writeHead(403); return s.end(); } try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); s.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); s.end(fs.readFileSync(f)); } catch (e) { s.writeHead(404); s.end(); } });

(async () => {
  await new Promise(r => server.listen(0, r)); const BASE = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const errors = [];
  const newPage = async (q, w) => { const ctx = await browser.newContext({ viewport: { width: w || 1400, height: 900 }, locale: "fr-FR" }); await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    const page = await ctx.newPage(); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept().catch(() => {}));
    await page.goto(BASE + (q || "/builder/?nowelcome")); await page.waitForTimeout(600); return page; };
  const cur = p => p.evaluate(() => (document.querySelector("#welcome .gcur") || {}).dataset?.gcur || null);
  const toShape = async () => { const g = await newPage("/builder/?guide"); await g.fill("#gq_name", "Iris Vale"); await g.press("#gq_name", "Enter"); await g.waitForTimeout(300); return g; };

  /* <item5> */
  if (want("G5")) {
    /* 5: the double click on the shape option */
    for (const shape of ["human"]) {
      const g = await toShape(); check(await cur(g) === "aud", `5 (${shape}): « Ce personnage est… » is the current card`);
      await g.dblclick(`#welcome .gcur [data-gch="${shape}"]`); await g.waitForTimeout(100);
      const st = await g.evaluate(() => ({ cur: (document.querySelector("#welcome .gcur") || {}).dataset?.gcur, dis: !!document.querySelector('#welcome .gcur[data-gcur="age"] [data-gok]')?.disabled, focus: document.activeElement?.id, answered: !!(gAns()||{}).age }));
      check(st.cur === "age" && !st.answered && st.dis && st.focus === "gq_ageL", `5 (${shape}): after a double click on the shape the age card is open, not validated, « Valider » not yet enabled, the focus on its title ` + JSON.stringify(st));
      await g.click('#welcome .gcur [data-gok]', { force: true, timeout: 300 }).catch(() => {}); await g.waitForTimeout(50);   /* the trap: a click that lands on « Valider » right after */
      check(await cur(g) === "age", `5 (${shape}): a click on « Valider » right after the card appeared does not validate it`);
      await g.keyboard.press("Enter"); await g.waitForTimeout(50); check(await cur(g) === "age", `5 (${shape}): Enter within the first moment does not validate it either`);
      await g.waitForTimeout(600); check(await g.evaluate(() => { const b = document.querySelector('#welcome .gcur[data-gcur="age"] [data-gok]'); return !!b && !b.disabled; }), `5 (${shape}): « Valider » enabled after 500 ms`);
      await g.click('#welcome .gcur [data-gok]', { timeout: 3000 }).catch(() => {}); await g.waitForTimeout(300); check(await cur(g) !== "age", `5 (${shape}): then « Valider » validates the card`);
      await g.context().close();
    }
  }
  /* </item5> */
  /* <item6> */
  if (want("G6")) {
    /* 6: « -3 », once, cleared as soon as corrected */
    const g = await toShape(); await g.click('#welcome .gcur [data-gch="human"]'); await g.waitForTimeout(700);
    await g.fill("#gq_age", "-3"); await g.dispatchEvent("#gq_age", "input"); await g.click("#welcome .gcur [data-gok]"); await g.waitForTimeout(300);
    const n = () => g.evaluate(() => { const c = document.querySelector('#welcome .gcur[data-gcur="age"]'); if (!c) return -1; const txt = [...c.querySelectorAll("*")].filter(e => e.offsetParent !== null && !e.children.length).map(e => e.textContent).join("\n"); return (txt.match(/négatif/g) || []).length; });
    check(await cur(g) === "age" && await n() === 1 && await g.evaluate(() => document.querySelector("#welcome .gcur .gerr").hidden), "6: « -3 » then « Valider »: the refusal is shown once, under the field; the error zone stays hidden");
    await g.fill("#gq_age", ""); await g.dispatchEvent("#gq_age", "input"); await g.waitForTimeout(100); check(await n() === 0, "6: the field emptied — the refusal is gone at once");
    await g.click('#welcome [data-gagecard] [data-agecls="minor"]'); await g.waitForTimeout(100); check(await n() === 0, "6: « Mineur » clicked — still no refusal anywhere");
    await g.context().close();
  }
  /* </item6> */

  /* <item7> */
  if (want("S")) {
    const p = await newPage();
    const L = await p.evaluate(() => { const out = {}; for (const l of ["fr", "en", "de", "es", "zh", "ja"]) { setLang(l); out[l] = structErrText([{ sev: "error", msg: "E0" }]); } setLang("fr"); return out; });
    const W = { fr: "Corrigez d'abord les erreurs (étape 7 · Contrôles) : E0", en: "Fix the errors first (step 7 · Checks): E0", de: "Beheben Sie zuerst die Fehler (Schritt 7 · Prüfungen): E0", es: "Corrija primero los errores (paso 7 · Controles): E0", zh: "请先修正错误（第 7 步 · 检查）： E0", ja: "まずエラーを修正してください（ステップ 7 · チェック）： E0" };
    for (const l of Object.keys(W)) check(L[l] === W[l], `7 (${l}): ${L[l]}`);
    await p.context().close();
  }
  /* </item7> */

  /* <item9> */
  if (want("H")) {
    for (const w of [1400, 1440, 1600]) for (const lang of ["fr", "en", "de", "es", "zh", "ja"]) {
      const p = await newPage("/builder/?nowelcome", w);
      const r = await p.evaluate(l => { setLang(l); setMode("advanced"); go("identity"); const I = S.identities[S.defaultIdentity]; I.name = "Iris Vale-Montgomery"; renderIdentities(); try { runChecks() } catch (e) { }
        const sc = document.getElementById("hdrScore"); if (sc) sc.textContent = sc.textContent.replace("—", "100/100 (complète)");
        const h = document.querySelector("header"), hr = h.getBoundingClientRect(); const vis = [...h.children].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && getComputedStyle(e).display !== "none"; });
        const first = vis[0].getBoundingClientRect(); const lines = vis.filter(e => e.getBoundingClientRect().top >= first.bottom - 2).map(e => e.id || e.tagName);
        const out = vis.filter(e => e.getBoundingClientRect().right > innerWidth + 0.5).map(e => e.id || e.tagName);
        const sp = document.querySelector("header h1 span"); return { lines, out, h: hr.height, ai: !!document.getElementById("btnAiSet").getBoundingClientRect().width, ver: (sp && sp.textContent) || "" }; }, lang);
      check(!r.lines.length && !r.out.length && r.h < 64 && r.ai && /1\.2\.3\.1/.test(r.ver), `9 ${w} px, ${lang}: the header is on one line (${Math.round(r.h)} px), nothing past the edge, « ⚙ » visible, the version text kept ` + JSON.stringify([r.lines, r.out]));
      await p.context().close();
    }
  }
  /* </item9> */
  check(!errors.length, "no page error " + JSON.stringify(errors.slice(0, 3)));
  await browser.close(); server.close();
  console.log(`${nOk} ok, ${nFail} fail`); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
