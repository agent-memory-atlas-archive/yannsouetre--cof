#!/usr/bin/env node
/* D65 (lot 1 of 1.2.4, reported): deleting a preset (advanced mode, Presets step). With two presets or more, each preset's
   header has a labelled button « 🗑 Supprimer ce preset » with a tooltip (the variants stay); with a single preset, a short
   line says why it cannot be deleted, in place of nothing. The rule is unchanged: the last preset cannot be deleted. The
   built-in guide (📖) mentions it, in six languages. The page is asked for in French (?lang=fr), then in English.
   Usage: node tests/builder/preset_delete_test.js [repo-root]. Exit code 1 on any failure. */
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
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); await ctx.route(/^https?:\/\/(?!localhost)/, rt => rt.abort());
  const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message)); p.on("dialog", d => d.accept().catch(() => {}));
  await p.goto(BASE + "builder/?lang=fr&nowelcome"); await p.waitForTimeout(800);
  await p.evaluate(() => { setMode("advanced"); go("presets"); }); await p.waitForTimeout(300);
  const state = () => p.evaluate(() => ({ n: Object.keys(S.presets).length, btns: [...document.querySelectorAll("#presetList [data-pdel]")].map(b => ({ text: b.textContent.trim(), title: b.title, vis: !!b.getClientRects().length })),
    hints: [...document.querySelectorAll("#presetList [data-pdelhint]")].map(h => ({ text: h.textContent.trim(), vis: !!h.getClientRects().length })) }));

  let s = await state();
  check(s.n === 1 && s.btns.length === 0 && s.hints.length === 1 && s.hints[0].vis && s.hints[0].text === "Seul preset de ce personnage : il ne peut pas être supprimé (un personnage garde toujours au moins un preset).", "one preset: no delete button, a visible line says why (" + JSON.stringify(s.hints) + ")");
  await p.click("#btnAddPreset"); await p.waitForTimeout(300); s = await state();
  check(s.n === 2 && s.btns.length === 2 && s.hints.length === 0 && s.btns.every(b => b.vis && b.text === "🗑 Supprimer ce preset" && b.title === "Supprimer ce preset : les déclinaisons restent dans le fichier."), "two presets: each has « 🗑 Supprimer ce preset » with its tooltip (" + JSON.stringify(s.btns[0]) + ")");
  // the rule is unchanged: delete one, the last one stays and cannot be deleted
  await p.click("#presetList [data-pdel] >> nth=1"); await p.waitForSelector("#dlg.on .dbtns .primary", { timeout: 10000 }); await p.click("#dlg.on .dbtns .primary"); await p.waitForTimeout(300); s = await state();
  check(s.n === 1 && s.btns.length === 0 && s.hints.length === 1, "after deleting one of two: one preset left, the line is back, no button");
  // English
  await p.evaluate(() => { setLang("en"); go("presets"); renderPresets(); }); await p.waitForTimeout(300);
  s = await state();
  check(s.hints.length === 1 && s.hints[0].text === "This character's only preset: it cannot be deleted (a character always keeps at least one preset).", "English, one preset: « " + (s.hints[0] || {}).text + " »");
  await p.click("#btnAddPreset"); await p.waitForTimeout(300); s = await state();
  check(s.btns.length === 2 && s.btns[0].text === "🗑 Delete this preset" && s.btns[0].title === "Delete this preset: the variants stay in the file.", "English, two presets: « " + (s.btns[0] || {}).text + " »");
  // the six languages
  const miss = await p.evaluate(() => ["Supprimer ce preset", "Supprimer ce preset : les déclinaisons restent dans le fichier.", "Seul preset de ce personnage : il ne peut pas être supprimé (un personnage garde toujours au moins un preset)."].flatMap(k => ["en", "de", "es", "zh", "ja"].filter(l => !(I18N[l] && I18N[l][k])).map(l => l + ":" + k.slice(0, 20))));
  check(miss.length === 0, "the three strings in en, de, es, zh, ja " + miss.join(", "));
  // the built-in guide mentions it
  const guide = await p.evaluate(() => Object.fromEntries(Object.entries(GUIDE).map(([l, pages]) => [l, pages.map(x => x.h).join(" ")])));
  const want = { fr: "Supprimer ce preset", en: "Delete this preset", de: "Dieses Preset löschen", es: "Eliminar este preset", zh: "删除此预设", ja: "このプリセットを削除" };
  check(Object.entries(want).every(([l, w]) => guide[l] && guide[l].includes(w)), "the guide mentions the button in the six languages");
  const docs = ["docs/builder-guide.md", "docs/builder-guide.fr.md"].map(f => fs.readFileSync(path.join(ROOT, f), "utf8"));
  check(docs[0].includes("Delete this preset") && docs[1].includes("Supprimer ce preset"), "docs/builder-guide(.fr).md regenerated with it");
  check(errors.length === 0, "no page error " + errors.join(" | "));
  await browser.close(); server.close(); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
